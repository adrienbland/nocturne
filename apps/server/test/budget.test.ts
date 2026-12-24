import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { Budget, BudgetError } from "../src/services/budget.js";
import type { RawRow } from "../src/services/budget-import.js";
import { Categoriser, SURE, type Example } from "../src/services/budget-learn.js";
import { addDays, addMonth, dayOf } from "../src/services/budget-money.js";
import { carryOver, forecast, nextPayday, payday, remaining } from "../src/services/budget-plan.js";
import { detect, occurrences, priceRise, settle, usualDay, type Payment } from "../src/services/budget-recurring.js";
import { EventBus } from "../src/services/events.js";

function setup(today = "2026-12-10") {
  const db = openDatabase(":memory:");
  const clock = { day: today };
  const bus = new EventBus(db);
  const b = new Budget(db, bus, () => new Date(`${clock.day}T12:00:00`));
  const main = b.createAccount({ name: "Courant", kind: "current", openingCents: 0, openingDate: "2026-01-01" });
  return { db, b, bus, clock, main: main.id };
}
const row = (date: string, cents: number, raw: string, bankId?: string): RawRow => ({ date, cents, raw, ...(bankId ? { bankId } : {}) });
const count = (b: Budget) => b.operations().total;

// ── Imports ──
test("import twice adds nothing; two identical coffees on one day both stay", () => {
  const { b, main } = setup();
  const file = [row("2026-12-01", -250, "CARTE 01/12 CAFE DU PORT"), row("2026-12-01", -250, "CARTE 01/12 CAFE DU PORT"), row("2026-12-02", -4000, "LIBRAIRIE")];
  assert.equal(b.ingest(main, "csv", "a.csv", file).import.added, 3);
  assert.deepEqual([b.ingest(main, "csv", "a.csv", file).import.added, count(b)], [0, 3]);
  // An older file ended after the first coffee of the 3rd; the next one has both, and one more day.
  b.ingest(main, "csv", "b.csv", [row("2026-12-03", -250, "CAFE")]);
  const r = b.ingest(main, "csv", "c.csv", [row("2026-12-02", -4000, "LIBRAIRIE"), row("2026-12-03", -250, "CAFE"), row("2026-12-03", -250, "CAFE"), row("2026-12-04", -100, "PAIN")]);
  assert.deepEqual([r.import.added, r.import.known, count(b)], [2, 2, 6]);
});

test("bank identifiers win over labels; a duplicated one with another amount is another operation", () => {
  const { b, main } = setup();
  b.ingest(main, "ofx", "", [row("2026-12-01", -500, "PENDING LABEL", "X1"), row("2026-12-02", -900, "B", "X1")]);
  assert.equal(count(b), 2);
  const r = b.ingest(main, "ofx", "", [row("2026-12-02", -500, "FINAL LABEL", "X1"), row("2026-12-02", -900, "B", "X1"), row("2026-12-02", -900, "B", "X2")]);
  assert.deepEqual([r.import.added, count(b)], [1, 3]);
});

test("the same payments from a CSV then from an OFX are not doubled", () => {
  const { b, main } = setup();
  b.ingest(main, "csv", "", [row("2026-12-01", -1290, "CARTE 30/11 LIBRAIRIE CENTRALE CB*1111"), row("2026-12-01", -1290, "PHARMACIE")]);
  const r = b.ingest(main, "ofx", "", [row("2026-12-02", -1290, "LIBRAIRIE CENTRALE", "I1"), row("2026-12-01", -1290, "CORDONNIER", "I2")]);
  assert.deepEqual([r.import.added, r.import.known], [1, 1]);
  assert.equal(b.ingest(main, "ofx", "", [row("2026-12-02", -1290, "LIBRAIRIE CENTRALE", "I1")]).import.added, 0);
});

