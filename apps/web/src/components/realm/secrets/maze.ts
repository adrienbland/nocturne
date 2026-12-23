/** The cellars of the house: a labyrinth that is always the same for the same wrong address. */
export type Dir = "up" | "down" | "left" | "right";
export const STEP: Record<Dir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const BACK: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };
const DIRS = Object.keys(STEP) as Dir[];
export type Find = "bones" | "key" | "cup" | "book";

export interface Maze {
  w: number;
  h: number;
  /** The ways open from each cell. */
  open: Dir[][];
  start: number;
  end: number;
  /** The side the way out gives on. */
  door: Dir;
  /** Steps from each cell to the way out. */
  far: number[];
  finds: Map<number, Find>;
  /** The raven, and the side it looks at: the right one, though it will not say so. */
  raven: { at: number; to: "left" | "right" } | null;
}

function random(seed: string) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dig(seed: string, w: number, h: number): Maze {
  const rnd = random(seed);
  const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)]!;
  const n = w * h;
  const open: Dir[][] = Array.from({ length: n }, () => []);
  const next = (c: number, d: Dir) => {
    const x = (c % w) + STEP[d][0];
    const y = Math.floor(c / w) + STEP[d][1];
    return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x;
  };
  const join = (c: number, d: Dir) => (open[c]!.push(d), open[next(c, d)]!.push(BACK[d]));

  // Every cell is reached once…
  const start = Math.floor(h / 2) * w + Math.floor(w / 2);
  const seen = new Set([start]);
  const path = [start];
  while (path.length) {
    const c = path.at(-1)!;
    const free = DIRS.filter((d) => next(c, d) >= 0 && !seen.has(next(c, d)));
    if (!free.length) {
      path.pop();
      continue;
    }
    const d = pick(free);
    join(c, d);
    seen.add(next(c, d));
    path.push(next(c, d));
  }
  // …then a few walls fall, so that one can also go round in circles.
  for (let i = 0; i < Math.round(n / 24); i++) {
    const c = Math.floor(rnd() * n);
    const shut = DIRS.filter((d) => next(c, d) >= 0 && !open[c]!.includes(d));
    if (shut.length) join(c, pick(shut));
  }

  const from = (a: number) => {
    const far = Array<number>(n).fill(-1);
    far[a] = 0;
    const line = [a];
    for (const c of line) for (const d of open[c]!) if (far[next(c, d)] === -1) (far[next(c, d)] = far[c]! + 1), line.push(next(c, d));
    return far;
  };
  const fromStart = from(start);
  const edge = Array.from({ length: n }, (_, c) => c).filter((c) => DIRS.some((d) => next(c, d) < 0));
  const end = edge.reduce((a, b) => (fromStart[b]! > fromStart[a]! ? b : a));
  const door = DIRS.find((d) => next(end, d) < 0)!;
  const far = from(end);

  // On the way out, a fork where the right way is to the left or to the right.
  const way: number[] = [start];
  while (way.at(-1) !== end) {
    const c = way.at(-1)!;
    way.push(next(c, open[c]!.find((d) => far[next(c, d)] === far[c]! - 1)!));
  }
  let raven: Maze["raven"] = null;
  for (const c of way.slice(2, -2)) {
    const to = open[c]!.find((d) => far[next(c, d)] === far[c]! - 1)!;
    if (open[c]!.length > 2 && (to === "left" || to === "right")) {
      raven = { at: c, to };
      break;
    }
  }
  // At the end of the dead ends, what others have left.
  const ends = Array.from({ length: n }, (_, c) => c).filter((c) => open[c]!.length === 1 && c !== end && c !== start);
  const finds = new Map<number, Find>();
  for (const f of ["bones", "book", "cup", "key"] as const) {
    const left = ends.filter((c) => !finds.has(c));
    if (left.length) finds.set(pick(left), f);
  }
  return { w, h, open, start, end, door, far, finds, raven };
}
