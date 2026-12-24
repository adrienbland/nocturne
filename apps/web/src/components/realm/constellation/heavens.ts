import { rng } from "../sanctuary/pen";

/** What is behind the chart: the night itself, its river of light, and the citadel one looks from. Drawn once per size. */
type G = CanvasRenderingContext2D;

/** One colour for each constellation: its figure, its lines, its breath of light. */
export const HUES = ["#ffd27d", "#8fb8ff", "#ff9aa8", "#c9a2ff", "#7fe3bd", "#ffb072", "#9fe4ff", "#f3a6e6", "#d7e67e", "#a9b4ff"];

function glow(g: G, x: number, y: number, r: number, c: string, sx = 1, turn = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(sx, 1);
  const l = g.createRadialGradient(0, 0, 0, 0, 0, r);
  l.addColorStop(0, c);
  l.addColorStop(1, "transparent");
  g.fillStyle = l;
  g.fillRect(-r, -r, r * 2, r * 2);
  g.restore();
}

export function heavens(g: G, w: number, h: number) {
  const r = rng(41);
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#060716");
  sky.addColorStop(0.45, "#0f1030");
  sky.addColorStop(0.78, "#251a45");
  sky.addColorStop(1, "#4a2442");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "lighter";
  // The river crosses from the lower left to the upper right.
  const long = Math.hypot(w, h);
  const turn = -Math.atan2(h * 0.8, w);
  const at = (d: number, off: number) => [w / 2 + Math.cos(turn) * d - Math.sin(turn) * off, h * 0.46 + Math.sin(turn) * d + Math.cos(turn) * off] as const;
  for (const [d, off, size, c] of [
    [-0.36, 0.01, 0.26, "rgba(255,120,150,.15)"],
    [-0.12, -0.03, 0.24, "rgba(130,110,255,.2)"],
    [0.12, 0.03, 0.22, "rgba(90,150,255,.17)"],
    [0.36, -0.01, 0.24, "rgba(190,110,255,.17)"],
    [0.02, 0, 0.16, "rgba(255,214,170,.11)"],
  ] as const) {
    const [x, y] = at(d * long, off * long);
    glow(g, x, y, size * long, c, 1.35, turn);
  }
  const gauss = () => (r() + r() + r() + r() - 2) / 2;
  const dust = Math.min(5200, (w * h) / 190);
  for (let i = 0; i < dust; i++) {
    const [x, y] = at((r() - 0.5) * long * 1.2, gauss() * long * 0.17);
    g.globalAlpha = 0.12 + r() * 0.5;
    g.fillStyle = r() < 0.2 ? "#ffc9d2" : r() < 0.4 ? "#bcd0ff" : "#fff4e2";
    const s = r() < 0.93 ? 0.9 : 1.5;
    g.fillRect(x, y, s, s);
  }
  for (let i = 0; i < Math.min(700, (w * h) / 1900); i++) {
    const s = 0.5 + r() ** 5 * 1.7;
    g.globalAlpha = 0.3 + r() * 0.6;
    g.fillStyle = ["#ffffff", "#ffe7bf", "#c5d6ff", "#ffc7c7"][Math.floor(r() * 4)]!;
    g.beginPath();
    g.arc(r() * w, r() * h, s, 0, 7);
    g.fill();
  }
  // Dark lanes, as in the real one.
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
  for (let i = 0; i < 9; i++) {
    const [x, y] = at((i / 8 - 0.5) * long * 0.95, gauss() * long * 0.04);
    glow(g, x, y, long * (0.035 + r() * 0.03), "rgba(8,8,28,.5)", 2.8, turn + (r() - 0.5) * 0.3);
  }
}

