import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { Budget, BudgetError, receiptType } from "../src/services/budget.js";
import type { RawRow } from "../src/services/budget-import.js";
import { equalParts, unusual } from "../src/services/budget-insights.js";
import { addDays, addMonth, dayOf } from "../src/services/budget-money.js";
import { partsOf } from "../src/services/budget-recurring.js";
import { carryOver, leftToday, reachedIn, withChanges } from "../src/services/budget-plan.js";
import { BudgetReports, monthsBetween, periods, savingsRate } from "../src/services/budget-reports.js";
import { ADVANCES, SharedBook } from "../src/services/budget-shared.js";
import { EventBus } from "../src/services/events.js";

function setup(today = "2026-12-10") {
  const db = openDatabase(":memory:");
  const clock = { day: today };
  const bus = new EventBus(db);
  const b = new Budget(db, bus, () => new Date(`${clock.day}T12:00:00`));
  const main = b.createAccount({ name: "Courant", kind: "current", openingCents: 100_000, openingDate: "2026-01-01" }).id;
  const op = (date: string, cents: number, label: string, categoryId: string | null = null) => b.createOperation({ accountId: main, date, cents, label, categoryId });
  const types = () => bus.list().map((e) => e.type).reverse();
  return { db, b, bus, clock, main, op, types };
}
const row = (date: string, cents: number, raw: string, bankId?: string): RawRow => ({ date, cents, raw, ...(bankId ? { bankId } : {}) });
const env = (b: Budget, id: string, month?: string) => b.envelopes(month).items.find((e) => e.categoryId === id)!;