test("an operation typed by hand is recognised in the import, and survives its undo", () => {
  const { b, main } = setup();
  const op = b.createOperation({ accountId: main, date: "2026-12-05", cents: -1850, label: "Resto avec Sam", categoryId: "restaurants" });
  const p = b.ingest(main, "csv", "", [row("2026-12-07", -1850, "CARTE 05/12 LE BISTROT")], { dry: true });
  assert.equal(p.rows[0]!.state, "manual");
  assert.equal(b.operation(op.id).rawLabel, ""); // the preview keeps nothing
  const r = b.ingest(main, "csv", "", [row("2026-12-07", -1850, "CARTE 05/12 LE BISTROT")]);
  assert.deepEqual([r.import.added, count(b)], [0, 1]);
  assert.deepEqual([b.operation(op.id).label, b.operation(op.id).categoryId, b.operation(op.id).rawLabel], ["Resto avec Sam", "restaurants", "CARTE 05/12 LE BISTROT"]);
  b.undoImport(r.import.id);
  assert.equal(count(b), 1);
  assert.equal(b.ingest(main, "csv", "", [row("2026-12-07", -1850, "CARTE 05/12 LE BISTROT")]).import.added, 0);
});

test("undo removes what one import alone brought; a deleted operation stays deleted when imported again", () => {
  const { b, main } = setup();
  const first = b.ingest(main, "csv", "", [row("2026-12-01", -100, "A"), row("2026-12-02", -200, "B")], { balance: { cents: 5000, date: "2026-12-02" }, setOpening: true });
  assert.equal(b.account(main).balance, 5000);
  assert.equal(b.account(main).openingCents, 5300);
  const second = b.ingest(main, "csv", "", [row("2026-12-02", -200, "B"), row("2026-12-03", -300, "C")]);
  assert.equal(b.undoImport(first.import.id), 1);
  assert.deepEqual(b.operations().items.map((o) => o.label), ["C", "B"]);
  assert.equal(b.undoImport(second.import.id), 2);
  assert.equal(count(b), 0);
  assert.equal(b.ingest(main, "csv", "", [row("2026-12-02", -200, "B")]).import.added, 1);
  const id = b.operations().items[0]!.id;
  const gone = b.deleteOperations([id]);
  assert.equal(b.ingest(main, "csv", "", [row("2026-12-02", -200, "B")]).import.added, 0);
  assert.equal(count(b), 0);
  b.restoreOperations(gone);
  assert.equal(count(b), 1);
});

test("the opening balance: earlier operations count in the history, not in the balance", () => {
  const { b } = setup();
  const a = b.createAccount({ name: "B", kind: "current", openingCents: 10_000, openingDate: "2026-12-01" });
  b.ingest(a.id, "csv", "", [row("2026-11-30", -999, "X"), row("2026-12-01", -1000, "Y"), row("2026-12-20", -5000, "FUTUR")]);
  assert.equal(b.account(a.id).balance, 9000);
  const adj = b.reconcile(a.id, 8500);
  assert.equal(adj!.cents, -500);
  assert.equal(b.account(a.id).balance, 8500);
  assert.equal(b.reconcile(a.id, 8500), null);
  assert.equal(b.overview()!.months.at(-1)!.spent, 6000); // the correction is not a spending
});

// ── Transfers and splits ──
test("transfers between own accounts are linked pairs, never income nor spending", () => {
  const { b, main } = setup();
  const save = b.createAccount({ name: "Livret", kind: "savings", openingDate: "2026-01-01" }).id;
  b.ingest(main, "csv", "", [row("2026-12-01", -20000, "VIR SEPA LIVRET"), row("2026-12-01", -5000, "BOUTIQUE")]);
  const r = b.ingest(save, "csv", "", [row("2026-12-03", 20000, "VIREMENT RECU"), row("2026-12-03", 5000, "INTERETS")]);
  assert.equal(r.transfers, 1); // 50 € of interest and a 50 € purchase are not a transfer
  const m = b.overview()!.months.at(-1)!;
  assert.deepEqual([m.income, m.spent], [5000, 5000]);
  const op = b.operations({ status: "transfer", account: main }).items[0]!;
  assert.equal(op.transfer!.accountId, save);
  assert.throws(() => b.updateOperation(op.id, { categoryId: "rent" }), BudgetError);
  b.unlinkTransfer(op.id);
  assert.equal(b.detectTransfers(), 0); // separated for good
  assert.equal(b.transferCandidates(op.id).length, 1);
  b.linkTransfer(op.id, b.transferCandidates(op.id)[0]!.id);
  const t = b.createTransfer({ from: main, to: save, cents: 1000, date: "2026-12-05" });
  b.updateOperation(t.id, { cents: -1500 });
  assert.equal(b.operation(t.transfer!.operationId).cents, 1500);
  const gone = b.deleteOperations([t.id]);
  assert.equal(gone.length, 2);
  b.restoreOperations(gone);
  assert.equal(b.operation(t.id).transfer!.operationId, t.transfer!.operationId);
  assert.equal(b.account(save).balance, 20000 + 5000 + 1500);
});

