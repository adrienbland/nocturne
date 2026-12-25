import assert from "node:assert/strict";
import { X509Certificate, createPrivateKey } from "node:crypto";
import { test } from "node:test";
import { crc32, deflateRawSync } from "node:zlib";
import { openDatabase } from "../src/db/database.js";
import { aiClient, type AiMessage } from "../src/services/ai.js";
import { BudgetAi } from "../src/services/budget-ai.js";
import { isPublic } from "../src/services/budget-bank.js";
import { makeKey } from "../src/services/budget-cert.js";
import { decode, guessMapping, parseCsv, readCsvs, type RawRow } from "../src/services/budget-import.js";
import { SURE } from "../src/services/budget-learn.js";
import { brandOf, merchantOf, shopName, wordOf } from "../src/services/budget-merchants.js";
import { addDays, addMonth, dayOf } from "../src/services/budget-money.js";
import { interest, rateOn, rates } from "../src/services/budget-rates.js";
import { regionOf } from "../src/services/budget-regions.js";
import { Savings } from "../src/services/budget-savings.js";
import { BudgetRegistry, categoryOfActivity, matchShop } from "../src/services/budget-registry.js";
import { BudgetStory } from "../src/services/budget-story.js";
import { readXlsx } from "../src/services/budget-xlsx.js";
import { Budget } from "../src/services/budget.js";
import { EventBus } from "../src/services/events.js";
import { sampleCsv, sampleRows } from "./budget-sample.js";

function setup(today = "2026-12-10") {
  const db = openDatabase(":memory:");
  const clock = { day: today };
  const b = new Budget(db, new EventBus(db), () => new Date(`${clock.day}T12:00:00`));
  const savings = new Savings(db, b);
  const main = b.createAccount({ name: "Courant", kind: "current", openingCents: 100_000, openingDate: "2025-01-01" }).id;
  return { db, b, savings, clock, main };
}
const row = (date: string, cents: number, raw: string): RawRow => ({ date, cents, raw });
const read = (data: Buffer) => {
  const t = parseCsv(decode(data));
  return readCsvs(t, guessMapping(t));
};

// ── Files ──
test("a file with a preamble, labels on several lines and a card with deferred debit", () => {
  const rows = [row("2026-12-01", -4210, "PAIEMENT PAR CARTE X4821 LIDL 2214 REZE 30/11"), row("2026-12-03", 17_300, "VIREMENT EN VOTRE FAVEUR CAF DE LOIRE ATLANTIQUE")];
  const extra = `M. EXEMPLE - Titulaire;\nM. EXEMPLE - Porteur;\n carte n° 1234 56XX XXXX 0099\nEncours débité le 31 décembre 2026;-66,80 €\nDate;Libellé;Débit euros;Crédit euros;\n02/12/2026;FNAC NANTES;66,80;;\n`;
  const [account, card] = read(sampleCsv(rows, "2026-12-10", 1_234_56, extra));
  assert.deepEqual(account!.balance, { cents: 123_456, date: "2026-12-10" });
  assert.deepEqual(account!.rows.map((r) => [r.date, r.cents]), [["2026-12-03", 17_300], ["2026-12-01", -4210]]);
  assert.match(account!.name, /5678$/);
  assert.deepEqual(account!.rows.map((r) => shopName(r.raw, r.cents)), ["CAF", "Lidl"]);
  assert.deepEqual(card!.rows.map((r) => [r.date, r.cents, r.raw]), [["2026-12-02", -6680, "FNAC NANTES"]]);
  assert.notEqual(card!.name, account!.name);
});

