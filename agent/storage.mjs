// The S3 storage (Garage) and the backups kept in it: encrypted snapshots made by restic, which runs
// in a throwaway container and only reads what it copies. Restoring writes an archive next to the
// originals, never over them.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { inspectAll } from "./containers.mjs";
import { job, pub, stacksRoot } from "./docker.mjs";

let ctx;
let GARAGE;
let CONF;
let OUT;
let IMAGE;
/** Folders this user cannot open but Docker can read (game servers): said by hand. */
let EXTRA = [];
/** A folder on another disk that receives a second copy of every backup. */
let MIRROR = null;
/** The first copy of a big folder to a slow disk takes hours. */
const LONG = 6 * 3_600_000;
const BUCKET = "sauvegardes";
export function init(c) {
  ctx = c;
  GARAGE = c.env.AGENT_GARAGE_CONTAINER ?? "garage";
  CONF = resolve(c.env.AGENT_BACKUP_ENV ?? join(homedir(), ".config", "nocturne", "backup.env"));
  OUT = resolve(c.env.AGENT_RESTORE_DIR ?? join(homedir(), "restaurations"));
  IMAGE = c.env.AGENT_RESTIC_IMAGE ?? "restic/restic:0.18.1";
  EXTRA = (c.env.AGENT_BACKUP_DIRS ?? "").split(";").map((p) => p.trim()).filter((p) => plain(p));
  MIRROR = plain(c.env.AGENT_BACKUP_MIRROR ?? "") ? resolve(c.env.AGENT_BACKUP_MIRROR) : null;
}
/** A path given to `--mount`, where a comma would start another option. */
const plain = (p) => /^\/[^:,/]+\/[^:,]+$/.test(p) && !p.split("/").includes("..");

/* ── Garage ── */

async function garage(endpoint, payload) {
  const r = await ctx.run("docker", ["exec", GARAGE, "/garage", "json-api", endpoint, ...(payload ? [JSON.stringify(payload)] : [])], { timeout: 20_000 });
  if (!r.ok) {
    if (/No such container|is not running/.test(r.stderr)) throw new ctx.Bad("Le service Garage ne tourne pas.", 503);
    throw new ctx.Bad(r.stderr.trim().split("\n").at(-1)?.slice(0, 300) || "garage failed", 502);
  }
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
}
async function inspectGarage() {
  const r = await ctx.run("docker", ["inspect", GARAGE], { timeout: 10_000 });
  return r.ok ? JSON.parse(r.stdout)[0] : null;
}
async function buckets() {
  const c = await inspectGarage();
  if (!c?.State.Running) return { up: false, endpoint: null, buckets: [] };
  const port = c.NetworkSettings.Ports["3900/tcp"]?.[0];
  const list = await garage("ListBuckets");
  return {
    up: true,
    endpoint: port ? { address: port.HostIp, port: Number(port.HostPort), region: "garage" } : null,
    buckets: await Promise.all(
      list.map(async (b) => {
        const i = await garage("GetBucketInfo", { id: b.id });
        return {
          id: b.id,
          name: i.globalAliases[0] ?? b.id.slice(0, 12),
          createdAt: b.created,
          objects: i.objects,
          bytes: i.bytes,
          maxBytes: i.quotas?.maxSize ?? null,
          keys: i.keys.map((k) => ({ id: k.accessKeyId, name: k.name, write: !!k.permissions.write })),
          backups: i.globalAliases.includes(BUCKET),
        };
      }),
    ),
  };
}
const okBucket = (s) => typeof s === "string" && /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(s);
/** A bucket and the key that opens it, and only it. The secret is given once. */
async function addBucket(name, maxBytes) {
  if (!okBucket(name)) throw new ctx.Bad("Un nom de seau : minuscules, chiffres et tirets, 3 caractères au moins.");
  const b = await garage("CreateBucket", { globalAlias: name });
  if (maxBytes) await garage("UpdateBucket", { id: b.id, body: { quotas: { maxSize: maxBytes, maxObjects: null } } });
  const k = await garage("CreateKey", { name });
  await garage("AllowBucketKey", { bucketId: b.id, accessKeyId: k.accessKeyId, permissions: { read: true, write: true, owner: true } });
  return { name, accessKeyId: k.accessKeyId, secretAccessKey: k.secretAccessKey };
}
async function dropBucket(id) {
  const b = (await buckets()).buckets.find((x) => x.id === id);
  if (!b) throw new ctx.Bad("no such bucket", 404);
  if (b.objects) throw new ctx.Bad("Ce seau contient encore des fichiers : vide-le d'abord.", 409);
  if (b.backups) throw new ctx.Bad("Ce seau est celui des sauvegardes.", 409);
  await garage("DeleteBucket", { id });
  // Its own key goes with it; a shared one stays.
  for (const k of b.keys) if (k.name === b.name) await garage("DeleteKey", { id: k.id });
  return { deleted: true };
}

