import assert from "node:assert/strict";
import { test } from "node:test";
import { daySky, eclipses, moonNow, phaseAt, phaseTime, shadowAt, stand } from "../../web/src/components/realm/moon/heavens.ts";

const min = 60_000;
const near = (got: number, want: number, off: number, say: string) => assert.ok(Math.abs(got - want) <= off, `${say}: ${new Date(got).toISOString()} for ${new Date(want).toISOString()}`);

test("the phases fall when the almanac says", () => {
  near(phaseTime(0, Date.UTC(2024, 3, 1)), Date.UTC(2024, 3, 8, 18, 21), 6 * min, "new moon of April 2024");
  near(phaseTime(0.5, Date.UTC(2025, 2, 5)), Date.UTC(2025, 2, 14, 6, 55), 6 * min, "full moon of March 2025");
  near(phaseTime(0.25, Date.UTC(2000, 0, 8)), Date.UTC(2000, 0, 14, 13, 34), 8 * min, "first quarter of January 2000");
  near(phaseTime(0.5, Date.UTC(2025, 2, 20), -1), Date.UTC(2025, 2, 14, 6, 55), 6 * min, "the one before");
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 40 * 86_400_000) {
    const next = phaseTime(0.5, t);
    assert.ok(next >= t - 11 * min && next < t + 30.5 * 86_400_000);
    assert.ok(Math.abs(phaseAt(next) - 0.5) < 1e-4);
  }
});

test("the moon of the book: 12 April 1992 (Meeus, 47.a and 48.a)", () => {
  const m = moonNow(Date.UTC(1992, 3, 12) - 58_000);
  assert.ok(Math.abs(m.ra - 134.69) < 0.05, `ra ${m.ra}`);
  assert.ok(Math.abs(m.dec - 13.77) < 0.05, `dec ${m.dec}`);
  assert.ok(Math.abs(m.km - 368_410) < 60, `km ${m.km}`);
  assert.ok(Math.abs(m.lit - 0.6786) < 0.004, `lit ${m.lit}`);
  // Bright limb at 285°: to the right, a little up. Libration −1.23, +4.20. Axis 15.08.
  assert.ok(m.sun[0] > 0.8 && m.sun[1] > 0.1);
  assert.ok(Math.abs(m.look[0] + 1.23) < 0.15 && Math.abs(m.look[1] - 4.2) < 0.15, `look ${m.look}`);
  assert.ok(Math.abs(m.roll - 15.08) < 0.4, `roll ${m.roll}`);
});

test("eclipses: the right nights, whole or not", () => {
  const list = eclipses(Date.UTC(2025, 0, 1), 5);
  assert.deepEqual(
    list.map((e) => [new Date(e.at).toISOString().slice(0, 10), e.kind]),
    [
      ["2025-03-14", "total"],
      ["2025-09-07", "total"],
      ["2026-03-03", "total"],
      ["2026-08-28", "partial"],
      ["2028-01-12", "partial"],
    ],
  );
  near(list[1]!.at, Date.UTC(2025, 8, 7, 18, 12), 6 * min, "deepest");
  const s = shadowAt(list[1]!.at);
  assert.ok(Math.hypot(s.x, s.y) + 1 < s.r, "she is inside");
});

test("rise and set over Greenwich", () => {
  // 21 June 2024: sunrise 03:43, sunset 20:21 UTC in London.
  const from = Date.UTC(2024, 5, 21);
  const d = daySky(from, from + 86_400_000, { lat: 51.5, lon: -0.12 });
  near(d.sunrise!, Date.UTC(2024, 5, 21, 3, 43), 3 * min, "sunrise");
  near(d.sunset!, Date.UTC(2024, 5, 21, 20, 21), 3 * min, "sunset");
  // The full moon rises about when the sun sets.
  assert.ok(Math.abs(d.moonrise! - d.sunset!) < 60 * min);
  assert.ok(d.height > 5 && d.height < 20, "low in June");
  const far = daySky(Date.UTC(2024, 5, 21), Date.UTC(2024, 5, 22), { lat: 78, lon: 15 });
  assert.equal(far.sunset, null);
});

test("the pole star stands still, at the height of the place", () => {
  for (const h of [0, 6, 12, 18]) {
    const s = stand(37.95, 89.26, Date.UTC(2026, 0, 1, h), { lat: 48.85, lon: 2.35 });
    assert.ok(Math.abs(s.alt - 48.85) < 1 && (s.az < 2 || s.az > 358));
  }
});
