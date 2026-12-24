import assert from "node:assert/strict";
import { test } from "node:test";
import { build, calendar, sessions } from "../../web/src/components/lab/plan.js";
import { SYSTEMS, type Engine, type EngineOptions, type SystemId, type WorldId } from "../../web/src/components/lab/sim/core.js";
import { createEngine } from "../../web/src/components/lab/sim/index.js";
import { SYSTEM } from "../../web/src/components/lab/sim/systems/defs.js";
import type { PlanFrame } from "../../web/src/components/lab/sim/systems/planning.js";
import { erlang } from "../../web/src/components/lab/sim/systems/server.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";

/** The systems of the simulations, the runs that are kept, and the planning made from real dates. */

const finite = (v: unknown, path: string): void => {
  if (typeof v === "number") assert.ok(Number.isFinite(v), `${path} is ${v}`);
  else if (ArrayBuffer.isView(v)) (v as Float32Array).forEach((x, i) => Number.isFinite(x) || assert.fail(`${path}[${i}] is ${x}`));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) finite(x, `${path}.${k}`);
};
/** The place of somebody who is not there is not a number: figures and curves are what is checked. */
const play = (id: SystemId, seconds: number, o: Partial<EngineOptions> = {}) => {
  const e = createEngine(id, { seed: 3, ...o });
  for (let i = 0; i < seconds / e.dt; i++) e.tick();
  finite(e.frame().hud, id);
  finite(e.series.y, `${id}.curves`);
  return e;
};
const hud = (e: Engine) => e.frame().hud;

test("systems: same seed, same story; every figure, curve and measure of the page exists", () => {
  for (const id of SYSTEMS) {
    const a = play(id, 20);
    const b = play(id, 20);
    assert.deepEqual(hud(a), hud(b), id);
    assert.deepEqual(a.series.y, b.series.y, id);
    const def = SYSTEM[id];
    for (const [k] of [...def.hud, ...def.measures]) assert.ok(k in hud(a), `${id}: ${k}`);
    for (const c of def.charts) for (const [k] of c.lines) assert.ok(a.series.y[k]?.length, `${id}: curve ${k}`);
    for (const x of def.trials) if (x) assert.ok(def.params.some((p) => p.id === x.param) && def.measures.some(([m]) => m === x.measure), `${id}: ${x.param}`);
  }
});

test("systems: every setting at both ends, and every tool", () => {
  for (const id of SYSTEMS)
    for (const p of SYSTEM[id].params)
      for (const v of [p.min, p.max]) {
        const e = play(id, 6, { params: { [p.id]: v } });
        for (const x of [...SYSTEM[id].tools, ...SYSTEM[id].actions]) for (const [px, py] of [[480, 300], [0, 0], [-50, 9999]] as const) e.input({ type: x.type, x: px, y: py, value: x.value });
        if (!p.reset) e.set(p.id, p.value);
        for (let i = 0; i < 60; i++) e.tick();
        finite(hud(e), `${id}.${p.id}=${v}`);
      }
});

test("systems: they do what their panel says", () => {
  const ever = (vaccinated: number) => hud(play("epidemie", 200, { params: { vaccinated } })).ever!;
  assert.ok(ever(0) > 60 && ever(0.7) < 15, "vaccination breaks the chain");
  const wait = (policy: number) => hud(play("serveur", 300, { params: { policy } })).wait!;
  assert.ok(wait(0) > wait(3) * 1.5, "the shortest line beats chance");
  const lift = (policy: number) => hud(play("ascenseur", 600, { params: { policy, crowd: 40 } })).wait!;
  assert.ok(lift(0) > lift(2) * 1.4, "the sweep beats the order of the calls");
  assert.ok(hud(play("neurones", 25)).exam! > 90, "two crescents are learned");
  const out = play("evacuation", 120);
  assert.ok(hud(out).t95! > 10 && out.series.y.inside!.includes(0), "everybody gets out, and the drill starts again");
  assert.ok(hud(play("fourmis", 120, { params: { ground: 0 } })).food! > 100, "food comes home");
});

test("Erlang: known values", () => {
  // One desk: the wait is a / (1 - a) times the service.
  assert.ok(Math.abs(erlang(0.5, 1, 1) - 1) < 1e-9);
  assert.ok(Math.abs(erlang(1, 1, 2) - 1 / 3) < 1e-9);
  assert.equal(erlang(3, 1, 2), Infinity);
});

