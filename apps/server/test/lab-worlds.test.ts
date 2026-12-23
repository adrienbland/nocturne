import assert from "node:assert/strict";
import { test } from "node:test";
import { influence } from "../../web/src/components/lab/influence.js";
import { challengeSetup } from "../../web/src/components/lab/sim/challenge.js";
import { readStory, storyOf, WORLDS, type Engine, type EngineOptions, type WorldId } from "../../web/src/components/lab/sim/core.js";
import { createEngine, PARAMS, readBrain } from "../../web/src/components/lab/sim/index.js";
import { DEEDS } from "../../web/src/components/lab/sim/village.js";

/** The village, hide and seek, football, and what a hand or another brain does to every world. */

const finite = (v: unknown, path: string): void => {
  if (typeof v === "number") assert.ok(Number.isFinite(v), `${path} is ${v}`);
  else if (ArrayBuffer.isView(v)) (v as Float32Array).forEach((x, i) => Number.isFinite(x) || assert.fail(`${path}[${i}] is ${x}`));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) finite(x, `${path}.${k}`);
};
const run = (e: Engine, ticks: number) => {
  for (let i = 0; i < ticks; i++) e.tick();
  finite(e.frame(), e.world);
  return e;
};
function until(e: Engine, gen: number, max: number) {
  for (let i = 0; i < max && (e.series.x.at(-1) ?? 0) < gen; i++) e.tick();
  assert.ok((e.series.x.at(-1) ?? 0) >= gen, `${e.world}: ${e.series.x.at(-1)} after ${max} ticks`);
  finite(e.frame(), e.world);
  return e;
}
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const ends = (a: number[], n: number) => [mean(a.slice(0, n)), mean(a.slice(-n))] as const;

test("village: hunger and faints go down as the days pass", () => {
  const e = until(createEngine("village", { seed: 1 }), 120, 200_000);
  const [a, b] = ends(e.series.y.wellbeing!, 8);
  const [f, g] = ends(e.series.y.faints!, 8);
  assert.ok(b > a + 5, `well-being ${a} then ${b}`);
  assert.ok(g < f, `faints ${f} then ${g}`);
});

test("hide and seek: against opponents that never change, the seekers learn to find", () => {
  const e = until(createEngine("cachecache", { seed: 1 }), 14, 60_000);
  const s = ends(e.series.y.seekers!, 3);
  const h = ends(e.series.y.hiders!, 3);
  assert.ok(Math.max(s[1] - s[0], h[1] - h[0]) > 5, `seekers ${s}, hiders ${h}`);
});

test("football: a team that could not touch the ball scores and stops conceding", () => {
  const e = until(createEngine("football", { seed: 1 }), 45, 150_000);
  const diff = e.series.y.goals!.map((g, i) => g - e.series.y.taken![i]!);
  const [a, b] = ends(diff, 5);
  assert.ok(b > a + 0.3, `goal difference ${a} then ${b}`);
});

test("one seed always tells the same story in the new worlds", () => {
  for (const world of ["cachecache", "village", "football"] as const) {
    const [a, b] = [createEngine(world, { seed: 7 }), createEngine(world, { seed: 7 })];
    for (let i = 0; i < 1200; i++) (a.tick(), b.tick());
    assert.deepEqual(a.frame(), b.frame(), world);
  }
});

test("a hand in the middle of the learning: obstacles come and go, nothing breaks, the drawing is saved", () => {
  const hands: Partial<Record<WorldId, [Record<string, unknown>[], (scene: never) => number]>> = {
    circuit: [[], (s: { cones: unknown[] }) => s.cones.length],
    marcheurs: [
      [
        { type: "bump", x: 4, y: 0, value: "bump" },
        { type: "bump", x: 6, y: 0, value: "hole" },
        { type: "bump", x: 1, y: 0, value: "hole" }, // under their feet at the start: refused
      ],
      (s: { bumps: unknown[] }) => s.bumps.length,
    ],
    chasse: [[{ type: "block", x: 60, y: 60 }], (s: { rocks: unknown[] }) => s.rocks.length],
    football: [
      [
        { type: "block", x: 300, y: 200 },
        { type: "block", x: 5, y: 200 }, // in the goal: refused
      ],
      (s: { posts: unknown[] }) => s.posts.length,
    ],
    cachecache: [[], (s: { cells: string }) => [...s.cells].filter((c) => c === "1").length],
    village: [[{ type: "paint", x: 620, y: 700, value: 3 }], (s: { cells: string }) => [...s.cells].filter((c) => c === "3").length],
  };
  const wanted: Partial<Record<WorldId, number>> = { circuit: 1, marcheurs: 2, chasse: 1, football: 1, cachecache: 1, village: 1 };
  for (const [world, [inputs, count]] of Object.entries(hands) as [WorldId, [Record<string, unknown>[], (scene: unknown) => number]][]) {
    const e = run(createEngine(world, { seed: 3 }), 100);
    if (world === "circuit") {
      const t = e.scene() as { x: number[]; y: number[] };
      const k = t.x.length >> 1;
      inputs.push({ type: "block", x: t.x[k], y: t.y[k] });
    }
    if (world === "cachecache") {
      const { cells, door } = e.scene() as { cells: string; door: [number, number] };
      const free = [...cells].findIndex((c, i) => c === "0" && Math.abs((i % 32) * 32 - door[0]) > 200);
      inputs.push({ type: "paint", x: (free % 32) * 32 + 16, y: Math.floor(free / 32) * 32 + 16, value: 1 });
    }
    const before = count(e.scene());
    for (const m of inputs) e.input(m as { type: string });
    assert.equal(count(e.scene()) - before, wanted[world], world);
    run(e, 600);
    // Saved with the brain, and found again.
    const back = createEngine(world, { seed: 9, brain: readBrain(JSON.parse(JSON.stringify(e.save())), world)! });
    assert.equal(count(back.scene()), count(e.scene()), `${world}: the drawing travels`);
    // The same touch again takes it away.
    if (world !== "cachecache" && world !== "village") {
      e.input(inputs[0] as { type: string });
      assert.equal(count(e.scene()) - before, wanted[world]! - 1, `${world}: removed`);
    }
    run(e, 300);
  }
});

