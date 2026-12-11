import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { awardXp, computeStreak, getRpgProfile, levelFromTotal, revokeXp } from "../src/services/rpg.service.js";
import { hashPassword, verifyPassword } from "../src/lib/password.js";

test("password hash is Compose-safe (no dollar sign) and the old format still verifies", () => {
  const h = hashPassword("correct horse battery");
  assert.equal(h.includes("$"), false);
  assert.equal(verifyPassword("correct horse battery", h), true);
  assert.equal(verifyPassword("nope", h), false);
  assert.equal(verifyPassword("correct horse battery", h.replaceAll(":", "$")), true);
});

test("levelFromTotal", () => {
  assert.deepEqual(levelFromTotal(0), { level: 1, essence: 0 });
  assert.deepEqual(levelFromTotal(149), { level: 1, essence: 149 });
  assert.deepEqual(levelFromTotal(150), { level: 2, essence: 0 });
  assert.deepEqual(levelFromTotal(150 + 300 + 10), { level: 3, essence: 10 });
});

test("same ref pays once, revoke is exact", () => {
  const db = openDatabase(":memory:");
  const a = awardXp(db, { stat: "forge", deltaXp: 160, source: "t", label: "x", ref: "r1" });
  assert.equal(a?.leveledUp, true);
  assert.equal(awardXp(db, { stat: "forge", deltaXp: 160, source: "t", label: "x", ref: "r1" }), null);
  assert.equal(getRpgProfile(db).stats.forge, 160);

  revokeXp(db, "r1");
  const p = getRpgProfile(db);
  assert.equal(p.stats.forge, 0);
  assert.equal(p.level, 1);
  assert.equal(revokeXp(db, "r1"), null);
});

test("streak counts consecutive local days", () => {
  const db = openDatabase(":memory:");
  const ins = db.prepare("INSERT INTO rpg_events (id, stat, delta_xp, source, label, ref, local_date) VALUES (?, 'forge', 10, 't', 't', ?, ?)");
  const now = new Date("2026-12-11T12:00:00");
  ins.run("1", "a", "2026-12-10");
  ins.run("2", "b", "2026-12-09");
  ins.run("3", "c", "2026-12-07");
  assert.equal(computeStreak(db, now), 2); // today empty → streak still alive from yesterday
  ins.run("4", "d", "2026-12-11");
  assert.equal(computeStreak(db, now), 3);
});
