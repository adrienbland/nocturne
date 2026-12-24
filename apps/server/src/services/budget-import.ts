import type { BudgetFileKind, BudgetMapping } from "@nocturne/shared";
import { isDay, norm, parseCents } from "./budget-money.js";

/** Reads what French banks export: CSV of every shape, OFX/QFX (SGML and XML), QIF. */

export interface RawRow {
  date: string;
  cents: number;
  raw: string;
  /** The bank's own identifier, when the format has one. */
  bankId?: string;
}
export interface Statement {
  name: string;
  rows: RawRow[];
  skipped: { line: number; text: string }[];
  balance: { cents: number; date: string } | null;
}

/** UTF-8 when it is valid UTF-8, else Windows-1252 (what most banks still write). */
export function decode(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder("utf-16le").decode(buf);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

export function fileKind(text: string): BudgetFileKind {
  if (/<OFX>/i.test(text.slice(0, 20_000))) return "ofx";
  if (/^\s*!(Type|Account|Option)/im.test(text.slice(0, 2_000))) return "qif";
  return "csv";
}

// ── Dates ──
type Order = "dmy" | "mdy";
function parts(s: string): [number, number, number] | null {
  const m = /^(\d{1,2})[/.\- ](\d{1,2})[/.\-' ]\s*(\d{2}|\d{4})(?:[ T].*)?$/.exec(s.trim());
  return m ? [Number(m[1]), Number(m[2]), m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3])] : null;
}
const iso = (y: number, m: number, d: number) => {
  const s = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isDay(s) ? s : null;
};
export function parseDate(raw: string, order: Order = "dmy"): string | null {
  const s = raw.trim();
  const y = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})(?:$|[T\s\d[])/.exec(s);
  if (y) return iso(Number(y[1]), Number(y[2]), Number(y[3]));
  const p = parts(s);
  if (!p) return null;
  return order === "dmy" ? iso(p[2], p[1], p[0]) : iso(p[2], p[0], p[1]);
}
/** Day first, unless the file itself proves the contrary. */
function dateOrder(samples: string[]): Order {
  const all = samples.map(parts).filter((p) => p !== null);
  return all.some((p) => p[1] > 12) && !all.some((p) => p[0] > 12) ? "mdy" : "dmy";
}

// ── CSV ──
export interface CsvTable {
  rows: string[][];
  /** Line of the file each row starts on. */
  lines: number[];
}
function splitCsv(text: string, sep: string): CsvTable {
  const rows: string[][] = [];
  const lines: number[] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRow = () => {
    row.push(cell.trim());
    if (row.some(Boolean)) (rows.push(row), lines.push(start));
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\n") line++;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') ((cell += '"'), i++);
      else quoted = false;
    } else if (c === '"' && !cell.trim()) ((quoted = true), (cell = ""));
    else if (c === sep) (row.push(cell.trim()), (cell = ""));
    else if (c === "\n") (endRow(), (start = line));
    else if (c !== "\r") cell += c;
  }
  endRow();
  return { rows, lines };
}
/** The separator that gives the most lines of the same width (3 columns or more). */
export function parseCsv(text: string): CsvTable {
  const clean = text.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
  let best: CsvTable = { rows: [], lines: [] };
  let bestScore = -1;
  for (const sep of [";", "\t", ",", "|"]) {
    const t = splitCsv(clean, sep);
    const widths = new Map<number, number>();
    for (const r of t.rows) if (r.length > 1) widths.set(r.length, (widths.get(r.length) ?? 0) + 1);
    let score = 0;
    for (const [w, n] of widths) score = Math.max(score, n * (w >= 3 ? 10 : 1) + Math.min(w, 9));
    if (score > bestScore) ((best = t), (bestScore = score));
  }
  return best;
}

