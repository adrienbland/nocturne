import assert from "node:assert/strict";
import { test } from "node:test";
import { newDays, rhythm } from "../src/services/reading-rhythm.js";
import { addressOf, bestOf, likeness, readChapter, readFileName, readList, readPage } from "../src/services/reading-text.js";

test("readings: two titles are the same, or not", () => {
  assert.equal(likeness("The Lamp Keeper", "lamp keeper"), 1);
  assert.equal(likeness("Omniscient Reader's Viewpoint", "Omniscient Reader’s Viewpoint"), 1);
  assert.ok(likeness("Lout of the Count's Family", "Lout of Count's Family") > 0.88);
  assert.ok(likeness("Tower of Ash 2", "Tower of Ash") < 0.86, "a sequel is another series");
  assert.ok(likeness("The Greatest Estate Developer", "Solo Leveling") < 0.4);
  assert.equal(bestOf("ORV", ["Omniscient Reader", "ORV"]), 1);
});

test("readings: chapters as the releases write them", () => {
  assert.deepEqual(readChapter("316-317"), { from: 316, to: 317 });
  assert.deepEqual(readChapter("311 + Afterword"), { from: 311, to: 311 });
  assert.deepEqual(readChapter("12.5"), { from: 12.5, to: 12.5 });
  assert.equal(readChapter("Prologue"), null);
  assert.equal(readChapter(null), null);
});

test("readings: a tab says which series and which chapter", () => {
  const a = readPage("https://reader.example/series/lamp-keeper-3f9a2c11/chapter-45", "The Lamp Keeper Chapter 45 - Reader");
  assert.equal(a.chapter, 45);
  assert.equal(a.names[0], "The Lamp Keeper");
  assert.equal(a.key, "reader.example/series/lamp-keeper-3f9a2c11");
  assert.equal(a.template, "https://reader.example/series/lamp-keeper-3f9a2c11/chapter-{n}");
  assert.equal(readPage("https://reader.example/series/lamp-keeper-3f9a2c11/chapter-46", "").key, a.key, "the next chapter is the same series");

  const b = readPage("https://www.comics.example/en/action/lamp-keeper/ep-12-the-door/viewer?title_no=2154&episode_no=13", "Ep. 12 - The Door | The Lamp Keeper");
  assert.equal(b.chapter, 12, "the title is believed before a running number");
  assert.equal(b.template, null, "two numbers that differ: no guess");
  assert.ok(b.names.includes("The Lamp Keeper"));
  assert.equal(b.key, "comics.example/en/action/lamp-keeper");

  const c = readPage("https://x.example/lamp-keeper-chapter-12-5/", "Read The Lamp Keeper Manhwa Chapter 12.5 English Online Free");
  assert.equal(c.chapter, 12.5);
  assert.equal(c.names[0], "The Lamp Keeper");

  const d = readPage("https://x.example/viewer/998877665", "The Lamp Keeper | Chapter 8 | X");
  assert.equal(d.chapter, 8);
  assert.equal(d.template, null);
  assert.match(d.key!, /lamp keeper/);

  const e = readPage("https://x.example/lamp-keeper/7", "Lamp Keeper");
  assert.equal(e.chapter, 7);
  assert.equal(e.template, "https://x.example/lamp-keeper/{n}");

  assert.equal(readPage("https://x.example/a-story/s2-ep-5", "A Story S2 Ep. 5").season, true);
  assert.equal(readPage("javascript:alert(1)", "A Story ch 5").template, null);
  assert.equal(readPage("https://x.example/epilogue-of-the-king", "Epilogue of the King").chapter, null);
  assert.equal(readPage("", "Chapter 3 – A Quiet Story").names[0], "A Quiet Story");
});

test("readings: only a web address is ever opened", () => {
  assert.equal(addressOf("https://x.example/s/ch-{n}", 12), "https://x.example/s/ch-12");
  assert.equal(addressOf("https://x.example/s", 12), "https://x.example/s");
  assert.equal(addressOf("javascript:alert({n})", 12), null);
  assert.equal(addressOf(null, 1), null);
});

