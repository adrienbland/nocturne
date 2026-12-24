import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import yazl from "yazl";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { localDate, localDateMinus } from "../src/lib/time.js";
import { channelFor } from "../src/services/discord-layout.js";
import { EventBus, type HubEvent } from "../src/services/events.js";
import { Catalogue } from "../src/services/reading-catalogue.js";
import { sniff } from "../src/services/reading-files.js";
import { rhythm } from "../src/services/reading-rhythm.js";
import { Reading } from "../src/services/reading.js";
import { type Read, Taste, weightOf } from "../src/services/reading-taste.js";

/** Answers of the catalogue in their real shape, reduced, with invented series. Nothing goes out. */
const dir = mkdtempSync(join(tmpdir(), "nocturne-reading-"));
after(() => rmSync(dir, { recursive: true, force: true }));

const S = (id: number, title: string, o: object = {}) => ({
  series_id: id,
  title,
  url: `https://www.mangaupdates.com/series/x${id}`,
  description: "A quiet story.\n\n**Official Translations:**\n[English](https://www.webtoons.com/en/fantasy/x/list?title_no=1)",
  image: { url: { original: `https://cdn.mangaupdates.com/image/i${id}.png` } },
  type: "Manhwa",
  year: "2020",
  bayesian_rating: 7.8,
  rating_votes: 300,
  genres: [{ genre: "Action" }, { genre: "Fantasy" }],
  associated: [] as { title: string }[],
  categories: [{ category: "Regression", votes: 20 }],
  latest_chapter: 100,
  status: "100 Chapters (Ongoing)",
  completed: false,
  recommendations: [] as object[],
  publishers: [{ publisher_name: "WEBTOON", type: "English" }],
  ...o,
});
const SERIES = [
  S(1, "The Lamp Keeper", { associated: [{ title: "Keeper of the Lamp" }], recommendations: [{ series_id: 4, series_name: "Ash Regent", weight: 10 }] }),
  S(2, "Slow Tea House", { genres: [{ genre: "Romance" }, { genre: "Slice of Life" }], categories: [{ category: "Cooking", votes: 12 }], completed: true, latest_chapter: 60, status: "60 Chapters (Complete)" }),
  S(3, "Tower of Salt", { latest_chapter: 40 }),
  S(4, "Ash Regent"),
  S(5, "Office Hearts", { genres: [{ genre: "Romance" }, { genre: "Drama" }], categories: [{ category: "Office", votes: 9 }] }),
  S(6, "Red Room", { genres: [{ genre: "Adult" }, { genre: "Romance" }] }),
];
const rel = (id: number, chapter: string, day: string, group = "Somebody") => ({ record: { chapter, volume: null, release_date: day, groups: [{ name: group }] }, metadata: { series: { series_id: id } } });

function setup(days: object[] = []) {
  const db = openDatabase(":memory:");
  const bus = new EventBus(db);
  const said: HubEvent[] = [];
  bus.subscribe((e) => e.type.startsWith("reading.") && said.push(e));
  const asked: { path: string; body: string; agent: string }[] = [];
  const net = { days, away: 0 };
  const get = (async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace("https://api.mangaupdates.com/v1", "");
    const body = String(init.body ?? "");
    asked.push({ path, body, agent: (init.headers as Record<string, string>)["user-agent"]! });
    if (net.away) return new Response("", { status: 429, headers: { "retry-after": String(net.away) } });
    if (path === "/series/search") {
      const q = JSON.parse(body) as { search?: string };
      const words = (q.search ?? "").toLowerCase().split(" ").filter((w) => w.length > 2);
      const hits = SERIES.filter((s) => !words.length || words.some((w) => `${s.title} ${s.associated.map((a) => a.title)}`.toLowerCase().includes(w)));
      return Response.json({ total_hits: hits.length, results: hits.map((record) => ({ record, hit_title: record.associated.find((a) => a.title.toLowerCase() === (q.search ?? "").toLowerCase())?.title ?? record.title })) });
    }
    if (path.startsWith("/series/")) return Response.json(SERIES.find((s) => s.series_id === Number(path.slice(8))));
    if (path === "/releases/search") {
      const id = Number((JSON.parse(body) as { search: string }).search);
      return Response.json({ results: [rel(id, String(SERIES.find((s) => s.series_id === id)!.latest_chapter), "2026-01-01")] });
    }
    if (path.startsWith("/releases/days")) return Response.json({ results: path.includes("page=1&") ? net.days : [] });
    return new Response("", { status: 404 });
  }) as unknown as typeof fetch;
  const catalogue = new Catalogue(db, dir, get, 0);
  return { db, said, asked, net, catalogue, reading: new Reading(db, bus, catalogue) };
}
const idle = async (c: Catalogue) => {
  for (let i = 0; i < 200 && (c.waiting() || i < 5); i++) await new Promise((r) => setTimeout(r, 2));
};
/** The series are known before they are followed, as when they come from a search. */
async function shelf(...ids: number[]) {
  const s = setup();
  await s.reading.search({});
  const mine = ids.map((id) => s.reading.add({ catalogId: id, chapter: 10 }));
  await idle(s.catalogue);
  return { ...s, mine };
}

