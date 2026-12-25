// After the build: each text file gets a .br and a .gz beside it, sent as they are by the server.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const dist = new URL("../dist/", import.meta.url).pathname;
let before = 0;
let after = 0;
for (const f of readdirSync(dist, { recursive: true })) {
  if (!/\.(js|css|html|svg|json|webmanifest)$/.test(f)) continue;
  const raw = readFileSync(join(dist, f));
  if (raw.length < 1024) continue;
  const br = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
  writeFileSync(join(dist, `${f}.br`), br);
  writeFileSync(join(dist, `${f}.gz`), gzipSync(raw, { level: 9 }));
  before += raw.length;
  after += br.length;
}
console.log(`squeezed ${Math.round(before / 1024)} kB into ${Math.round(after / 1024)} kB`);
