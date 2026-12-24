/** The weather over a world: rain, flakes, leaves, fireflies. A few strokes per picture, whatever the size. */

const seeds = Float32Array.from({ length: 480 }, (_, i) => {
  const v = Math.sin(i * 127.1 + 3.7) * 43758.5453;
  return v - Math.floor(v);
});
const N = seeds.length / 4;

/** In screen points, over everything. `force` 0 to 1. */
export function rain(g: CanvasRenderingContext2D, w: number, h: number, t: number, force: number) {
  const n = Math.round(N * Math.min(1, force) * Math.min(1, w / 700 + 0.3));
  g.strokeStyle = `rgba(160,180,225,${0.18 + force * 0.16})`;
  g.lineWidth = 1.1;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const speed = 1.1 + seeds[i * 4 + 2]! * 0.7;
    const y = ((seeds[i * 4 + 1]! + t * speed) % 1) * (h + 40) - 20;
    const x = ((seeds[i * 4]! + t * 0.05) % 1) * (w + 60) - y * 0.12;
    const l = 9 + seeds[i * 4 + 3]! * 12;
    g.moveTo(x, y);
    g.lineTo(x - l * 0.12, y + l);
  }
  g.stroke();
}

export function flakes(g: CanvasRenderingContext2D, w: number, h: number, t: number, force: number) {
  const n = Math.round(N * Math.min(1, force));
  g.fillStyle = "#E9EDF6";
  for (const big of [0, 1]) {
    g.globalAlpha = big ? 0.75 : 0.4;
    g.beginPath();
    for (let i = big; i < n; i += 2) {
      const y = ((seeds[i * 4 + 1]! + t * (0.05 + seeds[i * 4 + 2]! * 0.06)) % 1) * (h + 20) - 10;
      const x = ((((seeds[i * 4]! + Math.sin(t * 0.6 + i) * 0.012) % 1) + 1) % 1) * w;
      const r = big ? 1.8 : 1.1;
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, 7);
    }
    g.fill();
  }
  g.globalAlpha = 1;
}

export function leaves(g: CanvasRenderingContext2D, w: number, h: number, t: number, force: number) {
  const n = Math.round(26 * Math.min(1, force));
  for (let i = 0; i < n; i++) {
    const y = ((seeds[i * 4 + 1]! + t * (0.04 + seeds[i * 4 + 2]! * 0.05)) % 1) * (h + 20) - 10;
    const x = ((seeds[i * 4]! + t * 0.02 + Math.sin(t + i) * 0.01) % 1) * w;
    const a = Math.sin(t * 2 + i * 3);
    g.fillStyle = i % 3 ? "#EE8A3A" : "#D7263D";
    g.globalAlpha = 0.65;
    g.beginPath();
    g.ellipse(x, y, 3.6, Math.abs(a) * 2 + 0.4, a, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
}

/** Fireflies wandering over a night: in the units of the world. */
export function fireflies(g: CanvasRenderingContext2D, w: number, h: number, t: number, n: number) {
  g.fillStyle = "#F4DFA4";
  for (let i = 0; i < n; i++) {
    const x = (seeds[i * 4]! + Math.sin(t * 0.11 + i) * 0.05) * w;
    const y = (seeds[i * 4 + 1]! + Math.cos(t * 0.13 + i * 2) * 0.06) * h;
    g.globalAlpha = Math.max(0, Math.sin(t * (0.7 + seeds[i * 4 + 2]!) + i * 1.7)) ** 3 * 0.8;
    g.beginPath();
    g.arc(x, y, 1.9, 0, 7);
    g.fill();
  }
  g.globalAlpha = 1;
}
