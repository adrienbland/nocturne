import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SECRETS } from "../src/services/relics.js";
import { one } from "../../web/src/i18n/one.js";
import { en, fr } from "../../web/src/i18n/modules/sanctuary.js";
import { feastOf, skyOf } from "../../web/src/components/realm/sanctuary/season.js";
import { citadelOf, plantOf, type Answers } from "../../web/src/components/realm/sanctuary/state.js";
import { fillLine, topics } from "../../web/src/components/realm/sanctuary/talk.js";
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

test("walls hold who jumps at them, and nobody falls out of the world", () => {
  for (const open of [false, true]) {
    const house = { floors: floorsOf(open), ways: WAYS };
    for (const f of house.floors)
      for (const side of [-1, 1]) {
        const w = newWalker({ floor: f.id, x: side < 0 ? f.x0 + 20 : f.x1 - 20 }, f.y);
        for (let i = 0; i < 400; i++) stepWalker(w, house, { ...NO_HANDS, left: side < 0, right: side > 0, jump: i % 60 < 30 }, 1 / 60);
        for (let i = 0; i < 200; i++) stepWalker(w, house, { ...NO_HANDS }, 1 / 60);
        // Only the balcony is open, on its left: one lands in the library under it.
        assert.equal(w.floor, f.id === "gallery" && side < 0 ? "first" : f.id, `${f.id} ${side}`);
      }
  }
});

test("a place beside someone at the end of a floor is still on the floor", () => {
  for (const f of FLOORS)
    for (const x of [f.x0 - 46, f.x1 + 46]) {
      const w = newWalker({ floor: f.id, x: (f.x0 + f.x1) / 2 }, f.y);
      assert.ok(send(w, map, { floor: f.id, x }));
      for (let i = 0; i < 3600 && w.plan; i++) stepWalker(w, map, null, 1 / 60);
      assert.equal(w.plan, null, `${f.id} ${x}: it walks against the wall for ever`);
    }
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
  const habit = (completedDates: string[], streak: number, createdOn = "2030-01-01") => plantOf({ id: "h", name: "Lire", stat: "arcana", completedDates, streak, createdOn }, now);
  assert.equal(habit(["2031-05-19", "2031-05-20"], 12).dry, 0);
  assert.equal(habit(["2031-05-20"], 1).today, true);
  const left = habit(["2031-05-16"], 0).dry;
  assert.ok(left > 0.3 && left < 0.7);
  assert.equal(habit([], 0).dry, 1);
  assert.equal(habit([], 0, "2031-05-20").dry, 0, "just sown is not dead");
});

test("an exam stays until it is over, and one without an hour lasts its day", () => {
  const now = new Date(2031, 4, 20, 10).getTime();
  const at = (startsAt: string, durationMin: number | null = null) => citadelOf({ ...none, relics: [], exams: { data: [{ id: "e", title: "Analyse", startsAt, durationMin }] } } as unknown as Answers, now).library.exam?.days;
  const iso = (h: number) => new Date(2031, 4, 20, h).toISOString();
  assert.equal(at("2031-05-20"), 0);
  assert.equal(at("2031-05-21"), 1);
  assert.equal(at("2031-05-19"), undefined);
  assert.equal(at(iso(9), 120), 0);
  assert.equal(at(iso(7), 120), undefined);
});

test("the keeper names the last one that fell", () => {
  const s = busy();
  Object.assign(s.crypt, { slain: [{ title: "Hier" }, { title: "Avant-hier" }] }); // the server gives the newest first
  assert.equal(topics("keeper", s, skyOf(new Date(2031, 3, 2, 21))).find((t) => t.key === "keeper.slain")!.name, "Hier");
});

