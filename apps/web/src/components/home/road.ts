/**
 * The road of the days to come, in one-point perspective: one course of flagstones a day, a heavier
 * one each Monday, an arch over the first of each month, the citadel at the end. Drawn only when
 * somebody walks on it (docs/DIRECTION.md, engraving by lines).
 */
const NEAR = 5.5;
export const HORIZON = 0.36;
/** Size of a thing `ahead` days in front of the walker (1 at his feet). */
export const scaleAt = (ahead: number) => 1 / Math.max(0.12, 1 + (ahead + 0.9) / NEAR);
const bend = (d: number) => 1.9 * Math.sin(d / 11 + 0.4) + 1.5 * Math.sin(d / 29 + 2);
/** Sideways place, in half-roads, of the middle of the road, seen from day `pos`. */
const middle = (d: number, pos: number) => bend(d) - bend(pos) - ((bend(pos + 1) - bend(pos - 1)) / 2) * (d - pos) * 0.72;
export interface Place {
  x: number;
  y: number;
  s: number;
}
export function place(d: number, side: number, pos: number, w: number, h: number): Place {
  const s = scaleAt(d - pos);
  const half = Math.min(w * 0.3, h * 0.62);
  return { x: w / 2 + (middle(d, pos) * 0.55 + side) * half * s, y: h * (HORIZON + (0.93 - HORIZON) * s), s };
}
const rnd = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const ivory = (a: number) => `rgba(236,229,214,${Math.max(0, Math.min(1, a)).toFixed(3)})`;

