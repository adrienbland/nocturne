import { getPrefs } from "../../../lib/prefs";
import { sound } from "../../../lib/sound";
import { currentSpace } from "../../nav";
import { rnd } from "./ink";

/**
 * How a space is entered: a wipe of ink, a page turned, two leaves of stone. The new page is there
 * and answers from the first instant; the old one is only cut away over it, in less than a quarter
 * of a second. Inside a space, the plain quick change stays.
 */
type Pt = [number, number];
/** The seam between the two pages at `f` (0 to 1), in the window `w` × `h`: the new page is on its first side. */
interface Seam {
  fresh: (f: number, w: number, h: number) => Pt[];
  old: (f: number, w: number, h: number) => Pt[];
}
const FAR = 80;
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
/** A seam that goes across the window: down it for a wipe from the left, along it for one from the top or the bottom. */
const wipe = (axis: "x" | "y", from: 1 | -1, line: (f: number, w: number, h: number) => Pt[]): Seam => {
  const side = (s: 1 | -1) => (f: number, w: number, h: number): Pt[] => {
    const l = line(f, w, h);
    const e = s * from > 0 ? -FAR * 4 : (axis === "x" ? w : h) + FAR * 4;
    return axis === "x" ? [[e, -FAR], ...l, [e, h + FAR]] : [[-FAR, e], ...l, [w + FAR, e]];
  };
  return { fresh: side(1), old: side(-1) };
};

/** Ink thrown across the page: a slanted edge, long drops ahead of it. */
const ink = wipe("x", 1, (f, w, h) =>
  steps(34).map((v) => {
    const drop = Math.max(0, Math.sin(v * 19 + 1) * 0.6 + Math.sin(v * 43) * 0.4) ** 2;
    return [-150 + f * (w + 420) - v * 130 + (26 + 120 * drop) * Math.sin(f * Math.PI) - (1 - f) * 40, v * (h + FAR * 2) - FAR];
  }),
);
/** Paper that burns from below: teeth, and holes that run ahead. */
const embers = wipe("y", -1, (f, w, h) =>
  steps(46).map((v) => {
    const slow = Math.sin(v * 8 + 0.6) * 46 + Math.sin(v * 19 + 2) * 22;
    return [v * (w + FAR * 2) - FAR, h + 90 - f * (h + 260) + (slow + (rnd(v * 97) - 0.5) * 34) * Math.min(1, f * 5)];
  }),
);
/** The hem of a cloak that falls: arcs between its points, like the edge of a wing. */
const cloak = wipe("y", 1, (f, w, h) =>
  steps(60).map((v) => {
    const u = (v * 7) % 1;
    const mid = 1 - Math.abs(v - 0.5) * 2;
    return [v * (w + FAR * 2) - FAR, -110 + f * (h + 260) - 74 * Math.sin(u * Math.PI) + 60 * mid * Math.sin(f * Math.PI)];
  }),
);
/** Columns of an account, each at its own height. */
const ledger = wipe("y", -1, (f, w, h) =>
  steps(13).flatMap((v, i, all): Pt[] => {
    if (i === all.length - 1) return [];
    const late = rnd(i * 2.7) * 0.34;
    const g = Math.min(1, Math.max(0, (f - late) / (1 - 0.34)));
    const y = h + 20 - (1 - (1 - g) ** 2) * (h + 60);
    return [[v * w - (i ? 0 : FAR), y], [all[i + 1]! * w + (i === 12 ? FAR : 0), y]];
  }),
);
/** Two leaves of stone that part; their edges fitted one in the other. */
const joint = (h: number): Pt[] => [[0, -FAR], [0, h * 0.22], [16, h * 0.22], [16, h * 0.46], [-10, h * 0.46], [-10, h * 0.7], [12, h * 0.7], [12, h + FAR]];
const door: Seam = {
  fresh: (f, w, h) => [...joint(h).map(([x, y]): Pt => [w / 2 + x - (f * w) / 1.9, y]), ...joint(h).reverse().map(([x, y]): Pt => [w / 2 + x + (f * w) / 1.9, y])],
  // One line round both leaves, joined far above.
  old: (f, w, h) => [[-FAR, -FAR * 2], [w + FAR, -FAR * 2], [w + FAR, h + FAR], ...joint(h).reverse().map(([x, y]): Pt => [w / 2 + x + (f * w) / 1.9, y]), ...joint(h).map(([x, y]): Pt => [w / 2 + x - (f * w) / 1.9, y]), [-FAR, h + FAR]],
};
/** The blades of an instrument, opening from the middle. */
const blades = (f: number, w: number, h: number): Pt[] =>
  steps(9).map((v) => {
    const a = v * Math.PI * 2 + f * 0.9 - 1.2;
    const r = f * Math.hypot(w, h) * 0.56;
    return [w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r];
  });