const HEAD = {
  date: /^(DATE|DATE (DE )?(L )?(OPERATION|COMPTABLE|COMPTABILISATION|TRANSACTION)|DATE OP|DATEOP|DATE D OPERATION|TRANSACTION DATE|BOOKING DATE|DATE DE DEBUT|STARTED DATE|COMPLETED DATE)$/,
  dateLoose: /DATE|JOUR/,
  label: /LIBELLE|LABEL|DESCRIPTION|OPERATION|INTITULE|DETAIL|NATURE|MOTIF|PAYEE|TIERS|BENEFICIAIRE|INFORMATION/,
  debit: /DEBIT|SORTIE|DEPENSE/,
  credit: /CREDIT|ENTREE|RECETTE/,
  amount: /MONTANT|AMOUNT|VALEUR EN EUR|^EUR$|^EUROS$/,
  no: /SOLDE|BALANCE|DEVISE|CURRENCY|CATEGORIE|CATEGORY|COMPTE|ACCOUNT|TYPE|REFERENCE|POINTAGE|COMMISSION|FRAIS|FEE/,
};

/** Finds the header line (after any preamble) and what each column holds; falls back on the content. */
export function guessMapping(t: CsvTable): BudgetMapping {
  for (let r = 0; r < Math.min(40, t.rows.length); r++) {
    const heads = t.rows[r]!.map(norm);
    if (heads.length < 3) continue;
    const find = (re: RegExp, skip = HEAD.no) => heads.findIndex((h) => re.test(h) && !skip.test(h));
    const debit = find(HEAD.debit, /SOLDE|DATE/);
    const credit = find(HEAD.credit, /SOLDE|DATE/);
    const amount = find(HEAD.amount);
    let date = heads.findIndex((h) => HEAD.date.test(h));
    if (date < 0) date = heads.findIndex((h) => HEAD.dateLoose.test(h) && !/VALEUR/.test(h));
    if (date < 0 || (amount < 0 && (debit < 0 || credit < 0 || debit === credit))) continue;
    const labels = heads.flatMap((h, i) => (HEAD.label.test(h) && !HEAD.no.test(h) && !/DATE/.test(h) && ![amount, debit, credit].includes(i) ? [i] : []));
    // "Libellé simplifié" and "Libellé opération" say the same thing: the fullest column first, one is enough.
    const width = (c: number) => t.rows.slice(r + 1, r + 40).reduce((n, row) => n + (row[c]?.length ?? 0), 0);
    const best = labels.filter((c) => width(c) > 0).sort((a, b) => Number(/LIBELLE|LABEL|DESCRIPTION/.test(heads[b]!)) - Number(/LIBELLE|LABEL|DESCRIPTION/.test(heads[a]!)) || width(b) - width(a));
    const both = debit >= 0 && credit >= 0 && debit !== credit;
    return { headerRow: r, date, labels: best.slice(0, 1), amount: both ? null : amount, debit: both ? debit : null, credit: both ? credit : null };
  }
  return byContent(t);
}
function byContent(t: CsvTable): BudgetMapping {
  const body = t.rows.slice(0, 200);
  const cols = Math.max(0, ...body.map((r) => r.length));
  const rate = (c: number, ok: (s: string) => boolean) => body.filter((r) => r[c] && ok(r[c]!)).length;
  const top = (ok: (s: string) => boolean, not: number[] = []) => {
    let best = -1;
    for (let c = 0; c < cols; c++) if (!not.includes(c) && rate(c, ok) > (best < 0 ? 0 : rate(best, ok))) best = c;
    return best;
  };
  const date = top((s) => parseDate(s) !== null);
  const amount = top((s) => parseCents(s) !== null && /[.,]\d{2}\b/.test(s), [date]);
  const letters = (c: number) => body.reduce((n, r) => n + norm(r[c] ?? "").replace(/[^A-Z]/g, "").length, 0);
  let label = -1;
  for (let c = 0; c < cols; c++) if (c !== date && c !== amount && (label < 0 || letters(c) > letters(label))) label = c;
  const first = body.findIndex((r) => date >= 0 && parseDate(r[date] ?? "") !== null);
  return { headerRow: Math.max(-1, first - 1), date: Math.max(0, date), labels: label < 0 ? [] : [label], amount: Math.max(0, amount), debit: null, credit: null };
}

/**
 * One file may hold several accounts one after the other, each with its own preamble and the same header
 * line (Crédit Agricole does), and the purchases of a card with deferred debit after the account that pays it.
 */
