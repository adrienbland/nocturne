import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import type { Agent } from "../src/services/agent.js";
import { buildIndex, findIcon, fold, forms, Logos, rankPictures } from "../src/services/logos.js";
import { cleanSvg, readPicture } from "../src/services/svg.js";

const DOT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>';
const PNG = (w: number, h: number) => {
  const b = Buffer.alloc(40);
  b.write("\x89PNG\r\n\x1a\n", "latin1");
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};

test("an SVG only keeps what draws", () => {
  const dirty = `<?xml version="1.0"?><!DOCTYPE svg PUBLIC "x" "y" [ <!ENTITY ns "http://evil"> ]><!-- hi -->
  <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="24px" height="12" onload="alert(1)">
    <script>alert(2)</script><foreignObject><body xmlns="x"><img src="x"/></body></foreignObject>
    <style>.a{fill:url(#g)}</style><style>@import "//evil";</style><style>.b{fill:u\\72l(//evil)}</style>
    <defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/></linearGradient></defs>
    <a href="javascript:alert(3)"><rect width="9"/></a>
    <use xlink:href="#g"/><use href="https://evil/x.svg#a"/><image href="https://evil/p.png"/><image href="data:image/svg+xml;base64,AAAA"/><image href="data:image/png;base64,AAAA"/>
    <path class="a" d="M0 0h9" fill="url(https://evil)" style="fill:url(#g)" onclick="x()"/><set attributeName="href" to="javascript:x"/><text>a &lt; b &amp; c</text>
  </svg>`;
  const out = cleanSvg(dirty);
  assert.doesNotMatch(out, /script|alert|evil|foreignObject|<a |<set|on(load|click)|import|svg\+xml/i);
  assert.match(out, /viewBox="0 0 24 12" xmlns="http:\/\/www\.w3\.org\/2000\/svg"|viewBox="0 0 24 12"/);
  assert.match(out, /width="128" height="64"/);
  assert.match(out, /<style>\.a\{fill:url\(#g\)\}<\/style>/);
  assert.match(out, /<use href="#g"\/>/);
  assert.match(out, /data:image\/png/);
  assert.match(out, /a &lt; b &amp; c/);
  // Written again from what was understood: a second pass changes nothing.
  assert.equal(cleanSvg(out), out);
  for (const bad of ["<svg", "<svg><g></svg>", '<svg viewBox="0 0 1 1"/><svg/>', "<svg><path d=x></svg>", '<html><svg viewBox="0 0 1 1"/></html>', "<svg/>", '<svg viewBox="0 0 1 1"><style><script></style></svg>', '<svg viewBox="0 0 1 1" <x>></svg>'])
    assert.throws(() => cleanSvg(bad), /mal formé|dimensions/, bad);
});

test("a file is what it holds, not what it is called", () => {
  assert.deepEqual([readPicture(PNG(300, 100)).type, readPicture(PNG(300, 100)).ratio], ["png", 3]);
  assert.equal(readPicture(Buffer.from(DOT)).type, "svg");
  assert.equal(readPicture(Buffer.from('<svg viewBox="0 0 300 100"/>')).ratio, 3);
  for (const x of ["<html><script>1</script></html>", "GIF", "%PDF-1.4", ""]) assert.throws(() => readPicture(Buffer.from(x)), /image reconnue/);
});

test("the logo of a repository: on purpose, simple and square rather than hidden, borrowed or tiny", () => {
  const rank = (repo: string, ...paths: string[]) => rankPictures(paths.map((path, i) => ({ path, hash: String(i), size: 2000 })), repo).map((p) => p.path);
  assert.equal(rank("a", "public/favicon.ico", "src-tauri/icons/icon.png", "public/logo.svg", "public/favicon.svg")[0], "public/logo.svg");
  assert.equal(rank("a", "x/res/mipmap-mdpi/ic_launcher.png", "x/res/mipmap-xxxhdpi/ic_launcher.png", "x/res/mipmap-hdpi/ic_launcher_round.png")[0], "x/res/mipmap-xxxhdpi/ic_launcher.png");
  assert.equal(rank("shop", "assets/partners/logo.svg", "public/favicon.ico")[0], "public/favicon.ico");
  assert.equal(rank("gambit", "docs/gambit.svg", "public/favicon.ico")[0], "docs/gambit.svg");
  assert.equal(rank("a", "ios/AppIcon.appiconset/40.png", "ios/AppIcon.appiconset/Icon-1024.png")[0], "ios/AppIcon.appiconset/Icon-1024.png");
  assert.deepEqual(rank("a", "node_modules/x/logo.svg", "test/fixtures/logo.png", "src/arrow.svg"), []);
});

const DI = {
  nextcloud: { base: "svg", aliases: [] },
  mariadb: { base: "svg", aliases: ["MariaDB", "Database"] },
  "adguard-home": { base: "svg", aliases: ["AdGuard Home"] },
  "nginx-proxy-manager": { base: "svg", aliases: [] },
  portainer: { base: "svg", aliases: [], colors: { light: "portainer", dark: "portainer-dark" } },
  github: { base: "svg", aliases: ["git-hosting"], colors: { dark: "github", light: "github-light" } },
  vaultwarden: { base: "svg", aliases: [] },
  redis: { base: "svg", aliases: [] },
  netflix: { base: "png", aliases: [] },
  qbittorrent: { base: "svg", aliases: [] },
  n8n: { base: "svg", aliases: [] },
};
const SI = [
  { title: "React", slug: "react", hex: "61DAFB" },
  { title: "C++", slug: "cplusplus", hex: "00599C" },
  { title: "GitHub", slug: "github", hex: "181717" },
  { title: "Steam", slug: "steam", hex: "000000" },
];
test("a name finds its icon: image before container, never a word that only names a part", () => {
  const index = buildIndex(DI, SI);
  const app = (name: string, hint?: string) => findIcon(index, { kind: "app", name, hint })?.slug ?? null;
  assert.equal(app("nextcloud-db", "mariadb:10.11 nextcloud"), "mariadb");
  assert.equal(app("nextcloud-cron", "registry.local/tools/job:3"), "nextcloud");
  assert.equal(app("adguardhome", "adguard/adguardhome"), "adguard-home");
  assert.equal(app("portainer", "portainer/portainer-ce:latest"), "portainer");
  assert.equal(app("vw", "vaultwarden/server:latest"), "vaultwarden");
  assert.equal(app("qbt", "binhex/arch-qbittorrentvpn:latest"), "qbittorrent");
  assert.equal(app("npm", "jc21/nginx-proxy-manager@sha256:abc"), "nginx-proxy-manager");
  assert.equal(app("Mes automatismes", "https://n8n.example.org/home"), "n8n");
  assert.equal(app("C++"), "cplusplus");
  assert.equal(app("GitHub"), "github");
  for (const [n, h] of [["database", "local/api:1"], ["web-1", "app:latest"], ["6ba370fa", "0123456789ab"]] as const) assert.equal(app(n, h), null, n);
  const brand = (name: string) => findIcon(index, { kind: "brand", name })?.slug ?? null;
  assert.equal(brand("NETFLIX.COM"), "netflix");
  assert.equal(brand("Abonnement Netflix Premium"), "netflix");
  assert.equal(brand("PAYPAL *STEAM"), "steam");
  assert.equal(brand("Boulangerie Netflixou"), null);
  assert.equal(findIcon(index, { kind: "project", name: "nextcloud-tools" }), null, "a project is not the software it is about");
  assert.equal(fold("Électron & C#"), "electronandcsharp");
  assert.deepEqual(forms({ kind: "app", name: "db" }), []);
});

const cdn = (files: Record<string, string>, asked: string[] = []) =>
  (async (url: string) => {
    asked.push(url);
    const f = Object.entries(files).find(([k]) => url.endsWith(k))?.[1];
    return new Response(f ?? "no", { status: f === undefined ? 404 : 200 });
  }) as unknown as typeof fetch;
const LISTS = { "dashboard-icons/metadata.json": JSON.stringify(DI), "data/simple-icons.json": JSON.stringify(SI) };
const agent = (repos: Record<string, Record<string, Buffer>>) =>
  ({
    get: async (path: string, q: Record<string, string>) => {
      if (path === "/forge/pictures") return Object.entries(repos).map(([repo, f]) => ({ repo, pictures: Object.keys(f).map((p) => ({ path: p, hash: Buffer.from(p).toString("hex").padEnd(40, "0").slice(0, 40), size: f[p]!.length })) }));
      const found = Object.entries(repos[q.repo!]!).find(([p]) => Buffer.from(p).toString("hex").padEnd(40, "0").slice(0, 40) === q.hash);
      return { data: found![1].toString("base64") };
    },
  }) as unknown as Agent;

test("the order: chosen, then the repository, then the collections; each file asked once", async () => {
  const db = openDatabase(":memory:");
  const dir = mkdtempSync(join(tmpdir(), "nct-logos-"));
  const asked: string[] = [];
  const files = { ...LISTS, "svg/redis.svg": DOT, "svg/github-light.svg": DOT.replace("0 0h10", "1 1h9"), "svg/github.svg": DOT.replace("0 0h10", "2 2h8"), "icons/react.svg": DOT };
  // A wide name comes first in the ranking: the square one is preferred.
  const a = agent({ lumen: { "public/logo.svg": Buffer.from('<svg viewBox="0 0 400 100"><path d="M0 0"/></svg>'), "public/favicon.svg": Buffer.from(DOT.replace("10z", "9z")) }, bare: {} });
  const logos = new Logos(db, dir, a, cdn(files, asked));
  const one = (kind: "app" | "project" | "brand", name: string, hint?: string) => logos.one({ kind, name, hint });
  const own = await one("project", "lumen");
  assert.equal(own?.from, "repo");
  assert.match(logos.file(own!.id)!.data.toString(), /9z/);
  assert.deepEqual(await one("app", "lumen_server", "lumen:latest lumen"), own, "its container wears it too");
  assert.deepEqual(await one("project", "someone/lumen"), own, "and the same repository on GitHub");
  assert.equal((await one("app", "lumen_cache", "redis:7 lumen"))?.from, "library");
  assert.equal(await one("project", "bare"), null);
  const gh = await one("app", "GitHub");
  assert.match(logos.file(gh!.id)!.data.toString(), /1 1h9/);
  assert.match(logos.file(gh!.light!)!.data.toString(), /2 2h8/);
  assert.match(logos.file((await one("app", "React"))!.id)!.data.toString(), /fill="#61DAFB"/);
  assert.equal(await one("app", "netflix"), null, "announced, but not there");
  const n = asked.length;
  await Promise.all([one("app", "redis"), one("app", "redis", "redis:7"), one("app", "netflix"), one("app", "React")]);
  assert.equal(asked.length, n, "nothing is asked twice, not even what failed");

  const chosen = await logos.choose({ kind: "project", name: "Lumen" }, { data: PNG(64, 64).toString("base64") });
  assert.deepEqual(await one("project", "lumen"), { ...chosen, picked: true });
  assert.equal((await one("app", "lumen-web"))?.id, chosen.id);
  await assert.rejects(logos.choose({ kind: "project", name: "lumen" }, { data: Buffer.from("<script/>").toString("base64") }), /image reconnue/);
  await assert.rejects(logos.choose({ kind: "project", name: "lumen" }, { hash: "f".repeat(40) }), /pas dans ce dépôt/);
  logos.forget({ kind: "project", name: "lumen" });
  assert.deepEqual(await one("project", "lumen"), own);

  const o = await logos.options({ kind: "project", name: "lumen" }, "git");
  assert.deepEqual(o.repo.map((p) => p.path), ["public/logo.svg", "public/favicon.svg"]);
  assert.equal(o.library[0]?.slug, "github");
  assert.equal(logos.file("../secret.key"), null);

  // The network and the agent gone: what was here stays.
  const later = new Logos(db, dir, null, null);
  assert.deepEqual(await later.one({ kind: "project", name: "lumen" }), own);
  assert.equal((await later.one({ kind: "app", name: "redis" }))?.from, "library");
  const all = await later.answer([{ kind: "app", name: "redis" }, { kind: "brand", name: "Inconnu" }]);
  assert.equal(all.found["brand|Inconnu|"], null);
  assert.deepEqual(all.later, []);
});

test("the agent: only pictures, whole, and only those of the list", async () => {
  const mod = await import(new URL("../../../agent/forge-pictures.mjs", import.meta.url).href);
  const dev = realpathSync(mkdtempSync(join(tmpdir(), "nct-pics-")));
  const root = join(dev, "lumen");
  const put = (f: string, b: Buffer | string) => (mkdirSync(dirname(join(root, f)), { recursive: true }), writeFileSync(join(root, f), b));
  const bytes = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));
  put("public/logo.png", bytes);
  put("lumen.svg", DOT);
  put("src/photo.png", bytes);
  put("secret.txt", "secret");
  const g = (...a: string[]) => execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", ...a], { cwd: root }).toString().trim();
  g("init", "-q");
  g("add", "-A");
  class Bad extends Error {}
  const run = (args: string[], o: { encoding?: BufferEncoding } = {}) => new Promise((res) => execFile("git", args, { cwd: root, encoding: o.encoding ?? "utf8" }, (e, stdout, stderr) => res({ ok: !e, stdout, stderr })));
  mod.init({ Bad, git: (_: string, a: string[], o?: object) => run(a, o) }, { ownRepo: () => root, repoNames: () => (existsSync(root) ? ["lumen"] : []) });
  const [r] = await mod.handle("GET", "pictures", {});
  assert.deepEqual(r.pictures.map((p: { path: string }) => p.path).sort(), ["lumen.svg", "public/logo.png"]);
  const logo = r.pictures.find((p: { path: string }) => p.path.endsWith("png"));
  assert.deepEqual(Buffer.from((await mod.handle("GET", "picture", { repo: "lumen", hash: logo.hash })).data, "base64"), bytes);
  await assert.rejects(mod.handle("GET", "picture", { repo: "lumen", hash: g("rev-parse", ":secret.txt") }), /introuvable/);
  await assert.rejects(mod.handle("GET", "picture", { repo: "lumen", hash: "--help" }), /introuvable/);
});