test("the pace: a weekly series is expected on its day, a sleeping one is not", () => {
  const weekly = Array.from({ length: 10 }, (_, i) => ({ to: 50 + i, day: new Date(Date.UTC(2026, 2, 4 + i * 7, 12)).toISOString().slice(0, 10) }));
  const r = rhythm(weekly, "2026-05-08")!;
  assert.deepEqual([r.every, r.weekday, r.next, r.sure, r.asleep], [7, 3, "2026-05-13", 1, false]);
  // Overdue: it can come today.
  assert.equal(rhythm(weekly, "2026-05-15")!.next, "2026-05-15");
  assert.deepEqual([rhythm(weekly, "2026-09-01")!.asleep, rhythm(weekly, "2026-09-01")!.next], [true, null]);
  // Two versions of the same chapter are one arrival, and a season's rest does not slow the pace.
  const rest = [...weekly, ...weekly.map((x) => ({ to: x.to, day: "2026-06-01" })), { to: 60, day: "2026-07-01" }, { to: 61, day: "2026-07-08" }];
  assert.equal(rhythm(rest, "2026-07-09")!.every, 7);
  assert.equal(rhythm(weekly.slice(0, 3), "2026-03-20"), null);
});

test("moving forward: the log, what remains, and one reward a day, given back by undo", async () => {
  const { reading, db, mine } = await shelf(1);
  const id = mine[0]!.id;
  assert.equal(mine[0]!.status, "reading");
  assert.equal(reading.one(id).behind, 90);
  const a = reading.go(id, 11);
  assert.equal(a.rpg?.deltaXp, 10);
  const b = reading.go(id, 14);
  assert.equal(b.rpg, null, "the second step of the day pays nothing");
  assert.equal(reading.state().week.at(-1)!.n, 4);
  assert.throws(() => reading.undo(a.undo!), /dernier pas/);
  assert.equal(reading.undo(b.undo!).series.chapter, 11);
  assert.equal(reading.undo(a.undo!).rpg?.deltaXp, -10);
  assert.equal(reading.one(id).chapter, 10);
  assert.equal(reading.one(id).lastReadAt, null);
  assert.equal((db.prepare("SELECT vitality_xp n FROM rpg_profile").get() as { n: number } | undefined)?.n ?? 0, 0);
  // A leap is a correction, going back too: nothing counts as read.
  const c = reading.go(id, 80);
  assert.deepEqual([c.rpg, reading.history(id)[0]!.read], [null, false]);
  reading.go(id, 30);
  assert.equal(reading.stats().chapters, 0);
  // Said to be read, it is.
  reading.go(id, 60, true);
  assert.equal(reading.stats().chapters, 30);
});

test("a chosen habit is ticked by the first chapter, and unticked with the last undo only", async () => {
  const { reading, db, mine } = await shelf(1, 3);
  db.prepare("INSERT INTO habits (id, name, stat) VALUES ('h', 'Lire', 'forge')").run();
  reading.saveSettings({ habit: "h" });
  const n = () => (db.prepare("SELECT COUNT(*) n FROM habit_logs WHERE habit_id = 'h'").get() as { n: number }).n;
  const a = reading.go(mine[0]!.id, 11);
  assert.deepEqual([n(), a.rpg?.stat], [1, "forge"]);
  const b = reading.go(mine[1]!.id, 11);
  reading.undo(a.undo!);
  assert.equal(n(), 1, "another reading keeps it");
  reading.undo(b.undo!);
  assert.equal(n(), 0);
});