// ── Operations ──
test("filters: dates, amounts, way, tag, note; the sums follow", () => {
  const { b, op } = setup();
  op("2026-11-01", -1000, "Librairie", "studies");
  const x = op("2026-12-01", -4000, "Garage", "car");
  op("2026-12-05", 9000, "Prime", "benefits");
  b.updateOperation(x.id, { tags: ["#Vacances", "vacances", "Été 2026"], note: "pneu avant" });
  assert.deepEqual(b.operation(x.id).tags, ["Été 2026", "Vacances"]);
  const n = (f: Parameters<Budget["operations"]>[0]) => b.operations(f).total;
  assert.deepEqual([n({ from: "2026-12-01" }), n({ to: "2026-11-30" }), n({ min: 4000 }), n({ max: 3999 }), n({ way: "in" }), n({ tag: "VACANCES" }), n({ q: "ete" }), n({ status: "note" }), n({ q: "40,00" })], [2, 1, 2, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual([b.operations({ min: 2000 }).inCents, b.operations({ min: 2000 }).outCents], [9000, -4000]);
  assert.equal(b.operations({ sort: "amount" }).items[0]!.label, "Prime");
  assert.deepEqual(b.operationIds({ tag: "vacances" }), [x.id]);
  assert.match(b.exportCsv({ tag: "vacances" }), /Garage.*Vacances/);
  assert.equal(b.exportCsv({ tag: "vacances" }).trim().split("\r\n").length, 2);
});

test("changes on a selection: category, tags in and out, note", () => {
  const { b, op } = setup();
  const ids = [op("2026-12-01", -100, "A").id, op("2026-12-02", -200, "B").id];
  assert.equal(b.bulkEdit(ids, { categoryId: "sport", addTags: ["club"], note: "saison" }), 2);
  assert.deepEqual(b.operations({ q: "saison", category: "sport", tag: "club" }).total, 2);
  b.bulkEdit([ids[0]!], { removeTags: ["CLUB"] });
  assert.deepEqual(b.tags(), [{ tag: "club", count: 1 }]);
  assert.throws(() => b.bulkEdit(ids, { categoryId: "nope" }), BudgetError);
});

test("receipts: the bytes decide of the type; five at most", () => {
  const { b, op } = setup();
  const id = op("2026-12-01", -100, "A").id;
  const pdf = Buffer.from("%PDF-1.4 test");
  assert.equal(b.addReceipt(id, "facture.pdf", pdf)[0]!.mime, "application/pdf");
  assert.equal(receiptType(Buffer.from("<html>")), null);
  assert.throws(() => b.addReceipt(id, "x.pdf", Buffer.from("<script>")), BudgetError);
  assert.equal(b.operation(id).receipts, 1);
  const r = b.receipts(id)[0]!;
  assert.ok(b.receipt(r.id).data.equals(pdf));
  for (let i = 0; i < 4; i++) b.addReceipt(id, "x", pdf);
  assert.throws(() => b.addReceipt(id, "x", pdf), BudgetError);
  b.deleteReceipt(r.id);
  assert.equal(b.operation(id).receipts, 4);
});

test("duplicates: typed twice or shown twice by the bank; two alike in one file weeks ago are two", () => {
  const { b, main, op } = setup();
  b.ingest(main, "csv", "", [row("2026-12-01", -1500, "CARTE BISTROT"), row("2026-12-01", -1500, "CARTE BISTROT"), row("2026-12-02", -90, "PAIN"), row("2026-12-02", -90, "PAIN"), row("2026-11-20", -2000, "CARTE LIBRAIRIE")]);
  op("2026-11-23", -2000, "Librairie du port");
  op("2026-11-21", -2000, "Coiffeur");
  const d = b.duplicates();
  assert.deepEqual(d.map((x) => [x.kind, x.a.cents]), [["twice", -1500], ["again", -2000]]);
  b.notDuplicate(d[0]!.b.id, d[0]!.a.id);
  b.deleteOperations([d[1]!.b.id]);
  assert.equal(b.duplicates().length, 0);
});

test("sorting shop by shop: all its operations at once, and the next ones by rule", () => {
  const { b, main } = setup();
  b.ingest(main, "csv", "", [row("2026-12-01", -700, "CARTE 01/12 ZORGLUB BIDULE"), row("2026-12-03", -800, "CARTE 03/12 ZORGLUB BIDULE"), row("2026-12-03", -300, "CARTE XYLO")]);
  const m = b.merchants()[0]!;
  assert.deepEqual([m.count, m.total, m.proposal], [2, -1500, null]);
  const done = b.sortMerchant(m.key, "canteen");
  assert.deepEqual([done.changed, done.ids.length, typeof done.rule], [2, 2, "string"]);
  assert.equal(b.unsortMerchant(done.ids, done.rule), 2);
  assert.deepEqual([b.merchants().length, b.rules().length], [2, 0]);
  b.sortMerchant(m.key, "canteen");
  assert.equal(b.merchants().length, 1);
  b.ingest(main, "csv", "", [row("2026-12-08", -900, "CARTE 08/12 ZORGLUB BIDULE")]);
  assert.equal(b.operations({ category: "canteen" }).total, 3);
});

// ── Import in slices ──
test("a big import in slices gives the same result, leaves the server free, and is taken back when it fails", async () => {
  const rows = Array.from({ length: 3000 }, (_, i) => row(addDays("2024-01-01", Math.floor(i / 3)), -(100 + ((i * 7919) % 9000)), `CARTE ${["CARREFOUR", "LIDL", "GARAGE"][i % 3]} ${String.fromCharCode(65 + (i % 26), 65 + ((i * 7) % 26))}SHOP`));
  const one = setup();
  const two = setup();
  const a = one.b.ingest(one.main, "csv", "f", rows);
  let ticks = 0;
  let worst = 0;
  let last = performance.now();
  const beat = setInterval(() => ((ticks += 1), (worst = Math.max(worst, performance.now() - last)), (last = performance.now())), 1);
  const z = await two.b.ingestSlowly(two.main, "csv", "f", rows);
  clearInterval(beat);
  assert.deepEqual([z.import.added, z.categorised, z.transfers], [a.import.added, a.categorised, a.transfers]);
  assert.equal(two.b.account(two.main).balance, one.b.account(one.main).balance);
  assert.ok(ticks > 5, `the event loop ran ${ticks} times, longest wait ${Math.round(worst)} ms`);
  assert.equal((await two.b.ingestSlowly(two.main, "csv", "f", rows)).import.added, 0);

  const three = setup();
  let n = 0;
  const real = (three.b as unknown as { insertOp: (o: object) => string }).insertOp.bind(three.b);
  (three.b as unknown as { insertOp: (o: object) => string }).insertOp = (o) => {
    if (++n > 2000) throw new Error("disk full");
    return real(o);
  };
  await assert.rejects(three.b.ingestSlowly(three.main, "csv", "f", rows), /disk full/);
  assert.deepEqual([three.b.operations().total, three.b.imports().length], [0, 0]);
  n = -1e9;
  // The failure of one does not block the next.
  assert.equal((await three.b.ingestSlowly(three.main, "csv", "f", rows.slice(0, 5))).import.added, 5);
});
test("the preview writes nothing and says the category to come", async () => {
  const { b, main } = setup();
  const p = await b.ingestSlowly(main, "csv", "", [row("2026-12-01", -100, "X")], { dry: true });
  assert.deepEqual([p.rows[0]!.state, b.operations().total, b.imports().length], ["new", 0, 0]);
  b.saveRule({ contains: "zorglub", categoryId: "tech" });
  assert.equal(b.ingest(main, "csv", "", [row("2026-12-01", -100, "CARTE ZORGLUB")], { dry: true }).rows[0]!.categoryId, "tech");
});

// ── Envelopes and goals ──
test("money moved between envelopes: nothing is created, carry-over follows, no more than what is left", () => {
  const { b, op } = setup();
  b.setEnvelope("groceries", { month: "2026-11", amount: 30_000 });
  b.setEnvelope("leisure", { month: "2026-11", amount: 5_000, carry: true });
  op("2026-12-02", -31_000, "Marché", "groceries");
  assert.equal(env(b, "groceries").left, -1_000);
  assert.equal(env(b, "leisure").left, 10_000);
  const before = b.overview()!.detail.envelopesTotal;
  b.moveEnvelope("2026-12", "leisure", "groceries", 4_000);
  assert.deepEqual([env(b, "groceries").left, env(b, "groceries").moved, env(b, "leisure").left], [3_000, 4_000, 6_000]);
  assert.equal(b.overview()!.detail.envelopesTotal, before - 1_000); // the overspending is covered
  assert.equal(env(b, "leisure", "2027-01").carried, 6_000);
  assert.equal(env(b, "groceries", "2027-01").left, 30_000);
  assert.throws(() => b.moveEnvelope("2026-12", "leisure", "groceries", 6_001), BudgetError);
  assert.throws(() => b.moveEnvelope("2026-12", "leisure", "tech", 1), BudgetError);
  b.undoMove(b.envelopes().moves[0]!.id);
  assert.equal(env(b, "groceries").left, -1_000);
});
test("carry-over with moves, pure", () => {
  const r = carryOver(["2026-01", "2026-02"], () => 100, (m) => (m === "2026-01" ? 30 : 0), true, (m) => (m === "2026-01" ? -20 : 0));
  assert.deepEqual(r.map((x) => [x.carried, x.moved, x.left]), [[0, -20, 50], [50, 0, 150]]);
});
test("a month planned at once", () => {
  const { b } = setup();
  b.planMonth("2026-12", [{ categoryId: "groceries", amount: 20_000 }, { categoryId: "sport", amount: 3_000 }]);
  b.planMonth("2026-12", [{ categoryId: "sport", amount: null }]);
  assert.deepEqual(b.envelopes().items.map((e) => [e.categoryId, e.amount]), [["groceries", 20_000]]);
  assert.throws(() => b.planMonth("2026-12", [{ categoryId: "tech", amount: 1 }, { categoryId: "salary", amount: 1 }]));
  assert.equal(b.envelopes().items.length, 1); // all or nothing
});
test("goals: the date a monthly amount leads to; one account shared by several goals", () => {
  const { b } = setup();
  assert.equal(reachedIn(10_000, 3_000, "2026-12"), "2027-03");
  assert.equal(reachedIn(3_000, 3_000, "2026-12"), "2026-12");
  assert.equal(reachedIn(0, 3_000, "2026-12"), null);
  const save = b.createAccount({ name: "Livret", kind: "savings", openingCents: 50_000, openingDate: "2026-01-01" }).id;
  b.saveGoal(null, { name: "Voyage", target: 80_000, date: "2027-07-01", accountId: save });
  b.saveGoal(null, { name: "Permis", target: 30_000, date: "2027-02-01", accountId: save, monthly: 1_000 });
  const g = Object.fromEntries(b.goals().map((x) => [x.name, x]));
  assert.deepEqual([g.Permis!.saved, g.Voyage!.saved], [30_000, 20_000]);
  assert.equal(g.Voyage!.perMonth, 7_500);
});

// ── Subscriptions ──
function subscribed(today = "2026-12-20") {
  const s = setup(today);
  for (let i = 0; i < 6; i++) s.op(`${addMonth("2026-07", i)}-12`, -1_099, "Musique Plus");
  const r = s.b.recurring().find((r) => r.cents === -1_099)!;
  return { ...s, id: s.b.saveRecurring(r.id, { status: "confirmed" }).id };
}
test("a cancelled subscription is no longer expected; a payment after that is told", () => {
  const { b, id, clock, op, types } = subscribed();
  assert.equal(b.recurring()[0]!.nextDate, "2027-01-12");
  const r = b.saveRecurring(id, { endedOn: "2026-12-20" });
  assert.deepEqual([r.nextDate, r.late, r.chargedAfter], [null, false, null]);
  assert.deepEqual(b.overview()!.forecast.flatMap((d) => d.events), []);
  assert.equal(b.recurring().length, 1); // not found again as a new one
  clock.day = "2027-01-13";
  op("2027-01-12", -1_099, "Musique Plus");
  assert.equal(b.recurring()[0]!.chargedAfter, "2027-01-12");
  b.checkAlerts();
  b.checkAlerts();
  assert.equal(types().filter((t) => t === "budget.charged_after_end").length, 1);
  assert.equal(b.saveRecurring(id, { endedOn: null }).nextDate, "2027-02-12");
});
test("the calendar of a month: paid ones at their real date, the others to come", () => {
  const { b, id } = subscribed();
  assert.deepEqual(b.calendar("2026-12").map((i) => [i.date, i.paid, i.cents]), [["2026-12-12", true, -1_099]]);
  assert.deepEqual(b.calendar("2027-02").map((i) => [i.date, i.paid]), [["2027-02-12", false]]);
  assert.deepEqual(b.calendar("2026-03"), []); // before it existed
  b.saveRecurring(id, { endedOn: "2027-02-01" });
  assert.deepEqual([b.calendar("2027-01").length, b.calendar("2027-02").length], [1, 0]);
});
test("a payment said to be made is no longer waited for, and the next one is", () => {
  const { b, op } = setup("2026-12-26");
  op("2026-10-30", -75_000, "Agence Loyer", "rent");
  op("2026-11-30", -75_000, "Agence Loyer", "rent");
  const id = b.saveRecurring(null, { label: "Agence Loyer", cents: -75_000, period: "month", date: "2026-10-30", categoryId: "rent" }).id;
  assert.deepEqual([b.recurring()[0]!.nextDate, b.calendar("2026-12").map((i) => i.paid)], ["2026-12-30", [false]]);
  const before = b.monthsAhead()[0]!;
  assert.equal(b.saveRecurring(id, { settled: "2026-12-30" }).nextDate, "2027-01-30");
  assert.deepEqual(b.calendar("2026-12").map((i) => i.paid), [true]);
  assert.deepEqual([before.regular, b.monthsAhead()[0]!.regular, b.monthsAhead()[1]!.regular], [75_000, 0, 75_000]);
  // The bank shows it at last: counted once, and January stays expected.
  op("2026-12-26", -75_000, "Agence Loyer", "rent");
  assert.equal(b.recurring()[0]!.nextDate, "2027-01-30");
  assert.equal(b.saveRecurring(id, { settled: null }).nextDate, "2027-01-30");
});
test("the months ahead: each starts where the last one ends", () => {
  const { b, op, clock } = setup("2026-12-26");
  for (let i = 0; i < 4; i++) op(`${addMonth("2026-08", i)}-28`, 150_000, "Salaire Atelier", "salary");
  for (let i = 0; i < 80; i++) op(addDays("2026-10-05", i), -1_000, "Boulangerie", "groceries");
  const balance = b.accounts()[0]!.balance;
  const check = () => {
    let start = b.accounts()[0]!.balance;
    const list = b.monthsAhead();
    for (const m of list) {
      assert.equal(m.end, start + m.income - m.regular - m.everyday);
      assert.ok(m.everyday >= 0 && m.everyday < 40_000, `${m.month}: ${m.everyday}`);
      assert.ok(m.low.cents <= m.end);
      start = m.end;
    }
    return list;
  };
  const list = check();
  assert.deepEqual([list.length, list[0]!.month, list[11]!.month, list[1]!.income], [12, "2026-12", "2027-11", 150_000]);
  // A sofa is not bought every month: the pace stays what it was.
  const pace = list[1]!.everyday;
  op("2026-12-20", -90_000, "Canapé", "home");
  assert.equal(b.monthsAhead()[1]!.everyday, pace);
  assert.equal(b.accounts()[0]!.balance, balance - 90_000);
  for (const d of ["2026-12-28", "2026-12-31", "2027-01-01"]) (clock.day = d), b.touch(), check();
});
test("a purchase paid in several times: what is left of it, and no habit made of it", () => {
  assert.deepEqual(["PAYPAL *Paiement 4X 05/11", "3X 4X ONEY", "VIS 4X40", "CARTE X5034 AMAZON", "SOLDE 50 X"].map(partsOf), [4, 3, null, null, null]);
  const { b, op } = setup("2026-12-26");
  for (let i = 0; i < 80; i++) op(addDays("2026-10-05", i), -1_000, "Boulangerie", "groceries");
  const pace = b.monthsAhead()[1]!.everyday;
  // Two at once with close amounts; the second was settled early.
  op("2026-10-07", -4_975, "Paiement 4X", "shopping");
  op("2026-11-05", -4_975, "Paiement 4X", "shopping");
  op("2026-11-09", -9_950, "Paiement 4X", "shopping");
  op("2026-11-09", -10_176, "Paiement 4X", "shopping");
  op("2026-12-07", -10_175, "Paiement 4X", "shopping");
  const list = b.monthsAhead();
  assert.deepEqual(list.slice(0, 4).map((m) => m.regular), [0, 10_175, 10_175, 0]);
  assert.equal(list[1]!.items[0]!.label, "Paiement 4X (3/4)");
  assert.equal(list[1]!.everyday, pace);
  assert.deepEqual(list[1]!.habits, [{ categoryId: "groceries", cents: pace, envelope: false }]);
  assert.deepEqual(b.recurring(), []);
  // Fuel that somebody refunds is left out when asked, and comes back when asked.
  for (let i = 0; i < 8; i++) op(addDays("2026-10-06", i * 9), -5_000, "Station", "car");
  assert.ok(b.monthsAhead()[1]!.everyday > pace);
  b.saveSettings({ leftOut: ["car"] });
  assert.equal(b.monthsAhead()[1]!.everyday, pace);
  // Enrolment comes once: it is no monthly bill.
  op("2026-10-06", -9_000, "Inscription", "studies");
  assert.equal(b.monthsAhead()[1]!.everyday, pace);
});
test("what someone refunds is not a cost, and a payment known to stop runs until then", () => {
  const { b } = setup("2026-12-26");
  const phone = b.saveRecurring(null, { label: "Telephone", cents: -1_499, period: "month", date: "2027-01-05", categoryId: "software" }).id;
  b.saveRecurring(null, { label: "Musique", cents: -700, period: "month", date: "2027-01-06", categoryId: "streaming" });
  assert.equal(b.subscriptions().year, 12 * 2_199);
  b.saveRecurring(null, { label: "Parent", cents: 1_499, period: "month", date: "2027-01-03", categoryId: "software" });
  assert.deepEqual([b.subscriptions().year, b.recurring().filter((r) => r.paidBack).map((r) => r.id)], [12 * 700, [phone]]);
  const loan = b.saveRecurring(null, { label: "Achat", cents: -5_000, period: "month", date: "2027-01-10", categoryId: "loans", endedOn: "2027-03-01" });
  assert.deepEqual([loan.endedOn, loan.endsOn, loan.bill, loan.nextDate, b.subscriptions().bills], [null, "2027-03-01", true, "2027-01-10", 60_000]);
  assert.deepEqual(b.monthsAhead().slice(0, 4).map((m) => m.items.filter((i) => i.id === loan.id).length), [0, 1, 1, 0]);
});
test("a yearly payment is announced a week before, a monthly one only when asked", () => {
  const { b, id, clock, types } = subscribed("2026-12-20");
  b.saveRecurring(null, { label: "Assurance", cents: -8_900, period: "year", date: "2027-01-10" });
  clock.day = "2027-01-02";
  b.checkAlerts();
  assert.ok(!types().includes("budget.renewal"));
  clock.day = "2027-01-03";
  b.checkAlerts();
  assert.equal(types().filter((t) => t === "budget.renewal").length, 1);
  b.saveRecurring(id, { remind: 10 });
  b.checkAlerts();
  assert.equal(types().filter((t) => t === "budget.renewal").length, 2);
});

// ── What if ──
test("what if: a purchase, a new salary, a stopped subscription, a new monthly cost", () => {
  const due = [
    { id: "pay", label: "Paie", date: "2027-01-28", cents: 150_000, categoryId: null },
    { id: "pay", label: "Paie", date: "2027-02-28", cents: 150_000, categoryId: null },
    { id: "s", label: "Salle", date: "2027-02-02", cents: -3_000, categoryId: null },
  ];
  const out = withChanges(due, [
    { kind: "salary", cents: 170_000, date: "2027-02-01" },
    { kind: "stop", recurringId: "s", date: "2027-02-01" },
    { kind: "once", label: "Vélo", cents: -40_000, date: "2027-01-15" },
    { kind: "monthly", label: "Box", cents: -2_000, date: "2026-12-31", until: "2027-02-28" },
  ], "pay", "2027-03-31");
  assert.deepEqual(out.filter((d) => d.id === "pay").map((d) => d.cents), [150_000, 170_000]);
  assert.deepEqual(out.filter((d) => d.label === "Box").map((d) => d.date), ["2026-12-31", "2027-01-31", "2027-02-28"]);
  assert.equal(out.some((d) => d.id === "s"), false);
  assert.equal(due.length, 3);
});
test("the simulation: each month end differs by the purchase, and nothing is kept", () => {
  const { b, op } = setup();
  for (let i = 0; i < 4; i++) op(`${addMonth("2026-08", i)}-28`, 150_000, "Salaire Atelier", "salary");
  const s = b.simulate(6, [{ kind: "once", label: "Ordi", cents: -90_000, date: "2027-01-10" }]);
  assert.equal(s.base.months.length, 6);
  assert.equal(s.salary, 150_000);
  assert.deepEqual(s.base.months.map((m, i) => m.cents - s.changed!.months[i]!.cents), [0, 90_000, 90_000, 90_000, 90_000, 90_000]);
  assert.equal(b.simulate(2, []).changed, null);
  assert.equal(b.operations().total, 4);
});
test("what today can still take: what was already spent today counts once", () => {
  assert.equal(leftToday(28_500, 5, 0), 5_700);
  assert.equal(leftToday(26_000, 5, 2_500), 3_200); // 57 € this morning, 25 € gone
  assert.equal(leftToday(-1_000, 5, 0), -200);
  assert.equal(leftToday(1_000, 0, 0), 1_000);
});

// ── Reports ──
test("periods: the same length before, the same months last year, the same day when not over", () => {
  assert.equal(monthsBetween("2025-11", "2026-02"), 4);
  assert.equal(savingsRate(0, 100), null);
  assert.equal(savingsRate(150_000, 120_000), 0.2);
  const p = periods({ from: "2026-12", to: "2026-12", compare: "before" }, "2026-12-10");
  assert.deepEqual([p.partial, p.to, p.previous], [true, "2026-12-10", { from: "2026-11-01", to: "2026-11-10" }]);
  assert.deepEqual(periods({ from: "2026-01", to: "2026-03", compare: "before" }, "2026-12-10").previous, { from: "2025-10-01", to: "2025-12-31" });
  assert.deepEqual(periods({ from: "2026-02", to: "2026-02", compare: "year" }, "2026-12-10").previous, { from: "2025-02-01", to: "2025-02-28" });
  assert.deepEqual(periods({ from: "2027-03", to: "2027-03", compare: "before" }, "2027-03-30").previous, { from: "2027-02-01", to: "2027-02-28" });
  // A year under way, compared with the one before: until the same day.
  assert.deepEqual(periods({ from: "2026-01", to: "2026-12", compare: "year" }, "2026-06-15"), { count: 12, from: "2026-01-01", to: "2026-06-15", partial: true, previous: { from: "2025-01-01", to: "2025-06-15" } });
});
test("the report adds up: categories, months, shops, refunds, worth; transfers and the future left out", () => {
  const { db, b, main, op } = setup();
  const save = b.createAccount({ name: "Livret", kind: "savings", openingDate: "2026-01-01" }).id;
  op("2026-10-05", -5_000, "Marché Vert", "groceries");
  op("2026-11-05", -7_000, "Marché Vert", "groceries");
  op("2026-11-06", 2_000, "Marché Vert", "groceries"); // a refund
  op("2026-11-28", 100_000, "Salaire", "salary");
  op("2026-12-02", -3_000, "Marché Vert", "groceries");
  op("2026-12-30", -9_900, "Billet", "travel"); // still to come
  b.createTransfer({ from: main, to: save, cents: 20_000, date: "2026-11-29" });
  const r = new BudgetReports(db, b).report({ from: "2026-11", to: "2026-12", compare: "before" });
  assert.deepEqual([r.income, r.spent, r.previousSpent], [100_000, 8_000, 5_000]);
  assert.deepEqual(r.spending.map((x) => [x.categoryId, x.total, x.previous, x.months]), [["groceries", 8_000, 5_000, [5_000, 3_000]]]);
  assert.deepEqual(r.months, [{ month: "2026-11", income: 100_000, spent: 5_000 }, { month: "2026-12", income: 0, spent: 3_000 }]);
  assert.deepEqual(r.merchants.map((m) => [m.label, m.total, m.count]), [["Marché Vert", 8_000, 3]]);
  assert.deepEqual(r.worth, [{ month: "2026-11", cents: 190_000, savings: 20_000 }, { month: "2026-12", cents: 187_000, savings: 20_000 }]);
  assert.equal(r.savingsRate, 0.92);
  assert.equal(new BudgetReports(db, b).report({ from: "2026-11", to: "2026-12", compare: "before", account: save }).spent, 0);
});

// ── Shared expenses ──
test("equal parts lose no cent", () => {
  assert.deepEqual(equalParts(1_000, 3), [334, 333, 333]);
  for (const [t, n] of [[1, 3], [9_999, 7], [100, 4]] as const) assert.equal(equalParts(t, n).reduce((a, x) => a + x, 0), t);
});
test("who owes whom: an expense, a friend's one, a loan, a repayment", () => {
  const { db, b } = setup();
  const s = new SharedBook(db, b);
  const [ana, leo] = [s.addPerson("Ana").id, s.addPerson("Léo").id];
  assert.equal(s.addPerson("ana").id, ana); // the same one
  const of = (id: string) => s.state().people.find((p) => p.id === id)!.balance;
  s.add({ kind: "expense", date: "2026-12-01", label: "Pizzas", total: 3_000, payer: "me", between: ["me", ana, leo] });
  s.add({ kind: "expense", date: "2026-12-02", label: "Essence", total: 5_000, payer: ana, between: ["me", ana] });
  assert.deepEqual([of(ana), of(leo)], [-1_500, 1_000]);
  s.add({ kind: "loan", date: "2026-12-03", label: "Dépannage", total: 2_000, payer: "me", parts: [{ person: leo, cents: 2_000 }] });
  s.add({ kind: "settlement", date: "2026-12-04", label: "Remboursement", total: 1_500, payer: "me", parts: [{ person: ana, cents: 1_500 }] });
  s.add({ kind: "settlement", date: "2026-12-05", label: "Remboursement", total: 3_000, payer: leo, parts: [{ person: "me", cents: 3_000 }] });
  assert.deepEqual([of(ana), of(leo), s.state().owedToMe, s.state().owedByMe], [0, 0, 0, 0]);
  const bad = (x: object) => assert.throws(() => s.add({ kind: "expense", date: "2026-12-01", label: "x", total: 100, payer: "me", ...x }), BudgetError);
  bad({ between: ["me"] });
  bad({ parts: [{ person: ana, cents: 99 }] });
  bad({ parts: [{ person: ana, cents: 50 }, { person: ana, cents: 50 }] });
  bad({ payer: ana, between: [ana, leo] });
  bad({ payer: "nobody", between: ["me"] });
  assert.throws(() => s.deletePerson(ana), BudgetError);
});
test("a shared operation: only my part is spending; the repayment is not income; removing it puts all back", () => {
  const { db, b, op } = setup();
  const s = new SharedBook(db, b);
  const ana = s.addPerson("Ana").id;
  const dinner = op("2026-12-03", -4_700, "Bistrot", "restaurants");
  const e = s.add({ kind: "expense", date: "2026-12-03", label: "Bistrot", total: 4_700, payer: "me", between: ["me", ana], operationId: dinner.id });
  assert.deepEqual(b.operation(dinner.id).splits.map((x) => [x.categoryId, x.cents]), [["restaurants", -2_350], [ADVANCES, -2_350]]);
  assert.equal(b.operation(dinner.id).sharedId, e.id);
  assert.equal(b.overview()!.months.at(-1)!.spent, 2_350);
  assert.throws(() => s.add({ kind: "expense", date: "2026-12-03", label: "x", total: 4_700, payer: "me", between: ["me", ana], operationId: dinner.id }), BudgetError);
  assert.throws(() => b.updateOperation(dinner.id, { cents: -5_000, categoryId: "sport" }), BudgetError);
  const back = op("2026-12-08", 2_350, "Virement Ana");
  assert.equal(b.withAmount(2_350)[0]!.id, back.id);
  s.add({ kind: "settlement", date: "2026-12-08", label: "Remboursement", total: 2_350, payer: ana, parts: [{ person: "me", cents: 2_350 }], operationId: back.id });
  assert.equal(b.overview()!.months.at(-1)!.income, 0);
  assert.equal(s.state().people[0]!.balance, 0);
  s.remove(e.id);
  assert.deepEqual([b.operation(dinner.id).splits.length, b.operation(dinner.id).categoryId, b.operation(dinner.id).sharedId], [0, "restaurants", null]);
  // The amount must be the one of the operation, and in the right direction.
  assert.throws(() => s.add({ kind: "expense", date: "2026-12-03", label: "x", total: 4_000, payer: "me", between: ["me", ana], operationId: dinner.id }), BudgetError);
  assert.equal(b.operation(dinner.id).splits.length, 0);
  assert.equal(s.state().entries.length, 1);
});

// ── Alerts ──
test("unusual: far above its category, with enough to compare", () => {
  const past = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, date: "2026-11-01", categoryId: "restaurants", cents: -1_500 - i * 100, label: "x" }));
  const at = (cents: number, categoryId: string | null = "restaurants") => unusual([...past, { id: "n", date: "2026-12-09", categoryId, cents, label: "Gala" }], "2026-12-03");
  assert.deepEqual(at(-9_000).map((u) => [u.id, u.usual]), [["n", 2_000]]);
  assert.equal(at(-5_500).length, 0);
  assert.equal(at(-90_000, "travel").length, 0);
});
test("alerts follow the settings, each fact once", () => {
  const { b, op, types } = setup();
  b.setEnvelope("groceries", { month: "2026-12", amount: 10_000 });
  b.saveSettings({ alertEnvelope: false });
  op("2026-12-05", -9_000, "Marché", "groceries");
  b.checkAlerts();
  assert.deepEqual(types(), []);
  b.saveSettings({ alertEnvelope: true });
  b.checkAlerts();
  assert.deepEqual(types(), ["budget.envelope_low"]);
  op("2026-12-06", -2_000, "Marché", "groceries");
  b.checkAlerts();
  b.checkAlerts();
  assert.deepEqual(types(), ["budget.envelope_low", "budget.envelope_exceeded"]);
});
test("old figures: a reminder, then one a week; a late loan stops once repaid", () => {
  const { db, b, main, clock, types } = setup("2026-10-01");
  b.ingest(main, "csv", "", [row("2026-10-01", -100, "A")]);
  const s = new SharedBook(db, b);
  const leo = s.addPerson("Léo").id;
  s.add({ kind: "loan", date: "2026-10-01", label: "Vélo", total: 5_000, payer: "me", parts: [{ person: leo, cents: 5_000 }], dueDate: "2026-10-10" });
  clock.day = "2026-10-21";
  b.checkAlerts();
  assert.deepEqual(types(), ["budget.loan_due"]);
  clock.day = "2026-10-22";
  b.checkAlerts();
  b.checkAlerts();
  clock.day = "2026-10-25";
  b.checkAlerts();
  assert.equal(types().filter((t) => t === "budget.stale").length, 1);
  clock.day = "2026-10-29";
  b.checkAlerts();
  assert.equal(types().filter((t) => t === "budget.stale").length, 2);
  assert.ok(b.overview()!.summary.attention.some((a) => a.kind === "loan"));
  s.add({ kind: "settlement", date: "2026-10-29", label: "Rendu", total: 5_000, payer: leo, parts: [{ person: "me", cents: 5_000 }] });
  assert.ok(!b.overview()!.summary.attention.some((a) => a.kind === "loan"));
});
test("month ends stay month ends", () => assert.deepEqual([dayOf("2027-02", 31), addMonth("2026-12", 2)], ["2027-02-28", "2027-02"]));