export function readCsvs(t: CsvTable, m: BudgetMapping): Statement[] {
  if (m.headerRow < 0) return [readCsv(t, m)];
  const head = t.rows[m.headerRow]!.join("|");
  const dated = (r: string[]) => parseDate(r[m.date] ?? "") !== null && r.filter(Boolean).length > 1;
  const starts = t.rows.flatMap((r, i) => (i >= m.headerRow && r.join("|") === head ? [i] : []));
  return starts.map((start, k) => {
    const next = starts[k + 1] ?? t.rows.length;
    // What follows the last dated line introduces the next account.
    let end = next;
    if (starts.length > 1 || t.rows.length > start + 1) while (end > start + 1 && !dated(t.rows[end - 1]!) && !t.rows[end - 1]!.some((c, i) => i !== m.date && [m.amount, m.debit, m.credit].includes(i) && parseCents(c) !== null)) end--;
    let from = start;
    while (from > (k ? starts[k - 1]! + 1 : 0) && !dated(t.rows[from - 1]!)) from--;
    const preamble = t.rows.slice(from, start);
    const s = readCsv({ rows: [...preamble, ...t.rows.slice(start, end)], lines: [...t.lines.slice(from, start), ...t.lines.slice(start, end)] }, { ...m, headerRow: preamble.length });
    return { ...s, name: accountName(preamble) };
  });
}
/** "Compte courant carte n° 84052696798" → "Compte courant ••6798". */
function accountName(preamble: string[][]): string {
  for (const r of [...preamble].reverse()) {
    const x = /^(.*?)(?:\bcarte\s+)?n°\s*([\dX ]{4,})/i.exec(r.join(" ").trim());
    if (x) return `${x[1]!.trim() || "Carte"} ••${x[2]!.replace(/\s/g, "").slice(-4)}`;
  }
  return "";
}

export function readCsv(t: CsvTable, m: BudgetMapping): Statement {
  const body = t.rows.slice(m.headerRow + 1);
  const order = dateOrder(body.map((r) => r[m.date] ?? ""));
  const out: Statement = { name: "", rows: [], skipped: [], balance: csvBalance(t.rows.slice(0, m.headerRow + 1)) };
  body.forEach((r, i) => {
    const date = parseDate(r[m.date] ?? "", order);
    let cents: number | null = null;
    if (m.debit !== null || m.credit !== null) {
      const d = m.debit === null ? null : parseCents(r[m.debit] ?? "");
      const c = m.credit === null ? null : parseCents(r[m.credit] ?? "");
      if (d !== null || c !== null) cents = Math.abs(c ?? 0) - Math.abs(d ?? 0);
    } else if (m.amount !== null) cents = parseCents(r[m.amount] ?? "");
    const raw = m.labels.map((c) => r[c] ?? "").filter(Boolean).join(" ").replace(/\s+/g, " ");
    if (date && cents) out.rows.push({ date, cents, raw });
    else if (!(date && cents === 0)) out.skipped.push({ line: t.lines[m.headerRow + 1 + i]!, text: r.filter(Boolean).join(" · ").slice(0, 140) });
  });
  return out;
}
/** "Solde au 12/11/2026 ; 1 234,56" somewhere above the header. */
function csvBalance(preamble: string[][]): Statement["balance"] {
  for (const r of preamble) {
    const line = r.join(" ");
    if (!/SOLDE/.test(norm(line))) continue;
    const date = /\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2}(?!\d))/.exec(line)?.[0];
    const amounts = line.replace(date ?? "", " ").match(/[-+]?\d[\d\s\u00a0\u202f.]*[.,]\d{2}(?!\d)/g);
    const day = date && parseDate(date);
    const cents = amounts?.length === 1 ? parseCents(amounts[0]!) : null;
    if (day && cents !== null) return { cents, date: day };
  }
  return null;
}

// ── OFX ──
const entities = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Math.min(0x10ffff, Number(d))))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
/** A leaf: closed ("<A>x</A>", OFX 2) or not ("<A>x", OFX 1). */
const leaf = (block: string, tag: string) => {
  const m = new RegExp(`<${tag}>((?:<!\\[CDATA\\[[\\s\\S]*?\\]\\]>|[^<\\r\\n])*)`, "i").exec(block);
  return m ? entities(m[1]!) : "";
};
const ofxCents = (s: string) => parseCents(s.replace(/([.,]\d\d)0+$/, "$1").replace(/([.,]\d)0{2,}$/, "$1"));