test("splits add up to the amount and count in each category", () => {
  const { b, main } = setup();
  const o = b.createOperation({ accountId: main, date: "2026-12-04", cents: -10_000, label: "Hypermarché" });
  const part = (categoryId: string, cents: number) => ({ categoryId, cents, note: "" });
  assert.throws(() => b.updateOperation(o.id, { splits: [part("groceries", -6000), part("clothes", -3999)] }), /total/);
  b.updateOperation(o.id, { splits: [part("groceries", -6000), part("clothes", -4000)] });
  const spent = Object.fromEntries(b.overview()!.categories.map((c) => [c.categoryId, c.spent]));
  assert.deepEqual([spent.groceries, spent.clothes], [6000, 4000]);
  assert.equal(b.operations({ category: "clothes" }).outCents, -4000);
  assert.throws(() => b.updateOperation(o.id, { cents: -9000 }), BudgetError);
  assert.equal(b.operation(o.id).splits.length, 2);
  b.updateOperation(o.id, { categoryId: "groceries" });
  assert.deepEqual([b.operation(o.id).splits.length, b.overview()!.categories[0]!.spent], [0, 10_000]);
});

// ── Categories ──
test("rules apply to the past but never to the user's own choices; the most precise wins", () => {
  const { b, main } = setup();
  b.ingest(main, "csv", "", [row("2026-12-01", -1000, "CARTE ZORGLUB SHOP"), row("2026-12-02", -1000, "CARTE ZORGLUB FOOD"), row("2026-12-03", -1000, "CARTE ZORGLUB SHOP")]);
  const [last] = b.operations().items;
  b.bulkCategory([last!.id], "gifts");
  assert.equal(b.saveRule({ contains: "Zorglub", categoryId: "shopping", past: true }).changed, 2);
  assert.equal(b.saveRule({ contains: "zorglub food", categoryId: "restaurants", past: true }).changed, 1);
  assert.deepEqual(b.operations().items.map((o) => o.categoryId), ["gifts", "restaurants", "shopping"]);
  b.ingest(main, "csv", "", [row("2026-12-05", -700, "CARTE ZORGLUB FOOD LYON")]);
  assert.deepEqual([b.operations().items[0]!.categoryId, b.operations().items[0]!.source], ["restaurants", "rule"]);
});

test("the categoriser learns, says how sure it is, and stays silent on what it never saw", () => {
  const ex: Example[] = [];
  for (let i = 0; i < 6; i++) ex.push({ raw: `CARTE 0${i + 1}/11 ATELIER MARTIN`, cents: -3000 - i, categoryId: "care" }, { raw: "BRICO DU LAC", cents: -8000, categoryId: "home" });
  ex.push({ raw: "KIOSQUE", cents: -300, categoryId: "leisure" });
  const m = new Categoriser(ex);
  const g = m.guess("CARTE 14/12 ATELIER MARTIN CB*22", -3100)!;
  assert.equal(g.categoryId, "care");
  assert.ok(g.confidence >= SURE);
  assert.ok(m.guess("KIOSQUE", -300)!.confidence < SURE); // seen once: proposed, not filled
  assert.equal(m.guess("TOTALEMENT INCONNU", -3000), null);
  assert.equal(new Categoriser(ex.slice(0, 5)).guess("ATELIER MARTIN", -3000), null);
});

