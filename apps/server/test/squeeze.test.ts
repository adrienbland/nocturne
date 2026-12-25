import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { brotliCompressSync, brotliDecompressSync, gunzipSync } from "node:zlib";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";

async function setup() {
  const web = mkdtempSync(join(tmpdir(), "nct-web-"));
  mkdirSync(join(web, "assets"));
  const js = `console.log("${"night ".repeat(500)}")`;
  writeFileSync(join(web, "index.html"), "<!doctype html><title>Nocturne</title>");
  writeFileSync(join(web, "assets/index-abc.js"), js);
  writeFileSync(join(web, "assets/index-abc.js.br"), brotliCompressSync(js));
  const app = await buildApp(loadConfig({ NODE_ENV: "test", AUTH_DISABLED: "true", WEB_DIST: web }), openDatabase(":memory:"), { logger: false });
  return { app, js };
}

test("long answers travel squeezed and say the same thing", async () => {
  const { app } = await setup();
  const plain = await app.inject({ url: "/api/realm" });
  assert.equal(plain.headers["content-encoding"], undefined);
  assert.ok(plain.body.length > 1400);
  const br = await app.inject({ url: "/api/realm", headers: { "accept-encoding": "gzip, deflate, br" } });
  assert.equal(br.headers["content-encoding"], "br");
  assert.match(String(br.headers.vary), /accept-encoding/);
  assert.equal(brotliDecompressSync(br.rawPayload).toString(), plain.body);
  assert.equal(Number(br.headers["content-length"]), br.rawPayload.length);
  const gz = await app.inject({ url: "/api/realm", headers: { "accept-encoding": "gzip" } });
  assert.equal(gunzipSync(gz.rawPayload).toString(), plain.body);
  // A short one is left alone.
  assert.equal((await app.inject({ url: "/api/health", headers: { "accept-encoding": "br" } })).headers["content-encoding"], undefined);
});

test("built files are kept for good, the page itself is asked again", async () => {
  const { app, js } = await setup();
  const file = await app.inject({ url: "/assets/index-abc.js", headers: { "accept-encoding": "br" } });
  assert.equal(file.headers["content-encoding"], "br");
  assert.match(String(file.headers["content-type"]), /javascript/);
  assert.match(String(file.headers["cache-control"]), /immutable/);
  assert.equal(brotliDecompressSync(file.rawPayload).toString(), js);
  assert.equal((await app.inject({ url: "/assets/index-abc.js" })).body, js);
  const deep = await app.inject({ url: "/grimoire" });
  assert.equal(deep.statusCode, 200);
  assert.equal(deep.headers["cache-control"], "no-cache");
});
