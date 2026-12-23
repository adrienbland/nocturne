import { createHash } from "node:crypto";

/** Instruction datasets: reading what people paste, and the checks shown before a training. */

export interface Pair {
  prompt: string;
  answer: string;
}
export const LIMITS = { rows: 20_000, field: 8_000, few: 40 };
/** Beyond this, question and answer do not fit in the 512 tokens of a training example (about 3.3 characters each in French). */
export const LONG = 1_650;

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const ASK = ["prompt", "question", "instruction", "front", "recto", "input", "entree", "q", "user", "consigne"];
const REPLY = ["answer", "response", "reponse", "output", "completion", "back", "verso", "sortie", "a", "r", "assistant"];

/** Cells of a CSV text; quotes, doubled quotes and line breaks inside quotes are understood. */
export function parseCsv(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') ((cell += '"'), i++);
      else quoted = false;
    } else if (c === '"' && !cell.trim()) ((quoted = true), (cell = ""));
    else if (c === sep) (row.push(cell), (cell = ""));
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      (row.push(cell), rows.push(row), (row = []), (cell = ""));
    } else cell += c;
  }
  if (cell || row.length) (row.push(cell), rows.push(row));
  return rows.filter((r) => r.some((x) => x.trim()));
}

function fromObject(o: unknown): Pair | null {
  if (!o || typeof o !== "object") return null;
  const r = o as Record<string, unknown>;
  if (Array.isArray(r.messages) || Array.isArray(r.conversations)) {
    const list = (r.messages ?? r.conversations) as { role?: string; from?: string; content?: string; value?: string }[];
    const say = (...who: string[]) => {
      const m = list.find((x) => who.includes(String(x?.role ?? x?.from)));
      return String(m?.content ?? m?.value ?? "");
    };
    const pair = { prompt: say("user", "human"), answer: say("assistant", "gpt") };
    return pair.prompt || pair.answer ? pair : null;
  }
  const keys = Object.keys(r);
  const pick = (names: string[]) => {
    for (const n of names) {
      const k = keys.find((x) => plain(x) === n);
      if (k !== undefined && r[k] != null && typeof r[k] !== "object" && String(r[k]).trim()) return { n, v: String(r[k]) };
    }
    return null;
  };
  const q = pick(ASK);
  const a = pick(REPLY);
  if (!q && !a) return null;
  // The Alpaca format: an instruction, and the text it applies to.
  const extra = q?.n === "instruction" ? pick(["input", "entree"])?.v : undefined;
  return { prompt: extra ? `${q!.v}\n\n${extra}` : (q?.v ?? ""), answer: a?.v ?? "" };
}

/** Reads JSONL, a JSON list, or a table (comma, semicolon or tab). `skipped`: lines that could not be used. */
export function parsePairs(text: string): { pairs: Pair[]; skipped: number; format: "jsonl" | "json" | "table" } {
  const src = text.replace(/^\uFEFF/, "").trim();
  const clean = (list: (Pair | null)[], format: "jsonl" | "json" | "table") => {
    const pairs = list.flatMap((p) => (p && p.prompt.trim() && p.answer.trim() ? [{ prompt: p.prompt.trim().slice(0, LIMITS.field), answer: p.answer.trim().slice(0, LIMITS.field) }] : []));
    return { pairs, skipped: list.length - pairs.length, format };
  };
  if (!src) return { pairs: [], skipped: 0, format: "table" };
  if (src.startsWith("["))
    try {
      const list = JSON.parse(src) as unknown;
      if (Array.isArray(list)) return clean(list.map(fromObject), "json");
    } catch {
      /* not a JSON list */
    }
  if (src.startsWith("{"))
    return clean(
      src
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .map((l) => {
          try {
            return fromObject(JSON.parse(l));
          } catch {
            return null;
          }
        }),
      "jsonl",
    );
  // A table: the separator is the one that cuts the most lines in at least two.
  const head = src.split(/\r?\n/).slice(0, 30);
  const sep = ["\t", ";", ","].map((s) => [s, head.filter((l) => l.includes(s)).length] as const).sort((x, y) => y[1] - x[1])[0]!;
  const rows = parseCsv(src, sep[1] ? sep[0] : "\t");
  const names = (rows[0] ?? []).map(plain);
  let q = names.findIndex((n) => ASK.includes(n));
  let a = names.findIndex((n) => REPLY.includes(n));
  const header = q >= 0 && a >= 0;
  if (!header) ((q = 0), (a = 1));
  return clean(
    rows.slice(header ? 1 : 0).map((r) => ({ prompt: r[q] ?? "", answer: r[a] ?? "" })),
    "table",
  );
}

export const promptKey = (p: string) => createHash("sha1").update(plain(p).replace(/\s+/g, " ")).digest("hex");

/** Which rows are kept for the test: always the same ones, and two copies of a question stay on the same side. */
export function splitRows(rows: { id: number; prompt: string }[], share: number): Set<number> {
  if (rows.length < 5 || share <= 0) return new Set();
  const keyed = rows.map((r) => ({ id: r.id, k: promptKey(r.prompt) })).sort((x, y) => (x.k < y.k ? -1 : x.k > y.k ? 1 : 0));
  let n = Math.max(1, Math.round(rows.length * share));
  while (n < keyed.length && keyed[n]!.k === keyed[n - 1]!.k) n++;
  return new Set(n >= keyed.length ? [] : keyed.slice(0, n).map((x) => x.id));
}

export function checkRows(rows: { id: number; prompt: string; answer: string }[], system = ""): Map<number, ("duplicate" | "long" | "empty")[]> {
  const seen = new Set<string>();
  const out = new Map<number, ("duplicate" | "long" | "empty")[]>();
  for (const r of rows) {
    const issues: ("duplicate" | "long" | "empty")[] = [];
    const k = promptKey(r.prompt);
    if (!r.prompt.trim() || !r.answer.trim()) issues.push("empty");
    else if (seen.has(k)) issues.push("duplicate");
    seen.add(k);
    if (system.length + r.prompt.length + r.answer.length > LONG) issues.push("long");
    if (issues.length) out.set(r.id, issues);
  }
  return out;
}