function zip(files: Record<string, string>): Buffer {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text));
    const [n, crc, size] = [Buffer.from(name), crc32(Buffer.from(text)), Buffer.byteLength(text)];
    const head = Buffer.alloc(30);
    (head.writeUInt32LE(0x04034b50, 0), head.writeUInt16LE(8, 8), head.writeUInt32LE(crc, 14), head.writeUInt32LE(data.length, 18), head.writeUInt32LE(size, 22), head.writeUInt16LE(n.length, 26));
    const dir = Buffer.alloc(46);
    (dir.writeUInt32LE(0x02014b50, 0), dir.writeUInt16LE(8, 10), dir.writeUInt32LE(crc, 16), dir.writeUInt32LE(data.length, 20), dir.writeUInt32LE(size, 24), dir.writeUInt16LE(n.length, 28), dir.writeUInt32LE(at, 42));
    parts.push(head, n, data);
    list.push(dir, n);
    at += 30 + n.length + data.length;
  }
  const end = Buffer.alloc(22);
  const dir = Buffer.concat(list);
  (end.writeUInt32LE(0x06054b50, 0), end.writeUInt16LE(Object.keys(files).length, 8), end.writeUInt16LE(Object.keys(files).length, 10), end.writeUInt32LE(dir.length, 12), end.writeUInt32LE(at, 16));
  return Buffer.concat([...parts, dir, end]);
}
test("an Excel file: shared and inline texts, dates as numbers, empty cells", () => {
  const strings = ["Date", "Libellé", "Débit euros", "Crédit euros", "PRELEVEMENT EDF &amp; CIE"];
  const s = (r: string, i: number) => `<c r="${r}" t="s"><v>${i}</v></c>`;
  const data = zip({
    "xl/workbook.xml": `<workbook><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/styles.xml": `<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`,
    "xl/sharedStrings.xml": `<sst>${strings.map((x) => `<si><t>${x}</t></si>`).join("")}</sst>`,
    "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1">${s("A1", 0)}${s("B1", 1)}${s("C1", 2)}${s("D1", 3)}</row><row r="2"><c r="A2" s="1"><v>46357</v></c>${s("B2", 4)}<c r="C2"><v>45.5</v></c></row><row r="3"><c r="A3" s="1"><v>46358</v></c><c r="B3" t="inlineStr"><is><t>REMISE</t></is></c><c r="D3"><v>12</v></c></row></sheetData></worksheet>`,
  });
  const t = readXlsx(data);
  const [st] = readCsvs(t, guessMapping(t));
  assert.deepEqual(st!.rows, [row("2026-12-01", -4550, "PRELEVEMENT EDF & CIE"), row("2026-12-02", 1200, "REMISE")]);
});

