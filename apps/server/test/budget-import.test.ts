import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanLabel, decode, fileKind, guessMapping, labelKey, parseCsv, parseDate, readCsv, readOfx, readQif } from "../src/services/budget-import.js";
import { addMonth, dayOf, daysInMonth, euros, isDay, parseCents, share } from "../src/services/budget-money.js";

test("amounts are read to the cent, whatever the notation", () => {
  const cases: [string, number | null][] = [
    ["1 234,56", 123456],
    ["1.234,56 €", 123456],
    ["1,234.56", 123456],
    ["-12", -1200],
    ["12,00-", -1200],
    ["(4,20)", -420],
    ["+3,5", 350],
    ["1\u202f234,5", 123450],
    ["1.234", 123400],
    [",5", 50],
    ["0,00", 0],
    ["1234567,89", 123456789],
    ["", null],
    ["abc", null],
    ["12/11/2026", null],
  ];
  for (const [s, n] of cases) assert.equal(parseCents(s), n, s);
  // 0.1 + 0.2, or 19.99 × 100: what floats get wrong.
  assert.equal(parseCents("19,99"), 1999);
  for (const [s, n] of [["0,250", 25], ["1234.500", 123450], ["12.345", 1234500], ["1,234,567.80", 123456780], ["0.125", null], ["12,", 1200]] as const) assert.equal(parseCents(s), n, s);
  assert.equal(parseCents("1,15"), 115);
  assert.equal(euros(-123405), "-1\u202f234,05\u00a0€");
  let total = 0;
  for (let i = 1; i <= 31; i++) total += share(10_000, 31, i);
  assert.equal(total, 10_000);
});

test("dates: French order, ISO, two-digit years, impossible days refused", () => {
  assert.equal(parseDate("05/03/2026"), "2026-03-05");
  assert.equal(parseDate("5.3.26"), "2026-03-05");
  assert.equal(parseDate("2026-03-05"), "2026-03-05");
  assert.equal(parseDate("20260305120000.000[+1:CET]"), "2026-03-05");
  assert.equal(parseDate("31/02/2026"), null);
  assert.equal(parseDate("29/02/2028"), "2028-02-29");
  assert.equal(parseDate("total"), null);
  assert.equal(isDay("2026-02-29"), false);
  assert.equal(daysInMonth("2028-02"), 29);
  assert.equal(dayOf("2026-02", 31), "2026-02-28");
  assert.equal(addMonth("2026-01", -1), "2025-12");
  assert.equal(addMonth("2025-12", 14), "2027-02");
});

test("CSV: Windows-1252, preamble, separate debit and credit columns", () => {
  const text = `Téléchargement du 12/12/2026;\r\nCompte de dépôt n° 000;\r\nSolde au 12/12/2026;1 234,56 €\r\n\r\nDate;Date de valeur;Libellé;Débit euros;Crédit euros;\r\n11/12/2026;11/12/2026;CARTE 10/12 CAFÉ DU PORT CB*1234;4,50;;\r\n10/12/2026;10/12/2026;"VIR SEPA RECU /DE ENTREPRISE ""EXEMPLE""; SARL";;1 500,00;\r\n\r\nTotal;;;4,50;1 500,00;\r\n`;
  const buf = Buffer.from([...text].map((c) => (c === "€" ? 0x80 : c.charCodeAt(0))));
  const s = decode(buf);
  assert.match(s, /Débit/);
  assert.equal(fileKind(s), "csv");
  const t = parseCsv(s);
  const m = guessMapping(t);
  assert.deepEqual({ date: m.date, labels: m.labels, amount: m.amount, debit: m.debit, credit: m.credit }, { date: 0, labels: [2], amount: null, debit: 3, credit: 4 });
  const r = readCsv(t, m);
  assert.deepEqual(r.rows.map((x) => [x.date, x.cents]), [["2026-12-11", -450], ["2026-12-10", 150000]]);
  assert.match(r.rows[1]!.raw, /"EXEMPLE"; SARL/);
  assert.deepEqual(r.balance, { cents: 123456, date: "2026-12-12" });
  assert.deepEqual(r.skipped.map((x) => x.line), [9]); // the total, at its real line
});

test("CSV: UTF-8 with BOM, commas, one signed amount, quoted decimals; negative debits", () => {
  const t = parseCsv('\ufeffDate,Libellé,Montant,Devise\n01/12/2026,LOYER,"-450,00",EUR\n02/12/2026,PAIE,"1 200,00",EUR\n');
  const r = readCsv(t, guessMapping(t));
  assert.deepEqual(r.rows, [
    { date: "2026-12-01", cents: -45000, raw: "LOYER" },
    { date: "2026-12-02", cents: 120000, raw: "PAIE" },
  ]);
  const d = parseCsv("Date operation;Libelle;Debit;Credit\n01/12/2026;A;-10,00;\n02/12/2026;B;;20,00\n03/12/2026;C;0,00;5,00\n");
  assert.deepEqual(readCsv(d, guessMapping(d)).rows.map((x) => x.cents), [-1000, 2000, 500]);
});

