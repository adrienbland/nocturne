import assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { LAB_MORE_SCHEMA } from "../src/db/modules/lab.js";
import type { Agent } from "../src/services/agent.js";
import { BudgetIdeas } from "../src/services/budget-ideas.js";
import { Budget } from "../src/services/budget.js";
import { captureNote } from "../src/services/capture.js";
import { Shares } from "../src/services/shares.js";
import { categoryNames } from "../src/services/lab-sources.js";

test("the budget asks the model about shops it does not know, once, and tells it what was chosen", async () => {
  const db = openDatabase(":memory:");
  db.exec(LAB_MORE_SCHEMA);
  const budget = new Budget(db);
  const names = [...categoryNames(db)];
  const kind = (id: string) => (db.prepare("SELECT kind k FROM budget_categories WHERE id = ?").get(id) as { k: string }).k;
  const [spent, other] = names.filter(([id]) => kind(id) === "expense") as [[string, string], [string, string]];
  const income = names.find(([id]) => kind(id) === "income")!;
  let says = spent[1];
  let asked = 0;
  const agent = { post: async () => (asked++, { answer: says }) } as unknown as Agent;
  const ideas = new BudgetIdeas({ db, agent }, () => budget.touch());
  budget.ideas = ideas;
  const account = budget.createAccount({ name: "Compte", kind: "current" });
  const add = (label: string, cents = -1200) => budget.createOperation({ accountId: account.id, date: "2026-12-01", cents, label });
  const op = add("ZORGLUB 12");

  assert.equal(budget.operation(op.id).proposal, null);
  await ideas.settled();
  assert.equal(asked, 0, "nothing plugged, nobody asked");

  db.prepare("INSERT INTO lab_datasets (id, name, system, test_share, created_at, updated_at) VALUES ('d', 'x', '', 0.2, '', '')").run();
  db.pragma("foreign_keys = OFF"); // no training behind this version
  db.prepare("INSERT INTO lab_lines (id, name, dataset_id, base, steps, lr, rank, active_run, created_at) VALUES ('l', 'x', 'd', 'b', 1, 1, 1, 'r', '')").run();
  db.prepare("INSERT INTO lab_versions (run_id, line_id, n, rows, changes, model, metric) VALUES ('r', 'l', 1, 1, 1, 'm', 'exact')").run();
  db.prepare("INSERT INTO lab_plugs (job, line_id, at) VALUES ('category', 'l', '')").run();
  assert.equal(budget.operation(op.id).proposal, null, "the page does not wait");
  await ideas.settled();
  assert.equal(budget.operation(op.id).proposal?.categoryId, spent[0]);
  assert.equal(budget.operation(op.id).categoryId, null, "a proposal is not a decision");
  assert.equal(asked, 1);

  budget.bulkCategory([op.id], other[0]);
  const s = db.prepare("SELECT verdict, correction FROM lab_suggestions").get() as { verdict: string; correction: string };
  assert.deepEqual([s.verdict, s.correction], ["corrected", other[1]]);

  says = income[1];
  const odd = add("KRAKOUK 7");
  budget.operation(odd.id);
  await ideas.settled();
  assert.equal(budget.operation(odd.id).proposal, null, "money going out is never income");
  assert.equal(asked, 2);
});

test("a capture takes the name, the tags and the folder the model found", () => {
  const n = captureNote("rappeler le garage lundi", new Date(2026, 11, 23, 9, 5), "phone", "Garage", ["voiture", "à faire", "capture", "x]\ny: 1"], "Perso/Voiture");
  assert.equal(n.file, "2026-12-23 09h05 Garage.md");
  assert.match(n.text, /^tags: \[capture, voiture, à-faire, x-y-1\]$/m);
  assert.match(n.text, /^dossier: "Perso\/Voiture"$/m);
  assert.doesNotMatch(captureNote("seul", new Date(), "phone").text, /dossier/);
});

test("a share used up keeps its file ten minutes, for the download that is still running", async () => {
  const db = openDatabase(":memory:");
  const shares = new Shares(db, mkdtempSync(join(tmpdir(), "shares-")));
  const s = await shares.add(Readable.from([Buffer.from("abc")]), { kind: "file", label: "x", meta: "", hours: 24, max: 1 });
  const later = (min: number) => new Date(Date.now() + min * 60_000);
  assert.equal(shares.take(s.id, later(60)), true);
  assert.equal(shares.take(s.id, later(60)), false);
  assert.equal(shares.get(s.id, later(60)), null);
  await shares.clean(later(65));
  assert.equal(existsSync(shares.path(s.id)), true);
  await shares.clean(later(71));
  assert.equal(existsSync(shares.path(s.id)), false);
});