test("the last chapter of a finished story closes it", async () => {
  const { reading, said, mine } = await shelf(2);
  assert.equal(mine[0]!.completed, false, "not known before the record is read");
  assert.equal(reading.one(mine[0]!.id).completed, true);
  const s = reading.go(mine[0]!.id, 60);
  assert.deepEqual([s.finished, s.series.status, s.series.finishedOn], [true, "done", localDate()]);
  assert.equal(said.at(-1)!.type, "reading.finished");
  assert.equal(reading.undo(s.undo!).series.status, "reading");
});

test("new chapters: grouped, only of what is read, muted ones left out, and told once", async () => {
  const { reading, net, said, db, mine, asked } = await shelf(1, 3, 5, 2);
  const [lamp, tower, hearts, tea] = mine;
  reading.change(hearts!.id, { mute: true });
  reading.change(tea!.id, { status: "paused" });
  const today = localDate();
  net.days = [rel(1, "101", today), rel(1, "102", today), rel(3, "41", today), rel(5, "101", today), rel(2, "61", today), rel(999, "5", today)];
  assert.equal(await reading.check(), 2);
  assert.equal(said.length, 1);
  assert.match(said[0]!.title, /^Nouveaux chapitres dans 2 séries : /);
  assert.match(said[0]!.title, /The Lamp Keeper 101 à 102/);
  assert.equal(reading.one(lamp!.id).lastRelease?.chapter, 102);
  assert.equal(await reading.check(), 0, "the same releases are not news twice");
  assert.equal((db.prepare("SELECT COUNT(*) n FROM activity WHERE kind = 'reading'").get() as { n: number }).n, 1);
  // Nothing tells the catalogue what is followed: the days are asked for whole.
  assert.ok(asked.filter((a) => a.path.startsWith("/releases/days")).every((a) => !a.body));
  net.days = [rel(3, "42", today)];
  reading.saveSettings({ notify: false });
  await reading.check();
  assert.match(said.at(-1)!.title, /^Nouveau chapitre : Tower of Salt 42$/);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM activity WHERE kind = 'reading'").get() as { n: number }).n, 1);
  assert.equal(tower!.title, "Tower of Salt");
  assert.equal(channelFor("reading.release"), "reading");
});

test("the group behind a release is kept nowhere, a publisher makes it official", async () => {
  const { reading, net, db, mine } = await shelf(1);
  net.days = [rel(1, "101", localDate(), "Zorglub Team"), rel(1, "90", localDate(), "WEBTOON")];
  await reading.check();
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]) assert.ok(!JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all()).includes("Zorglub"), name);
  assert.equal(reading.one(mine[0]!.id).latest, 101);
  assert.equal(reading.change(mine[0]!.id, { officialOnly: true }).latest, 90);
});

test("nothing is asked for during the hours of the quiet mode", async () => {
  const { reading, asked } = await shelf(1);
  const n = asked.length;
  const night = new Date();
  night.setHours(3, 0, 0, 0);
  await reading.tick(night);
  assert.equal(asked.length, n);
  const noon = new Date();
  noon.setHours(15, 0, 0, 0);
  await reading.tick(noon);
  assert.ok(asked.length > n);
});

test("the catalogue: a neutral name, a kept answer, and a wait when it asks for one", async () => {
  const { reading, asked, net } = setup();
  await reading.search({ text: "lamp" });
  await reading.search({ text: "lamp" });
  assert.equal(asked.length, 1);
  assert.match(asked[0]!.agent, /^reading-tracker/);
  assert.doesNotMatch(asked[0]!.agent, /nocturne/i);
  net.away = 60;
  await assert.rejects(reading.search({ text: "tower" }), (e: Error & { status: number }) => e.status === 503);
  await assert.rejects(reading.search({ text: "salt" }), /attendre/);
  assert.equal(asked.length, 2, "not even asked while it wants to be left alone");
  // What is kept still answers.
  assert.equal((await reading.search({ text: "lamp" })).results[0]!.title, "The Lamp Keeper");
});

