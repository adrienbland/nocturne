import type { NewWord } from "@nocturne/shared";

/** A pasted list: CSV, TSV, semicolons, or the text export of Anki. Columns: word, translation, example, its translation. */

const MAX_ROWS = 2000;
const LIMIT = 500;

const plain = (s: string) =>
  s
    .replace(/<br\s*\/?>|<\/(?:div|p|li)>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/\[sound:[^\]]*\]/g, "")
    .replace(/\{\{c\d+::(.*?)(?:::[^}]*)?\}\}/g, "$1")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LIMIT);

/** Fields between quotes may hold the separator, line breaks and doubled quotes. */
export function parseRows(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = "";
    } else if (text.startsWith(sep, i)) {
      row.push(cell);
      cell = "";
      i += sep.length - 1;
    } else if (c === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows.filter((r) => r.some((x) => x.trim()));
}

const NAMED: Record<string, string> = { tab: "\t", comma: ",", semicolon: ";", pipe: "|", space: " ", colon: ":" };
const HEADER = /^(?:word|term|front|mot|terme|recto|english|anglais|espagnol|allemand)$/i;

function guessSeparator(lines: string[]): string {
  // The separator found on most lines; a comma only when nothing else is, it is common inside sentences.
  for (const s of ["\t", ";", "|", " = ", " - ", " : ", ","]) if (lines.filter((l) => l.includes(s)).length >= Math.max(1, lines.length * 0.6)) return s;
  return "\t";
}

export function parseList(text: string): { words: NewWord[]; skipped: number } {
  let body = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  let sep = "";
  // Anki's export starts with "#separator:tab", "#html:true", "#tags column:3", "#notetype column:1"…
  const aside = new Set<number>();
  while (/^#[a-z ]+:/i.test(body)) {
    const end = body.indexOf("\n");
    const line = end < 0 ? body : body.slice(0, end);
    const [, key, value] = /^#([a-z ]+):(.*)$/i.exec(line)!;
    if (key!.toLowerCase() === "separator") sep = NAMED[value!.trim().toLowerCase()] ?? value!.trim();
    const col = /^(?:guid|notetype|deck|tags) column$/i.test(key!) ? Number(value) : 0;
    if (col > 0) aside.add(col - 1);
    body = end < 0 ? "" : body.slice(end + 1);
  }
  // Quoted fields are left out of the guess: they hold separators and line breaks of their own.
  sep ||= guessSeparator(body.replace(/"(?:[^"]|"")*"/g, '""').split("\n").filter((l) => l.trim()).slice(0, 50));
  const words: NewWord[] = [];
  let skipped = 0;
  parseRows(body, sep)
    .slice(0, MAX_ROWS)
    .forEach((r, i) => {
      const [term = "", translation = "", example = "", exampleTranslation = ""] = r.filter((_, c) => !aside.has(c)).map(plain);
      if (i === 0 && HEADER.test(term)) return;
      if (!term || !translation) skipped++;
      else words.push({ term, translation, ...(example ? { example } : {}), ...(exampleTranslation ? { exampleTranslation } : {}) });
    });
  return { words, skipped };
}

/** Where the word stands in its example: exactly, without its article, or as a longer form of it ("look" in "looked"). */
export function findGap(term: string, example: string): string {
  if (!example) return "";
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const t of term.split(/\s*[;/]\s*/)) {
    const bare = t.replace(/\s*\([^)]*\)/g, "").trim();
    const root = bare.replace(/^(?:to|the|an?|el|la|los|las|der|die|das|il|lo|gli|le|l')\s+/i, "");
    for (const [s, end] of [
      [bare, ""],
      [root, ""],
      [root.length > 3 ? root : "", "\\p{L}{0,3}"],
      [root.length > 4 ? root.replace(/[ey]$/, "") : "", "\\p{L}{0,3}"],
    ] as const) {
      const m = s && new RegExp(`(?<!\\p{L})${esc(s)}${end}(?!\\p{L})`, "iu").exec(example);
      if (m) return m[0];
    }
  }
  return "";
}
