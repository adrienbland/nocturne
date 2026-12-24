import assert from "node:assert/strict";
import test from "node:test";
import { PLAN_DAYS, planOf } from "../../web/src/components/school/plan";

const units = [
  { id: "a", weight: 3, ready: 0.1 },
  { id: "b", weight: 1, ready: 0.9 },
  { id: "c", weight: 2, ready: null },
  { id: "d", weight: 0, ready: 0 },
];

test("plan: one thing a day, the weakest that weighs most first, the last days for the papers", () => {
  const p = planOf(units, 12);
  assert.equal(p.length, 12);
  assert.deepEqual(p[0], { kind: "unit", id: "a", step: 0 });
  assert.deepEqual(p.slice(-3).map((d) => d.kind), ["papers", "papers", "eve"]);
  assert.ok(!p.some((d) => d.kind === "unit" && d.id === "d"), "what is not in the exam is left out");
  assert.ok(p.some((d) => d.kind === "unit" && d.id === "c"));
});

test("plan: short of days, only what matters; far away, four weeks", () => {
  assert.deepEqual(planOf(units, 1), [{ kind: "eve" }]);
  assert.deepEqual(planOf(units, 3).map((d) => d.kind), ["unit", "papers", "eve"]);
  assert.equal(planOf(units, 200).length, PLAN_DAYS);
  assert.deepEqual(planOf(units, 0), []);
});