/* ── What can be saved ── */

const slug = (id) => id.replace(/^(vol|dir):/, "").replace(/[^\w.-]+/g, "_").replace(/^_+/, "").slice(0, 100);
async function candidates() {
  // Without the containers, the volumes are still listed.
  const [vols, all] = await Promise.all([ctx.run("docker", ["volume", "ls", "-q"]), inspectAll().catch(() => [])]);
  const own = all.find((c) => c.Name === `/${GARAGE}`)?.Mounts ?? [];
  const store = [...own.map((m) => m.Source), ...(MIRROR ? [MIRROR] : [])];
  // The backups live there: they cannot hold themselves, and freezing it would block them.
  const mine = new Set(["garage_meta", "nocturne_restic_cache", ...own.filter((m) => m.Type === "volume").map((m) => m.Name)]);
  const out = new Map();
  const add = (id, kind, path, by) => {
    // The same folder reached by a link counts once, under its real name.
    const name = kind === "folder" ? realpathSync(path) : path;
    if (kind === "folder") id = `dir:${name}`;
    const x = out.get(id) ?? { id, kind, name, path: `/data/${slug(id)}`, containers: [] };
    if (by && !x.containers.includes(by)) x.containers.push(by);
    out.set(id, x);
  };
  for (const v of vols.stdout.split("\n")) if (v && !/^[0-9a-f]{64}$/.test(v) && !mine.has(v)) add(`vol:${v}`, "volume", v);
  for (const c of all) {
    const name = c.Name.slice(1);
    for (const m of c.Mounts) {
      if (m.Type === "volume" && out.has(`vol:${m.Name}`)) add(`vol:${m.Name}`, "volume", m.Name, name);
      // Folders written by a container; never the system's, nor where the backups themselves live.
      if (m.Type === "bind" && m.RW && okDir(m.Source) && !store.some((s) => s === m.Source || s.startsWith(`${m.Source}/`) || m.Source.startsWith(`${s}/`))) add(`dir:${m.Source}`, "folder", m.Source, name);
    }
  }
  for (const r of ctx.ROOTS) if (okDir(r.path) && !store.some((s) => s.startsWith(`${r.path}/`))) add(`dir:${r.path}`, "folder", r.path);
  for (const p of EXTRA) out.set(`dir:${p}`, { id: `dir:${p}`, kind: "folder", name: p, path: `/data/${slug(`dir:${p}`)}`, containers: [], strict: true });
  if (existsSync(stacksRoot())) add(`dir:${stacksRoot()}`, "folder", stacksRoot());
  return [...out.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}
const okDir = (p) => {
  if (!/^\/[^:]*$/.test(p) || /^\/(proc|sys|dev|run|etc|usr|bin|sbin|lib|lib64|boot|tmp|var\/run|var\/log|var\/lib\/docker)(\/|$)/.test(p) || p.split("/").filter(Boolean).length < 2) return false;
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/* ── restic ── */

const ready = () => existsSync(CONF);
const NET = async () => Object.keys((await inspectGarage())?.NetworkSettings.Networks ?? {})[0];
/** The arguments of one restic run; `mounts` are read-only except those that say otherwise. */
async function restic(args, mounts = []) {
  if (!ready()) throw new ctx.Bad("Les sauvegardes ne sont pas encore prêtes.", 409);
  const net = await NET();
  if (!net) throw new ctx.Bad("Le service Garage ne tourne pas.", 503);
  return ["run", "--rm", "--network", net, "--env-file", CONF, "-v", "nocturne_restic_cache:/root/.cache/restic", ...mounts.flatMap((m) => [m.startsWith("type=") ? "--mount" : "-v", m]), IMAGE, ...args];
}
async function ask(args) {
  const r = await ctx.run("docker", await restic([...args, "--json", "--no-lock"]), { timeout: 120_000 });
  if (!r.ok) throw new ctx.Bad(r.stderr.trim().slice(-400) || "restic failed", 502);
  return r.stdout;
}

/** The same on the second copy. The passwords stay in the container: the log shows every argument. */
async function mirrored(args) {
  const [run, ...rest] = await restic([], [`type=bind,src=${MIRROR},dst=/mirror`]);
  return [run, "--entrypoint", "sh", ...rest, "-c", 'RESTIC_FROM_REPOSITORY="$RESTIC_REPOSITORY" RESTIC_FROM_PASSWORD="$RESTIC_PASSWORD" exec restic -r /mirror "$@"', "sh", ...args];
}
/** Copies what the second disk does not have yet, then forgets there what is forgotten here. */
async function mirror(step, forget) {
  // A disk that is not mounted leaves an empty place: nothing may be written there.
  if (!existsSync(MIRROR)) throw new Error("ce disque n'est pas branché");
  if (!existsSync(join(MIRROR, "config"))) await step({ cmd: "docker", args: await mirrored(["init", "--copy-chunker-params"]) });
  await step({ cmd: "docker", args: await mirrored(["copy"]), timeout: LONG });
  await step({ cmd: "docker", args: await mirrored(forget), timeout: LONG });
}

async function setup() {
  if (ready()) return { ready: true };
  const have = (await buckets()).buckets.find((b) => b.name === BUCKET);
  if (have?.objects) throw new ctx.Bad(`Le seau « ${BUCKET} » contient déjà des sauvegardes, mais leur mot de passe n'est plus dans ${CONF}. Remets ce fichier en place.`, 409);
  if (have) await garage("DeleteBucket", { id: have.id });
  const k = await addBucket(BUCKET);
  mkdirSync(resolve(CONF, ".."), { recursive: true });
  writeFileSync(
    CONF,
    [`RESTIC_REPOSITORY=s3:http://${GARAGE}:3900/${BUCKET}`, `RESTIC_PASSWORD=${randomBytes(24).toString("base64url")}`, `AWS_ACCESS_KEY_ID=${k.accessKeyId}`, `AWS_SECRET_ACCESS_KEY=${k.secretAccessKey}`, "AWS_DEFAULT_REGION=garage", ""].join("\n"),
    { mode: 0o600 },
  );
  return pub(job("Préparer les sauvegardes", [{ cmd: "docker", args: ["pull", "--quiet", IMAGE] }, { cmd: "docker", args: await restic(["init"]) }]));
}
const password = () => ({ password: /^RESTIC_PASSWORD=(.*)$/m.exec(ready() ? readFileSync(CONF, "utf8") : "")?.[1] ?? null, file: CONF });

const KEEP = { daily: 7, weekly: 4, monthly: 6 };
async function run(b) {
  const all = new Map((await candidates()).map((c) => [c.id, c]));
  const asked = (Array.isArray(b.items) ? b.items : []).filter((x) => typeof x?.id === "string");
  const items = asked.filter((x) => all.has(x.id));
  // Chosen, but no longer there (a disk not mounted, a container removed): said, never skipped in silence.
  const gone = asked.filter((x) => !all.has(x.id)).map((x) => x.id.replace(/^(vol|dir):/, ""));
  if (!items.length) throw new ctx.Bad("Rien à sauvegarder : choisis d'abord quoi garder.");
  const keep = Object.fromEntries(Object.entries(KEEP).map(([k, d]) => [k, Number.isInteger(b.keep?.[k]) ? Math.min(400, Math.max(1, b.keep[k])) : d]));
  const lines = [];
  for (const i of items) {
    const c = all.get(i.id);
    lines.push({ c, pause: i.pause === true, args: await restic(["backup", "--host", "nocturne", "--tag", "nocturne", "--exclude-caches", "--exclude", "node_modules", `/data/${slug(i.id)}`], [c.strict ? `type=bind,src=${c.name},dst=/data/${slug(i.id)},readonly` : `${c.name}:/data/${slug(i.id)}:ro`]) });
  }
  const failed = gone.map((n) => `${n} (introuvable)`);
  const steps = lines.map(({ c, pause, args }) => async (step, add) => {
    // Frozen while it is read: the files of a database are then all from the same instant.
    const still = [];
    try {
      if (pause)
        for (const n of c.containers.filter((x) => x !== GARAGE)) {
          const r = await ctx.run("docker", ["inspect", "-f", "{{.State.Status}}", n]);
          if (r.stdout.trim() === "running" && (await ctx.run("docker", ["pause", n])).ok) still.push(n);
        }
      await step({ cmd: "docker", args, timeout: LONG });
    } catch (e) {
      // One that fails does not deprive the others of their backup.
      failed.push(c.name);
      add(`${e.message}\n`);
    } finally {
      for (const n of still) await ctx.run("docker", ["unpause", n]);
    }
  });
  const forget = ["forget", "--host", "nocturne", "--group-by", "host,paths", "--keep-daily", String(keep.daily), "--keep-weekly", String(keep.weekly), "--keep-monthly", String(keep.monthly), "--prune"];
  const prune = await restic(forget);
  return pub(
    job(`Sauvegarder (${items.length})`, [
      ...steps,
      { cmd: "docker", args: prune },
      async (step, add) => {
        if (!MIRROR) return;
        try {
          await mirror(step, forget);
        } catch (e) {
          failed.push(`deuxième copie sur ${MIRROR}`);
          add(`${e.message}\n`);
        }
      },
      () => {
        if (failed.length) throw new Error(`Pas sauvegardé : ${failed.join(", ")}`);
      },
    ]),
  );
}

let cache = { at: 0, v: null };
async function snapshots(fresh) {
  if (!ready()) return [];
  if (fresh || !cache.v || Date.now() - cache.at > 60_000) {
    const list = JSON.parse((await ask(["snapshots"])) || "[]");
    cache = {
      at: Date.now(),
      v: list
        .map((s) => ({ id: s.short_id, at: s.time, path: s.paths[0], bytes: s.summary?.total_bytes_processed ?? null, added: s.summary?.data_added_packed ?? s.summary?.data_added ?? null, files: s.summary?.total_files_processed ?? null }))
        .sort((a, b) => b.at.localeCompare(a.at)),
    };
  }
  return cache.v;
}
const snapOf = async (id) => {
  const s = /^[0-9a-f]{8,64}$/.test(id ?? "") && (await snapshots()).find((x) => x.id === id.slice(0, 8));
  if (!s) throw new ctx.Bad("no such backup", 404);
  return s;
};
const okPath = (s, p) => {
  const path = resolve("/", String(p ?? s.path));
  if (path !== s.path && !path.startsWith(`${s.path}/`)) throw new ctx.Bad("outside of this backup");
  return path;
};
/** One folder of a snapshot. */
async function ls(q) {
  const s = await snapOf(q.id);
  const path = okPath(s, q.path);
  const rows = (await ask(["ls", s.id, path])).split("\n").filter(Boolean).map((l) => JSON.parse(l));
  return {
    path,
    root: s.path,
    entries: rows
      .filter((r) => (r.message_type === "node" || r.struct_type === "node") && r.path !== path && resolve(r.path, "..") === path)
      .map((r) => ({ name: r.name, path: r.path, dir: r.type === "dir", size: r.size ?? null, at: r.mtime }))
      .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name))
      .slice(0, 2000),
  };
}
/** A file as it was, or a folder as a .tar: put in its own dated folder, never over the original. */
async function restore(b) {
  const s = await snapOf(b.id);
  const path = okPath(s, b.path);
  let dir = true;
  if (path !== s.path) {
    const e = (await ls({ id: s.id, path: resolve(path, "..") })).entries.find((x) => x.path === path);
    if (!e) throw new ctx.Bad("no such file in this backup", 404);
    dir = e.dir;
  }
  const to = join(OUT, `${s.at.slice(0, 10)}-${s.id}`);
  // Two files of the same name, from two folders, stay two files.
  const file = join(to, createHash("sha256").update(path).digest("hex").slice(0, 6), `${basename(path)}${dir ? ".tar" : ""}`);
  if (existsSync(file)) return { file, job: null };
  const args = await restic(["dump", "--no-lock", ...(dir ? ["--archive", "tar"] : []), s.id, path]);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  return {
    file,
    job: pub(
      job(`Restaurer ${basename(path)}`, [
        async (_step, add) => {
          add(`→ ${file}\n`);
          // Under another name until it is whole: a half-written file is never taken for the real one.
          const part = `${file}.part`;
          const p = spawn("docker", args, { env: ctx.env, timeout: 2 * 3_600_000 });
          p.stderr.on("data", (d) => add(String(d)));
          const end = new Promise((ok, no) => (p.on("error", no), p.on("close", (c) => (c === 0 ? ok() : no(new Error(`restic ended with ${c}`))))));
          try {
            await Promise.all([pipeline(p.stdout, createWriteStream(part, { mode: 0o600 })), end]);
            renameSync(part, file);
          } catch (e) {
            p.kill();
            rmSync(part, { force: true });
            throw e;
          }
        },
      ]),
    ),
  };
}

export async function handle(method, path, query, readBody) {
  if (method === "GET") {
    if (path === "/s3") return buckets();
    if (path === "/backup") return { ready: ready(), items: await candidates(), restoreDir: OUT, mirror: MIRROR };
    if (path === "/backup/snapshots") return snapshots(query.fresh === "1");
    if (path === "/backup/ls") return ls(query);
    if (path === "/backup/password") return password();
  }
  if (method === "POST") {
    if (path === "/s3/add") {
      const b = await readBody();
      return addBucket(b.name, Number.isInteger(b.maxBytes) && b.maxBytes > 0 ? b.maxBytes : null);
    }
    if (path === "/s3/remove") return dropBucket((await readBody()).id);
    if (path === "/backup/setup") return setup();
    if (path === "/backup/run") return run(await readBody());
    if (path === "/backup/check") {
      const check = ["check", "--read-data-subset=5%"];
      return pub(job("Vérifier les sauvegardes", [{ cmd: "docker", args: await restic(check), timeout: LONG }, ...(MIRROR ? [{ cmd: "docker", args: await mirrored(check), timeout: LONG }] : [])]));
    }
    if (path === "/backup/restore") return restore(await readBody());
  }
  return undefined;
}