test("readings: names of files", () => {
  assert.deepEqual(readFileName("The Lamp Keeper - c012 (v2) [some group].cbz"), { title: "The Lamp Keeper", chapter: 12 });
  assert.deepEqual(readFileName("The_Lamp_Keeper_Ch.7.5.zip"), { title: "The Lamp Keeper", chapter: 7.5 });
  assert.deepEqual(readFileName("folder/Lamp Keeper v03 021.cbz"), { title: "Lamp Keeper", chapter: 21 });
  assert.deepEqual(readFileName("One shot.cbz"), { title: "One shot", chapter: null });
  assert.deepEqual(readFileName("Chapter 4"), { title: "", chapter: 4 });
});

test("readings: a list, whatever it was exported from", () => {
  const xml = `<?xml version="1.0"?><myanimelist><myinfo><user_id>1</user_id></myinfo>
    <manga><manga_title><![CDATA[Lamp & Keeper]]></manga_title><my_read_chapters>45</my_read_chapters><my_score>8</my_score><my_status>Reading</my_status></manga>
    <manga><manga_title>Quiet Story</manga_title><my_read_chapters>0</my_read_chapters><my_score>0</my_score><my_status>Plan to Read</my_status></manga></myanimelist>`;
  assert.deepEqual(readList(xml), [
    { title: "Lamp & Keeper", chapter: 45, status: "reading", score: 8 },
    { title: "Quiet Story", chapter: 0, status: "planned", score: null },
  ]);

  const json = JSON.stringify({ lists: [{ name: "Completed", entries: [{ progress: 120, score: 85, media: { title: { romaji: "Akari", english: "The Lamp Keeper" } } }] }, { name: "Dropped", entries: [{ progress: 3, score: 0, media: { title: { romaji: "Shizuka", english: null } } }] }] });
  assert.deepEqual(readList(json), [
    { title: "The Lamp Keeper", chapter: 120, status: "done", score: 9 },
    { title: "Shizuka", chapter: 3, status: "dropped", score: null },
  ]);

  assert.deepEqual(readList('Title;Chapters read;Status;Rating\n"Lamp; Keeper";45;On hold;4\nQuiet Story;2;Reading;3'), [
    { title: "Lamp; Keeper", chapter: 45, status: "paused", score: 8 },
    { title: "Quiet Story", chapter: 2, status: "reading", score: 6 },
  ]);

  const text = "Lamp Keeper 45\n- Quiet Story - ch 12.5\nTower of Ash: 88/120\nMob 100\nLevel 7\n\nTerminées:\n1. An Old One (200)\nlamp keeper 47\n";
  assert.deepEqual(
    readList(text).map((l) => [l.title, l.chapter, l.status]),
    [
      ["Lamp Keeper", 47, "reading"],
      ["Quiet Story", 12.5, "reading"],
      ["Tower of Ash", 88, "reading"],
      ["Mob", 100, "reading"],
      ["Level 7", 0, "reading"],
      ["An Old One", 200, "done"],
    ],
  );
  assert.deepEqual(readList("<html>"), []);
});

test("readings: the pace of a series", () => {
  const weekly = Array.from({ length: 10 }, (_, i) => ({ to: 100 + i, day: new Date(Date.UTC(2026, 9, 7 + i * 7)).toISOString().slice(0, 10) })); // Wednesdays, from 7 October
  const r = rhythm(weekly, "2026-12-11")!;
  assert.equal(r.every, 7);
  assert.equal(r.weekday, 3);
  assert.equal(r.next, "2026-12-16");
  assert.equal(r.asleep, false);
  assert.equal(rhythm(weekly, "2026-12-18")!.next, "2026-12-18", "late: any day now");
  assert.equal(rhythm(weekly, "2027-03-18")!.asleep, true);
  assert.equal(rhythm(weekly.slice(0, 3), "2026-12-11"), null, "too few to say");
  // A long rest between two seasons does not slow the pace down.
  const rest = [...weekly.slice(0, 5), ...weekly.slice(5).map((x) => ({ ...x, day: new Date(Date.parse(`${x.day}T00:00:00Z`) + 90 * 86_400_000).toISOString().slice(0, 10) }))];
  assert.equal(rhythm(rest, "2027-03-11")!.every, 7);
  // The same chapters, brought again by somebody slower, are not new.
  assert.equal(newDays([...weekly, { to: 100, day: "2026-12-01" }]).length, 10);
});