// ── Sorting by itself ──
test("known shops: named, sorted, with the reason; unknown ones wait", () => {
  const { b, main } = setup();
  b.ingest(main, "csv", "", [row("2026-12-01", -1299, "PRELEVEMENT FREE MOBILE SEPA FMPMT-0001"), row("2026-12-02", -3200, "PAIEMENT PAR CARTE X4821 LIDL 2214 REZE 01/12"), row("2026-12-03", -1500, "PAIEMENT PAR CARTE X4821 ZORGLUB 44 02/12")]);
  const by = new Map(b.operations().items.map((o) => [o.cents, o]));
  assert.deepEqual([by.get(-1299)!.categoryId, by.get(-1299)!.why?.kind, by.get(-1299)!.brand], ["phone", "shop", "Free Mobile"]);
  assert.ok(by.get(-3200)!.confidence! >= SURE);
  assert.deepEqual([by.get(-1500)!.categoryId, b.merchants().length], [null, 1]);
  assert.equal(merchantOf("VIR M LECLERC EDOUARD LOYER"), null); // a person, not the supermarket
  assert.equal(brandOf("PAYPAL *SPOTIFY"), "Spotify");
});
test("a correction teaches: the other operations of the shop follow, and the next ones", () => {
  const { b, main } = setup();
  b.ingest(main, "csv", "", ["2026-10-02", "2026-11-02", "2026-12-02"].map((d) => row(d, -2000, "PAIEMENT PAR CARTE X4821 FNAC NANTES")));
  const [first] = b.operations().items;
  assert.notEqual(first!.categoryId, "studies");
  b.updateOperation(first!.id, { categoryId: "studies" });
  assert.deepEqual(b.operations().items.map((o) => o.categoryId), ["studies", "studies", "studies"]);
  b.ingest(main, "csv", "", [row("2026-12-09", -900, "PAIEMENT PAR CARTE X4821 FNAC NANTES")]);
  assert.deepEqual([b.operations().items[0]!.categoryId, b.operations().items[0]!.why?.kind], ["studies", "same"]);
});
test("the local model: asked once, kept with its reason, only ever a proposal; a broken one is left alone", async () => {
  const { b, main } = setup();
  b.ingest(main, "csv", "", [row("2026-12-02", -1500, "PAIEMENT PAR CARTE X4821 ZORGLUB 44 01/12"), row("2026-12-03", -700, "PAIEMENT PAR CARTE X4821 XYLOKTO 02/12")]);
  const asked: string[] = [];
  const names = b.categories().filter((c) => c.kind !== "transfer").map((c) => c.id);
  const config = { ollamaUrl: "", ollamaModel: "test" };
  const ai = new BudgetAi(b, config, async (m: AiMessage[]) => {
    asked.push(String(m.at(-1)!.content));
    return { text: JSON.stringify({ operations: [{ n: 1, categorie: names.indexOf("sport") + 1, sur: 1, raison: "salle d'escalade" }, { n: 2, categorie: 0, sur: 0.1 }] }), source: "local" } as never;
  });
  assert.equal(ai.state().waiting, 2);
  ai.wake();
  await ai.settled();
  ai.wake();
  await ai.settled();
  assert.equal(asked.length, 1);
  assert.doesNotMatch(asked[0]!, /4821/);
  // A small model proposes: nothing is written until the user agrees.
  const o = b.operations({ q: "xylokto" }).items[0]!;
  assert.deepEqual([o.categoryId, o.proposal?.categoryId, o.proposal?.why.kind, o.proposal?.why.text], [null, "sport", "ai", "salle d'escalade"]);
  assert.ok(o.proposal!.confidence < SURE);
  assert.equal(b.merchants().length, 2); // both still to confirm

  let calls = 0;
  const two = setup();
  two.b.ingest(two.main, "csv", "", [row("2026-12-02", -1500, "CARTE ZORGLUB")]);
  const broken = new BudgetAi(two.b, config, async () => (calls++, Promise.reject(new Error("down"))));
  broken.wake();
  await broken.settled();
  broken.wake();
  await broken.settled();
  assert.equal(calls, 1);
  assert.equal(new BudgetAi(two.b, config).state().on, false);
});