export function readOfx(text: string): Statement[] {
  const blocks = text.split(/<(?:CC)?STMTRS>/i).slice(1);
  return (blocks.length ? blocks : [text]).map((b) => {
    const acct = leaf(b, "ACCTID");
    const s: Statement = { name: acct ? `••${acct.slice(-4)}` : "", rows: [], skipped: [], balance: null };
    b.split(/<STMTTRN>/i).slice(1).forEach((x, i) => {
      const tx = x.split(/<\/STMTTRN>|<\/BANKTRANLIST>|<LEDGERBAL>/i)[0]!;
      const date = parseDate(leaf(tx, "DTPOSTED") || leaf(tx, "DTUSER"));
      const cents = ofxCents(leaf(tx, "TRNAMT"));
      const name = leaf(tx, "NAME") || leaf(tx, "PAYEE");
      const memo = leaf(tx, "MEMO");
      const raw = !memo || norm(name).includes(norm(memo)) ? name : norm(memo).includes(norm(name)) ? memo : `${name} ${memo}`;
      const bankId = leaf(tx, "FITID");
      if (date && cents) s.rows.push({ date, cents, raw, ...(bankId ? { bankId } : {}) });
      else if (cents !== 0) s.skipped.push({ line: i + 1, text: `${leaf(tx, "DTPOSTED")} ${leaf(tx, "TRNAMT")} ${raw}`.slice(0, 140) });
    });
    const led = /<LEDGERBAL>([\s\S]*)/i.exec(b)?.[1] ?? "";
    const cents = led ? ofxCents(leaf(led, "BALAMT")) : null;
    const date = led ? parseDate(leaf(led, "DTASOF")) : null;
    if (cents !== null && date) s.balance = { cents, date };
    return s;
  });
}

// ── QIF ──
export function readQif(text: string): Statement {
  const out: Statement = { name: "", rows: [], skipped: [], balance: null };
  const recs: { line: number; f: Record<string, string> }[] = [];
  let on = true;
  let cur: Record<string, string> = {};
  let start = 1;
  text.replace(/^\ufeff/, "").split(/\r\n|\n|\r/).forEach((l, i) => {
    if (/^!/.test(l)) {
      on = /^!Type:\s*(Bank|CCard|Cash|Oth)/i.test(l);
      cur = {};
      start = i + 2;
    } else if (l.startsWith("^")) {
      if (on && Object.keys(cur).length) recs.push({ line: start, f: cur });
      cur = {};
      start = i + 2;
    } else if (l && !(l[0]! in cur)) cur[l[0]!] = l.slice(1).trim();
  });
  if (on && cur.D) recs.push({ line: start, f: cur });
  const order = dateOrder(recs.map((r) => r.f.D ?? ""));
  for (const { line, f } of recs) {
    const date = parseDate(f.D ?? "", order);
    const cents = parseCents(f.T ?? f.U ?? "");
    const raw = [f.P, f.M && f.M !== f.P ? f.M : ""].filter(Boolean).join(" ");
    if (date && cents) out.rows.push({ date, cents, raw });
    else if (cents !== 0) out.skipped.push({ line, text: Object.values(f).join(" · ").slice(0, 140) });
  }
  return out;
}