test("adult series are neither found nor suggested, unless asked for", async () => {
  const { reading } = setup();
  assert.ok(!(await reading.search({})).results.some((c) => c.adult));
  reading.saveSettings({ adult: true });
  assert.ok((await reading.search({})).results.some((c) => c.title === "Red Room"));
});

test("an open page: asked the first time, written down alone afterwards", async () => {
  const { reading, mine } = await shelf(1);
  const page = (n: number) => [`https://example.org/series/lamp-keeper/chapter-${n}`, `The Lamp Keeper Chapter ${n} - Example`] as const;
  const first = await reading.seen(...page(11));
  assert.deepEqual([first.chapter, first.done, first.mine[0]!.id], [11, null, mine[0]!.id]);
  const step = reading.confirm({ url: page(11)[0], title: page(11)[1], seriesId: mine[0]!.id, chapter: 11 });
  assert.deepEqual([step.series.chapter, step.series.next], [11, "https://example.org/series/lamp-keeper/chapter-12"]);
  const then = await reading.seen(...page(12));
  assert.equal(then.done?.series.chapter, 12);
  assert.equal((await reading.seen(...page(5))).behind, true);
  assert.equal(reading.one(mine[0]!.id).chapter, 12, "an old chapter opened again takes nothing back");
  // A leap is asked again.
  assert.equal((await reading.seen(...page(99))).done, null);
});

test("an unknown page is looked up, and joins the shelves with where he is", async () => {
  const { reading, asked } = setup();
  const url = "https://example.org/read/tower-of-salt/33";
  const s = await reading.seen(url, "Tower of Salt - Chapter 33");
  assert.equal(s.found[0]!.title, "Tower of Salt");
  // Only the title goes to the catalogue: never the address.
  assert.ok(!asked.some((a) => a.body.includes("example.org")));
  const step = reading.confirm({ url, title: "Tower of Salt - Chapter 33", catalogId: s.found[0]!.id, chapter: 33 });
  assert.deepEqual([step.series.chapter, step.series.status, step.rpg], [33, "reading", null]);
});

test("a pasted list: sure, doubtful, unknown; nothing enters before it is accepted", async () => {
  const { reading, net, catalogue } = setup();
  assert.equal(reading.startImport("Keeper of the Lamp 52\nTower Salt House - 12\nZzyzx Qwrt - 3"), 3);
  await reading.match();
  const rows = reading.importRows();
  assert.deepEqual(rows.map((r) => [r.chapter, r.state]), [[52, "sure"], [12, "doubt"], [3, "none"]]);
  assert.equal(rows[0]!.choices[0]!.title, "The Lamp Keeper");
  assert.equal(reading.list().length, 0);
  assert.equal(reading.accept([{ id: rows[0]!.id, catalogId: 1 }, { id: rows[1]!.id, catalogId: null, skip: true }, { id: rows[2]!.id, catalogId: null }]), 2);
  assert.deepEqual(reading.list().map((s) => [s.title, s.chapter]).sort(), [["The Lamp Keeper", 52], ["Zzyzx Qwrt", 3]]);
  assert.equal(reading.importRows().length, 0);
  // The catalogue away: the list waits, and goes on later.
  await idle(catalogue);
  net.away = 1;
  reading.startImport("Ash Regent 4");
  await reading.match();
  assert.equal(reading.importRows()[0]!.state, "waiting");
  assert.throws(() => reading.startImport("   \n "), /Aucun titre/);
});

test("suggestions follow what was liked, say why, and obey the hand", async () => {
  const { reading } = await shelf(1, 5);
  reading.change(1, { score: 10 });
  reading.change(2, { status: "dropped", score: 2 });
  const s = reading.suggest();
  assert.equal(s.list[0]!.card.title, "Ash Regent");
  assert.deepEqual(s.list[0]!.because, ["The Lamp Keeper"]);
  assert.ok(!s.list.some((x) => x.card.mine), "nothing already followed");
  assert.ok(s.tastes.find((t) => t.name === "Romance")!.weight < 0);
  assert.deepEqual(reading.suggest({ over: true }).list.map((x) => x.card.title), [], "whether it is over is not known yet");
  reading.refuse(4, true);
  assert.ok(!reading.suggest().list.some((x) => x.card.id === 4));
  reading.refuse(4, false);
  reading.setHand("Fantasy", -2);
  assert.ok(!reading.suggest().list.some((x) => x.card.genres.includes("Fantasy")));
});