// ── Savings ──
test("interest: the rule of the fortnight, the rate of each date, what is earned and what will be", () => {
  const flat = (moves: { date: string; cents: number }[], start = 0, today = "2026-12-31") => interest({ year: 2026, today, since: "2026-01-01", start, moves, percent: () => 2.4 });
  assert.equal(flat([], 100_000).year, 2400);
  assert.equal(flat([{ date: "2026-01-01", cents: 100_000 }]).year, 2300); // paid in on the 1st: counts from the 16th
  assert.equal(flat([{ date: "2026-12-16", cents: -100_000 }], 100_000).year, 2300); // out on the 16th: that fortnight is lost
  assert.equal(flat([], 100_000, "2026-07-01").earned, 1200);
  const t = rates([{ kind: "livret_a", from: "2027-02-01", percent: 1.9 }]);
  assert.deepEqual(["2026-07-31", "2026-08-01", "2027-02-01"].map((d) => rateOn(t, "livret_a", d)!.percent), [1.5, 1.7, 1.9]);
});
test("a livret given once: the transfers seen on the current account move it, before and after its known balance", () => {
  const { b, savings, clock, main } = setup();
  b.ingest(main, "csv", "", [row("2026-11-29", -12_000, "VIREMENT EMIS WEB VERS LIVRET A"), row("2026-12-05", -5000, "VIREMENT EMIS WEB EPARGNE"), row("2026-12-06", 1700, "INTERETS LIVRET A")]);
  const id = savings.save(null, { name: "Livret A", kind: "livret_a", cents: 300_000, date: "2026-12-01" });
  // The transfer of November was already in the balance; "EPARGNE", with a single place to go, is certain.
  assert.equal(b.account(id).balance, 305_000);
  assert.equal(b.balanceAt(id, "2026-11-28"), 288_000);
  b.ingest(main, "csv", "", [row("2026-12-08", 2000, "VIREMENT EN VOTRE FAVEUR DEPUIS LIVRET A")]);
  assert.equal(b.account(id).balance, 303_000);
  // A second one: a vague transfer is asked, a named one is not.
  const ldds = savings.save(null, { name: "LDDS", kind: "ldds", cents: 0, date: "2026-12-08" });
  b.ingest(main, "csv", "", [row("2026-12-09", -1000, "VIREMENT EMIS WEB EPARGNE"), row("2026-12-09", -4000, "VIREMENT EMIS WEB VERS LDDS")]);
  assert.equal(b.account(ldds).balance, 4000);
  const [doubt, ...rest] = savings.doubts();
  assert.deepEqual([doubt!.cents, doubt!.accounts.length, rest.length], [-1000, 2, 0]);
  savings.settle(doubt!.id, ldds);
  assert.deepEqual([b.account(ldds).balance, savings.doubts().length], [5000, 0]);
  const s = savings.state();
  assert.equal(s.total, 308_000);
  assert.equal(s.accounts.find((a) => a.accountId === ldds)!.room, 1_195_000);
  assert.ok(s.accounts[0]!.expected > 0);
  // In January the interest of the year is written, once.
  clock.day = "2027-01-03";
  const before = b.account(id).balance;
  assert.equal(savings.credit(), 2);
  assert.ok(b.account(id).balance > before);
  assert.equal(savings.credit(), 0);
});
test("a deferred card kept apart is paid by its monthly line", () => {
  const { b, main } = setup();
  const card = b.createAccount({ name: "Carte", kind: "credit" }).id;
  b.ingest(card, "csv", "", [row("2026-11-12", -6680, "FNAC NANTES")]);
  b.ingest(main, "csv", "", [row("2026-11-30", -6680, "PRELEVEMENT CARTE DEBIT DIFFERE NOVEMBRE")]);
  assert.equal(b.account(card).balance, 0);
  assert.equal(b.operations({ status: "transfer" }).total, 2);
});

// ── A whole year and a half ──
test("the invented year and a half: sorted, its subscriptions found, its figures consistent", () => {
  const today = "2026-12-24";
  const { b, db, savings, main } = setup(today);
  savings.save(null, { name: "Livret A", kind: "livret_a", cents: 412_000, date: today });
  const rows = sampleRows(today);
  const [st] = read(sampleCsv(rows, today, 84_512));
  assert.equal(st!.rows.length, rows.length);
  b.ingest(main, "csv", "x.csv", st!.rows, { balance: st!.balance, setOpening: true });
  assert.equal(b.account(main).balance, 84_512);
  const share = b.sortedShare();
  assert.ok(share.sure / share.total > 0.85, `${share.sure} of ${share.total}`);
  assert.ok(b.merchants().some((m) => /kobalt/i.test(m.label)));

  const subs = b.subscriptions();
  const get = (name: string) => subs.items.find((r) => r.brand === name || r.label.includes(name))!;
  assert.deepEqual([get("Netflix").period, get("Free Mobile").rise, get("MAIF").period], ["month", null, "year"]);
  assert.ok(!get("Fnac") && !get("SNCF")); // presents each December, holidays each July
  assert.ok(get("Netflix").status === "detected");
  for (const n of ["Netflix", "Spotify", "Deezer"]) b.saveRecurring(get(n).id, { status: "confirmed" });
  const after = b.subscriptions();
  assert.deepEqual(after.twins.map((t) => t.ids.length), [2]);
  assert.ok(after.hourly! > 500 && after.hourly! < 1500);

  const story = new BudgetStory(db, b);
  const f = story.flow("2026-01-01", "2026-12-24");
  const sum = (l: { cents: number }[]) => l.reduce((n, x) => n + x.cents, 0);
  assert.equal(sum(f.incomes), sum(f.groups) + f.saved + f.left);
  assert.ok(f.saved > 100_000);
  const i = story.insights();
  assert.equal(i.pace.now.length, 24);
  assert.ok(i.changes.length > 0 && i.days.length > 100);
  const y = story.year(2026);
  assert.equal(y.income - y.spent, sum(f.incomes) - sum(f.groups));
  assert.ok(y.most.length === 5 && y.partial);
  assert.equal(y.previous, null); // followed since July 2025 only: nothing fair to compare with
  assert.ok(!/loyer/i.test(y.biggest!.label) && !y.topDay!.labels.some((l) => /loyer/i.test(l)));
  assert.equal(get("Amazon Prime").period, "year"); // paid once, last January
  const days = b.overview().forecast;
  assert.ok(days.every((d) => d.low <= d.likely && d.likely <= d.high));
  assert.ok(days.at(-1)!.high - days.at(-1)!.low >= days[1]!.high - days[1]!.low);
});

