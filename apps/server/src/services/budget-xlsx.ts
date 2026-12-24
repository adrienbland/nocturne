import { inflateRawSync } from "node:zlib";
import type { CsvTable } from "./budget-import.js";

/**
 * The first sheet of an Excel file as rows of text: several banks offer nothing else by default. Only
 * what a bank export holds is read (texts, numbers, dates); formulas give their last value.
 */
const MAX = 60_000_000;
function unzip(b: Buffer): Map<string, () => string> {
  let end = b.length - 22;
  while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("zip");
  const out = new Map<string, () => string>();
  let at = b.readUInt32LE(end + 16);
  for (let i = b.readUInt16LE(end + 10); i > 0 && b.readUInt32LE(at) === 0x02014b50; i--) {
    const [method, size, name, extra, comment, local] = [b.readUInt16LE(at + 10), b.readUInt32LE(at + 20), b.readUInt16LE(at + 28), b.readUInt16LE(at + 30), b.readUInt16LE(at + 32), b.readUInt32LE(at + 42)];
    out.set(b.toString("utf8", at + 46, at + 46 + name).replace(/^\//, ""), () => {
      const from = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
      const data = b.subarray(from, from + size);
      return (method === 8 ? inflateRawSync(data, { maxOutputLength: MAX }) : data).toString("utf8");
    });
    at += 46 + name + extra + comment;
  }
  return out;
}
const text = (s: string) =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/_x000D_/g, " ")
    .replace(/&#(x?)([\da-f]+);/gi, (_, x: string, n: string) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n, x ? 16 : 10))))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
const texts = (s: string) => text([...s.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((m) => m[1]!).join(""));
/** Days since 30 December 1899. */
const day = (n: number) => new Date(Math.round((Math.floor(n) - 25_569) * 86_400_000)).toISOString().slice(0, 10).split("-").reverse().join("/");
const column = (ref: string) => [...ref.replace(/\d/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

export const isXlsx = (b: Buffer) => b.length > 30 && b.readUInt32LE(0) === 0x04034b50;
export function readXlsx(b: Buffer): CsvTable {
  const files = unzip(b);
  const shared = [...(files.get("xl/sharedStrings.xml")?.() ?? "").matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => texts(m[1]!));
  const styles = files.get("xl/styles.xml")?.() ?? "";
  const custom = new Map([...styles.matchAll(/<(?:\w+:)?numFmt\s[^>]*?numFmtId="(\d+)"[^>]*?formatCode="([^"]*)"/g)].map((m) => [Number(m[1]), /[dy]/i.test(m[2]!.replace(/"[^"]*"|\[[^\]]*\]|&quot;.*?&quot;/g, ""))]));
  const xfs = /<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(styles)?.[0] ?? "";
  const dated = [...xfs.matchAll(/<(?:\w+:)?xf\s[^>]*?numFmtId="(\d+)"/g)].map((m) => (Number(m[1]) >= 14 && Number(m[1]) <= 17) || Number(m[1]) === 22 || !!custom.get(Number(m[1])));
  const sheet = [...files.keys()].filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort((x, y) => x.length - y.length || (x < y ? -1 : 1))[0];
  if (!sheet) throw new Error("sheet");
  const table: CsvTable = { rows: [], lines: [] };
  let line = 0;
  for (const r of files.get(sheet)!().matchAll(/<(?:\w+:)?row(\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    line = Number(/\sr="(\d+)"/.exec(r[1] ?? "")?.[1] ?? line + 1);
    const row: string[] = [];
    for (const c of r[2]!.matchAll(/<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const attr = c[1] ?? "";
      const at = /\sr="([A-Z]+\d+)"/.exec(attr)?.[1];
      const i = at ? column(at) : row.length;
      if (i > 200) continue;
      while (row.length < i) row.push("");
      const type = /\st="(\w+)"/.exec(attr)?.[1] ?? "n";
      const v = /<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(c[2] ?? "")?.[1] ?? "";
      if (type === "s") row[i] = shared[Number(v)] ?? "";
      else if (type === "inlineStr") row[i] = texts(c[2] ?? "");
      else if (type === "n" && v) {
        const n = Number(v);
        const s = dated[Number(/\ss="(\d+)"/.exec(attr)?.[1] ?? 0)];
        // Two decimals and a comma, as every other export: 12.3 is an amount, 45283 formatted as a date is a day.
        row[i] = s && n > 20_000 && n < 80_000 ? day(n) : Number.isInteger(n) ? v : n.toFixed(2).replace(".", ",");
      } else row[i] = text(v);
      row[i] = row[i]!.replace(/\r\n?/g, "\n").trim();
    }
    if (row.some(Boolean)) (table.rows.push(row), table.lines.push(line));
  }
  return table;
}
