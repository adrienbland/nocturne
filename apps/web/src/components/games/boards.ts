import type { Rand } from "./gates";

/** Boards for the knight: made by chance, kept only when they can be won and are worth it. */
export type Kind = "pawn" | "rook" | "bishop" | "queen" | "king" | "knight";
export interface Piece {
  kind: Kind;
  /** Row by row, from the top left. */
  at: number;
}
export interface Board {
  size: number;
  start: number;
  men: Piece[];
  /** The fewest moves that take the king. */
  best: number;
}
const LEAPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]] as const;
const LINES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const SLANTS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

const leapt = new Map<number, number[]>();
export function jumps(at: number, size: number): number[] {
  const key = size * 100 + at;
  let list = leapt.get(key);
  if (!list) {
    const [x, y] = [at % size, Math.floor(at / size)];
    list = LEAPS.map(([dx, dy]) => [x + dx, y + dy] as const).filter(([a, b]) => a >= 0 && b >= 0 && a < size && b < size).map(([a, b]) => b * size + a);
    leapt.set(key, list);
  }
  return list;
}
/** Every square the guards see. The knight hides nothing: it has left before they look. */
export function guarded(men: readonly Piece[], size: number): Set<number> {
  const full = new Set(men.map((m) => m.at));
  const out = new Set<number>();
  for (const { kind, at } of men) {
    const [x, y] = [at % size, Math.floor(at / size)];
    const mark = (a: number, b: number) => a >= 0 && b >= 0 && a < size && b < size && (out.add(b * size + a), !full.has(b * size + a));
    // Their pawns go down the board.
    if (kind === "pawn") (mark(x - 1, y + 1), mark(x + 1, y + 1));
    else if (kind === "knight") for (const [dx, dy] of LEAPS) mark(x + dx, y + dy);
    else if (kind === "king") for (const [dx, dy] of [...LINES, ...SLANTS]) mark(x + dx, y + dy);
    else for (const [dx, dy] of kind === "rook" ? LINES : kind === "bishop" ? SLANTS : [...LINES, ...SLANTS]) for (let i = 1; mark(x + dx * i, y + dy * i); i++);
  }
  return out;
}

/** Fewest moves to the king, or 0 when there is no way. Taking a guard changes what the others see. */
export function solve(size: number, start: number, men: readonly Piece[], most = 9): number {
  const king = men.findIndex((m) => m.kind === "king");
  const seen = new Set<number>([start]);
  const eyes = new Map<number, Set<number>>();
  const watch = (gone: number) => {
    let s = eyes.get(gone);
    if (!s) eyes.set(gone, (s = guarded(men.filter((_, i) => !(gone & (1 << i))), size)));
    return s;
  };
  let edge: [number, number][] = [[start, 0]];
  for (let n = 1; n <= most && edge.length; n++) {
    const next: [number, number][] = [];
    for (const [at, gone] of edge)
      for (const to of jumps(at, size)) {
        if (watch(gone).has(to)) continue;
        const hit = men.findIndex((m, i) => m.at === to && !(gone & (1 << i)));
        if (hit === king) return n;
        const g = hit < 0 ? gone : gone | (1 << hit);
        const key = g * 64 + to;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push([to, g]);
      }
    edge = next;
  }
  return 0;
}

/** `level` from 0: more guards, further away. */
export function board(r: Rand, level: number): Board {
  const size = level < 1 ? 6 : level < 4 ? 7 : 8;
  const want = [2, 3, 3, 4, 4, 5, 5, 6, 6, 7][Math.min(9, level)]!;
  const guards = Math.min(8, 2 + Math.floor(level * 0.75));
  const bag: Kind[] = level < 2 ? ["pawn", "pawn", "bishop", "rook"] : level < 5 ? ["pawn", "bishop", "rook", "knight", "rook"] : ["pawn", "bishop", "rook", "queen", "knight", "bishop"];
  let kept: Board | null = null;
  for (let i = 0; i < 500; i++) {
    const used = new Set<number>();
    const free = (test: (y: number) => boolean) => {
      for (;;) {
        const at = Math.floor(r() * size * size);
        if (!used.has(at) && test(Math.floor(at / size))) return used.add(at), at;
      }
    };
    const start = free((y) => y >= size - 2);
    const men: Piece[] = [{ kind: "king", at: free((y) => y <= 2) }];
    let queens = 0;
    for (let k = 0; k < guards; k++) {
      let kind = bag[Math.floor(r() * bag.length)]!;
      if (kind === "queen" && queens++) kind = "pawn";
      men.push({ kind, at: free((y) => (kind === "pawn" ? y < size - 2 : y < size - 1)) });
    }
    if (guarded(men, size).has(start)) continue;
    const best = solve(size, start, men);
    if (!best) continue;
    // Without its guards the way would be shorter: they are worth something.
    const bare = solve(size, start, men.slice(0, 1));
    const b: Board = { size, start, men, best };
    if (best === want && (bare < best || level < 1 || i > 250)) return b;
    if (!kept || Math.abs(best - want) < Math.abs(kept.best - want)) kept = b;
  }
  return kept!;
}