test("one is not many, and a word keeps its gender", () => {
  const say = (key: string, n: number, lang: "fr" | "en" = "fr") => ((lang === "fr" ? fr : en) as Record<string, string>)[`sanctuary.say.${key}`]!.split("\n").map((l) => fillLine(l, { n, name: "X" }, lang)).join(" ");
  assert.match(say("watchman.alert", 1), /^Une alerte\. .* Une fois\. .* Une chose, même\.$/);
  assert.match(say("alchemist.brains", 1), /Un cerveau en bocal\. Il rêve\..*Il a une voix\./);
  assert.match(say("alchemist.brains", 3), /Trois cerveaux en bocal\. Ils rêvent\..*Ils ont trois voix\. Je n'en écoute qu'une\./);
  assert.match(say("alchemist.brains", 1, "en"), /One brain in a jar\. It dreams\./);
  assert.match(say("watchman.fine", 1), /1 lanterne, bien calme\..*Je la connais/);
  assert.equal(one(" visiteurs sont allés jusqu'au bout", "fr"), " visiteur est allé jusqu'au bout");
  assert.equal(one(" break-ins today, ", "en"), " break-in today, ");
  assert.equal(one(" held-out questions.", "en"), " held-out question.");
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

const SOULS = ["steward", "librarian", "smith", "watchman", "treasurer", "gardener", "alchemist", "scribe", "keeper", "jailer", "stargazer"] as const;
const busy = () => {
  const c = structuredClone(citadelOf({ ...none, relics: ["first", "second"], habits: { data: [] } }));
  Object.assign(c.hall, { state: "open", open: 1, done: 3 });
  Object.assign(c.library, { state: "open", exam: { title: "Analyse", days: 3 }, due: 1, inbox: 2 });
  Object.assign(c.forge, { state: "open", commits: 1, broken: "atlas", blades: [{ name: "atlas", dirty: 0, ahead: 0 }, { name: "corvus", dirty: 4, ahead: 2 }] });
  Object.assign(c.tower, { state: "open", temp: 80, alerts: 1, down: ["proxy"], lamps: [] });
  Object.assign(c.treasury, { state: "open", chests: [{ name: "Courses", part: 0, over: true }, { name: "Sorties", part: 0.1, over: false }], days: 5, purse: 9_137, perDay: 1_827 });
  Object.assign(c.scriptorium, { state: "open", languages: [{ name: "Allemand", due: 1, done: false }], runs: 2, wpm: 74 });
  Object.assign(c.crypt, { state: "open", foe: { title: "Le rapport", left: 1, enraged: true }, slain: [{ title: "Vieux projet" }] });
  Object.assign(c.dungeon, { state: "open", inside: 1, today: 20 });
  return c;
};

test("what they say is whole in both languages, and never an amount", () => {
  const s = busy();
  const sky = skyOf(new Date(2031, 11, 24, 21));
  for (const id of SOULS)
    for (const t of topics(id, s, sky))
      for (const [lang, words] of [["fr", fr], ["en", en]] as const) {
        const raw = (words as Record<string, string>)[`sanctuary.say.${t.key}`];
        assert.ok(raw, `${lang} ${t.key}`);
        for (const line of raw.split("\n")) {
          const said = fillLine(line, t, lang);
          assert.ok(!/[{}|]|undefined|NaN/.test(said), said);
          assert.ok(!/9[ ,.]?137|1[ ,.]?827|€/.test(said), said);
        }
      }
});

test("the smith names the repository that has changes, not the first one", () => {
  const said = topics("smith", busy(), skyOf(new Date(2031, 3, 2, 21)));
  assert.equal(said.find((t) => t.key === "smith.dirty")!.name, "corvus");
});

test("the server knows each secret the page tells, and no other", () => {
  const page = readFileSync(new URL("../../web/src/components/realm/sanctuary/Stage.tsx", import.meta.url), "utf8");
  const told = [...new Set([...page.matchAll(/secret\("(\w+)"\)/g)].map((m) => `sanctuary.${m[1]}`))].sort();
  assert.equal(told.length, 7);
  assert.deepEqual(told, SECRETS.filter((x) => x.startsWith("sanctuary.")).sort());
});
