// What Docker keeps (images, volumes, networks), and whether a newer image exists in its registry.

let ctx;
export function init(c) {
  ctx = c;
}

/* ── Images ── */

const NAME = /^[\w][\w.:/@-]{0,300}$/;
/** An image tagged as soon as it was made, or dated in local time, was built on this machine. */
export function builtHere(i) {
  const made = Date.parse(i.Created);
  const tagged = Date.parse(i.Metadata?.LastTagTime ?? "");
  return !i.RepoDigests?.length || /[+-](?!00:00)\d\d:\d\d$/.test(i.Created ?? "") || (Number.isFinite(made) && Number.isFinite(tagged) && Math.abs(tagged - made) < 120_000);
}
/** What an image id says of itself never changes: asked once. */
const seen = new Map();
async function inspectImages(ids) {
  const missing = [...new Set(ids)].filter((id) => !seen.has(id));
  if (seen.size > 2000) seen.clear();
  for (let i = 0; i < missing.length; i += 25) {
    const r = await ctx.docker(["image", "inspect", ...missing.slice(i, i + 25)], { timeout: 120_000 });
    let list = [];
    try {
      list = JSON.parse(r.stdout);
    } catch {}
    for (const x of list) seen.set(x.Id, { created: x.Created, size: x.Size, digests: x.RepoDigests ?? [], local: builtHere(x), arch: x.Architecture });
  }
}
export async function image(id) {
  await inspectImages([id]);
  return seen.get(id) ?? null;
}

/* ── Sizes: Docker needs up to a minute to measure the volumes, so it is done apart ── */

let sizes = null;
let measuring = null;
const measure = () =>
  (measuring ??= (async () => {
    const out = JSON.parse(await ctx.must(["system", "df", "-v", "--format", "{{json .}}"], { timeout: 300_000 }));
    await inspectImages(out.Images.map((i) => i.ID));
    sizes = {
      at: new Date().toISOString(),
      volumes: Object.fromEntries((out.Volumes ?? []).map((v) => [v.Name, ctx.size(v.Size)])),
      unique: Object.fromEntries((out.Images ?? []).map((i) => [i.ID, ctx.size(i.UniqueSize)])),
    };
  })().finally(() => (measuring = null)));

