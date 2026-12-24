import assert from "node:assert/strict";
import { test } from "node:test";
import { afford, breadth, daysIn, grow, pace, relief, bars, months } from "../../web/src/components/budget/vault/sums.js";

test("an envelope against the calendar", () => {
  assert.equal(daysIn("2028-02"), 29);
  assert.equal(pace(1000, "2026-11", "2026-12-01"), null);
  // On the 24th of a month of 31 days, 8 days are left, today included.
  assert.deepEqual(pace(3407, "2026-12", "2026-12-24"), { mark: 1 - 24 / 31, days: 8, perDay: 425 });
  assert.equal(pace(-500, "2026-12", "2026-12-24")!.perDay, 0);
  assert.equal(pace(999, "2026-12", "2026-12-31")!.days, 1);
});

test("a purchase against the days left", () => {
  assert.deepEqual(afford(58_169, 4, 10_000), { left: 48_169, before: 14_542, after: 12_042, gone: 10_000 / 14_542, ok: true });
  const no = afford(5000, 10, 6000);
  assert.equal(no.ok, false);
  assert.equal(no.after, 0);
  assert.equal(afford(-200, 0, 100).gone, null);
});

test("savings growing: deposits, yearly interest, ceiling", () => {
  assert.deepEqual(grow(100_000, 0, 0, 2), [{ cents: 100_000, put: 0, interest: 0 }, { cents: 100_000, put: 0, interest: 0 }, { cents: 100_000, put: 0, interest: 0 }]);
  const year = grow(100_000, 0, 1.7, 12);
  assert.equal(year[12]!.cents, 101_700);
  assert.equal(year[12]!.interest, 1700);
  // The second year earns on the interest of the first.
  assert.equal(grow(100_000, 0, 1.7, 24)[24]!.cents, 101_700 + 1728);
  const full = grow(95_000, 10_000, 0, 3, 100_000);
  assert.deepEqual(full.map((p) => p.cents), [95_000, 100_000, 100_000, 100_000]);
  assert.equal(full[3]!.put, 5000);
  // The interest may go over the ceiling.
  assert.ok(grow(100_000, 10_000, 3, 12, 100_000)[12]!.cents > 100_000);
});

test("what some subscriptions weigh, and widths kept readable", () => {
  const items = [{ id: "a", yearCents: -12_000 }, { id: "b", yearCents: -7284 }, { id: "c", yearCents: 100 }];
  assert.equal(relief(items, new Set(["a", "c"])), 12_000);
  assert.equal(relief(items, new Set()), 0);
  assert.equal(breadth(0, 100, 10, 20), 10);
  assert.equal(breadth(25, 100, 10, 20), 15);
  assert.equal(breadth(900, 100, 10, 20), 20);
});

test("savings in bars: round worth, never more than 24, the ceiling counted", () => {
  assert.deepEqual(bars(342_000, 2_295_000), { worth: 100_000, full: 3.42, total: 23 });
  assert.deepEqual(bars(121_500, 160_000), { worth: 10_000, full: 12.15, total: 16 });
  assert.equal(bars(0, null).total, 1);
  assert.equal(bars(90_000_000, null).total <= 24, true);
  assert.equal(months(1_073_500, 105_000), 10.2);
  assert.equal(months(500, 0), 0);
});