test("a guess is filled in only when sure, marked, then confirmed", () => {
  const { b, main } = setup();
  const rows = Array.from({ length: 12 }, (_, i) => row(addDays("2026-10-01", i * 3), i % 2 ? -3000 : -8000, i % 2 ? "ATELIER MARTIN" : "BRICO DU LAC"));
  b.ingest(main, "csv", "", rows);
  for (const o of b.operations().items) b.bulkCategory([o.id], o.label.startsWith("Atelier") ? "care" : "home");
  b.ingest(main, "csv", "", [row("2026-12-05", -3000, "CARTE 04/12 ATELIER MARTIN")]);
  const [o] = b.operations().items;
  assert.deepEqual([o!.categoryId, o!.source], ["care", "guess"]);
  assert.equal(o!.why?.kind, "same"); // sorted before by hand: nothing to ask
  assert.equal(b.learning().toConfirm, 0);
  b.confirm([o!.id]);
  assert.equal(b.operation(o!.id).source, "user");
});

// ── Recurring ──
const pays = (dates: string[], cents: number | ((i: number) => number), key = "ABO"): Payment[] => dates.map((date, i) => ({ id: `${key}${i}`, date, cents: typeof cents === "number" ? cents : cents(i), key, label: key, categoryId: null }));
const monthly = (from: string, n: number, day: number) => Array.from({ length: n }, (_, i) => dayOf(addMonth(from, i), day));

test("recurring: weekly, monthly, quarterly, yearly, with moving dates", () => {
  const today = "2026-12-10";
  const one = (ps: Payment[]) => detect(ps, today)[0];
  assert.equal(one(pays(["2026-11-13", "2026-11-20", "2026-11-28", "2026-12-04"], -500))!.period, "week");
  assert.equal(one(pays(["2026-09-05", "2026-10-06", "2026-11-05", "2026-12-07"], -999))!.period, "month");
  assert.equal(one(pays(["2026-04-10", "2026-07-10", "2026-10-12"], -4500))!.period, "quarter");
  assert.equal(one(pays(["2025-02-01", "2026-02-03"], -6000))!.period, "year");
  assert.equal(one(pays(["2026-10-01", "2026-10-09", "2026-11-22", "2026-12-07"], -999)), undefined);
  // Groceries every week are not a subscription; a stopped one is not proposed.
  assert.equal(one(pays(["2026-11-14", "2026-11-21", "2026-11-28", "2026-12-05"], (i) => -5000 - i * 900)), undefined);
  assert.equal(one(pays(monthly("2025-01", 6, 5), -999)), undefined);
  // Two purchases of about the same amount a year apart, among others in the same shop, prove nothing.
  assert.equal(one([...pays(["2025-12-05"], -1700), ...pays(["2026-02-11", "2026-05-23", "2026-08-02"], -5200).map((p) => ({ ...p, id: `${p.id}b` })), ...pays(["2026-12-05"], -1791).map((p) => ({ ...p, id: `${p.id}c` }))]), undefined);
  // Two subscriptions of one shop.
  const two = detect([...pays(monthly("2026-07", 5, 3), -299, "STORE"), ...pays(monthly("2026-07", 5, 17), -999, "STORE").map((p) => ({ ...p, id: `${p.id}b` }))].sort((a, b) => (a.date < b.date ? -1 : 1)), today);
  assert.deepEqual(two.map((d) => d.cents), [-999, -299]);
});