export function drawRoad(c: CanvasRenderingContext2D, w: number, h: number, pos: number, today: Date, months: string, glows: { d: number; side: number; rgb: string }[]) {
  const hor = h * HORIZON;
  c.clearRect(0, 0, w, h);
  c.lineCap = "round";
  c.lineJoin = "round";
  // Sky, then the glow the citadel keeps at the end of the road.
  let g = c.createLinearGradient(0, 0, 0, hor);
  g.addColorStop(0, "#0b0b0f");
  g.addColorStop(1, "#24212a");
  c.fillStyle = g;
  c.fillRect(0, 0, w, hor + 1);
  const turn = -((bend(pos + 1) - bend(pos - 1)) / 2) * w * 0.32;
  for (let i = 0; i < 90; i++) {
    const x = (((rnd(i) * w * 1.6 + turn * 0.5) % (w * 1.2)) + w * 1.2) % (w * 1.2);
    const r = rnd(i + 500);
    c.fillStyle = ivory(0.2 + r * 0.6);
    c.fillRect(x, rnd(i + 900) * hor * 0.86, r > 0.9 ? 2 : 1.1, r > 0.9 ? 2 : 1.1);
  }
  const end = w / 2 + turn * 0.6 + w * 0.04;
  g = c.createRadialGradient(end, hor, 0, end, hor, w * 0.42);
  g.addColorStop(0, "rgba(238,150,80,.36)");
  g.addColorStop(0.4, "rgba(176,30,50,.15)");
  g.addColorStop(1, "rgba(176,30,50,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, w, hor + 1);

  // Two ranges, hatched down their right faces.
  for (let k = 0; k < 2; k++) {
    const step = 26 + k * 12;
    const base = turn * (0.5 + k * 0.25);
    const from = Math.floor(-base / step) - 2;
    const pts: [number, number][] = [];
    for (let i = from; i * step + base < w + step * 2; i++) pts.push([i * step + base, hor - (k ? 7 : 20) - rnd(i + k * 77) * (k ? 26 : 52) * (h / 420)]);
    c.beginPath();
    c.moveTo(pts[0]![0], hor + 2);
    for (const p of pts) c.lineTo(...p);
    c.lineTo(w + 60, hor + 2);
    c.fillStyle = k ? "#0f0e12" : "#17161b";
    c.fill();
    c.strokeStyle = ivory(k ? 0.36 : 0.22);
    c.lineWidth = 1;
    c.beginPath();
    pts.forEach(([x, y], i) => {
      if (i) c.lineTo(x, y);
      else c.moveTo(x, y);
      const n = pts[i + 1];
      if (n && n[1] > y) for (let j = 1; j < 6; j++) (c.moveTo(x + (j * step) / 7, y + ((n[1] - y) * j) / 7), c.lineTo(x + (j * step) / 7 - 5, Math.min(hor, y + 9 + j * 3)), c.moveTo(x, y));
    });
    c.stroke();
  }
  castle(c, end, hor + 1, h / 420);

  // Ground.
  g = c.createLinearGradient(0, hor, 0, h);
  g.addColorStop(0, "#1c1a1f");
  g.addColorStop(0.25, "#141317");
  g.addColorStop(1, "#0d0d10");
  c.fillStyle = g;
  c.fillRect(0, hor, w, h - hor);
  c.lineWidth = 1;
  // The field: short strokes that belong to a day, so that they come nearer as one walks.
  const first = Math.floor(pos * 3) - 2;
  for (let i = first + 170; i >= first; i--) {
    const d = i / 3;
    for (let j = 0; j < 7; j++) {
      const r = rnd(i * 7 + j);
      const side = (j % 2 ? 1 : -1) * (1.5 + r * 7);
      const p = place(d, side, pos, w, h);
      if (p.y > h + 4 || p.x < -90 || p.x > w + 90) continue;
      const len = (16 + rnd(i + j * 31) * 60) * p.s;
      c.strokeStyle = ivory(0.05 + p.s * 0.17);
      c.beginPath();
      c.moveTo(p.x - len / 2, p.y);
      c.lineTo(p.x + len / 2, p.y);
      if (p.s > 0.24 && r > 0.72) for (let b = -1; b < 2; b++) (c.moveTo(p.x + b * 3 * p.s, p.y), c.lineTo(p.x + b * 7 * p.s, p.y - (9 + r * 9) * p.s));
      c.stroke();
    }
  }

  // The road itself.
  const edge = (side: number) => {
    const out: Place[] = [];
    for (let a = 150; a > -2.6; a -= a > 40 ? 5 : a > 10 ? 1 : 0.25) out.push(place(pos + a, side, pos, w, h));
    return out;
  };
  const [L, R] = [edge(-1), edge(1)];
  c.beginPath();
  L.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
  [...R].reverse().forEach((p) => c.lineTo(p.x, p.y));
  g = c.createLinearGradient(0, hor, 0, h);
  g.addColorStop(0, "#4a3a35");
  g.addColorStop(0.22, "#2c2a2f");
  g.addColorStop(1, "#1f1e23");
  c.fillStyle = g;
  c.fill();
  c.save();
  c.clip();
  const day0 = Math.floor(pos) - 3;
  for (let d = day0 + 75; d >= day0; d--) {
    const [a, b] = [place(d - 0.5, -1, pos, w, h), place(d - 0.5, 1, pos, w, h)];
    if (a.y > h + 60) continue;
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + d);
    const monday = date.getDay() === 1;
    const weekend = date.getDay() % 6 === 0;
    const far = place(d + 0.5, -1, pos, w, h);
    const farR = place(d + 0.5, 1, pos, w, h);
    if (weekend) {
      c.fillStyle = "rgba(0,0,0,.26)";
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.lineTo(farR.x, farR.y);
      c.lineTo(far.x, far.y);
      c.fill();
    }
    c.strokeStyle = monday ? ivory(0.24 + a.s * 0.6) : ivory(0.05 + a.s * 0.34);
    c.lineWidth = monday ? Math.max(1, 3 * a.s) : Math.max(0.6, 1.6 * a.s);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.quadraticCurveTo((a.x + b.x) / 2, a.y - 5 * a.s, b.x, b.y);
    if (a.s > 0.17)
      for (let j = 0; j < 5; j++) {
        const u = -1 + (2 * (j + (d % 2 ? 0.75 : 0.25) + (rnd(d * 5 + j) - 0.5) * 0.4)) / 5;
        const [p, q] = [place(d - 0.5, u, pos, w, h), place(d + 0.5, u, pos, w, h)];
        c.moveTo(p.x, p.y);
        c.lineTo(q.x, q.y);
        // worn corners
        if (a.s > 0.3 && rnd(d + j * 9) > 0.55) {
          const m = place(d + 0.1, u + 0.16, pos, w, h);
          for (let k = 0; k < 4; k++) (c.moveTo(m.x + k * 5 * m.s, m.y), c.lineTo(m.x + (k * 5 + 9) * m.s, m.y - 5 * m.s));
        }
      }
    c.stroke();
  }
  c.restore();
  for (const side of [L, R]) {
    c.strokeStyle = ivory(0.62);
    for (let i = 1; i < side.length; i++) {
      c.lineWidth = Math.max(0.6, 2.6 * side[i]!.s);
      c.globalAlpha = 0.25 + side[i]!.s * 0.7;
      c.beginPath();
      c.moveTo(side[i - 1]!.x, side[i - 1]!.y);
      c.lineTo(side[i]!.x, side[i]!.y);
      c.stroke();
    }
  }
  c.globalAlpha = 1;

  // The light of what is due, on the ground around it.
  for (const l of glows) {
    const p = place(l.d, l.side, pos, w, h);
    if (p.s > 1.7) continue;
    const r = 190 * p.s * (h / 420) + 12;
    c.save();
    c.translate(p.x, p.y);
    c.scale(1, 0.34);
    g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, `rgba(${l.rgb},.5)`);
    g.addColorStop(1, `rgba(${l.rgb},0)`);
    c.fillStyle = g;
    c.fillRect(-r, -r, r * 2, r * 2);
    c.restore();
  }

  // What stands beside it, from the furthest to the nearest.
  const u = h / 420;
  for (let d = day0 + 95; d >= day0 + 2; d--) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + d);
    for (const side of [-1, 1]) {
      const r = rnd(d * 2 + side);
      if (r > 0.46) continue;
      const p = place(d + r, side * (2.7 + r * 5), pos, w, h);
      if (p.x > -80 && p.x < w + 80) tree(c, p, (130 + rnd(d + side * 40) * 90) * u, r < 0.24, d * side, w);
    }
    if (date.getDate() === 1) arch(c, d, pos, w, h, date.toLocaleDateString(months, { month: "long" }));
    else if (date.getDay() === 1) {
      const p = place(d - 0.5, 1.22, pos, w, h);
      const size = 25 * u * p.s;
      if (size > 7 && p.s < 1.5) {
        c.font = `600 ${size.toFixed(1)}px "Archivo Variable", Archivo, sans-serif`;
        c.textAlign = "left";
        c.fillStyle = ivory(Math.min(0.85, p.s * 1.5));
        c.fillText(date.toLocaleDateString(months, { weekday: "short", day: "numeric" }), p.x, p.y);
      }
    }
  }
  // Mist where the road is lost to sight.
  g = c.createLinearGradient(0, hor - 14 * u, 0, hor + 34 * u);
  g.addColorStop(0, "rgba(120,96,92,0)");
  g.addColorStop(0.4, "rgba(120,92,88,.28)");
  g.addColorStop(1, "rgba(120,92,88,0)");
  c.fillStyle = g;
  c.fillRect(0, hor - 14 * u, w, 48 * u);
}