test("trial, notice, commitment: the day before which it can be cancelled is said", () => {
  const { b } = setup();
  const r = b.saveRecurring(null, { label: "Assurance vélo", cents: -6000, period: "year", date: "2026-12-30", notice: 15 });
  assert.equal(b.recurring().find((x) => x.id === r.id)!.cancelBy, "2026-12-15");
  b.checkAlerts();
  assert.ok(b.summary()!.attention.some((a) => a.kind === "cancel"));
  b.saveRecurring(r.id, { trialEnd: "2026-12-12" });
  assert.equal(b.recurring().find((x) => x.id === r.id)!.trialEnd, "2026-12-12");
  assert.ok(b.summary()!.attention.some((a) => a.kind === "trial"));
});

// ── Bank ──
test("the certificate matches its key and lasts; regional banks know their departments", async () => {
  const k = await makeKey("Nocturne", new Date("2026-12-24T12:00:00Z"));
  const c = new X509Certificate(k.certificate);
  assert.ok(c.checkPrivateKey(createPrivateKey(k.key)) && c.verify(c.publicKey));
  assert.match(c.subject, /Nocturne/);
  assert.ok(Date.parse(c.validTo) > Date.parse("2035-01-01"));
  assert.deepEqual(regionOf("Crédit Agricole Provence Côte d'Azur").departments, ["04", "06", "83"]);
  assert.deepEqual(regionOf("Crédit Agricole Normandie-Seine").departments, ["27", "76"]);
  assert.deepEqual(regionOf("Caisse d'Épargne Loire Drôme Ardèche").departments, ["07", "26", "42"]);
  assert.deepEqual([regionOf("Banque Populaire Grand Ouest").group, regionOf("BRED").departments[0]], ["Banque Populaire", "02"]);
  assert.deepEqual(regionOf("Boursorama"), { group: null, departments: [] });
  assert.deepEqual(["127.0.0.1", "::ffff:169.254.0.2", "fe80::1", "203.0.113.9", "2001:db8::1"].map(isPublic), [false, false, false, true, true]);
  assert.equal(dayOf(addMonth("2026-01", 1), 31), "2026-02-28");
});

