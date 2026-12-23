/**
 * How a relic is cut: a few plates of ink, hatched on the side the moon does not reach, a thin ivory
 * edge on the other, one accent. A drawing is a list of pieces in a box of 120 by 120; the same list
 * gives the object, its etched outline while it is not found, and its thickness when it turns.
 *
 * Paths use M, L, C, Q and Z in absolute coordinates only: they are measured and mirrored here.
 */
export type Tone = "void" | "coal" | "stone" | "iron" | "steel" | "bone" | "parchment" | "wood" | "brass" | "gold" | "leather" | "blood" | "glass" | "accent" | "ember" | "moon" | "sage";
export type Piece =
  /** A plate: filled, hatched, edged. */
  | { k: "body"; d: string; tone: Tone }
  /** A flat shape inside a plate: a hole, an inlay. */
  | { k: "flat"; d: string; tone: Tone }
  /** A bar, a ring, a leg: a line with a thickness. */
  | { k: "bar"; d: string; tone: Tone; w: number }
  /** A cut of the burin. */
  | { k: "line"; d: string; w: number; tone?: Tone }
  /** A pearl. */
  | { k: "bead"; x: number; y: number; r: number; tone: Tone };

export const body = (d: string, tone: Tone = "stone"): Piece => ({ k: "body", d, tone });
export const flat = (d: string, tone: Tone = "void"): Piece => ({ k: "flat", d, tone });
export const bar = (d: string, w: number, tone: Tone = "stone"): Piece => ({ k: "bar", d, w, tone });
export const line = (d: string, w = 0.9, tone?: Tone): Piece => ({ k: "line", d, w, tone });
export const bead = (x: number, y: number, r: number, tone: Tone = "bone"): Piece => ({ k: "bead", x, y, r, tone });

const n1 = (v: number) => Number(v.toFixed(2));
type Seg = { c: string; p: number[] };
const parse = (d: string): Seg[] => [...d.matchAll(/([MLCQZ])([^MLCQZ]*)/g)].map((m) => ({ c: m[1]!, p: (m[2]!.match(/-?\d*\.?\d+/g) ?? []).map(Number) }));
const write = (s: Seg[]) => s.map((x) => x.c + x.p.map(n1).join(" ")).join("");
const move = (d: string, f: (x: number, y: number) => [number, number]) => write(parse(d).map(({ c, p }) => ({ c, p: p.flatMap((_, i) => (i % 2 ? [] : f(p[i]!, p[i + 1]!))) })));

/** Turned around a point: degrees, clockwise. */
export function turn(pieces: Piece[], deg: number, cx = 60, cy = 60, zoom = 1): Piece[] {
  const [s, c] = [Math.sin((deg * Math.PI) / 180) * zoom, Math.cos((deg * Math.PI) / 180) * zoom];
  const f = (x: number, y: number): [number, number] => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
  return pieces.map((p) => {
    if (p.k !== "bead") return { ...p, d: move(p.d, f), ...("w" in p ? { w: p.w * zoom } : {}) } as Piece;
    const [x, y] = f(p.x, p.y);
    return { ...p, x, y, r: p.r * zoom };
  });
}
export const shift = (d: string, dx: number, dy: number, sx = 1, sy = sx) => move(d, (x, y) => [x * sx + dx, y * sy + dy]);
/** The other side of the axis x = 60. */
export const mirror = (d: string, axis = 60) => move(d, (x, y) => [2 * axis - x, y]);

/** A shape turned on a lathe: the right half, from top to bottom, as "M… L… C…"; the left one follows. */
export function lathe(half: string, axis = 60): string {
  const segs = parse(half);
  // Every segment as its points, the first one being where it starts.
  const list: { c: string; pts: [number, number][] }[] = [];
  let at: [number, number] = [segs[0]!.p[0]!, segs[0]!.p[1]!];
  for (const { c, p } of segs.slice(1))
    for (let i = 0; i < p.length; i += c === "C" ? 6 : c === "Q" ? 4 : 2) {
      const pts: [number, number][] = [at];
      for (let j = 0; j < (c === "C" ? 3 : c === "Q" ? 2 : 1); j++) pts.push([p[i + j * 2]!, p[i + j * 2 + 1]!]);
      list.push({ c, pts });
      at = pts.at(-1)!;
    }
  const flip = ([x, y]: [number, number]): [number, number] => [2 * axis - x, y];
  const back = [...list].reverse().map(({ c, pts }) => ({ c, pts: [...pts].reverse().map(flip) }));
  const say = (s: typeof list) => s.map(({ c, pts }) => c + pts.slice(1).flat().map(n1).join(" ")).join("");
  return `M${segs[0]!.p.join(" ")}${say(list)}L${back[0]!.pts[0]!.map(n1).join(" ")}${say(back)}Z`;
}

