import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, get, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mock, test } from "node:test";
import type { LightMessage, LightPicture } from "@nocturne/shared";
import WebSocket from "ws";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { deadlinePicture, focusPicture, gauge, onEvent } from "../src/services/light-scenes.js";
import { cleanMessage, frame, LightHub, PLACES } from "../src/services/lights.js";
import { KEYS } from "../../web/src/components/learn/typing/keyboard.js";

const pic = (c: string, base = "#000000"): LightPicture => ({ keys: { KeyA: c }, base });

test("lights: a message from outside is checked", () => {
  assert.deepEqual(cleanMessage({ keys: { KeyA: "#ff0000", "Key A": "#ff0000", KeyB: "red" }, base: "#000000" }), pic("#ff0000"));
  assert.equal(cleanMessage({ keys: {}, base: "black" }), null);
  assert.deepEqual(cleanMessage({ flash: { color: "#ff0000", ms: 99999, keys: ["KeyA", 3] } }), { flash: { color: "#ff0000", ms: 5000, keys: ["KeyA"] } });
  assert.deepEqual(cleanMessage({ wave: { color: "#00ff00" } }), { wave: { color: "#00ff00", ms: 900 } });
  assert.deepEqual(cleanMessage({ off: true }), { off: true });
  assert.equal(cleanMessage("x"), null);
});

test("lights: the places are those of the keyboard on screen", () => {
  for (const k of KEYS) assert.deepEqual(PLACES[k.code], [k.x + k.w / 2, k.row], k.code);
});

test("lights: effects drawn over a picture", () => {
  const f = { flash: { color: "#ffffff", ms: 100, keys: ["KeyB"] } };
  assert.equal(frame(pic("#ff0000"), f, 0).keys.KeyB, "#ffffff");
  assert.equal(frame(pic("#ff0000"), f, 0).keys.KeyA, "#ff0000");
  assert.equal(frame(pic("#ff0000"), f, 100).keys.KeyB, "#000000");
  const w = { wave: { color: "#ffffff", ms: 1000, from: "KeyF" } };
  assert.equal(frame(pic("#000000"), w, 0).keys.KeyF, "#ffffff");
  assert.equal(frame(pic("#000000"), w, 900).keys.KeyF, "#000000");
});

test("lights: rows fill and empty", () => {
  const p = gauge(["a", "b", "c", "d"], 0.5, "#ff0000");
  assert.deepEqual(Object.values(p.keys), ["#ff0000", "#ff0000", "#0f0000", "#0f0000"]);
  assert.equal(Object.keys(focusPicture(0.2).keys).length, 13);
  assert.notEqual(deadlinePicture(10).keys.F1, deadlinePicture(50).keys.F1);
  assert.equal(onEvent({ type: "build.started", level: "info" })!.do, "running");
  assert.equal(onEvent({ type: "preview.failed", level: "error" })!.do, "over");
  assert.equal(onEvent({ type: "container.stopped", level: "error" })!.scene, "alert");
  assert.equal(onEvent({ type: "note.captured", level: "info" }), null);
});

test("lights: who wins, what expires, sixteen messages a second, the quiet hours", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: new Date("2026-01-15T15:00:00").getTime() });
  const db = openDatabase(":memory:");
  const hub = new LightHub(db, null);
  const got: LightMessage[] = [];
  const end = hub.connect("k", (m) => got.push(m), () => undefined);
  hub.show("typing", "a", pic("#ff0000"));
  assert.deepEqual(got, [pic("#ff0000")]);
  hub.show("focus", "s", pic("#00ff00"));
  assert.equal(got.length, 1, "focus is off until chosen");
  hub.save({ scenes: { focus: true } as never });
  hub.show("focus", "s", pic("#00ff00"));
  assert.equal(got.length, 1, "typing goes first");
  hub.show("typing", "a", null);
  assert.deepEqual(got.at(-1), pic("#00ff00"));
  t.mock.timers.tick(5 * 60_000 + 1);
  assert.deepEqual(got.at(-1), { off: true }, "nobody spoke for five minutes");

  got.length = 0;
  for (let i = 0; i < 300; i++) {
    hub.show("typing", "a", pic(`#0000${(i % 256).toString(16).padStart(2, "0")}`));
    t.mock.timers.tick(10);
  }
  assert.ok(got.length <= 3 * 16 + 5 && got.length > 40, `${got.length} in 3 s`);
  t.mock.timers.tick(100);
  assert.deepEqual(got.at(-1), pic("#00002b"), "the last picture always arrives");

  // An error on a dark keyboard: its own night, the flash, then the usual lights.
  hub.show("typing", "a", null);
  t.mock.timers.tick(1000);
  got.length = 0;
  hub.play("typing", { flash: { color: "#ff0000", ms: 200 } });
  assert.deepEqual(got.map((m) => Object.keys(m)[0]), ["keys", "flash"]);
  t.mock.timers.tick(400);
  assert.deepEqual(got.at(-1), { off: true });

  hub.save({ brightness: 0.5, quiet: { on: true, from: "14:00", to: "16:00" } });
  got.length = 0;
  hub.show("focus", "s", pic("#00ff00"));
  assert.equal(got.length, 0, "quiet hours");
  hub.show("typing", "a", pic("#ff0000"));
  assert.deepEqual(got, [pic("#800000")], "typing goes on, at half strength");
  hub.save({ outputs: { "pc:k": false } });
  assert.deepEqual(got.at(-1), { off: true }, "this keyboard is not chosen any more");
  end();
  assert.equal(hub.watched(), false);
});