/** "2026-12-20 17:17:22 +0100 CET" as Docker's lists write it. */
const when = (s) => {
  const m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)(?:\.\d+)? ([+-]\d\d)(\d\d)/.exec(s ?? "");
  return m ? new Date(`${m[1]}T${m[2]}${m[3]}:${m[4]}`).toISOString() : null;
};
const rows = (out) =>
  out
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const nameOf = (c) => c.Name.replace(/^\//, "");
const PREDEFINED = new Set(["bridge", "host", "none"]);

async function lists() {
  const [all, im, vo, ne] = await Promise.all([
    ctx.inspectAll(),
    ctx.must(["image", "ls", "--no-trunc", "--format", "{{json .}}"]),
    ctx.must(["volume", "ls", "--format", "{{json .}}"]),
    ctx.must(["network", "ls", "--no-trunc", "--format", "{{json .}}"]),
  ]);
  const vols = rows(vo).map((v) => v.Name);
  let vi = [];
  if (vols.length) {
    const r = await ctx.docker(["volume", "inspect", ...vols]);
    try {
      vi = JSON.parse(r.stdout);
    } catch {}
  }
  const images = new Map();
  for (const i of rows(im)) {
    const x = images.get(i.ID) ?? { id: i.ID, tags: [], repo: null, size: ctx.size(i.Size), created: when(i.CreatedAt), usedBy: all.filter((c) => c.Image === i.ID).map(nameOf) };
    if (i.Repository !== "<none>") {
      x.repo ??= i.Repository;
      if (i.Tag !== "<none>") x.tags.push(`${i.Repository}:${i.Tag}`);
    }
    images.set(i.ID, x);
  }
  return {
    images: [...images.values()],
    volumes: vi.map((v) => ({
      name: v.Name,
      driver: v.Driver,
      created: v.CreatedAt ?? null,
      project: v.Labels?.["com.docker.compose.project"] ?? null,
      anonymous: !!v.Labels && "com.docker.volume.anonymous" in v.Labels,
      usedBy: all.filter((c) => (c.Mounts ?? []).some((m) => m.Type === "volume" && m.Name === v.Name)).map(nameOf),
    })),
    networks: rows(ne).map((n) => ({
      id: n.ID,
      name: n.Name,
      driver: n.Driver,
      created: when(n.CreatedAt),
      project: /com\.docker\.compose\.project=([^,]+)/.exec(n.Labels ?? "")?.[1] ?? null,
      builtin: PREDEFINED.has(n.Name) || n.Scope === "swarm",
      usedBy: all.filter((c) => Object.values(c.NetworkSettings?.Networks ?? {}).some((x) => x.NetworkID === n.ID) || Object.hasOwn(c.NetworkSettings?.Networks ?? {}, n.Name)).map(nameOf),
    })),
  };
}
async function storage(q) {
  if (q.fresh === "1" || !sizes || Date.now() - Date.parse(sizes.at) > 30 * 60_000) measure().catch(() => {});
  const l = await lists();
  return {
    images: l.images.map((i) => ({ ...i, own: sizes?.unique[i.id] ?? null, local: seen.get(i.id)?.local ?? null })),
    volumes: l.volumes.map((v) => ({ ...v, size: sizes?.volumes[v.name] ?? null })),
    networks: l.networks,
    sizesAt: sizes?.at ?? null,
    measuring: !!measuring,
  };
}
/** Only what nothing uses, checked again at the last moment. Volumes go one at a time, named twice. */
async function drop(b) {
  if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 300 || !b.ids.every((x) => typeof x === "string" && NAME.test(x))) throw new ctx.Bad("bad list");
  if (!["image", "volume", "network"].includes(b.what)) throw new ctx.Bad("unknown target");
  if (b.what === "volume" && (b.ids.length !== 1 || b.confirm !== b.ids[0])) throw new ctx.Bad("Un volume se supprime seul, en écrivant son nom.", 409);
  const l = await lists();
  const removed = [];
  const failed = [];
  for (const id of new Set(b.ids)) {
    const x = b.what === "image" ? l.images.find((i) => i.id === id) : b.what === "volume" ? l.volumes.find((v) => v.name === id) : l.networks.find((n) => n.name === id);
    const refuse = !x ? "introuvable" : x.usedBy.length ? `utilisé par ${x.usedBy.join(", ")}` : x.builtin ? "réseau de Docker" : null;
    if (refuse) {
      failed.push({ id, error: refuse });
      continue;
    }
    // Never forced: Docker itself still refuses what a container took in the meantime.
    const r = await ctx.docker(b.what === "image" ? ["image", "rm", ...(x.tags.length ? x.tags : [x.id])] : [b.what, "rm", id], { timeout: 300_000 });
    if (r.ok) removed.push(id);
    else failed.push({ id, error: r.stderr.trim().slice(0, 300) });
  }
  if (sizes) for (const id of removed) delete sizes.volumes[id];
  return { removed, failed };
}

/* ── Registries ── */

/** "ghcr.io/a/b:1.2" in its parts; Docker Hub when no registry is named. */
export function parseRef(ref) {
  if (typeof ref !== "string" || /^(sha256:)?[0-9a-f]{12,64}$/.test(ref)) return null;
  const [name, digest] = ref.split("@");
  const m = /^(.*?)(?::([\w][\w.-]{0,127}))?$/.exec(name);
  let path = m[1];
  const tag = m[2] ?? (digest ? null : "latest");
  // "localhost:5000/x" has its colon before the last slash: not a tag.
  if (!path || /[^\w./:-]/.test(path)) return null;
  const first = path.split("/")[0];
  let registry = "registry-1.docker.io";
  if (path.includes("/") && (/[.:]/.test(first) || first === "localhost")) {
    path = path.slice(first.length + 1);
    if (!/^(index\.|registry-1\.)?docker\.io$/.test(first)) registry = first;
  }
  if (registry === "registry-1.docker.io" && !path.includes("/")) path = `library/${path}`;
  return { registry, path, tag, digest: digest ?? null };
}
/** A version tag in its parts: "v1.10.2-alpine" gives v, [1, 10, 2], -alpine. */
const version = (t) => {
  const m = /^(v?)(\d{1,8}(?:\.\d{1,8}){1,3})((?:-(?:alpine|slim|bookworm|trixie|debian|ubuntu|fpm|apache)[\w.]*)*)$/.exec(t);
  return m ? { v: m[1], n: m[2].split(".").map(Number), end: m[3] } : null;
};
const cmp = (a, b) => a.map((x, i) => x - (b[i] ?? 0)).find((d) => d) ?? 0;
/** The highest tag written like the current one: in the same major version if there is one, else above. */
export function newerTag(tag, tags) {
  const now = tag && version(tag);
  if (!now) return null;
  const up = tags
    .map((t) => ({ t, v: version(t) }))
    .filter(({ v }) => v && v.v === now.v && v.end === now.end && v.n.length === now.n.length && cmp(v.n, now.n) > 0)
    // A date or a build number among versions is not a version ("2024.1" next to "3.2").
    .filter(({ v }) => now.n[0] > 1900 || v.n[0] < Math.max(100, now.n[0] * 10))
    .sort((a, b) => cmp(b.v.n, a.v.n));
  return (up.find(({ v }) => v.n[0] === now.n[0]) ?? up[0])?.t ?? null;
}