function castle(c: CanvasRenderingContext2D, x: number, y: number, u: number) {
  c.fillStyle = "#0a0a0d";
  c.strokeStyle = ivory(0.5);
  c.lineWidth = 1;
  for (const [dx, bw, bh, roof] of [[-46, 15, 34, 14], [-28, 22, 26, 0], [-13, 13, 62, 26], [2, 26, 40, 0], [16, 12, 76, 30], [31, 20, 30, 0], [46, 14, 44, 18]] as const) {
    const [l, t, ww] = [x + dx * u, y - bh * u, bw * u];
    c.beginPath();
    c.moveTo(l - ww / 2, y);
    c.lineTo(l - ww / 2, t);
    if (roof) (c.lineTo(l - ww / 2 - 2 * u, t), c.lineTo(l, t - roof * u), c.lineTo(l + ww / 2 + 2 * u, t));
    else for (let k = 0; k < 4; k++) (c.lineTo(l - ww / 2 + (k * ww) / 4, t - 3 * u), c.lineTo(l - ww / 2 + ((k + 0.5) * ww) / 4, t - 3 * u), c.lineTo(l - ww / 2 + ((k + 0.5) * ww) / 4, t), c.lineTo(l - ww / 2 + ((k + 1) * ww) / 4, t));
    c.lineTo(l + ww / 2, t);
    c.lineTo(l + ww / 2, y);
    c.fill();
    c.stroke();
  }
  c.fillStyle = "#FFB861";
  for (const [dx, dy] of [[-46, 24], [-13, 50], [-13, 34], [16, 64], [16, 44], [2, 22], [46, 32], [-28, 14]] as const) c.fillRect(x + (dx - 1) * u, y - dy * u, 2.4 * u, 4.6 * u);
}

function tree(c: CanvasRenderingContext2D, p: Place, tall: number, bare: boolean, seed: number, w: number) {
  const H = tall * p.s;
  if (H < 5) return;
  const away = p.x > w / 2 ? 1 : -1;
  c.save();
  c.translate(p.x, p.y);
  c.fillStyle = "#08080a";
  c.strokeStyle = ivory(0.14 + p.s * 0.5);
  c.lineWidth = Math.max(0.6, 1.3 * p.s);
  if (bare) {
    // A dead oak: each limb forks twice.
    const limb = (x: number, y: number, a: number, l: number, n: number) => {
      const [X, Y] = [x + Math.cos(a) * l, y + Math.sin(a) * l];
      c.lineWidth = Math.max(0.7, n * 1.9 * p.s);
      c.strokeStyle = n > 2 ? "#4b4748" : ivory(0.2 + p.s * 0.4);
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (rnd(seed + n) - 0.5) * l * 0.3, y + Math.sin(a) * l * 0.5, X, Y);
      c.stroke();
      if (n > 1) (limb(X, Y, a - 0.35 - rnd(seed + n * 3) * 0.45, l * 0.72, n - 1), limb(X, Y, a + 0.3 + rnd(seed + n * 5) * 0.5, l * 0.68, n - 1));
    };
    limb(0, 0, -Math.PI / 2 + (rnd(seed) - 0.5) * 0.2, H * 0.34, H > 40 ? 4 : 3);
  } else {
    // A cypress, lit on the side of the road.
    const W = H * 0.15;
    c.beginPath();
    c.moveTo(-W * 0.2, 0);
    c.bezierCurveTo(-W * 1.7, -H * 0.2, -W, -H * 0.72, 0, -H);
    c.bezierCurveTo(W, -H * 0.72, W * 1.7, -H * 0.2, W * 0.2, 0);
    c.fill();
    c.beginPath();
    const n = Math.min(17, Math.floor(H / 7));
    for (let k = 1; k < n; k++) {
      const v = k / n;
      const half = W * 1.18 * Math.sin(Math.PI * Math.pow(v, 0.62)) ** 0.8;
      c.moveTo(-away * half, -v * H);
      c.lineTo(-away * half * (0.15 + rnd(seed + k) * 0.35), -v * H - H * 0.045);
    }
    c.stroke();
  }
  c.restore();
}