test("own transfers: offered on the card of a transfer, neither spent nor saved, and remembered", () => {
  const { db, b, main } = setup();
  const label = "VIREMENT EMIS WEB M. EXEMPLE CAMILLE";
  const add = (date: string, cents: number, raw: string) => b.createOperation({ accountId: main, date, cents, label: raw }).id;
  const out = add("2026-12-01", -30_000, label);
  const next = add("2026-12-02", -5_000, label);
  add("2026-12-03", -1_200, "PAIEMENT PAR CARTE ZORBLAX 12");
  const cards = b.merchants();
  assert.ok(cards.find((m) => m.raw === label)!.others.includes("moves"));
  assert.ok(!cards.find((m) => /ZORBLAX/.test(m.raw))!.others.includes("moves"));
  b.sortMerchant(cards.find((m) => m.raw === label)!.key, "moves");
  assert.deepEqual([out, next].map((id) => b.operation(id).categoryId), ["moves", "moves"]);
  const story = new BudgetStory(db, b);
  const flow = () => story.flow("2026-12-01", "2026-12-31");
  assert.deepEqual([flow().saved, flow().groups.reduce((n, g) => n + g.cents, 0)], [0, 1_200]);
  b.updateOperation(out, { categoryId: "saving" });
  assert.equal(flow().saved, 30_000);
});

// ── The register of companies ──
const company = (name: string, town: string, activity: string, sign?: string) => ({ nom_complet: name, activite_principale: activity, siege: { libelle_commune: town, activite_principale: activity, liste_enseignes: sign ? [sign] : null } });
test("the register: the name then its town, cut short or not; anything else is not that shop", () => {
  assert.deepEqual([categoryOfActivity("47.30Z"), categoryOfActivity("47.11F"), categoryOfActivity("56.29A"), categoryOfActivity("68.20B"), categoryOfActivity("01.11Z")].map((a) => a && [a.categoryId, a.weak]), [["car", false], ["groceries", false], ["canteen", false], ["rent", true], null]);
  const shop = company("SAS ZORGLUB DISTRIBUTION", "SAINT NAZAIRE", "47.11F");
  assert.deepEqual(matchShop("ZORGLUB DISTRIBUTION ST NAZ", [shop]), { categoryId: "groceries", confidence: 0.92, name: "ZORGLUB DISTRIBUTION" });
  assert.equal(matchShop("ZORGLUB DISTRIBUTION", [shop])!.confidence, 0.65); // the name alone: to confirm
  assert.equal(matchShop("ZORGLUB DISTRIBUTION REZE", [shop])!.confidence, 0.65); // another branch, maybe
  assert.equal(matchShop("ZORGLUB REZE", [company("ZORGLUB", "NANTES", "47.11F")]), null);
  assert.equal(matchShop("LE COMPTOIR REZE", [company("DUVAL", "REZE", "56.10A", "LE COMPTOIR")])!.categoryId, "restaurants");
  // Its annexes and its walls do not change what it sells.
  const annexes = { ...shop, matching_etablissements: [{ libelle_commune: "SAINT NAZAIRE", activite_principale: "68.20B" }, { libelle_commune: "SAINT NAZAIRE", activite_principale: "47.61Z" }] };
  assert.equal(matchShop("ZORGLUB DISTRIBUTION SAINT N", [annexes])!.categoryId, "groceries");
  assert.equal(matchShop("REZE", [company("REZE", "REZE", "68.20B")]), null);
  // Same name, same town, two trades: no answer.
  assert.equal(matchShop("LE COMPTOIR REZE", [company("LE COMPTOIR", "REZE", "56.10A"), company("LE COMPTOIR", "REZE", "47.71Z")]), null);
});