const tokens = new Map();
const TYPES = ["application/vnd.oci.image.index.v1+json", "application/vnd.docker.distribution.manifest.list.v2+json", "application/vnd.oci.image.manifest.v1+json", "application/vnd.docker.distribution.manifest.v2+json"].join(", ");
async function ask(ref, url, method) {
  const key = `${ref.registry}/${ref.path}`;
  const go = () =>
    fetch(url, { method, headers: { accept: method === "HEAD" ? TYPES : "application/json", ...(tokens.get(key)?.until > Date.now() ? { authorization: `Bearer ${tokens.get(key).token}` } : {}) }, signal: AbortSignal.timeout(20_000) });
  let r = await go();
  if (r.status !== 401) return r;
  const h = r.headers.get("www-authenticate") ?? "";
  const part = (k) => new RegExp(`${k}="([^"]*)"`).exec(h)?.[1];
  const realm = part("realm");
  if (!/^bearer/i.test(h) || !realm?.startsWith("https://")) return r;
  const u = new URL(realm);
  if (part("service")) u.searchParams.set("service", part("service"));
  u.searchParams.set("scope", `repository:${ref.path}:pull`);
  const t = await fetch(u, { signal: AbortSignal.timeout(20_000) });
  if (!t.ok) return r;
  const j = await t.json();
  tokens.set(key, { token: j.token ?? j.access_token, until: Date.now() + Math.min(240, j.expires_in ?? 60) * 1000 });
  r = await go();
  return r;
}
/** Asks a registry again after ten minutes only, whoever insists. */
const remote = new Map();
async function fromRegistry(ref) {
  const key = `${ref.registry}/${ref.path}:${ref.tag}`;
  const had = remote.get(key);
  if (had && Date.now() - had.at < 600_000) return had.v;
  const v = await (async () => {
    // HEAD: Docker Hub does not count it as a download.
    const r = await ask(ref, `https://${ref.registry}/v2/${ref.path}/manifests/${ref.tag}`, "HEAD");
    if (r.status === 401 || r.status === 403 || r.status === 404) return { error: "private" };
    if (r.status === 429) return { error: "busy" };
    if (!r.ok) return { error: "unreachable" };
    const digest = r.headers.get("docker-content-digest");
    let newer = null;
    if (version(ref.tag)) {
      const tags = [];
      let next = `https://${ref.registry}/v2/${ref.path}/tags/list?n=1000`;
      for (let i = 0; next && i < 12; i++) {
        const l = await ask(ref, next, "GET");
        if (!l.ok) break;
        tags.push(...((await l.json()).tags ?? []));
        const link = /<([^>]+)>;\s*rel="next"/.exec(l.headers.get("link") ?? "")?.[1];
        const to = link && new URL(link, next);
        next = to && to.host === ref.registry ? to.toString() : null;
      }
      newer = newerTag(ref.tag, tags);
    }
    return { digest, newer };
  })().catch(() => ({ error: "unreachable" }));
  if (remote.size > 500) remote.clear();
  if (v.error !== "unreachable") remote.set(key, { at: Date.now(), v });
  return v;
}
/**
 * "new": the same tag now holds another image; "ok"; "local": built here, no registry knows it;
 * "fixed": pinned by its digest; "unknown": the registry did not say.
 */
async function checkUpdate(b) {
  const c = (await ctx.inspectAll()).find((x) => nameOf(x) === b.name);
  if (!c) throw new ctx.Bad("no such container", 404);
  const img = await image(c.Image);
  const ref = parseRef(c.Config.Image);
  const out = { image: c.Config.Image, imageId: c.Image, state: "unknown", newer: null, error: null };
  if (!ref || !img) return { ...out, error: "untagged" };
  if (img.local) return { ...out, state: "local" };
  if (!ref.tag) return { ...out, state: "fixed" };
  const r = await fromRegistry(ref);
  if (r.error || !r.digest) return { ...out, error: r.error ?? "unreachable" };
  return { ...out, state: img.digests.some((d) => d.endsWith(`@${r.digest}`)) ? "ok" : "new", newer: r.newer };
}


export async function handle(method, p, query, readBody) {
  if (method === "GET" && p === "storage") return storage(query);
  if (method === "POST" && p === "storage-remove") return drop(await readBody());
  if (method === "POST" && p === "update-check") return checkUpdate(await readBody());
  return undefined;
}