test("planning: free hours, sessions and calendar", () => {
  const at = (d: number, h: number) => new Date(2027, 2, 22 + d, h); // a Monday; summer time starts on the Sunday
  const picks = [
    { id: "a", name: "Réseaux; oral", due: at(4, 8).toISOString(), hours: 4, weight: 3 },
    { id: "b", name: "Rapport", due: at(8, 18).toISOString(), hours: 3, weight: 2 },
  ];
  const scene = build(picks, [{ startsAt: at(1, 17).toISOString(), endsAt: at(1, 20).toISOString() }], { week: [18, 21], end: [10, 17] }, at(0, 19));
  assert.deepEqual(scene.slots.slice(0, 3), [20, 24 + 20, 48 + 18], "neither the past nor the hours of a class");
  assert.ok(!scene.slots.includes(5 * 24 + 12), "time to eat at the weekend");
  assert.equal(scene.jobs[1]!.due, 8 * 24 + 18, "summer time does not move a date");
  const e = play("planning", 12, { scene });
  const { best } = e.frame() as PlanFrame;
  assert.equal(best.filter((j) => j === 0).length, 4);
  assert.equal(best.filter((j) => j === 1).length, 3);
  assert.equal(hud(e).late, 0);
  assert.ok(hud(e).best! >= hud(e).simple!, "at least as good as the nearest date first");
  const list = sessions(scene, best);
  assert.equal(list.reduce((s, x) => s + (x.end.getTime() - x.start.getTime()) / 3600_000, 0), 7);
  assert.ok(list.every((s) => s.start.getHours() >= 10 && !s.late && s.end.getTime() <= Date.parse(picks[s.job]!.due)));
  const ics = calendar(list);
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, list.length);
  assert.ok(ics.includes("SUMMARY:Réseaux\\; oral"));
});

test("a generation cut in pieces gives the same story as one played alone", () => {
  for (const world of ["circuit", "marcheurs", "chasse", "football", "cachecache"] as WorldId[]) {
    const o = { seed: 5, params: { population: 20 } };
    const alone = createEngine(world, o);
    for (let i = 0; i < 60_000 && (alone.series.x.at(-1) ?? 0) < 2; i++) alone.tick();
    const lead = createEngine(world, o);
    const hand = createEngine(world, o);
    if (!lead.share) continue;
    for (let i = 0; i < 60_000 && (lead.series.x.at(-1) ?? 0) < 2; i++) {
      let parts = lead.share(3);
      if (!parts) {
        lead.tick();
        continue;
      }
      while (parts) parts = lead.gather!(parts.map((s) => hand.run!(s)));
    }
    const n = Math.min(alone.series.x.length, lead.series.x.length);
    assert.ok(n >= 2, world);
    for (const [k, v] of Object.entries(alone.series.y)) assert.deepEqual(lead.series.y[k]!.slice(0, n), v.slice(0, n), `${world}: ${k}`);
  }
});

test("kept runs: write, read, refuse, delete", async () => {
  const app = await buildApp(loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw-for-tests"), WEB_DIST: "/nonexistent" }), openDatabase(":memory:"), { logger: false });
  const url = "/api/lab/sim-runs";
  assert.equal((await app.inject({ url: `${url}?place=serveur` })).statusCode, 401);
  const { token } = (await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "pw-for-tests" } })).json() as { token: string };
  const headers = { authorization: `Bearer ${token}` };
  const send = (payload: object) => app.inject({ method: "POST", url, headers, payload });
  const run = { place: "serveur", name: "  Cinq guichets ", params: { rate: 8 }, x: [0, 1, 2], y: { p95: [1, 2, 3] } };
  const made = await send(run);
  assert.equal(made.statusCode, 201);
  assert.equal(made.json().name, "Cinq guichets");
  assert.equal((await send({ ...run, y: { p95: [1] } })).statusCode, 400);
  assert.equal((await send({ ...run, place: "../x" })).statusCode, 400);
  assert.deepEqual((await app.inject({ url: `${url}?place=serveur`, headers })).json(), [made.json()]);
  assert.deepEqual((await app.inject({ url: `${url}?place=reseau`, headers })).json(), []);
  assert.equal((await app.inject({ method: "DELETE", url: `${url}/${made.json().id}`, headers })).statusCode, 200);
  assert.equal((await app.inject({ method: "DELETE", url: `${url}/${made.json().id}`, headers })).statusCode, 404);
  await app.close();
});