/** The first of a month is an arch one walks under. */
function arch(c: CanvasRenderingContext2D, d: number, pos: number, w: number, h: number, name: string) {
  const [l, r] = [place(d - 0.5, -1.75, pos, w, h), place(d - 0.5, 1.75, pos, w, h)];
  const s = l.s;
  if (s > 2.1 || s < 0.05) return;
  const u = (h / 420) * s;
  c.globalAlpha = s > 1.25 ? Math.max(0, (2.1 - s) / 0.85) : 1;
  const [mid, y] = [(l.x + r.x) / 2, l.y];
  const pw = 46 * u;
  const top = y - 290 * u;
  const crown = y - 600 * u;
  const curve = (inset: number) => {
    c.moveTo(l.x + inset, y);
    c.lineTo(l.x + inset, top);
    c.quadraticCurveTo(l.x + inset + (mid - l.x) * 0.1, crown + inset * 1.2 + 110 * u, mid, crown + inset * 1.25);
    c.quadraticCurveTo(r.x - inset - (r.x - mid) * 0.1, crown + inset * 1.2 + 110 * u, r.x - inset, top);
    c.lineTo(r.x - inset, y);
  };
  c.beginPath();
  curve(0);
  c.lineTo(r.x - pw, y);
  c.lineTo(r.x - pw, top);
  c.quadraticCurveTo(r.x - pw - (r.x - mid) * 0.1, crown + pw * 1.2 + 110 * u, mid, crown + pw * 1.25);
  c.quadraticCurveTo(l.x + pw + (mid - l.x) * 0.1, crown + pw * 1.2 + 110 * u, l.x + pw, top);
  c.lineTo(l.x + pw, y);
  c.closePath();
  c.fillStyle = "#2a282e";
  c.fill();
  c.strokeStyle = ivory(0.34 + s * 0.5);
  c.lineWidth = Math.max(0.8, 2 * s);
  c.stroke();
  // courses, and the shaded side
  c.lineWidth = Math.max(0.5, 1.2 * s);
  c.strokeStyle = ivory(0.12 + s * 0.3);
  c.beginPath();
  if (s > 0.12)
    for (let k = 1; k < 9; k++) {
      const yy = y - (290 * u * k) / 9;
      c.moveTo(l.x, yy);
      c.lineTo(l.x + pw, yy);
      c.moveTo(r.x - pw, yy);
      c.lineTo(r.x, yy);
      if (s > 0.25) for (let q = 0; q < 4; q++) (c.moveTo(r.x - pw * 0.42, yy + (q * 290 * u) / 40), c.lineTo(r.x, yy + (q * 290 * u) / 40));
    }
  c.stroke();
  // its name on a banner hung from the crown
  const size = 34 * u;
  if (size > 5) {
    c.font = `700 ${size.toFixed(1)}px "Archivo Variable", Archivo, sans-serif`;
    c.textAlign = "center";
    const bw = c.measureText(name).width / 2 + 18 * u;
    const by = crown + 92 * u;
    c.fillStyle = "#9c1b2e";
    c.beginPath();
    c.moveTo(mid - bw, by);
    c.lineTo(mid + bw, by);
    c.lineTo(mid + bw, by + 56 * u);
    c.lineTo(mid, by + 72 * u);
    c.lineTo(mid - bw, by + 56 * u);
    c.fill();
    c.strokeStyle = ivory(0.75);
    c.beginPath();
    c.moveTo(mid - bw - 6 * u, by);
    c.lineTo(mid + bw + 6 * u, by);
    c.stroke();
    c.fillStyle = "#F7F1E4";
    c.fillText(name, mid, by + 39 * u);
  }
  c.globalAlpha = 1;
}
