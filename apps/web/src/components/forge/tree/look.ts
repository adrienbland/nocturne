import { MAIN, OWN, type Edge } from "./layout";

/**
 * The colours of the branches, once: crimson is the one worked on, ivory the main one, and six
 * quiet tones share the rest (the charter's sage and ember, then steel, straw, moss and clay), each
 * with its darker twin for paper. Written as variables on the tree, so that both svg and canvas read them.
 */
export const TONES_CLASS =
  "[--t0:#7CCBA8] [--t1:#EE8A3A] [--t2:#86B4DA] [--t3:#D9BE6C] [--t4:#A9C070] [--t5:#D99A86] [:root[data-theme=ivory]_&]:[--t2:#2F5F86] [:root[data-theme=ivory]_&]:[--t3:#7A5F10] [:root[data-theme=ivory]_&]:[--t4:#566A14] [:root[data-theme=ivory]_&]:[--t5:#8A4632]";
export const toneOf = (tone: number) => (tone === OWN ? "rgb(var(--crimson-500))" : tone === MAIN ? "rgb(var(--ivory-200))" : `var(--t${tone})`);

/** Sizes: a mouse needs less room than a thumb. */
export interface Size {
  /** Height of a row. */
  H: number;
  /** Width of a lane. */
  W: number;
  /** Radius of a commit. */
  R: number;
}
export const sizeOf = (dense: boolean, thumb: boolean): Size => (thumb ? (dense ? { H: 44, W: 15, R: 4.5 } : { H: 60, W: 21, R: 9.5 }) : dense ? { H: 27, W: 14, R: 4 } : { H: 38, W: 23, R: 10.5 });
export const PAD = 8;
export const laneX = (lane: number, W: number) => PAD + lane * W + W / 2;

/**
 * The way from a child to its parent. Straight down its lane, with a rounded corner where it leaves a
 * commit or reaches another. `top`: where row 0 is; what is far above or below the window is cut.
 */
export function edgePath(e: Edge, { H, W }: Size, top: number, rows: number, first: number, last: number): string {
  const y = (r: number) => r * H + H / 2 - top;
  const [a, via, b] = [laneX(e.a, W), laneX(e.via, W), laneX(e.b, W)];
  const open = e.to >= rows;
  const y0 = y(e.from);
  const y1 = open ? rows * H - top : y(e.to);
  const r = Math.min(W, H / 2, 16);
  let d: string;
  if (e.from < first - 1) d = `M${via} ${y(first - 1)}`;
  else if (a === via) d = `M${a} ${y0}`;
  else {
    const s = Math.sign(via - a);
    d = `M${a} ${y0}H${via - s * r}Q${via} ${y0} ${via} ${y0 + r}`;
  }
  if (e.to > last + 1) return `${d}V${y(last + 1)}`;
  if (via === b || open) return `${d}V${y1}`;
  const s = Math.sign(b - via);
  return `${d}V${y1 - r}Q${via} ${y1} ${via + s * r} ${y1}H${b}`;
}

export const initials = (name: string) => {
  const w = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return ((w[0]?.[0] ?? "?") + (w.length > 1 ? w[w.length - 1]![0]! : "")).toUpperCase();
};
