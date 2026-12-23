/**
 * Where the stars are. Every folder has its region of the plate; inside it, stars keep apart and
 * links draw them together. No clock and no chance: the same vault always gives the same sky, and a
 * note added to it takes a free place without moving the others. Pure, run in a worker.
 */

/** Radius of the plate, in the units of the sky. */
export const PLATE = 1000;

export interface LayoutInput {
  n: number;
  /** Region of each star, and what each one weighs (its links). */
  group: Int32Array;
  degree: Int32Array;
  /** 0 to 1, from the path of the note. */
  seed: Float64Array;
  /** Pairs, each once. */
  links: Int32Array;
  /** Number of regions. */
  groups: number;
  /** Where the stars were last time; NaN for a new one. */
  x: Float64Array;
  y: Float64Array;
}
export interface Places {
  x: Float64Array;
  y: Float64Array;
}

const TURN = Math.PI * (3 - Math.sqrt(5));

/** Centres of the regions, the biggest near the pole. */
function regions(input: LayoutInput, unit: number, fixed: (number[] | null)[]) {
  const { groups, group, links } = input;
  const count = new Array<number>(groups).fill(0);
  for (const g of group) count[g]!++;
  const r = count.map((c) => unit * Math.sqrt(c + 1.5));
  const order = count.map((_, i) => i).sort((a, b) => count[b]! - count[a]! || a - b);
  const x = new Array<number>(groups).fill(0);
  const y = new Array<number>(groups).fill(0);
  order.forEach((g, k) => {
    const d = k === 0 && groups > 3 ? PLATE * 0.12 : PLATE * 0.66 * Math.sqrt((k + 0.6) / groups);
    x[g] = fixed[g]?.[0] ?? d * Math.cos(k * TURN - 2.2);
    y[g] = fixed[g]?.[1] ?? d * Math.sin(k * TURN - 2.2);
  });
  const pull = new Map<number, number>();
  for (let l = 0; l < links.length; l += 2) {
    const a = group[links[l]!]!;
    const b = group[links[l + 1]!]!;
    if (a !== b) pull.set(Math.min(a, b) * groups + Math.max(a, b), (pull.get(Math.min(a, b) * groups + Math.max(a, b)) ?? 0) + 1);
  }
  const move = (g: number, dx: number, dy: number) => {
    if (!fixed[g]) (x[g]! += dx), (y[g]! += dy);
  };
  for (let it = 0; it < 500; it++) {
    const cool = 1 - it / 500;
    for (const [k, w] of pull) {
      const a = Math.floor(k / groups);
      const b = k % groups;
      const f = 0.012 * cool * Math.min(1, w / 12);
      const dx = (x[b]! - x[a]!) * f;
      const dy = (y[b]! - y[a]!) * f;
      move(a, dx, dy);
      move(b, -dx, -dy);
    }
    for (let a = 0; a < groups; a++)
      for (let b = a + 1; b < groups; b++) {
        const dx = x[b]! - x[a]!;
        const dy = y[b]! - y[a]!;
        const d = Math.hypot(dx, dy) || 1;
        const want = (r[a]! + r[b]!) * 1.06 + 16;
        if (d >= want) continue;
        const f = ((want - d) / d) * 0.5;
        move(a, -dx * f, -dy * f);
        move(b, dx * f, dy * f);
      }
    for (let g = 0; g < groups; g++) {
      const d = Math.hypot(x[g]!, y[g]!) || 1;
      const most = Math.max(0, PLATE * 0.97 - r[g]!);
      if (d > most) move(g, x[g]! * (most / d - 1), y[g]! * (most / d - 1));
    }
  }
  // The plate is filled to its edge, whatever the links drew together.
  if (!fixed.some(Boolean)) {
    const reach = Math.max(...x.map((_, g) => Math.hypot(x[g]!, y[g]!) + r[g]!));
    const wide = Math.max(...x.map((_, g) => Math.hypot(x[g]!, y[g]!)));
    const f = wide > 1 ? Math.min(1.5, (PLATE * 0.95 - (reach - wide)) / wide) : 1;
    if (f > 1) for (let g = 0; g < groups; g++) (x[g]! *= f), (y[g]! *= f);
  }
  return { x, y, r };
}

