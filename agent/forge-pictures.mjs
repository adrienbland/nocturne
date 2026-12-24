// The pictures a repository keeps that may be its logo: their names and Git's name of their content,
// then one content at a time. Read from Git itself, so no link is ever followed out of the folder.
import { stat } from "node:fs/promises";
import { join } from "node:path";

let ctx;
let ownRepo;
let repoNames;
export function init(c, shared) {
  ctx = c;
  ({ ownRepo, repoNames } = shared);
}

const LIKELY = /(logo|icon|favicon|ic_launcher|appicon|apple-touch|android-chrome|pwa|mark|brand|symbol|emblem|\d+x\d+)[^/]*\.(svg|png|webp|ico)$|appicon\.appiconset\/[^/]+\.png$/i;
const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

async function list(repo) {
  const root = ownRepo(repo);
  const r = await ctx.git(repo, ["ls-files", "-s", "-z", "--", "*.svg", "*.png", "*.webp", "*.ico"]);
  const found = r.stdout
    .split("\0")
    .map((l) => /^100\d{3} ([0-9a-f]{40,64}) 0\t(.+)$/s.exec(l))
    .filter((m) => m && (LIKELY.test(m[2]) || plain(m[2].split("/").pop().replace(/\.\w+$/, "")) === plain(repo)))
    .slice(0, 200);
  return Promise.all(found.map(async ([, hash, path]) => ({ path, hash, size: (await stat(join(root, path)).catch(() => null))?.size ?? null })));
}

async function one(repo, hash) {
  if (typeof hash !== "string" || !/^[0-9a-f]{40,64}$/.test(hash) || !(await list(repo)).some((p) => p.hash === hash)) throw new ctx.Bad("Image introuvable.", 404);
  const size = Number((await ctx.git(repo, ["cat-file", "-s", hash])).stdout.trim());
  if (!(size > 0 && size <= 1_500_000)) throw new ctx.Bad("Cette image est trop lourde.", 413);
  // Bytes, not text.
  const r = await ctx.git(repo, ["cat-file", "blob", hash], { encoding: "base64" });
  if (!r.ok) throw new ctx.Bad("Image introuvable.", 404);
  return { data: r.stdout };
}

export async function handle(method, p, q) {
  if (method !== "GET") return undefined;
  if (p === "pictures") return Promise.all(repoNames().map(async (repo) => ({ repo, pictures: await list(repo) })));
  if (p === "picture") return one(q.repo, q.hash);
  return undefined;
}
