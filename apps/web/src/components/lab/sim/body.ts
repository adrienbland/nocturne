/** Creatures: points, bones (rigid) and muscles (they pull and push). Lengths in metres, y upwards. */

export interface Body {
  nodes: [number, number][];
  bones: [number, number][];
  muscles: [number, number][];
  /** The node that carries the head: if it touches the ground, the walk is over. */
  head: number;
}
export const LIMITS = { nodes: 14, bones: 26, muscles: 16 };

export const BODIES: Record<string, Body> = {
  quadrupede: {
    nodes: [[0, 1], [1.25, 1.02], [1.75, 1.5], [0.62, 0.8], [-0.14, 0.5], [-0.02, 0.02], [0.16, 0.5], [0.3, 0.02], [1.12, 0.5], [1.2, 0.02], [1.42, 0.5], [1.5, 0.02]],
    bones: [[0, 1], [0, 3], [1, 3], [1, 2], [2, 3], [0, 4], [4, 5], [0, 6], [6, 7], [1, 8], [8, 9], [1, 10], [10, 11]],
    muscles: [[3, 4], [0, 5], [3, 6], [0, 7], [3, 8], [1, 9], [3, 10], [1, 11]],
    head: 2,
  },
  bipede: {
    nodes: [[0, 1.05], [0.06, 1.62], [0.24, 1.98], [-0.3, 1.32], [-0.1, 0.55], [-0.2, 0.02], [0.2, 0.55], [0.18, 0.02], [0.06, 0.02], [0.44, 0.02]],
    bones: [[0, 1], [1, 2], [0, 3], [1, 3], [2, 3], [0, 4], [4, 5], [0, 6], [6, 7], [5, 8], [4, 8], [7, 9], [6, 9]],
    muscles: [[3, 4], [0, 5], [3, 6], [0, 7], [1, 4], [1, 6]],
    head: 2,
  },
  chenille: {
    nodes: [[0, 0.05], [0.42, 0.42], [0.84, 0.05], [1.26, 0.42], [1.68, 0.05], [2.1, 0.42], [2.5, 0.62]],
    bones: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]],
    muscles: [[0, 2], [1, 3], [2, 4], [3, 5], [4, 6]],
    head: 6,
  },
  sauteur: {
    nodes: [[0, 0.9], [0.62, 1.05], [0.95, 1.5], [0.25, 1.35], [-0.38, 0.55], [0.1, 0.32], [-0.2, 0.03], [0.24, 0.03]],
    bones: [[0, 1], [1, 2], [0, 3], [1, 3], [2, 3], [0, 4], [4, 5], [5, 6], [5, 7], [6, 7]],
    muscles: [[3, 4], [1, 4], [0, 5], [4, 6], [1, 5]],
    head: 2,
  },
};

export function readBody(raw: unknown): Body | null {
  const b = raw as Body | null;
  if (!b || !Array.isArray(b.nodes) || !Array.isArray(b.bones) || !Array.isArray(b.muscles)) return null;
  if (b.nodes.length < 3 || b.nodes.length > LIMITS.nodes || b.bones.length > LIMITS.bones || b.muscles.length > LIMITS.muscles || !b.muscles.length) return null;
  const okNode = (i: unknown) => Number.isInteger(i) && (i as number) >= 0 && (i as number) < b.nodes.length;
  const okLink = (l: unknown) => Array.isArray(l) && okNode(l[0]) && okNode(l[1]) && l[0] !== l[1];
  if (!b.nodes.every((n) => Array.isArray(n) && Number.isFinite(n[0]) && Number.isFinite(n[1]) && Math.abs(n[0]) < 20 && Math.abs(n[1]) < 20)) return null;
  if (!b.bones.every(okLink) || !b.muscles.every(okLink) || !okNode(b.head)) return null;
  return b;
}

/** What is missing before a hand-made creature can train. */
export function bodyProblem(b: Body): "nodes" | "muscles" | "loose" | null {
  if (b.nodes.length < 3) return "nodes";
  if (!b.muscles.length) return "muscles";
  // Everything must hold together.
  const seen = new Set([0]);
  const all = [...b.bones, ...b.muscles];
  for (let grew = true; grew; ) {
    grew = false;
    for (const [p, q] of all) if (seen.has(p) !== seen.has(q)) (seen.add(p), seen.add(q), (grew = true));
  }
  return seen.size === b.nodes.length ? null : "loose";
}

/** Stands the body on the ground, starting at x = 0. */
export function settle(b: Body): Body {
  const minY = Math.min(...b.nodes.map((n) => n[1]));
  const minX = Math.min(...b.nodes.map((n) => n[0]));
  const maxX = Math.max(...b.nodes.map((n) => n[0]));
  const mid = (minX + maxX) / 2;
  return { ...b, nodes: b.nodes.map(([x, y]) => [Math.round((x - mid) * 1000) / 1000, Math.round((y - minY + 0.02) * 1000) / 1000]) };
}