test("CSV: ISO dates and several label columns; a file without any header", () => {
  const t = parseCsv('dateOp;dateVal;label;category;supplierFound;amount;comment;accountNum;accountbalance\n2026-12-03;2026-12-03;"CARTE 02/12/26 LIBRAIRIE CB*1111";"Livres";"librairie";-12,90;;000;"100.00"\n');
  const m = guessMapping(t);
  assert.deepEqual([m.date, m.labels, m.amount], [0, [2], 5]);
  const n = parseCsv("03/12/2026;PRLV FOURNISSEUR;-12,90\n04/12/2026;VIR REMBOURSEMENT;30,00\n");
  assert.deepEqual(readCsv(n, guessMapping(n)).rows.map((x) => x.cents), [-1290, 3000]);
});

test("OFX 1 (SGML, unclosed tags) and OFX 2 (XML), several accounts, balances", () => {
  const tx = (id: string, amt: string, name: string, memo = "") => `<STMTTRN>\n<TRNTYPE>DEBIT\n<DTPOSTED>20261203120000\n<TRNAMT>${amt}\n<FITID>${id}\n<NAME>${name}\n${memo && `<MEMO>${memo}\n`}</STMTTRN>\n`;
  const sgml = `OFXHEADER:100\nDATA:OFXSGML\nCHARSET:1252\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>EUR\n<BANKACCTFROM><ACCTID>00001234\n</BANKACCTFROM><BANKTRANLIST>\n${tx("A1", "-12.50", "CAFE &amp; CO")}${tx("A2", "+1500,00", "VIR", "SALAIRE")}</BANKTRANLIST><LEDGERBAL><BALAMT>250.10\n<DTASOF>20261205\n</LEDGERBAL></STMTRS></STMTTRNRS><STMTTRNRS><STMTRS><ACCTID>00005678\n${tx("B1", "-3.000", "X")}</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  assert.equal(fileKind(sgml), "ofx");
  const [a, b] = readOfx(sgml);
  assert.deepEqual(a!.rows, [
    { date: "2026-12-03", cents: -1250, raw: "CAFE & CO", bankId: "A1" },
    { date: "2026-12-03", cents: 150000, raw: "VIR SALAIRE", bankId: "A2" },
  ]);
  assert.deepEqual(a!.balance, { cents: 25010, date: "2026-12-05" });
  assert.equal(b!.name, "••5678");
  assert.equal(b!.rows[0]!.cents, -300);
  const xml = `<?xml version="1.0"?><?OFX OFXHEADER="200"?><OFX><STMTRS><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261203</DTPOSTED><TRNAMT>-9.99</TRNAMT><FITID>Z</FITID><NAME><![CDATA[A & B]]></NAME></STMTTRN></BANKTRANLIST></STMTRS></OFX>`;
  assert.deepEqual(readOfx(xml)[0]!.rows, [{ date: "2026-12-03", cents: -999, raw: "A & B", bankId: "Z" }]);
});

test("QIF: French dates, month-first dates when the file proves it, other sections left out", () => {
  const r = readQif("!Account\nNCompte\n^\n!Type:Bank\nD03/12/2026\nT-1 200,50\nPLOYER\nMDECEMBRE\n^\nD04/12'26\nT15.00\nPREMISE\n^\n!Type:Cat\nNCourses\n^\n");
  assert.deepEqual(r.rows, [
    { date: "2026-12-03", cents: -120050, raw: "LOYER DECEMBRE" },
    { date: "2026-12-04", cents: 1500, raw: "REMISE" },
  ]);
  assert.equal(readQif("!Type:Bank\nD12/25/2026\nT1.00\nPA\n^\nD12/03/2026\nT1.00\nPB\n^\n").rows[1]!.date, "2026-12-03");
});

test("labels are cleaned, and keep a stable key from month to month", () => {
  assert.equal(cleanLabel("CARTE 12/11 CARREFOUR CB*1234"), "Carrefour");
  assert.equal(cleanLabel("PRLV SEPA FREE MOBILE ECH/051126 ID EMETTEUR/FR12ZZZ123456 MDT/FM-123 REF/99"), "Free Mobile");
  assert.equal(cleanLabel("VIR SEPA RECU /DE EXEMPLE SAS /MOTIF SALAIRE 11/2026"), "Exemple SAS Salaire");
  assert.equal(cleanLabel("PRLV SEPA RESIDENCE EXEMPLE LOYER REF 8811"), "Residence Exemple Loyer");
  assert.equal(cleanLabel("CARTE 08/11 BOUTIQUE EXEMPLE PAYLI45087"), "Boutique Exemple");
  assert.equal(cleanLabel("VIREMENT"), "Virement");
  assert.equal(cleanLabel("CARTE 03/11/26 MCDONALD'S 7 CB*9876"), "Mcdonald's");
  assert.equal(cleanLabel("Café de la gare"), "Café de la gare");
  assert.equal(cleanLabel(""), "Sans libellé");
  assert.equal(labelKey("VIR SEPA RECU /DE ENTREPRISE EXEMPLE /MOTIF SALAIRE NOVEMBRE 2026"), labelKey("VIR SEPA RECU /DE ENTREPRISE EXEMPLE /MOTIF SALAIRE DECEMBRE 2026"));
});