test("a crowd of random touches never breaks a world", () => {
  for (const world of WORLDS) {
    const e = createEngine(world, { seed: 5 });
    let r = 12345;
    const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
    for (let k = 0; k < 120; k++) {
      const type = ["block", "bump", "paint", "pick", "sow", "forget"][Math.floor(rnd() * 6)]!;
      e.input({ type, x: rnd() * 1300 - 50, y: rnd() * 800 - 50, value: Math.floor(rnd() * 4) });
      for (let i = 0; i < 8; i++) e.tick();
    }
    finite(e.frame(), world);
  }
});

test("a brain from another world, cut or poisoned is refused; the world starts from zero", () => {
  for (const world of WORLDS) {
    const good = run(createEngine(world, { seed: 2 }), 60).save();
    assert.ok(createEngine(world, { seed: 1, brain: good }).accepted, `${world}: its own brain`);
    if (world === "ecosysteme") continue;
    for (const data of [{}, [], [{ w: [1, 2, 3] }], { q: [[1], [2]] }, { two: false, policy: [1], critic: [1] }]) {
      const e = createEngine(world, { seed: 1, brain: { ...good, data } });
      assert.equal(e.accepted, false, `${world}: ${JSON.stringify(data)}`);
      run(e, 60);
    }
  }
});

test("two brains face to face: the rival really plays, and the rounds are counted", () => {
  const brains = [1, 2].map((seed) => run(createEngine("football", { seed }), 50).save());
  const alone = createEngine("football", { seed: 4, brain: brains[0], replay: true });
  const duel = createEngine("football", { seed: 4, brain: brains[0], rival: brains[1], replay: true });
  for (const e of [alone, duel]) run(e, 300);
  assert.notDeepEqual(alone.frame(), duel.frame());
  for (const world of ["football", "cachecache", "chasse", "circuit", "marcheurs"] as const) {
    const b = run(createEngine(world, { seed: 1 }), 30).save();
    const e = createEngine(world, { seed: 4, brain: b, rival: b, replay: true });
    for (let i = 0; i < 12_000 && !e.frame().hud.rounds; i += 1) for (let k = 0; k < 100; k++) e.tick();
    const { rounds, sum, against } = e.frame().hud;
    assert.ok(rounds! > 0 && Number.isFinite(sum!) && Number.isFinite(against!), world);
    assert.equal(e.frame().hud.generation, b.generation, `${world}: a brain that replays does not learn`);
  }
});

test("the family tree: every child has a parent in the generation before", () => {
  const e = until(createEngine("marcheurs", { seed: 1, params: { population: 12 } }), 6, 20_000);
  const tree = e.tree!;
  assert.equal(tree.length, 6);
  tree.forEach((row, g) => {
    assert.equal(row.length, 36);
    for (let i = 0; i < 12; i++) {
      const from = row[i * 3]!;
      assert.ok(from >= -1 && from < 12, `generation ${g + 1}, parent ${from}`);
      if (g && from >= 0 && row[i * 3 + 1]! < 12) assert.equal(tree[g - 1]![from * 3 + 1], row[i * 3 + 1], "same family as its parent");
    }
    if (g) assert.ok(Array.from({ length: 12 }, (_, i) => row[i * 3]!).some((f) => f >= 0));
  });
  // The best of the past come back as ghosts, after the living.
  assert.ok((e.frame() as unknown as { ghosts: number[] }).ghosts.length > 0);
});

test("the challenge: one seed gives one place, only made of rules the page then hides", () => {
  for (const world of WORLDS) {
    const a = challengeSetup(world, 3_141_592_653);
    assert.deepEqual(a, challengeSetup(world, 3_141_592_653));
    for (const [id, v] of Object.entries(a.params)) {
      const p = PARAMS[world].find((x) => x.id === id)!;
      assert.ok(p.rule && v >= p.min && v <= p.max, `${world}.${id} = ${v}`);
    }
    run(createEngine(world, { seed: 3_141_592_653, ...a } as EngineOptions), 120);
  }
});

test("curves travel with a brain, light and checked", () => {
  const x = Array.from({ length: 1000 }, (_, i) => i + 1);
  const s = storyOf({ x, y: { best: x.map((v) => v / 3) } })!;
  assert.ok(s.x.length <= 92 && s.x[0] === 1 && s.x.at(-1) === 1000 && s.y.best!.length === s.x.length);
  assert.deepEqual(readStory(JSON.parse(JSON.stringify(s))), s);
  assert.equal(readStory({ x: ["a"], y: {} }), undefined);
  assert.deepEqual(readStory({ x: [1, 2], y: { best: [1], ok: [1, 2] } })!.y, { ok: [1, 2] });
});

test("why: the sense a network listens to is the one that weighs", () => {
  // Two inputs, one output that only listens to the second.
  const v = influence({ sizes: [2, 1], acts: Float32Array.from([0.9, 0.5, 0.7]), weights: Float32Array.from([0, 0, 2]), inputs: ["a", "b"], outputs: ["turn"] });
  assert.ok(v[0] === 0 && v[1]! > 0.5, String(v));
  assert.equal(DEEDS.length, 6);
});