// ── Labels ──
const NOISE: RegExp[] = [
  /\/\s*(DE|MOTIF|LIBELLE)\b/gi,
  /\b(FACTURE|FACT)\s+(CARTE|CB)\b/gi,
  /\b(PAIEMENT|ACHAT|ACHATS|RETRAIT|REMBOURST|REMBOURSEMENT|AVOIR|OPERATION|OP)\s+(PAR\s+)?(CARTE|CB)\b(\s+(BANCAIRE|SANS CONTACT))?/gi,
  /\b(PRLV|PRELEVEMENT|PRELEVT|PRELV)(\s+(SEPA|EUROPEEN|RECU|DE|EMIS))*\b/gi,
  /\b(VIR|VIREMENT|VRT)(\s+(SEPA|INST|INSTANTANE|INSTANT|RECU|EMIS|EUROPEEN|PERMANENT|EN VOTRE FAVEUR|FAVEUR|TIERS|DE|WEB|VERS))*\b/gi,
  /\bRETRAIT\s+(AU\s+)?(DISTRIBUTEUR|DAB|GAB)\b(?=\s*\S)/gi,
  /\b(CARTE|CB|PSC|SANS CONTACT|TPE)\b(?=[\s*]*[X\d]|$)/gi,
  /\bCB\s*\*+\s*\d*/gi,
  /\b(CARTE|CB|PSC)\b/gi,
  /\b(ID EMETTEUR|EMETTEUR|MDT|RUM|ICS|REF|REFERENCE|NUM|ECH|MOTIF|LIB|MANDAT|ID|N)\s*[/:.°]+\s*\S*/gi,
  /\b(DU\s+|LE\s+)?\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b/gi,
  /\b(0?[1-9]|1[0-2])[/.-]20\d{2}\b/g,
  /\b(DU|LE)\s+\d{4,8}\b/gi,
  /[X*]{2,}\d*/gi,
  /\b[X*]\d{3,}\b/gi,
  /\b\d{1,2}H\d{2}\b/gi,
  /\b[A-Z]*\d[A-Z\d]{4,}\b/gi,
  /\b\d{3,}\b/g,
  /\b\d+[.,]\d{2}\s*(EUR|€)?/gi,
  /(?<=\p{L}\s+)\d{1,2}(?=[\s*]*$)/gu,
  /\b(REF|REFERENCE)\s*$/gi,
];
const MONTHS = /^(JANVIER|FEVRIER|MARS|AVRIL|MAI|JUIN|JUILLET|AOUT|SEPTEMBRE|OCTOBRE|NOVEMBRE|DECEMBRE|JANV|FEV|AVR|JUIL|SEPT|OCT|NOV|DEC)$/;
const KEEP_UPPER = new Set(["SNCF", "EDF", "RATP", "CAF", "SFR", "LCL", "BNP", "CIC", "KFC", "IKEA", "TCL", "GMF", "MMA", "SA", "SAS", "UGC", "FDJ", "BP", "TGV", "DAB", "FR", "CPAM", "MGEN", "MAIF", "MACIF", "PEL", "LDD", "USA", "CROUS"]);

/** "CARTE 12/11 CARREFOUR CB*1234" → "Carrefour". The original is kept beside. */
export function cleanLabel(raw: string): string {
  let s = ` ${raw.replace(/\s+/g, " ")} `;
  // Nothing useful left after the removal of one pattern: it was the label itself ("VIREMENT").
  for (const re of NOISE) {
    const next = s.replace(re, " ");
    if (/[a-zà-ÿ]{2}/i.test(next)) s = next;
  }
  s = s.replace(/[*_|/\\;:]+/g, " ").replace(/(^|\s)[-+.,'°]+(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return raw.trim().slice(0, 80) || "Sans libellé";
  // Only labels in capitals are recased.
  if (s !== s.toUpperCase()) return s.slice(0, 80);
  return s
    .split(" ")
    .map((w) => (KEEP_UPPER.has(w) ? w : w.toLowerCase().replace(/(^|[-.&]|['’](?=\p{L}{2}))(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())))
    .join(" ")
    .slice(0, 80);
}
const keys = new Map<string, string>();
/** What stays the same from one payment to the next: used to group and to learn. Remembered: the same labels come back all the time. */
export function labelKey(raw: string): string {
  let k = keys.get(raw);
  if (k === undefined) {
    if (keys.size > 40_000) keys.clear();
    keys.set(raw, (k = makeKey(raw)));
  }
  return k;
}
function makeKey(raw: string): string {
  const words = norm(cleanLabel(raw)).split(" ");
  const kept = words.filter((w) => !/\d/.test(w) && w.length > 1 && !MONTHS.test(w));
  return (kept.length ? kept : words).join(" ");
}
