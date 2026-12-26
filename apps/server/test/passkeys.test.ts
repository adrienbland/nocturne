import assert from "node:assert/strict";
import { createHash, createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { fromBase32, totp } from "../src/services/totp.js";

const HOST = "nocturne.example";
const ORIGIN = `https://${HOST}`;
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest();
const b64 = (b: Buffer) => b.toString("base64url");

/** A device with one key, as a browser would hand over its answers. */
function device() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const id = randomBytes(16);
  const jwk = publicKey.export({ format: "jwk" });
  const xy = (s: string) => Buffer.concat([Buffer.from([0x58, 0x20]), Buffer.from(s, "base64url")]);
  const cose = Buffer.concat([Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]), xy(jwk.x!), Buffer.from([0x22]), xy(jwk.y!)]);
  const client = (type: string, challenge: string, origin: string) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  const head = (rp: string, flags: number) => Buffer.concat([sha(rp), Buffer.from([flags, 0, 0, 0, 0])]);
  const wrap = (response: object) => ({ id: b64(id), rawId: b64(id), type: "public-key", clientExtensionResults: {}, response });
  return {
    make(challenge: string, origin = ORIGIN) {
      const auth = Buffer.concat([head(new URL(origin).hostname, 0x45), Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]);
      const text = (s: string) => Buffer.concat([Buffer.from([0x60 + s.length]), Buffer.from(s)]);
      const obj = Buffer.concat([Buffer.from([0xa3]), text("fmt"), text("none"), text("attStmt"), Buffer.from([0xa0]), text("authData"), Buffer.from([0x58, auth.length]), auth]);
      return wrap({ clientDataJSON: b64(client("webauthn.create", challenge, origin)), attestationObject: b64(obj) });
    },
    /** `flags`: 0x05 = present and recognised, 0x01 = only touched. */
    sign(challenge: string, { origin = ORIGIN, flags = 0x05 } = {}) {
      const auth = head(new URL(origin).hostname, flags);
      const data = client("webauthn.get", challenge, origin);
      return wrap({ clientDataJSON: b64(data), authenticatorData: b64(auth), signature: b64(createSign("sha256").update(Buffer.concat([auth, sha(data)])).sign(privateKey)) });
    },
  };
}

test("passkeys: added from the admin mode only, then they open everything; each challenge once, this address only", async () => {
  const config = loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw"), WEB_DIST: "/nonexistent", DATA_DIR: mkdtempSync(join(tmpdir(), "nct-")) });
  const app = await buildApp(config, openDatabase(":memory:"), { logger: false });
  let ip = 1;
  const post = (url: string, body?: object, headers: Record<string, string> = {}, host = HOST) =>
    app.inject({ method: "POST", url, body, headers: { host, origin: `https://${host}`, ...headers }, remoteAddress: `203.0.113.${ip}` });
  const login = async (body: object) => ({ authorization: `Bearer ${(await post("/api/auth/login", body)).json().token as string}` });

  const first = await login({ password: "pw" });
  assert.equal((await post("/api/auth/passkey/options")).json().options, null, "no key yet: the password as usual");
  assert.equal((await post("/api/auth/passkeys/options", undefined, first)).statusCode, 403, "a password alone does not add one");
  assert.equal((await post("/api/auth/passkeys/options")).statusCode, 401);

  const secret = fromBase32((await post("/api/auth/2fa/setup", undefined, first)).json().secret);
  await post("/api/auth/2fa/enable", { code: totp(secret, Math.floor(Date.now() / 30_000)) }, first);
  const me = await login({ password: "pw", code: totp(secret, Math.floor(Date.now() / 30_000) + 1) });

  assert.equal((await post("/api/auth/passkeys/options", undefined, me, "203.0.113.7")).statusCode, 400, "not on a bare address");
  assert.equal((await post("/api/auth/passkeys/options", undefined, { ...me, origin: "https://evil.example" })).statusCode, 400);
  const phone = device();
  const ask = async () => (await post("/api/auth/passkeys/options", undefined, me)).json().challenge as string;
  assert.equal((await post("/api/auth/passkeys", { response: phone.make("invented") }, me)).statusCode, 400);
  const challenge = await ask();
  const added = await post("/api/auth/passkeys", { response: phone.make(challenge), name: "iPhone" }, me);
  assert.equal(added.statusCode, 201);
  assert.equal(added.json().keys[0].name, "iPhone");
  assert.equal(JSON.stringify(added.json()).includes("public"), false);
  assert.equal((await post("/api/auth/passkeys", { response: device().make(challenge) }, me)).statusCode, 400, "each challenge once");

  const start = async (host = HOST) => (await post("/api/auth/passkey/options", undefined, {}, host)).json().options as { challenge: string; allowCredentials?: unknown[] } | null;
  assert.equal(await start("other.example"), null, "no key on another address");
  const options = (await start())!;
  assert.equal(options.allowCredentials?.length ?? 0, 0, "a stranger learns no key");
  const enter = (response: object) => post("/api/auth/passkey/login", { response });
  assert.equal((await enter(phone.sign(options.challenge))).statusCode, 200);
  assert.equal((await enter(phone.sign(options.challenge))).statusCode, 400, "never twice");
  assert.equal((await enter(phone.sign((await start())!.challenge, { flags: 0x01 }))).statusCode, 400, "the owner was not recognised");
  assert.equal((await enter(phone.sign((await start())!.challenge, { origin: "https://evil.example" }))).statusCode, 400);
  assert.equal((await enter(device().sign((await start())!.challenge))).statusCode, 400, "an unknown key");
  assert.equal((await enter(phone.sign(await ask()))).statusCode, 400, "a challenge to add is not one to enter");
  assert.equal((await enter(phone.sign((await start())!.challenge))).statusCode, 429, "five misses: locked, even for the right key");

  ip = 2;
  const inside = await enter(phone.sign((await start())!.challenge));
  const mine = { authorization: `Bearer ${inside.json().token}` };
  const until = async () => (await app.inject({ url: "/api/auth/admin", headers: mine })).json().until as string | null;
  assert.ok(await until(), "it stands for the code too");
  await app.inject({ method: "DELETE", url: "/api/auth/admin", headers: mine });
  const id = added.json().keys[0].id as string;
  assert.equal((await app.inject({ method: "DELETE", url: `/api/auth/passkeys/${id}`, headers: mine })).statusCode, 403);
  assert.equal((await post("/api/auth/passkey/admin", { response: phone.sign((await start())!.challenge) })).statusCode, 401, "the admin mode is that of a session");
  assert.equal((await post("/api/auth/passkey/admin", { response: phone.sign((await start())!.challenge) }, mine)).statusCode, 200);
  assert.ok(await until());
  assert.equal((await app.inject({ method: "DELETE", url: `/api/auth/passkeys/${id}`, headers: mine })).statusCode, 200);
  assert.equal(await start(), null);
  assert.equal((await enter(phone.sign(options.challenge))).statusCode, 400, "removed: it opens nothing");
});
