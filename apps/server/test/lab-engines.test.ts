import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { createEngine, readBrain } from "../../web/src/components/lab/sim/index.js";
import { BODIES } from "../../web/src/components/lab/sim/body.js";
import type { Engine, EngineOptions, WorldId } from "../../web/src/components/lab/sim/core.js";

/** The engines of the simulations, without a page: they learn, and nothing flies away. */

const finite = (v: unknown, path = "frame"): void => {
  if (typeof v === "number") assert.ok(Number.isFinite(v), `${path} is ${v}`);
  else if (ArrayBuffer.isView(v)) (v as Float32Array).forEach((x, i) => Number.isFinite(x) || assert.fail(`${path}[${i}] is ${x}`));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) finite(x, `${path}.${k}`);
};
const generation = (e: Engine) => e.frame().hud.year ?? e.frame().hud.generation!;
/** Runs until a generation, checking the picture on the way. */
function until(e: Engine, gen: number, maxTicks: number) {
  for (let i = 1; i <= maxTicks; i++) {
    e.tick();
    if (i % 150) continue;
    finite(e.frame());
    if (generation(e) >= gen) return e;
  }
  return assert.fail(`${e.world}: generation ${generation(e)} after ${maxTicks} ticks, wanted ${gen}`);
}
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const ends = (a: number[], n: number) => [mean(a.slice(0, n)), mean(a.slice(-n))] as const;

test("circuit: from a few metres to whole laps in 40 generations", () => {
  for (const seed of [1, 2]) {
    const e = until(createEngine("circuit", { seed }), 40, 80_000);
    const best = e.series.y.best!;
    assert.ok(Math.max(...best.slice(0, 2)) < 0.6, `first cars crash early: ${best[0]}`);
    assert.ok(best.at(-1)! > 1.5, `seed ${seed}: ${best.at(-1)} laps`);
  }
});

test("walkers: a body that stumbles learns to go far", () => {
  const e = until(createEngine("marcheurs", { seed: 1, scene: { body: BODIES.quadrupede } }), 25, 25_000);
  const best = e.series.y.best!;
  assert.ok(best.at(-1)! > best[0]! * 2 && best.at(-1)! > 9, `${best[0]} m, then ${best.at(-1)} m`);
  assert.ok(best.at(-1)! < 100, "nobody is thrown away by the physics");
});

test("walkers: strong muscles, bumps and other bodies keep the physics finite", () => {
  for (const [name, body] of Object.entries(BODIES)) {
    const e = createEngine("marcheurs", { seed: 3, scene: { body }, params: { population: 12, strength: 99, relief: 99, mutation: 99 } });
    for (let i = 1; i <= 1500; i++) {
      e.tick();
      if (i % 100 === 0) finite(e.frame(), name);
    }
  }
});

test("maze: the average gain climbs and the path found is close to the shortest", () => {
  for (const seed of [1, 2]) {
    const e = until(createEngine("labyrinthe", { seed }), 250, 400_000);
    const [a, b] = ends(e.series.y.average!, 20);
    assert.ok(b > a + 0.3, `seed ${seed}: ${a} then ${b}`);
    const { path, shortest } = e.frame().hud;
    assert.ok(path! > 0 && path! <= shortest! * 1.25, `path ${path}, shortest ${shortest}`);
  }
});

test("hunt: against opponents that never change, at least one side gets clearly better", () => {
  const e = until(createEngine("chasse", { seed: 1 }), 22, 120_000);
  const h = ends(e.series.y.hunters!, 3);
  const p = ends(e.series.y.prey!, 3);
  assert.ok(Math.max(h[1] - h[0], p[1] - p[0]) > 12, `hunters ${h}, prey ${p}`);
});

test("pole: from one second to the whole ten seconds", () => {
  const e = until(createEngine("equilibre", { seed: 1 }), 32, 200_000);
  const [a, b] = ends(e.series.y.score!, 2);
  assert.ok(a < 2.5 && b > 7, `${a} s then ${b} s`);
});

test("ecosystem: life goes on for five years and the genes move", () => {
  const e = until(createEngine("ecosysteme", { seed: 1 }), 5, 60_000);
  const { grazers, hunters } = e.series.y;
  assert.ok(Math.max(...grazers!) < 2000 && mean(grazers!) > 10, "grazers live, without a flood");
  assert.ok(mean(hunters!) > 2, "hunters live");
  const moved = Object.entries(e.series.y).filter(([k, v]) => k.startsWith("g_") && Math.abs(v.at(-1)! - v[0]!) > 0.05);
  assert.ok(moved.length >= 1, "selection changes at least one gene");
});

test("one seed always tells the same story", () => {
  const cases: [WorldId, EngineOptions][] = [
    ["circuit", { seed: 7 }],
    ["marcheurs", { seed: 7, params: { population: 12 } }],
    ["labyrinthe", { seed: 7 }],
    ["chasse", { seed: 7 }],
    ["equilibre", { seed: 7 }],
    ["ecosysteme", { seed: 7 }],
  ];
  for (const [w, o] of cases) {
    const [a, b] = [createEngine(w, o), createEngine(w, o)];
    for (let i = 0; i < 900; i++) (a.tick(), b.tick());
    assert.deepEqual(a.frame(), b.frame(), w);
  }
});

test("shipped brains load, play well and survive a round trip", () => {
  const dir = new URL("../../web/src/components/lab/brains/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  assert.ok(files.length >= 6);
  for (const f of files) {
    const raw = JSON.parse(readFileSync(new URL(f, dir), "utf8")) as { world: WorldId };
    const brain = readBrain(raw, raw.world);
    assert.ok(brain, f);
    const e = createEngine(raw.world, { seed: 1, params: brain.params, brain, replay: true });
    for (let i = 0; i < 1200; i++) e.tick();
    finite(e.frame(), f);
    const again = e.save();
    assert.ok(readBrain(JSON.parse(JSON.stringify(again)), raw.world), `${f}: saved again`);
    assert.ok(JSON.stringify(again).length < 200_000, `${f}: fits in the server's limit`);
  }
  assert.equal(readBrain({ v: 1, world: "circuit", data: null }, "circuit"), null);
  assert.equal(readBrain({ v: 1, world: "circuit", data: {} }, "chasse"), null);
});

test("a long curve keeps its beginning", () => {
  const e = until(createEngine("labyrinthe", { seed: 1, params: {} }), 3000, 3_000_000);
  const { x } = e.series;
  assert.ok(x.length <= 2001 && x[0]! < 5 && x.at(-1)! >= 2990, `${x[0]} to ${x.at(-1)}, ${x.length} points`);
});