const iris: Seam = {
  fresh: blades,
  old: (f, w, h) => {
    const b = blades(f, w, h);
    const e: Pt = [w / 2 + Math.cos(-1.2 + f * 0.9) * w * 2, h / 2 + Math.sin(-1.2 + f * 0.9) * w * 2];
    return [...b, e, ...steps(12).slice(1).map((v): Pt => [w / 2 + Math.cos(-1.2 + f * 0.9 - v * Math.PI * 2) * w * 2, h / 2 + Math.sin(-1.2 + f * 0.9 - v * Math.PI * 2) * w * 2])];
  },
};
const SEAMS: Record<string, Seam> = { today: ink, money: ledger, forge: embers, server: door, lab: iris, rpg: cloak };
const LONG = 235;

/** The passage a link takes: the space it enters, when it leaves another. */
export function passageTo(to: string): string | undefined {
  if (getPrefs().life < 1) return;
  const a = currentSpace(location.pathname)?.id;
  const b = currentSpace(new URL(to, location.href).pathname)?.id;
  return b && a !== b && (b === "school" || SEAMS[b]) ? b : undefined;
}

/** Cuts the old page (it stood at `was`) out of the new one. Called when the browser holds both pictures; what it returns takes everything away. */
export function pass(space: string, was: DOMRect | undefined): () => void {
  const main = document.getElementById("page");
  const all: Animation[] = [];
  // Kept to their last picture, then removed: left on the root they would cut the next passage too.
  const clear = () => all.forEach((a) => a.cancel());
  if (!main || !was) return clear;
  const root = document.documentElement;
  const now = main.getBoundingClientRect();
  // The browser puts the old picture where the new page is: it goes back to where the eye left it.
  const back = `translate(${was.left - now.left}px, ${was.top - now.top}px)`;
  const play = (which: "old" | "new" | "group", frames: Keyframe[], easing = "linear") => all.push(root.animate(frames, { duration: LONG, easing, fill: "both", pseudoElement: `::view-transition-${which}(page)` }));
  // Only between the bars: a page that was scrolled does not slide over them.
  // A room goes up behind the bar, which is clear over it.
  const roof = main.querySelector(":scope > .room") ? 0 : (document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0);
  const bar = document.querySelector(".bottombar")?.getBoundingClientRect();
  const floor = bar?.height ? bar.top : innerHeight;
  const [l, r, t, b] = [now.left > 40 ? 0 : -60, now.width + 60, Math.max(0, roof) - now.top, floor - now.top];
  const frame = { clipPath: `polygon(${l}px ${t}px,${r}px ${t}px,${r}px ${b}px,${l}px ${b}px)` };
  play("group", [frame, frame]);
  if (space === "school") {
    // A leaf turned on its left edge; what it uncovers follows the free edge.
    const angles = [0, 12, 28, 48, 68, 82, 90];
    const eye = innerHeight / 2 - was.top;
    play("old", angles.map((a) => ({ transformOrigin: `0 ${eye}px`, transform: `${back} perspective(5200px) rotateY(${-a}deg)`, filter: `brightness(${1 - (a / 90) * 0.55})` })));
    play("new", angles.map((a) => ({ clipPath: `inset(-200px -100px -200px ${a ? Math.cos((a * Math.PI) / 180) * 100 : 101}%)` })));
    sound.play("page");
    return clear;
  }
  const seam = SEAMS[space];
  if (!seam) return clear;
  const w = innerWidth;
  const h = innerHeight;
  const cut = (pts: Pt[], o: DOMRect) => `polygon(${pts.map(([x, y]) => `${(x - o.left).toFixed(1)}px ${(y - o.top).toFixed(1)}px`).join(",")})`;
  const at = steps(8).map((f) => (f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2));
  // The seam lives in the page, not under the sidebar.
  const shift = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [x + now.left, y]);
  const wide = w - now.left;
  play("old", at.map((f) => ({ transform: back, clipPath: cut(shift(seam.old(f, wide, h)), was) })));
  play("new", at.map((f) => ({ clipPath: cut(shift(seam.fresh(f, wide, h)), now) })));
  if (space === "server") sound.play("stone");
  return clear;
}