test("the register is asked only the name of shops paid by card, once, and rests when it is not there", async () => {
  const { b, main } = setup();
  b.ingest(main, "csv", "", [
    row("2026-12-02", -1500, "PAIEMENT PAR CARTE X4821 ZORGLUB REZE 01/12"),
    row("2026-12-03", -4000, "VIREMENT EMIS WEB CAMILLE DUVAL"),
    row("2026-12-03", -2500, "PRELEVEMENT XYLOKTO CAMILLE DUVAL"),
    row("2026-12-04", -2500, "RETRAIT PAR CARTE X4821 QUELQUEPART 03/12"),
    row("2026-12-04", 2500, "AVOIR CARTE X4821 BIDULOR 03/12"),
    row("2026-12-05", -3200, "PAIEMENT PAR CARTE X4821 LIDL 2214 REZE 04/12"),
  ]);
  const asked: string[] = [];
  const fetcher = (async (url: string) => {
    asked.push(new URL(url).searchParams.get("q")!);
    return Response.json({ results: [company("ZORGLUB", "REZE", "47.64Z")] });
  }) as unknown as typeof fetch;
  await new BudgetRegistry(b, { shopRegistry: false }, fetcher, async () => {}).wake();
  assert.deepEqual(asked, []);
  const registry = new BudgetRegistry(b, { shopRegistry: true }, fetcher, async () => {});
  await registry.wake();
  await registry.wake();
  assert.deepEqual(asked, ["ZORGLUB REZE"]);
  const o = b.operations({ q: "zorglub" }).items[0]!;
  assert.deepEqual([o.categoryId, o.source, o.confidence, o.why?.kind, o.why?.text], ["sport", "guess", 0.92, "registry", "ZORGLUB"]);

  b.ingest(main, "csv", "", [row("2026-12-06", -900, "PAIEMENT PAR CARTE X4821 BIDULOR REZE 05/12")]);
  let calls = 0;
  const down = new BudgetRegistry(b, { shopRegistry: true }, (async () => (calls++, new Response("", { status: 429 }))) as unknown as typeof fetch, async () => {});
  await down.wake();
  await down.wake();
  assert.equal(calls, 1);
  assert.equal(b.unlisted().length, 1); // asked again later
});

test("a local model is told not to reason before a small question, the gateway is told nothing", async () => {
  const sent: { url: string; effort: unknown }[] = [];
  const f = (async (url: string, init: { body: string }) => {
    sent.push({ url, effort: JSON.parse(init.body).reasoning_effort });
    return url.startsWith("http://gate") ? new Response("{}", { status: 500 }) : Response.json({ choices: [{ message: { content: "{}" } }] });
  }) as unknown as typeof fetch;
  const chat = aiClient({ gatewayUrl: "http://gate", gatewayKey: "", model: "m", ollamaUrl: "http://local", ollamaModel: "l" }, f, { wait: async () => {} })!;
  await chat([{ role: "user", content: "?" }], { think: false });
  await chat([{ role: "user", content: "?" }]);
  assert.deepEqual(sent.map((s) => s.effort), [undefined, "none", undefined, undefined]);
});

test("the pumps of a supermarket, vending machines and loans are known", () => {
  const cat = (raw: string, cents = -1000) => merchantOf(raw, cents)?.category;
  assert.deepEqual(["CARTE SUPER U DAC REZE", "CARTE DAC INTERMARCHE", "CARTE SUPER U REZE", "CARTE SELECTA SAS", "CARTE DISNEY PACKAGES", "CARTE DISNEY PLUS"].map((r) => cat(r)), ["car", "car", "groceries", "canteen", "travel", "streaming"]);
  assert.equal(wordOf("REMBOURSEMENT DE PRET ECHEANCE", -8000)?.categoryId, "loans");
});

