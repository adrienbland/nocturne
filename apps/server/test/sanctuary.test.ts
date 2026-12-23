import assert from "node:assert/strict";
import { test } from "node:test";
import { feastOf, skyOf } from "../../web/src/components/realm/sanctuary/season.js";
import { citadelOf, plantOf, type Answers } from "../../web/src/components/realm/sanctuary/state.js";
import { findPath, floorUnder, newWalker, NO_HANDS, send, stepWalker } from "../../web/src/components/realm/sanctuary/walk.js";
import { FLOORS, floorsOf, ROOMS, THINGS, WAYS, whereIs } from "../../web/src/components/realm/sanctuary/world.js";

/** The citadel without a page: one can walk everywhere, and it only shows what is true. */

const map = { floors: FLOORS, ways: WAYS };

test("every room is reached on foot from every other", () => {
  for (const a of ROOMS)
    for (const b of ROOMS) {
      const w = newWalker({ floor: a.floor, x: a.stand }, FLOORS.find((f) => f.id === a.floor)!.y);
      assert.ok(send(w, map, { floor: b.floor, x: b.stand }), `${a.id} to ${b.id}`);
      let t = 0;
      while (w.plan && t < 90) (stepWalker(w, map, null, 1 / 60), (t += 1 / 60));
      assert.equal(w.floor, b.floor, `${a.id} to ${b.id}`);
      assert.ok(Math.abs(w.x - b.stand) < 2, `${a.id} to ${b.id}: ${w.x}`);
    }
});

test("a slow machine gets there too", () => {
  const w = newWalker({ floor: "deep", x: 200 }, 330);
  send(w, map, { floor: "top", x: 300 }, true);
  for (let i = 0; i < 2000 && w.plan; i++) stepWalker(w, map, null, 0.05);
  assert.equal(w.floor, "top");
});

test("a jump goes up, comes down on the floor it left, and lands with its weight", () => {
  const w = newWalker({ floor: "ground", x: 700 }, 0);
  stepWalker(w, map, { ...NO_HANDS, jump: true }, 1 / 60);
  let top = 0;
  let told = null;
  for (let i = 0; i < 120 && told !== "land"; i++) ((told = stepWalker(w, map, { ...NO_HANDS, jump: true }, 1 / 60)), (top = Math.min(top, w.y)));
  assert.equal(told, "land");
  assert.equal(w.floor, "ground");
  assert.ok(top < -45 && top > -80, String(top));
  assert.ok(w.hit > 0.3);
});

test("a click means the floor below it", () => {
  assert.equal(floorUnder(map, 700, -60).floor, "ground");
  assert.equal(floorUnder(map, 700, -400).floor, "first");
  assert.equal(floorUnder(map, 1100, -500).floor, "gallery");
  assert.equal(floorUnder(map, 300, 200).floor, "deep");
});

test("the cell is closed until the book is pulled", () => {
  const shut = floorUnder({ floors: floorsOf(false), ways: WAYS }, 1290, -480);
  const open = floorUnder({ floors: floorsOf(true), ways: WAYS }, 1290, -480);
  assert.ok(shut.floor !== "gallery" || shut.x < 1210);
  assert.equal(open.x, 1290);
});

test("things stand in the room they belong to", () => {
  const y = Object.fromEntries(FLOORS.map((f) => [f.id, f.y]));
  for (const t of THINGS) assert.equal(whereIs(t.x, y[t.floor]!), t.room, t.id);
  assert.ok(findPath(map, { floor: "ground", x: 0 }, { floor: "top", x: 300 }));
});

const none = Object.fromEntries(
  ["profile", "contracts", "focus", "library", "mastery", "due", "exams", "forge", "previews", "ci", "server", "containers", "budget", "envelopes", "categories", "habits", "lab", "records", "learn", "bosses", "pot"].map((k) => [k, {}]),
) as unknown as Answers;

test("nothing is invented: no answer is a mute room, no agent a sealed one", () => {
  const c = citadelOf({ ...none, relics: [] });
  assert.equal(c.library.state, "mute");
  assert.equal(citadelOf({ ...none, relics: [], server: { absent: true }, containers: { absent: true } }).tower.state, "sealed");
  assert.equal(citadelOf({ ...none, relics: [], budget: { data: null } }).treasury.state, "sealed");
  assert.equal(citadelOf({ ...none, relics: [], habits: { data: [] } }).garden.state, "bare");
  assert.equal(citadelOf({ ...none, relics: [], pot: { data: { honeypot: null } } }).dungeon.state, "sealed");
});

test("a plant grows with its streak and withers when forgotten", () => {
  const now = new Date(2031, 4, 20, 10).getTime();
  const habit = (completedDates: string[], streak: number) => plantOf({ id: "h", name: "Lire", stat: "arcana", completedDates, streak }, now);
  assert.equal(habit(["2031-05-19", "2031-05-20"], 12).dry, 0);
  assert.equal(habit(["2031-05-20"], 1).today, true);
  const left = habit(["2031-05-16"], 0).dry;
  assert.ok(left > 0.3 && left < 0.7);
  assert.equal(habit([], 0).dry, 1);
});

test("the sky follows the date", () => {
  assert.equal(feastOf(new Date(2031, 11, 24)), "yule");
  assert.equal(feastOf(new Date(2032, 0, 6)), "yule");
  assert.equal(feastOf(new Date(2032, 0, 7)), "none");
  assert.equal(feastOf(new Date(2031, 9, 31)), "hallows");
  const night = skyOf(new Date(2031, 11, 24, 23, 30));
  assert.equal(night.day, 0);
  assert.equal(night.weather, "flakes");
  assert.ok(night.asleep);
  assert.equal(skyOf(new Date(2031, 5, 21, 13)).day, 1);
});