test("the weight of a reading: liked and recent up, dropped down", () => {
  const r = (o: Partial<Read>): Read => ({ id: 1, title: "x", type: null, genres: ["Action"], tags: [], rating: null, votes: 0, completed: null, latest: null, recs: [], status: "reading", score: null, chapter: 60, since: 1, ...o });
  assert.ok(weightOf(r({})) > weightOf(r({ since: 300 })));
  assert.ok(weightOf(r({ score: 10 })) > weightOf(r({ score: 5 })));
  assert.ok(weightOf(r({ status: "dropped" })) < 0);
  assert.equal(new Taste([], []).tastes().length, 0);
});

/* ── The routes, and the user's own files ── */

const png = (w: number, h: number) => {
  const b = Buffer.alloc(64);
  b.write("\x89PNG\r\n\x1a\n", 0, "latin1");
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};
const zip = (files: Record<string, Buffer>) =>
  new Promise<Buffer>((done) => {
    const z = new yazl.ZipFile();
    for (const [n, b] of Object.entries(files)) z.addBuffer(b, n);
    z.end();
    const out: Buffer[] = [];
    z.outputStream.on("data", (c: Buffer) => out.push(c)).on("end", () => done(Buffer.concat(out)));
  });
async function web() {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response("", { status: 503 })) as typeof fetch;
  after(() => void (globalThis.fetch = real));
  const config = loadConfig({ NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw-for-tests"), WEB_DIST: "/nonexistent", DATA_DIR: dir, AUTH_DISABLED: "true" });
  const app = await buildApp(config, openDatabase(":memory:"), { logger: false });
  const call = async (method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, payload?: object) => {
    const r = await app.inject({ method, url: `/api/reading${url}`, ...(payload ? { payload } : {}) });
    return { status: r.statusCode, type: String(r.headers["content-type"]), raw: r.rawPayload, json: r.headers["content-type"]?.toString().includes("json") ? r.json() : null };
  };
  const send = async (files: Record<string, Buffer>) => {
    const edge = "----x";
    const payload = Buffer.concat([...Object.entries(files).flatMap(([n, b]) => [Buffer.from(`--${edge}\r\nContent-Disposition: form-data; name="f"; filename="${n}"\r\nContent-Type: application/octet-stream\r\n\r\n`), b, Buffer.from("\r\n")]), Buffer.from(`--${edge}--\r\n`)]);
    const r = await app.inject({ method: "POST", url: "/api/reading/files", headers: { "content-type": `multipart/form-data; boundary=${edge}` }, payload });
    return { status: r.statusCode, json: r.json() };
  };
  return { app, call, send };
}

test("routes: a series by hand, checked bodies, and a catalogue that is away says so", async () => {
  const { call } = await web();
  const s = (await call("POST", "/series", { title: "Carnet du phare", chapter: 3 })).json;
  assert.deepEqual([s.title, s.chapter, s.catalogId], ["Carnet du phare", 3, null]);
  assert.equal((await call("POST", `/series/${s.id}/chapter`, { chapter: 4 })).json.series.chapter, 4);
  assert.equal((await call("PATCH", `/series/${s.id}`, { link: "javascript:alert(1)" })).status, 400);
  assert.equal((await call("PATCH", `/series/${s.id}`, { status: "nope" })).status, 400);
  assert.equal((await call("PATCH", `/series/${s.id}`, { mood: "cosy", notes: "Bien.", score: null })).json.mood, "cosy");
  assert.equal((await call("GET", `/series/${s.id}`)).json.notes, "Bien.");
  const shelf = (await call("POST", "/shelves", { name: "Le soir" })).json;
  assert.deepEqual((await call("PATCH", `/series/${s.id}`, { shelves: [shelf.id] })).json.shelves, [shelf.id]);
  assert.equal((await call("POST", "/search", { text: "x" })).status, 503);
  assert.equal((await call("GET", "/cover/12")).status, 404);
  assert.equal((await call("GET", "")).json.series.length, 1);
  assert.equal((await call("DELETE", `/series/${s.id}`)).status, 200);
  assert.equal((await call("GET", `/series/${s.id}`)).status, 404);
});

test("own files: an archive becomes chapters, in order, tied to the series, and finishing one moves on", async () => {
  const { call, send } = await web();
  const s = (await call("POST", "/series", { title: "Carnet du phare", chapter: 3 })).json;
  const bad = await send({ "notes.txt": Buffer.from("x"), "faux.cbz": Buffer.from("not a zip") });
  assert.equal(bad.status, 415);
  const r = await send({ "Carnet du phare.cbz": await zip({ "Chapter 5/1.png": png(80, 50), "Chapter 4/10.png": png(800, 1200), "Chapter 4/2.png": png(700, 100), "Chapter 4/evil.png": Buffer.from("<script>".repeat(9)), "ComicInfo.xml": Buffer.from("<x/>") }) });
  assert.equal(r.status, 200);
  const files = r.json.files as { id: string; chapter: number; pages: number; seriesId: number }[];
  assert.deepEqual(files.map((f) => [f.chapter, f.pages, f.seriesId]), [[4, 2, s.id], [5, 1, s.id]]);
  const book = (await call("GET", `/files/${files[0]!.id}`)).json;
  assert.deepEqual([book.sizes, book.next], [[[700, 100], [800, 1200]], files[1]!.id]);
  const page = await call("GET", `/files/${files[0]!.id}/pages/1`);
  assert.deepEqual([page.status, page.type, page.raw.readUInt32BE(16)], [200, "image/png", 800]);
  assert.equal((await call("GET", `/files/${files[0]!.id}/pages/7`)).status, 404);
  assert.equal((await call("GET", "/files/..%2f..%2fnocturne.db")).status, 400);
  assert.deepEqual((({ page, offset }) => [page, offset])((await call("PATCH", `/files/${files[0]!.id}`, { page: 1, offset: 0.4 })).json), [1, 0.4]);
  const end = (await call("POST", `/files/${files[0]!.id}/finish`)).json;
  assert.deepEqual([end.step.series.chapter, !!end.file.readAt, end.file.page], [4, true, 0]);
  assert.equal((await call("GET", `/series/${s.id}`)).json.files.length, 2);
  assert.equal((await call("DELETE", `/files/${files[0]!.id}`)).status, 200);
  assert.ok(!existsSync(join(dir, "reading/files", files[0]!.id)));
  // Loose pictures make one file, and nothing is left behind.
  assert.equal((await send({ "b2.png": png(5, 5), "b10.png": png(6, 6) })).json.files[0].pages, 2);
  assert.ok(!readdirSync(join(dir, "reading/files")).some((f) => f.startsWith(".in-")));
});

test("pictures are known by their bytes", () => {
  assert.deepEqual(sniff(png(3, 4)), ["png", 3, 4]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x04, 0xb0, 0x03, 0x20]), Buffer.alloc(30)]);
  assert.deepEqual(sniff(jpg), ["jpg", 800, 1200]);
  assert.equal(sniff(Buffer.from("<svg onload=x>".repeat(5))), null);
});

test("the balance counts weeks, days in a row and genres", async () => {
  const { reading, db, mine } = await shelf(1);
  const at = (n: number) => new Date(`${localDateMinus(n)}T21:00:00`);
  for (const n of [9, 8, 2, 1, 0]) reading.go(mine[0]!.id, reading.one(mine[0]!.id).chapter + 2, undefined, at(n));
  const s = reading.stats();
  assert.deepEqual([s.chapters, s.minutes, s.days, s.streak, s.best], [10, 40, 5, 3, 3]);
  assert.deepEqual(s.genres[0], { name: "Action", n: 10 });
  assert.equal(s.weeks.reduce((a, w) => a + w.n, 0), 10);
  assert.equal(s.hours[21], 10);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM reading_log").get() as { n: number }).n, 5);
});