export function settle(input: LayoutInput): Places {
  const { n, group, degree, seed, links, groups } = input;
  const x = Float64Array.from(input.x);
  const y = Float64Array.from(input.y);
  let known = 0;
  for (let i = 0; i < n; i++) if (Number.isFinite(x[i]!) && Number.isFinite(y[i]!)) known++;
  if (known === n) return { x, y };
  // Mostly new: a sky of its own. A few new ones: they alone look for a place.
  const redo = known < n * 0.6;
  const held = new Uint8Array(n);
  const mid: (number[] | null)[] = new Array(groups).fill(null);
  if (!redo) {
    const sum = Array.from({ length: groups }, () => [0, 0, 0]);
    for (let i = 0; i < n; i++)
      if (Number.isFinite(x[i]!)) {
        held[i] = 1;
        const s = sum[group[i]!]!;
        (s[0]! += x[i]!), (s[1]! += y[i]!), s[2]!++;
      }
    sum.forEach((s, g) => s[2]! && (mid[g] = [s[0]! / s[2]!, s[1]! / s[2]!]));
  }
  const unit = Math.min(74, Math.sqrt((0.5 * PLATE * PLATE) / Math.max(1, n + groups * 1.5)));
  const at = regions(input, unit, mid);

  for (let i = 0; i < n; i++) {
    if (held[i]) continue;
    const g = group[i]!;
    const a = seed[i]! * 6.2832 * 7;
    const d = at.r[g]! * 0.9 * Math.sqrt((seed[i]! * 9973) % 1);
    x[i] = at.x[g]! + d * Math.cos(a);
    y[i] = at.y[g]! + d * Math.sin(a);
  }

  // Room asked by each star: uneven, so that the field is not a grid; more for the big ones.
  const room = Float64Array.from({ length: n }, (_, i) => unit * (0.62 + 0.5 * ((seed[i]! * 7919) % 1) + 0.13 * Math.log2(1 + degree[i]!)));
  const cell = unit * 3;
  const side = Math.ceil((2.2 * PLATE) / cell) + 2;
  const col = (v: number) => Math.min(side - 1, Math.max(0, Math.floor((v + 1.1 * PLATE) / cell) + 1));
  const head = new Int32Array(side * side);
  const next = new Int32Array(n);
  /** Pushes apart what is too close; `hard`: at once, down to a smaller distance. */
  const apart = (power: number, hard: boolean) => {
    head.fill(-1);
    for (let i = 0; i < n; i++) {
      const c = col(y[i]!) * side + col(x[i]!);
      next[i] = head[c]!;
      head[c] = i;
    }
    for (let i = 0; i < n; i++) {
      const cx = col(x[i]!);
      const cy = col(y[i]!);
      for (let gy = Math.max(0, cy - 1); gy <= Math.min(side - 1, cy + 1); gy++)
        for (let gx = Math.max(0, cx - 1); gx <= Math.min(side - 1, cx + 1); gx++)
          for (let j = head[gy * side + gx]!; j >= 0; j = next[j]!) {
            if (j <= i || (held[i] && held[j])) continue;
            const dx = x[j]! - x[i]!;
            const dy = y[j]! - y[i]!;
            // Two regions keep a little sky between them.
            const want = (room[i]! + room[j]!) * (hard ? 0.62 : group[i] === group[j] ? 1 : 1.45);
            const d2 = dx * dx + dy * dy;
            if (d2 >= want * want) continue;
            const d = Math.sqrt(d2) || 0.01;
            const f = (((want - d) / d) * power) / (held[i] || held[j] ? 1 : 2);
            if (!held[i]) (x[i]! -= dx * f), (y[i]! -= dy * f);
            if (!held[j]) (x[j]! += dx * f), (y[j]! += dy * f);
          }
    }
  };
  const inside = () => {
    for (let i = 0; i < n; i++) {
      if (held[i]) continue;
      const d = Math.hypot(x[i]!, y[i]!);
      if (d > PLATE * 0.975) (x[i]! *= (PLATE * 0.975) / d), (y[i]! *= (PLATE * 0.975) / d);
    }
  };
  const ROUNDS = redo ? 260 : 120;
  for (let it = 0; it < ROUNDS; it++) {
    const cool = 1 - it / ROUNDS;
    for (let l = 0; l < links.length; l += 2) {
      const a = links[l]!;
      const b = links[l + 1]!;
      const same = group[a] === group[b];
      const dx = x[b]! - x[a]!;
      const dy = y[b]! - y[a]!;
      const d = Math.hypot(dx, dy) || 1;
      const rest = unit * 1.5;
      if (d <= rest) continue;
      const f = ((d - rest) / d) * cool * (same ? 0.16 : 0.012);
      // The one with fewer links comes to the other.
      const wa = degree[b]! / (degree[a]! + degree[b]! || 1) / Math.sqrt(1 + degree[a]! * 0.4);
      const wb = degree[a]! / (degree[a]! + degree[b]! || 1) / Math.sqrt(1 + degree[b]! * 0.4);
      if (!held[a]) (x[a]! += dx * f * wa), (y[a]! += dy * f * wa);
      if (!held[b]) (x[b]! -= dx * f * wb), (y[b]! -= dy * f * wb);
    }
    for (let i = 0; i < n; i++) {
      if (held[i]) continue;
      const g = group[i]!;
      const dx = at.x[g]! - x[i]!;
      const dy = at.y[g]! - y[i]!;
      const d = Math.hypot(dx, dy) || 1;
      const over = d - at.r[g]!;
      const f = over > 0 ? (over / d) * 0.5 : 0.006 * cool;
      x[i]! += dx * f;
      y[i]! += dy * f;
    }
    apart(0.35 + 0.25 * (1 - cool), false);
    inside();
  }
  for (let it = 0; it < 60; it++) {
    apart(1, true);
    inside();
  }
  return { x, y };
}