/** Reads the events of a relay's line. */
function relay(port: number, token: string) {
  const got: { at: number; m: LightMessage }[] = [];
  let res: IncomingMessage | null = null;
  const open = new Promise<number>((done) =>
    get({ port, path: "/api/v1/lights", headers: { authorization: `Bearer ${token}` } }, (r) => {
      res = r;
      r.setEncoding("utf8");
      let rest = "";
      r.on("data", (d: string) => {
        const lines = (rest + d).split("\n\n");
        rest = lines.pop()!;
        for (const l of lines) if (l.startsWith("data: ")) got.push({ at: performance.now(), m: JSON.parse(l.slice(6)) });
      });
      r.on("error", () => undefined);
      done(r.statusCode!);
    }),
  );
  return { got, open, ended: () => new Promise<void>((d) => res!.on("close", d)), stop: () => res?.destroy() };
}
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(ok());
};

test("lights: from the typing page to the PC and to the laptop, through the real server", async () => {
  mock.timers.reset();
  const laptop: { path: string; body: LightPicture }[] = [];
  const agent = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      if (req.method === "POST") laptop.push({ path: req.url!, body: JSON.parse(b) });
      res.setHeader("content-type", "application/json");
      res.end(req.url === "/keyboard" ? JSON.stringify({ available: true, perKey: true, zones: 0, kind: "keys", chosen: true }) : req.url === "/docker/jobs" ? "[]" : "{}");
    });
  }).listen(0);
  const db = openDatabase(":memory:");
  const app = await buildApp(
    loadConfig({ NODE_ENV: "test", AUTH_DISABLED: "true", WEB_DIST: "/nonexistent", DATA_DIR: mkdtempSync(join(tmpdir(), "nct-l-")), AGENT_URL: `http://127.0.0.1:${(agent.address() as AddressInfo).port}`, AGENT_TOKEN: "agent-token-for-tests-0123456789" }),
    db,
    { logger: false },
  );
  await app.listen({ port: 0, host: "127.0.0.1" });
  const port = (app.server.address() as AddressInfo).port;
  const call = async (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: object) => (await app.inject({ method, url, body })).json();

  assert.equal((await call("GET", "/api/lights")).outputs[0].enabled, true, "alone, the laptop is lit");
  const other = await call("POST", "/api/server/keys", { name: "Sonde", scopes: ["read"] });
  assert.equal(await relay(port, other.token).open, 403);
  const key = await call("POST", "/api/server/keys", { name: "PC", scopes: ["lights"] });
  const pc = relay(port, key.token);
  assert.equal(await pc.open, 200);
  let st = await call("GET", "/api/lights");
  assert.deepEqual(st.outputs.map((o: { name: string; connected: boolean; enabled: boolean }) => [o.name, o.connected, o.enabled]), [["PC", true, true], ["", true, false]], "with a PC, the laptop waits to be chosen");
  await call("PUT", "/api/lights", { outputs: { laptop: true }, scenes: { realm: true } });

  const ws = new WebSocket(`ws://127.0.0.1:${port}/api/lights/live`);
  await new Promise((r) => ws.on("open", r));
  ws.send("nothing good");
  // How long a key takes to be lit, from the page to the relay.
  const times: number[] = [];
  for (let i = 0; i < 20; i++) {
    const n = pc.got.length;
    const from = performance.now();
    ws.send(JSON.stringify(pic(`#0000${(i + 16).toString(16)}`)));
    await until(() => pc.got.length > n);
    times.push(pc.got.at(-1)!.at - from);
    await new Promise((r) => setTimeout(r, 40));
  }
  times.sort((a, b) => a - b);
  assert.ok(times[10]! < 25, `median ${times[10]!.toFixed(1)} ms`);
  assert.deepEqual(laptop.at(-1), { path: "/keyboard/lights", body: pic("#000023") });

  ws.send(JSON.stringify({ flash: { color: "#ff0000", ms: 120, keys: ["KeyA"] } }));
  await until(() => pc.got.some((g) => "flash" in g.m));
  await until(() => laptop.some((x) => x.body.keys?.KeyA === "#ff0000" || x.body.keys?.KeyA?.startsWith("#f")));
  ws.close();
  await until(() => "off" in pc.got.at(-1)!.m);
  await until(() => laptop.at(-1)!.path === "/keyboard/restore");

  await app.inject({ method: "POST", url: "/api/lights/moment", body: { kind: "level" } });
  await until(() => pc.got.some((g) => "wave" in g.m));
  assert.equal((await app.inject({ method: "POST", url: "/api/lights/test", body: { output: "pc:nobody" } })).statusCode, 409);
  assert.equal((await call("POST", "/api/lights/test", { output: `pc:${key.id}` })).ms, 5000);

  const gone = pc.ended();
  await call("DELETE", `/api/server/keys/${key.id}`);
  await gone;
  st = await call("GET", "/api/lights");
  assert.equal(st.outputs.length, 1);
  const again = relay(port, (await call("POST", "/api/server/keys", { name: "PC", scopes: ["lights"] })).token);
  await again.open;
  await app.close();
  agent.close();
});
