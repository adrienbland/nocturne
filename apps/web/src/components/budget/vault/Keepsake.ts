import type { BudgetYear } from "@nocturne/shared";
import { fr } from "../../../i18n/modules/vault";
import { euro, fmtDay } from "../data";
import { GOLD } from "./pieces";

type Say = (key: keyof typeof fr, vars?: Record<string, string | number>) => string;
/** The year on one picture, drawn here and saved by hand: nothing is sent. With `hide`, no amount is written on it. */
export async function keepsake(y: BudgetYear, t: Say, hide: boolean): Promise<Blob | null> {
  const [W, H] = [1080, 1350];
  const c = document.createElement("canvas");
  [c.width, c.height] = [W, H];
  const g = c.getContext("2d");
  if (!g) return null;
  await document.fonts?.ready;
  const font = (weight: number, size: number, stretch = "normal") => ((g.font = `${weight} ${size}px Archivo, sans-serif`), (g.fontStretch = stretch as CanvasFontStretch));
  g.fillStyle = "#100e10";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgb(255 255 255 / .035)";
  g.lineWidth = 2;
  for (let r = 0; r * 90 < H; r++) {
    g.strokeRect(-10, r * 90, W + 20, 90);
    for (let x = (r % 2) * 110; x < W; x += 220) g.strokeRect(x, r * 90, 0, 90);
  }
  g.fillStyle = "#d9284a";
  g.fillRect(80, 96, 64, 8);
  g.fillStyle = "#f5efe2";
  font(850, 210, "expanded");
  g.fillText(String(y.year), 66, 300);
  const kept = y.income - y.spent;
  g.fillStyle = "#c9c1b2";
  font(500, 34);
  g.fillText(t(kept >= 0 ? "vault.picKept" : "vault.picLost"), 80, 372);
  g.fillStyle = GOLD.mid;
  font(850, 104, "condensed");
  g.fillText(hide ? t("vault.picShare", { n: y.income > 0 ? Math.round((kept / y.income) * 100) : 0 }) : euro(Math.abs(kept), { round: true }), 78, 480);
  // The months, what stayed in gold under what went.
  const top = Math.max(1, ...y.months.map((m) => Math.max(m.income, m.spent)));
  const [base, tall] = [930, 360];
  y.months.forEach((m, i) => {
    const x = 80 + i * 77;
    const stay = Math.max(0, m.income - m.spent);
    const h = (v: number) => (v / top) * tall;
    g.strokeStyle = "rgb(245 239 226 / .38)";
    g.strokeRect(x, base - h(Math.max(m.income, m.spent)), 56, h(Math.max(m.income, m.spent)) - h(stay));
    for (let k = 0; k * 15 < h(stay) - 4; k++) {
      g.fillStyle = GOLD.line;
      g.fillRect(x, base - (k + 1) * 15, 56, 15);
      g.fillStyle = GOLD.mid;
      g.fillRect(x + 2, base - (k + 1) * 15 + 2, 52, 11);
      g.fillStyle = GOLD.lit;
      g.fillRect(x + 5, base - (k + 1) * 15 + 3, 18, 3);
    }
    g.fillStyle = "#968e80";
    font(600, 24);
    g.textAlign = "center";
    g.fillText(fmtDay(m.month, { month: "narrow" }), x + 28, base + 38);
    g.textAlign = "left";
  });
  g.fillStyle = "#5f4638";
  g.fillRect(64, base, W - 128, 6);
  const facts: [string, string][] = [
    [String(y.quietDays), t("vault.picQuiet")],
    ...(y.often[0] ? [[`${y.often[0].count} ×`, y.often[0].label] as [string, string]] : []),
    [y.operations.toLocaleString(), t("vault.picOps")],
  ];
  facts.forEach(([n, label], i) => {
    const x = 80 + i * 320;
    g.fillStyle = "#f5efe2";
    font(850, 74, "condensed");
    g.fillText(n, x, 1090);
    g.fillStyle = "#c9c1b2";
    font(500, 27);
    g.fillText(label.length > 21 ? `${label.slice(0, 20)}…` : label, x, 1136);
  });
  g.fillStyle = "#968e80";
  font(700, 28, "expanded");
  g.fillText("Nocturne", 80, 1268);
  return new Promise((done) => c.toBlob(done, "image/png"));
}
