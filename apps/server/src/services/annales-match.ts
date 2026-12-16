/**
 * Matching questions ("Question d'association") of Moodle exports: a two-column table, element
 * on the left, expected answer on the right. Plain text mixes the columns, so they are read from
 * the words' positions (`pdftotext -bbox-layout`).
 */

export interface MatchQuestion {
  question: string;
  pairs: { left: string; right: string }[];
  explain: string;
}

interface Word {
  x: number;
  right: number;
  text: string;
}
interface Line {
  y: number;
  bottom: number;
  x: number;
  right: number;
  text: string;
  words: Word[];
}

const PAGE_GAP = 100_000;
const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");

const LINE = /<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/line>/g;
const WORD = /<word xMin="([\d.]+)" yMin="[\d.]+" xMax="([\d.]+)"[^>]*>([^<]*)<\/word>/g;

/** Every line of the document, top to bottom, pages one after the other. */
export function bboxLines(xml: string): Line[] {
  const out: Line[] = [];
  xml
    .split(/<page\b/)
    .slice(1)
    .forEach((page, p) => {
      for (const m of page.matchAll(LINE)) {
        const words = [...m[5]!.matchAll(WORD)]
          .map((w) => ({ x: Number(w[1]), right: Number(w[2]), text: decode(w[3]!).replace(/[-]/g, "") }))
          .filter((w) => w.text);
        const text = words
          .map((w) => w.text)
          .join(" ")
          .trim();
        if (text) out.push({ x: Number(m[1]), y: p * PAGE_GAP + Number(m[2]), right: Number(m[3]), bottom: p * PAGE_GAP + Number(m[4]), text, words });
      }
    });
  // Reading order: rows top to bottom, then left to right.
  return out.sort((a, b) => (Math.abs(a.y - b.y) < 3 ? a.x - b.x : a.y - b.y));
}

const clean = (s: string) => s.replace(/[ \t]+/g, " ").trim();

export function parseMatches(xml: string): MatchQuestion[] {
  const lines = bboxLines(xml);
  const title = lines[0]?.text ?? "";
  // Page furniture: the title repeated at the top, "3/10" at the bottom.
  const body = lines.filter((l) => l.text !== title && !/^\d+\/\d+$/.test(l.text));
  const starts = body.flatMap((l, i) => (/^Question \d+\b/.test(l.text) ? [i] : []));
  const out: MatchQuestion[] = [];
  for (const [k, s] of starts.entries()) {
    const block = body.slice(s, starts[k + 1] ?? body.length);
    if (!block.slice(0, 3).some((l) => /Question d'association/.test(l.text))) continue;
    const q = matchQuestion(block.slice(1).filter((l) => !/^Question d'association$/.test(l.text)));
    if (q) out.push(q);
  }
  return out;
}

/** The empty vertical band between the two columns: the last one before the answers' header. */
function gutter(zone: Line[], answerX: number): number {
  const words = zone.flatMap((l) => l.words);
  if (!words.length) return answerX - 4;
  const lo = Math.floor(Math.min(...words.map((w) => w.x)));
  const hi = Math.ceil(answerX + 2);
  const used = new Uint8Array(Math.max(0, hi - lo + 1));
  for (const w of words) for (let x = Math.max(lo, Math.floor(w.x)); x <= Math.min(hi, Math.ceil(w.right)); x++) used[x - lo] = 1;
  let best = answerX - 4;
  for (let x = lo, run = 0; x <= hi; x++) {
    run = used[x - lo] ? 0 : run + 1;
    if (run >= 8 && (x === hi || used[x + 1 - lo])) best = x;
  }
  return best;
}

function matchQuestion(block: Line[]): MatchQuestion | null {
  const head = block.findIndex((l) => /^Élément à associer$/.test(l.text));
  const answerHead = block.find((l) => /^Réponse( attendue)?$/.test(l.text));
  if (head < 0 || !answerHead) return null;
  const top = Math.min(block[head]!.y, answerHead.y);
  const comment0 = block.findIndex((l) => /^Commentaire de correction/.test(l.text));
  const zone = block.filter((l) => l.y > top + 2 && (comment0 < 0 || l.y < block[comment0]!.y - 1));
  const split = gutter(zone, answerHead.x);
  const stem = clean(
    block
      .filter((l) => l.y < top - 2)
      .map((l) => l.text)
      .join(" "),
  );
  const comment = block.findIndex((l) => /^Commentaire de correction/.test(l.text));
  const endY = comment < 0 ? Infinity : block[comment]!.y;
  const explain =
    comment < 0
      ? ""
      : clean(
          block
            .slice(comment + 1)
            .map((l) => l.text)
            .join(" "),
        );

  // Each line cut at the column edge: a row's two cells can share a baseline.
  const cut = (l: Line, side: "left" | "right"): Line | null => {
    const ws = l.words.filter((w) => (side === "right" ? w.x >= split : w.x < split));
    if (!ws.length) return null;
    return { ...l, x: ws[0]!.x, right: ws.at(-1)!.right, words: ws, text: ws.map((w) => w.text).join(" ") };
  };
  const table = block.filter((l) => l.y > top + 2 && l.y < endY - 1 && !/^(Réponse|attendue|Réponse attendue|Élément à associer)$/.test(l.text));
  const lefts = table.map((l) => cut(l, "left")).filter((l): l is Line => !!l);
  // The right column's cells start each row (the table is top-aligned); a cell may wrap.
  const rights = table
    .map((l) => cut(l, "right"))
    .filter((l): l is Line => !!l)
    .sort((a, b) => a.y - b.y);

  const rows: { top: number; right: string[]; left: Line[] }[] = [];
  rights.forEach((l, i) => {
    const last = rows.at(-1);
    const prev = rights[i - 1];
    if (last && prev && l.y - prev.bottom < 8) last.right.push(l.text);
    else rows.push({ top: l.y, right: [l.text], left: [] });
  });
  if (rows.length < 2) return null;
  // Left cells, told apart by the space between rows. As many as the answers: paired in order
  // (whatever the vertical alignment). Otherwise each line goes to the row it starts in.
  const groups: Line[][] = [];
  lefts
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .forEach((l, i, all) => {
      const prev = all[i - 1];
      if (prev && (Math.abs(l.y - prev.y) < 3 || l.y - prev.bottom < 6)) groups.at(-1)!.push(l);
      else groups.push([l]);
    });
  if (groups.length === rows.length) groups.forEach((g, i) => (rows[i]!.left = g));
  else
    for (const l of lefts) {
      let row = rows[0]!;
      for (const r of rows) if (r.top <= l.y + 4) row = r;
      row.left.push(l);
    }
  const pairs = rows.map((r) => ({
    left: r.left
      .map((l) => l.text)
      .join("\n")
      .trim(),
    right: clean(r.right.join(" ")),
  }));
  if (!stem || pairs.some((p) => !p.left || !p.right)) return null;
  return { question: stem, pairs, explain };
}