test("a subscription is followed when its label changes, and told apart from the rest of the shop", () => {
  const { b, main } = setup("2026-12-20");
  const months = ["07", "08", "09", "10", "11", "12"];
  b.ingest(main, "csv", "", [
    ...months.map((m, i) => row(`2026-${m}-12`, -707, i % 3 ? "PAIEMENT PAR CARTE X4821 SPOTIFY P3D5512E2A R 12/12" : "PAIEMENT PAR CARTE X4821 SPOTIFY FRANCE PARIS 12/12")),
    // One store, two subscriptions under two labels, and purchases at about the same prices.
    ...months.map((m, i) => row(`2026-${m}-14`, -1499, i % 2 ? "PAIEMENT PAR CARTE X4821 APPLE.COM/BILL CORK 13/12" : "PAIEMENT PAR CARTE X4821 APPLE CORK 13/12")),
    ...months.map((m) => row(`2026-${m}-11`, -299, "PAIEMENT PAR CARTE X4821 APPLE CORK 11/12")),
    row("2026-08-11", -129, "PAIEMENT PAR CARTE X4821 APPLE.COM/BILL CORK 10/08"),
    row("2026-10-29", -1499, "PAIEMENT PAR CARTE X4821 APPLE.COM/BILL CORK 28/10"),
    row("2026-10-29", -1299, "PAIEMENT PAR CARTE X4821 APPLE.COM/BILL CORK 28/10"),
    row("2026-12-17", -1499, "PAIEMENT PAR CARTE X4821 APPLE.COM/BILL CORK 16/12"),
    // A coffee every other day is no subscription.
    ...Array.from({ length: 60 }, (_, i) => row(addDays("2026-08-20", i * 2), -140, "PAIEMENT PAR CARTE X4821 SELECTA SAS 01/12")),
  ].sort((x, y) => (x.date < y.date ? -1 : 1)));
  const seen = () => b.recurring().map((r) => [r.label, r.cents, r.nextDate, r.history.length]).sort((x, y) => Number(x[1]) - Number(y[1]));
  const want = [["Apple", -1499, "2027-01-14", 6], ["Spotify", -707, "2027-01-12", 6], ["Apple", -299, "2027-01-11", 6]];
  assert.deepEqual(seen(), want);
  for (const r of b.recurring()) b.saveRecurring(r.id, { status: "confirmed" });
  assert.deepEqual(seen(), want); // the same payments once kept, and nothing proposed twice
  assert.deepEqual(b.subscriptions().twins, []);
});

test("what the user called an own transfer still finds its other half", () => {
  const { b, savings, main } = setup("2026-12-26");
  b.ingest(main, "csv", "", [row("2026-11-03", -8000, "VIREMENT EMIS WEB M. CAMILLE DUVAL"), row("2026-11-20", 3000, "VIREMENT EN VOTRE FAVEUR DE M. CAMILLE DUVAL"), row("2026-11-27", 140_000, "VIREMENT EN VOTRE FAVEUR CAMILLE DUVAL ENVOYE DEPUIS NEOBANQUE")]);
  b.bulkCategory(b.operations({}).items.map((o) => o.id), "moves");
  // A savings account the bank names after its owner: its balance today, and the words of its transfers.
  const id = savings.save(null, { name: "Livret Jeune", kind: "livret_jeune", cents: 5_500, date: "2026-12-26", match: "M CAMILLE DUVAL" });
  assert.deepEqual([b.account(id).balance, b.account(id).openingCents], [5_500, 500]);
  assert.equal(b.operations({ q: "camille" }).items.filter((o) => o.accountId === main && o.transfer).length, 2);
  // The account it came from, linked later.
  const other = b.createAccount({ name: "Néobanque", kind: "current", openingCents: 0, openingDate: "2026-11-01" }).id;
  b.ingest(other, "csv", "", [row("2026-11-26", 150_000, "PAYE NOVEMBRE"), row("2026-11-27", -140_000, "TRANSFERT VERS CAMILLE DUVAL")]);
  assert.ok(b.operations({ q: "neobanque" }).items.find((o) => o.accountId === main)!.transfer);
});

test("the pay one sends oneself is told from the other transfers by its amount", () => {
  const { b, main } = setup();
  b.saveRule({ contains: "CAMILLE DUVAL ENVOYE DEPUIS", categoryId: "moves" });
  b.saveRecurring(null, { label: "Camille Duval envoye depuis neobanque", cents: 140_000, period: "month", date: "2026-12-28", categoryId: "salary" });
  b.ingest(main, "csv", "", [138_000, 1_000, -140_000].map((c, i) => row(`2026-12-0${i + 1}`, c, "VIREMENT VIR INST DE CAMILLE DUVAL ENVOYE DEPUIS NEOBANQUE")));
  assert.deepEqual(b.operations({}).items.map((o) => [o.cents, o.categoryId]).sort((x, y) => Number(x[0]) - Number(y[0])), [[-140_000, "moves"], [1_000, "moves"], [138_000, "salary"]]);
});