const K = 0.5523;
/** An ellipse, turned by `deg`. */
export function oval(cx: number, cy: number, rx: number, ry = rx, deg = 0): string {
  const d = `M${cx + rx} ${cy}C${cx + rx} ${cy + ry * K} ${cx + rx * K} ${cy + ry} ${cx} ${cy + ry}C${cx - rx * K} ${cy + ry} ${cx - rx} ${cy + ry * K} ${cx - rx} ${cy}C${cx - rx} ${cy - ry * K} ${cx - rx * K} ${cy - ry} ${cx} ${cy - ry}C${cx + rx * K} ${cy - ry} ${cx + rx} ${cy - ry * K} ${cx + rx} ${cy}Z`;
  if (!deg) return d;
  const [s, c] = [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
  return move(d, (x, y) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
}
export const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`;
/** Points at an angle (degrees, 0 up, clockwise) and a distance. */
export const polar = (cx: number, cy: number, r: number, deg: number): [number, number] => [n1(cx + r * Math.sin((deg * Math.PI) / 180)), n1(cy - r * Math.cos((deg * Math.PI) / 180))];
export const poly = (pts: [number, number][]) => `M${pts.map((p) => p.join(" ")).join("L")}Z`;
/** Short strokes around a circle. */
export const ticks = (cx: number, cy: number, r1: number, r2: number, count: number, from = 0, to = 360) =>
  Array.from({ length: count }, (_, i) => from + ((to - from) * i) / count).map((a) => `M${polar(cx, cy, r1, a).join(" ")}L${polar(cx, cy, r2, a).join(" ")}`).join("");
export const arc = (cx: number, cy: number, r: number, from: number, to: number) => {
  const steps = Math.max(1, Math.ceil(Math.abs(to - from) / 45));
  const da = (to - from) / steps;
  const k = (4 / 3) * Math.tan((da * Math.PI) / 720) * r;
  let d = `M${polar(cx, cy, r, from).join(" ")}`;
  for (let i = 0; i < steps; i++) {
    const [a, b] = [from + da * i, from + da * (i + 1)];
    const [ax, ay] = polar(cx, cy, r, a);
    const [bx, by] = polar(cx, cy, r, b);
    const t = (deg: number, s: number) => [Math.cos((deg * Math.PI) / 180) * k * s, Math.sin((deg * Math.PI) / 180) * k * s] as const;
    const [t1x, t1y] = t(a, 1);
    const [t2x, t2y] = t(b, -1);
    d += `C${n1(ax + t1x)} ${n1(ay + t1y)} ${n1(bx + t2x)} ${n1(by + t2y)} ${bx} ${by}`;
  }
  return d;
};
export const gear = (cx: number, cy: number, r: number, teeth: number, depth = r * 0.22) =>
  poly(Array.from({ length: teeth * 4 }, (_, i) => polar(cx, cy, i % 4 < 2 ? r : r - depth, ((i + (i % 2 ? -0.18 : 0.18)) / (teeth * 4)) * 360)));
/** A flame, its foot at x, y. */
export const flame = (x: number, y: number, h: number, bend = 0) =>
  `M${x} ${y}C${x - h * 0.34} ${y - h * 0.12} ${x - h * 0.26} ${y - h * 0.5} ${x + bend} ${y - h}C${x + h * 0.1 + bend * 0.5} ${y - h * 0.62} ${x + h * 0.36} ${y - h * 0.42} ${x + h * 0.22} ${y - h * 0.14}C${x + h * 0.14} ${y} ${x + h * 0.06} ${y} ${x} ${y}Z`;

/* ── To markup ───────────────────────────────────────────────────── */

const span = (d: string) => {
  const p = parse(d).flatMap((s) => s.p);
  const [xs, ys] = [p.filter((_, i) => i % 2 === 0), p.filter((_, i) => i % 2 === 1)];
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
};
const LIGHT = new Set<Tone>(["bone", "parchment"]);
const FLAT_ONLY = new Set<Tone>(["glass", "void"]);

/** The inside of an svg. `uid` keeps the ids of two copies apart. */
export function cut(pieces: Piece[], uid: string): string {
  let out = `<defs><pattern id="${uid}d" width="2.3" height="2.3" patternUnits="userSpaceOnUse" patternTransform="rotate(-52)"><path d="M0 .6H2.3" class="rl-hd"/></pattern><pattern id="${uid}l" width="2.3" height="2.3" patternUnits="userSpaceOnUse" patternTransform="rotate(-52)"><path d="M0 .6H2.3" class="rl-hl"/></pattern></defs>`;
  pieces.forEach((p, i) => {
    if (p.k === "body") {
      if (FLAT_ONLY.has(p.tone)) return void (out += `<path class="rl-${p.tone}" d="${p.d}"/><path class="rl-out" d="${p.d}"/>`);
      const s = span(p.d);
      const deep = Math.min(8, Math.max(1.2, s * 0.17));
      const id = `${uid}c${i}`;
      out +=
        `<clipPath id="${id}"><path d="${p.d}"/></clipPath><path class="rl-${p.tone}" d="${p.d}"/><g clip-path="url(#${id})">` +
        `<path d="${p.d}" fill="none" stroke="url(#${uid}d)" stroke-width="${n1(deep * 2)}" transform="translate(${n1(-deep * 0.86)} ${n1(-deep * 0.5)})"/>` +
        (LIGHT.has(p.tone) || s < 9 ? "" : `<path d="${p.d}" fill="none" stroke="url(#${uid}l)" stroke-width="${n1(deep * 1.1)}" transform="translate(${n1(deep * 0.44)} ${n1(deep * 0.36)})"/>`) +
        `<path class="rl-rim" d="${p.d}" transform="translate(.75 .65)"/></g><path class="rl-out" d="${p.d}"/>`;
    } else if (p.k === "flat") out += `<path class="rl-${p.tone}" d="${p.d}"/>`;
    else if (p.k === "bar")
      out += `<path class="rl-bar rl-edge" d="${p.d}" stroke-width="${n1(p.w + 1.7)}"/><path class="rl-bar rl-s-${p.tone}" d="${p.d}" stroke-width="${n1(p.w)}"/><path class="rl-bar rl-glint" d="${p.d}" stroke-width="${n1(Math.max(0.5, p.w * 0.2))}" transform="translate(${n1(-p.w * 0.22)} ${n1(-p.w * 0.22)})"/>`;
    else if (p.k === "line") out += `<path class="rl-bar ${p.tone ? `rl-s-${p.tone}` : "rl-cut"}" d="${p.d}" stroke-width="${p.w}"/>`;
    else
      out += `<circle class="rl-${p.tone} rl-out-in" cx="${n1(p.x)}" cy="${n1(p.y)}" r="${n1(p.r)}"/>${p.r > 1.4 ? `<circle class="rl-spark" cx="${n1(p.x - p.r * 0.32)}" cy="${n1(p.y - p.r * 0.34)}" r="${n1(p.r * 0.24)}"/>` : ""}`;
  });
  return out;
}
/** Not found: only the outlines, thin; what is in front still hides what is behind. */
export const etch = (pieces: Piece[]): string =>
  pieces
    .map((p) =>
      p.k === "body" ? `<path class="rl-ghost" d="${p.d}"/>` : p.k === "bar" ? `<path class="rl-bar rl-ghost-line" d="${p.d}" stroke-width="${n1(p.w + 1)}"/><path class="rl-bar rl-ghost-in" d="${p.d}" stroke-width="${n1(Math.max(0.2, p.w - 0.6))}"/>` : p.k === "bead" ? `<circle class="rl-ghost" cx="${n1(p.x)}" cy="${n1(p.y)}" r="${n1(p.r)}"/>` : "",
    )
    .join("");
/** Its thickness: the whole shape, in one tone. */
export const slab = (pieces: Piece[]): string =>
  pieces.map((p) => (p.k === "body" || p.k === "flat" ? `<path d="${p.d}"/>` : p.k === "bead" ? `<circle cx="${n1(p.x)}" cy="${n1(p.y)}" r="${n1(p.r)}"/>` : p.k === "bar" ? `<path class="rl-bar" d="${p.d}" stroke="currentColor" stroke-width="${n1(p.w + 1)}"/>` : "")).join("");
