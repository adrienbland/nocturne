import { useEffect } from "react";
import { useLocation } from "wouter";
import { life, onceToday, typing } from "../alive";
import { expose } from "./try";

/**
 * The first time a page is opened in the day, its title is glossed: one rune under each letter, lit
 * one after the other and gone within a second. The true elder futhark, cut by hand (no font needed),
 * each letter with the rune of its sound.
 */
const CUT: Record<string, string> = {
  a: "M2 0V12M2 1L7 5M2 5L7 9",
  b: "M2 0V12L7 9L2 6L7 3L2 0",
  c: "M7 1L2 6L7 11",
  d: "M1 0V12L8 0V12L1 0",
  e: "M1 12V0L4.500 4L8 0V12",
  f: "M2 0V12M2 5L7 1M2 9L7 5",
  g: "M1 1L8 11M8 1L1 11",
  h: "M1 0V12M8 0V12M1 4L8 8",
  i: "M4.500 0V12",
  j: "M5 1L1 4.500L4 7.500M4 4.500L8 7.500L4 11",
  l: "M2 12V0L7 4",
  m: "M1 12V0L8 5M8 12V0L1 5",
  n: "M4.500 0V12M1.500 4L7.500 8",
  o: "M1 12L7.500 5L4.500 1L1.500 5L8 12",
  p: "M8 0L6 2L3 0V12L6 10L8 12",
  r: "M2 12V0L7 3L2 6L7 12",
  s: "M7 0L2 4L7 7L2 12",
  t: "M4.500 12V0M1 4L4.500 0L8 4",
  u: "M1.500 12V0L7.500 4V12",
  w: "M2 12V0L7 3L2 6",
  z: "M4.500 0V12M4.500 6L1 1M4.500 6L8 1",
};
const SAME: Record<string, string> = { k: "c", q: "c", v: "w", x: "z", y: "i", ç: "s", œ: "o", æ: "a" };
const runeOf = (letter: string) => {
  const c = letter.toLowerCase().normalize("NFD")[0]!;
  return CUT[c] ?? CUT[SAME[letter.toLowerCase()] ?? SAME[c] ?? ""];
};

function gloss(h1: HTMLElement): boolean {
  const boxes: { x: number; y: number; d: string }[] = [];
  let k = 0.7;
  const walk = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent ?? "";
    // only the large, heavy letters: under the others there is no room
    const style = getComputedStyle(n.parentElement!);
    const size = parseFloat(style.fontSize);
    if (size < 27 || Number(style.fontWeight) < 500) continue;
    k = Math.min(1, Math.max(0.62, size / 66));
    for (let i = 0; i < text.length && boxes.length < 34; i++) {
      const d = runeOf(text[i]!);
      if (!d) continue;
      range.setStart(n, i);
      range.setEnd(n, i + 1);
      const r = range.getBoundingClientRect();
      if (r.width < 2 || r.bottom < 60 || r.top > innerHeight) continue;
      // just under the line the letters stand on (Archivo: a third of the size below the middle)
      const line = (r.top + r.bottom) / 2 + size * 0.334;
      boxes.push({ x: r.left + r.width / 2 - 4.5 * k + scrollX, y: line + 5 + scrollY, d });
    }
  }
  if (boxes.length < 2) return false;
  const left = Math.min(...boxes.map((b) => b.x)) - 4;
  const top = Math.min(...boxes.map((b) => b.y)) - 4;
  const w = Math.max(...boxes.map((b) => b.x)) - left + 16;
  const h = Math.max(...boxes.map((b) => b.y)) - top + 20;
  const step = Math.min(48, 520 / boxes.length);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "runes");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", String(h));
  svg.style.left = `${left}px`;
  svg.style.top = `${top}px`;
  boxes.forEach((b, i) => {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", b.d);
    p.setAttribute("transform", `translate(${(b.x - left).toFixed(1)} ${(b.y - top).toFixed(1)}) scale(${k})`);
    p.style.animationDelay = `${Math.round(i * step)}ms`;
    svg.append(p);
  });
  document.body.append(svg);
  setTimeout(() => svg.remove(), 520 + 900);
  return true;
}

export function Runes() {
  const [loc] = useLocation();
  useEffect(() => {
    // the page comes with its data: its title may take a moment
    let tries = 0;
    const look = () => {
      const h1 = document.querySelector<HTMLElement>("main h1");
      if (!h1 || !h1.textContent?.trim() || h1.getBoundingClientRect().width < 20) return void (++tries < 12 || clearInterval(id));
      clearInterval(id);
      if (life() < 2 || document.hidden || typing() || scrollY > 80) return;
      if (onceToday(`runes.${loc}`)) gloss(h1);
    };
    const id = window.setInterval(look, 180);
    return () => clearInterval(id);
  }, [loc]);
  useEffect(() => expose("runes", () => gloss(document.querySelector<HTMLElement>("main h1")!)), []);
  return null;
}