/** The land at the foot of the sky, `h` high: far mountains, firs, the citadel with its lit windows and one who looks up. */
export function land(g: G, w: number, h: number) {
  const r = rng(7);
  glow(g, w * 0.5, h, h * 1.1, "rgba(255,120,110,.3)", w / h / 1.5);
  for (const [base, up, c, step] of [
    [0.62, 0.3, "#2a1c40", 90],
    [0.74, 0.22, "#1a122c", 62],
  ] as const) {
    g.beginPath();
    g.moveTo(0, h);
    for (let x = -20; x <= w + step; x += step * (0.5 + r() * 0.8)) g.lineTo(x, h * (base - (r() * 0.75 + (Math.floor(x / step) % 2) * 0.25) * up));
    g.lineTo(w + step, h);
    g.fillStyle = c;
    g.fill();
  }
  const ground = "#0b0814";
  g.fillStyle = ground;
  g.beginPath();
  g.moveTo(0, h);
  g.lineTo(0, h * 0.8);
  g.bezierCurveTo(w * 0.25, h * 0.74, w * 0.3, h * 0.88, w * 0.52, h * 0.84);
  g.bezierCurveTo(w * 0.7, h * 0.8, w * 0.8, h * 0.7, w, h * 0.78);
  g.lineTo(w, h);
  g.fill();
  const u = h / 200;
  const fir = (x: number, y: number, s: number) => {
    g.beginPath();
    for (let k = 0; k < 4; k++) {
      const top = y - s * (1 - k * 0.2);
      const wide = s * (0.09 + k * 0.055);
      g.moveTo(x, top);
      g.lineTo(x + wide, top + s * 0.32);
      g.lineTo(x - wide, top + s * 0.32);
    }
    g.fill();
  };
  g.fillStyle = ground;
  for (let x = w * 0.02; x < w; x += (10 + r() * 26) * u) if (x < w * 0.2 || x > w * 0.9 || r() < 0.24) fir(x, h * 0.86, (26 + r() * 34) * u);
  // The citadel, on the hill on the right.
  const cx = w > 700 ? w * 0.79 : w * 0.72;
  const cy = h * 0.8;
  const tower = (x: number, wide: number, tall: number, roof: number) => {
    g.fillRect(cx + (x - wide / 2) * u, cy - tall * u, wide * u, (tall + 40) * u);
    g.beginPath();
    g.moveTo(cx + (x - wide / 2 - 4) * u, cy - tall * u);
    g.lineTo(cx + x * u, cy - (tall + roof) * u);
    g.lineTo(cx + (x + wide / 2 + 4) * u, cy - tall * u);
    g.fill();
  };
  g.fillStyle = "#120c1e";
  tower(-64, 24, 58, 34);
  tower(-26, 30, 92, 48);
  tower(20, 22, 66, 36);
  tower(58, 26, 80, 42);
  g.fillRect(cx - 78 * u, cy - 38 * u, 152 * u, 80 * u);
  for (let x = -78; x < 74; x += 12) g.fillRect(cx + x * u, cy - 45 * u, 7 * u, 9 * u);
  for (const [x, y] of [[-64, 44], [-26, 76], [-26, 56], [20, 50], [58, 64], [58, 44], [-46, 20], [-8, 20], [6, 20], [38, 20]] as const) {
    glow(g, cx + x * u, cy - y * u, 13 * u, "rgba(255,190,100,.5)");
    g.fillStyle = "#ffd58c";
    g.fillRect(cx + (x - 1.8) * u, cy - (y + 5) * u, 3.6 * u, 8 * u);
  }
  // The one who looks, and the glass.
  const px = w > 700 ? w * 0.235 : w * 0.2;
  const py = h * 0.83;
  g.save();
  g.translate(px, py);
  g.scale(u * 0.8, u * 0.8);
  g.fillStyle = "#07050d";
  g.strokeStyle = "#07050d";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(46, -34);
  g.lineTo(30, 12);
  g.moveTo(46, -34);
  g.lineTo(62, 12);
  g.moveTo(46, -34);
  g.lineTo(48, 12);
  g.stroke();
  g.save();
  g.translate(46, -36);
  g.rotate(-0.62);
  g.fillRect(-26, -5, 40, 10);
  g.fillRect(12, -7.5, 34, 15);
  g.strokeStyle = "#e0b45e";
  g.lineWidth = 1.6;
  g.strokeRect(12, -7.5, 34, 15);
  g.strokeRect(-26, -5, 38, 10);
  g.restore();
  g.fillStyle = "#c21f35";
  g.beginPath();
  g.moveTo(6, -52);
  g.bezierCurveTo(18, -52, 20, -38, 16, -31);
  g.bezierCurveTo(24, -14, 26, 2, 28, 14);
  g.lineTo(-14, 14);
  g.bezierCurveTo(-12, -4, -10, -18, -4, -31);
  g.bezierCurveTo(-7, -40, -4, -52, 6, -52);
  g.fill();
  g.fillStyle = "#07050d";
  g.beginPath();
  g.ellipse(9, -41, 5.5, 7, 0.2, 0, 7);
  g.fill();
  g.restore();
}