test("schedules: the 31st through February, late payments, each payment used once", () => {
  assert.equal(usualDay(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]), 31);
  assert.deepEqual(occurrences({ period: "month", anchor: "2026-01-31", day: 31 }, "2026-02-01", "2026-05-31"), ["2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]);
  assert.deepEqual(occurrences({ period: "year", anchor: "2024-02-29", day: 29 }, "2025-01-01", "2028-12-31"), ["2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]);
  assert.deepEqual(occurrences({ period: "month", anchor: "2026-06-15", day: 15 }, "2026-04-01", "2026-05-20"), ["2026-04-15", "2026-05-15"]);
  const s = settle({ period: "month", anchor: "2026-01-31", day: 31 }, [{ id: "a", date: "2026-02-02" }], "2026-01-31", "2026-02-28");
  assert.deepEqual(s.map((o) => o.paid?.id ?? null), ["a", null]);
});

test("a price rise is seen on a steady price only", () => {
  assert.deepEqual(priceRise(pays(monthly("2026-09", 4, 5), (i) => (i < 3 ? -1099 : -1299))), { from: 1099, to: 1299, date: "2026-12-05", opId: "ABO3" });
  assert.equal(priceRise(pays(monthly("2026-09", 4, 5), (i) => -4000 - i * 300)), null);
  assert.equal(priceRise(pays(monthly("2026-09", 4, 5), (i) => (i < 3 ? -1299 : -1099))), null);
});

test("confirm, ignore, follow a price, type one by hand", () => {
  const { b, main, bus, clock } = setup("2026-12-04");
  b.ingest(main, "csv", "", monthly("2026-08", 4, 5).map((d) => row(d, -1099, "PRLV MUSIQUE EN LIGNE")));
  const found = b.recurring()[0]!;
  assert.deepEqual([found.status, found.nextDate, found.yearCents], ["detected", "2026-12-05", -13188]);
  const kept = b.saveRecurring(found.id, { categoryId: "streaming" });
  assert.deepEqual([kept.status, b.recurring().length], ["confirmed", 1]);
  clock.day = "2026-12-08";
  assert.equal(b.recurring()[0]!.late, true);
  b.ingest(main, "csv", "", [row("2026-12-07", -1299, "PRLV MUSIQUE EN LIGNE")]);
  const now = b.recurring()[0]!;
  assert.deepEqual([now.cents, now.nextDate, now.rise?.to, now.late], [-1299, "2027-01-05", 1299, false]);
  b.checkAlerts();
  b.checkAlerts();
  assert.equal(bus.list({ type: "budget.price_rise" }).length, 1);
  b.saveRecurring(kept.id, { status: "ignored" });
  assert.equal(b.recurring()[0]!.status, "ignored");
  const hand = b.saveRecurring(null, { label: "Assurance vélo", cents: -6000, period: "year", date: "2027-03-31" });
  assert.deepEqual([hand.nextDate, hand.yearCents, hand.manual], ["2027-03-31", -6000, true]);
});

// ── Envelopes ──
test("carry-over keeps what is left, overspending included; without it each month starts again", () => {
  const months = ["2026-01", "2026-02", "2026-03"];
  const spent: Record<string, number> = { "2026-01": 8000, "2026-02": 13_000, "2026-03": 0 };
  assert.deepEqual(carryOver(months, () => 10_000, (m) => spent[m]!, true).map((x) => x.left), [2000, -1000, 9000]);
  assert.deepEqual(carryOver(months, () => 10_000, (m) => spent[m]!, false).map((x) => x.left), [2000, -3000, 10_000]);
});

test("envelopes: amounts hold until changed, one month alone, copy, once-only alert", () => {
  const { b, main, bus } = setup();
  b.setEnvelope("groceries", { month: "2026-10", amount: 20_000 });
  b.setEnvelope("groceries", { month: "2026-12", amount: 30_000, only: true });
  const amount = (m: string) => b.envelopes(m).items[0]?.amount;
  assert.deepEqual(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01"].map(amount), [undefined, 20_000, 20_000, 30_000, 20_000]);
  assert.equal(b.copyMonth("2026-12"), 1);
  assert.equal(amount("2026-12"), 20_000);
  b.createOperation({ accountId: main, date: "2026-11-10", cents: -15_000, label: "x", categoryId: "groceries" });
  b.createOperation({ accountId: main, date: "2026-12-05", cents: -26_000, label: "x", categoryId: "groceries" });
  b.createOperation({ accountId: main, date: "2026-12-06", cents: 1000, label: "remboursé", categoryId: "groceries" });
  assert.equal(b.envelopes("2026-12").items[0]!.left, -5000);
  b.checkAlerts();
  b.checkAlerts();
  assert.equal(bus.list({ type: "budget.envelope_exceeded" }).length, 1);
  b.setEnvelope("groceries", { month: "2026-12", carry: true });
  // October 200 − 0, November 200 − 150, December 200 − 250.
  assert.deepEqual([b.envelopes("2026-12").items[0]!.carried, b.envelopes("2026-12").items[0]!.left], [25_000, 20_000]);
  b.setEnvelope("groceries", { month: "2026-12", amount: null });
  assert.equal(b.envelopes("2026-12").items.length, 0);
  assert.equal(b.envelopes("2026-11").items.length, 1);
  // December still waits for its pay: November's says what to expect. A past month keeps its own.
  b.createOperation({ accountId: main, date: "2026-11-28", cents: 150_000, label: "Salaire", categoryId: "salary" });
  assert.deepEqual(["2026-10", "2026-11", "2026-12", "2027-01"].map((m) => b.envelopes(m).income), [0, 150_000, 150_000, 150_000]);
});

test("goals: the monthly effort counts this month and the last one", () => {
  const { b } = setup("2026-12-10");
  assert.equal(b.saveGoal(null, { name: "Voyage", target: 100_000, date: "2027-03-31", saved: 20_000 }).perMonth, 20_000);
  assert.equal(b.saveGoal(null, { name: "Atteint", target: 1000, date: "2027-03-31", saved: 1000 }).perMonth, null);
  assert.equal(b.saveGoal(null, { name: "Passé", target: 1000, date: "2026-01-31" }).perMonth, 1000);
});

// ── Remaining ──
test("payday: the 31st in short months, weekends, a salary early or late", () => {
  assert.equal(nextPayday("2027-02-10", 31, "none"), "2027-02-28");
  assert.equal(nextPayday("2028-02-10", 31, "none"), "2028-02-29");
  assert.equal(nextPayday("2027-02-28", 31, "none"), "2027-03-31");
  assert.equal(nextPayday("2026-12-31", 31, "none"), "2027-01-31");
  assert.equal(payday("2027-01", 31, "before"), "2027-01-29"); // a Sunday
  assert.equal(payday("2027-01", 31, "after"), "2027-02-01");
  assert.equal(nextPayday("2026-10-30", 1, "before"), "2026-12-01"); // the 1st of November is a Sunday: paid on the 30th
  assert.equal(nextPayday("2026-12-27", 28, "none", (d) => d === "2026-12-28"), "2027-01-28"); // came early
  assert.equal(nextPayday("2026-12-29", 28, "none", () => false), "2026-12-29"); // still awaited
  assert.equal(nextPayday("2027-01-02", 28, "none", () => false), "2027-01-28");
});

test("remaining: a subscription with an envelope is never counted twice", () => {
  const base = { today: "2026-12-10", payday: "2026-12-28", balance: 100_000, planned: [], later: () => [] };
  const due = [
    { label: "Loyer", date: "2026-12-15", cents: -40_000, categoryId: "rent" },
    { label: "Musique", date: "2026-12-20", cents: -1000, categoryId: "streaming" },
    { label: "Assurance", date: "2026-12-30", cents: -5000, categoryId: null },
  ];
  // No envelope: 1000 − 400 − 10. After payday does not count.
  assert.equal(remaining({ ...base, due, left: [] }).remaining, 59_000);
  // The envelope holds the subscription and 5 € more: only the envelope counts.
  const r = remaining({ ...base, due, left: [{ categoryId: "streaming", cents: 1500 }] });
  assert.deepEqual([r.remaining, r.subscriptionsTotal, r.envelopesTotal, r.covered.length], [58_500, 40_000, 1500, 1]);
  // The envelope is too small, or overspent: the subscription still has to be paid, once.
  assert.equal(remaining({ ...base, due, left: [{ categoryId: "streaming", cents: 300 }] }).remaining, 59_000);
  assert.equal(remaining({ ...base, due, left: [{ categoryId: "streaming", cents: -900 }] }).remaining, 59_000);
  // Already entered for the 12th.
  assert.equal(remaining({ ...base, planned: [{ date: "2026-12-12", cents: -2500 }], due: [], left: [] }).remaining, 97_500);
});

test("remaining: over a month end the next envelopes count for the days before payday", () => {
  const later = (m: string) => (m === "2027-01" ? [{ categoryId: "groceries", amount: 31_000, spent: 0 }] : []);
  const r = remaining({ today: "2026-12-29", payday: "2027-01-28", balance: 100_000, planned: [], due: [], left: [{ categoryId: "groceries", cents: 2000 }], later });
  assert.deepEqual(r.envelopes.map((e) => e.cents), [2000, 27_000]);
  // Payday on the 5th: from the 2nd, three days out of thirty.
  const early = remaining({ today: "2027-01-02", payday: "2027-01-05", balance: 10_000, planned: [], due: [], left: [{ categoryId: "groceries", cents: 30_000 }], later });
  assert.deepEqual([early.envelopesTotal, early.remaining], [3000, 7000]);
});

test("the forecast ends where the sums say, to the cent", () => {
  const f = forecast({
    today: "2026-12-10",
    days: 60,
    balance: 100_000,
    planned: [{ date: "2026-12-12", cents: -500, label: "x" }],
    due: [
      { label: "En retard", date: "2026-12-08", cents: -1000, categoryId: null },
      { label: "Loyer", date: "2027-01-05", cents: -40_000, categoryId: "rent" },
    ],
    left: [{ categoryId: "groceries", cents: 10_001 }],
    later: () => [{ categoryId: "groceries", amount: 20_000, spent: 0 }, { categoryId: "rent", amount: 40_000, spent: 0 }],
    usual90: 0,
  });
  assert.equal(f.length, 61);
  assert.deepEqual([f[0]!.likely, f[1]!.certain], [100_000, 99_000]);
  const on = (d: string) => f.find((x) => x.date === d)!;
  assert.equal(on("2026-12-31").likely, 98_500 - 10_001);
  // January: 200 € of groceries, and the rent from its own envelope only once.
  assert.equal(on("2027-01-31").likely, 98_500 - 10_001 - 40_000 - 20_000);
  assert.equal(on("2027-01-31").certain, 58_500);
});

test("overview: salary found, payday from it, low balance said once a day", () => {
  const { b, main, bus, clock } = setup("2026-12-20");
  b.ingest(main, "csv", "", [...monthly("2026-08", 4, 31).map((d, i) => row(d, 150_000 + i * 100, `VIR SEPA RECU /DE ENTREPRISE EXEMPLE /MOTIF SALAIRE ${["AOUT", "SEPTEMBRE", "OCTOBRE", "NOVEMBRE"][i]}`)), row("2026-12-02", -595_000, "GROS ACHAT")]);
  const o = b.overview()!;
  assert.equal(b.settings().detectedPayday, 31);
  assert.deepEqual([o.summary.nextPayday, o.summary.daysLeft, o.summary.balance], ["2026-12-31", 11, 5600]);
  assert.equal(o.salary!.date, "2026-12-31");
  assert.equal(o.summary.perDay, Math.floor(5600 / 11));
  assert.ok(o.forecast.find((d) => d.date === "2026-12-31")!.events.some((e) => e.cents > 0));
  b.checkAlerts();
  b.checkAlerts();
  assert.equal(bus.list({ type: "budget.low_balance" }).length, 1);
  clock.day = "2026-12-21";
  b.checkAlerts();
  assert.equal(bus.list({ type: "budget.low_balance" }).length, 2);
  assert.equal(new Budget(openDatabase(":memory:")).summary(), null);
});

test("a deleted category leaves its operations uncategorised, or moves them", () => {
  const { b, main } = setup();
  b.createOperation({ accountId: main, date: "2026-12-05", cents: -100, label: "a", categoryId: "gifts" });
  b.deleteCategory("gifts", "shopping");
  assert.equal(b.operations().items[0]!.categoryId, "shopping");
  b.deleteCategory("shopping");
  assert.deepEqual([b.operations().items[0]!.categoryId, b.operations().items[0]!.source], [null, null]);
});

test("exports: one line per part, amounts that add up, no formula in a cell", () => {
  const { b, main } = setup();
  const o = b.createOperation({ accountId: main, date: "2026-12-05", cents: -1000, label: "=SOMME(A1)", categoryId: null });
  b.updateOperation(o.id, { splits: [{ categoryId: "groceries", cents: -400, note: 'dit "ok"' }, { categoryId: null, cents: -600, note: "" }] });
  const csv = b.exportCsv().trim().split("\r\n");
  assert.equal(csv.length, 3);
  assert.match(csv[1]!, /^05\/12\/2026;"Courant";"'=SOMME\(A1\)";"";-4,00;/);
  assert.equal(b.exportJson().operations[0]!.splits.length, 2);
});
