import { arch, disc, fill, hatch, masonry, poly, rect, rng, shade, stroke, within, type G } from "../../realm/sanctuary/pen";

/** The strongroom: gold up to the knees, a shaft of light, and three plinths in it. */
export const ROOM_BOX = [0, 0, 1600, 760] as const;
/** The three plinths: middle of the top, and how wide the thing it carries may be. */
export const PLINTHS = [
  { x: 800, y: 480, w: 200 },
  { x: 1085, y: 420, w: 250 },
  { x: 1370, y: 480, w: 200 },
] as const;
const LINE = "#0a0806";
const FLOOR = 640;

function coin(g: G, x: number, y: number, r: number, lit: number) {
  const c = lit > 0.72 ? "#ffe08a" : lit > 0.4 ? "#d9a441" : lit > 0.18 ? "#9a6c26" : "#5c3d17";
  g.fillStyle = LINE;
  g.beginPath();
  g.ellipse(x, y + r * 0.26, r + 1.4, r * 0.5 + 1.4, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#6e4a1b";
  g.beginPath();
  g.ellipse(x, y + r * 0.22, r, r * 0.5, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = c;
  g.beginPath();
  g.ellipse(x, y, r, r * 0.5, 0, 0, Math.PI * 2);
  g.fill();
  if (lit > 0.3) {
    g.strokeStyle = lit > 0.72 ? "#fff6d2" : "#f0c566";
    g.lineWidth = 1.1;
    g.beginPath();
    g.ellipse(x, y, r * 0.66, r * 0.32, 0, Math.PI, Math.PI * 1.8);
    g.stroke();
  }
}
/** A heap: coins laid from the back to the front, brighter towards the light. */
function heap(g: G, cx: number, base: number, w: number, h: number, n: number, seed: number) {
  const r = rng(seed);
  const under = new Path2D(`M${cx - w / 2} ${base} C${cx - w * 0.3} ${base - h * 0.5} ${cx - w * 0.16} ${base - h} ${cx} ${base - h} C${cx + w * 0.18} ${base - h} ${cx + w * 0.32} ${base - h * 0.45} ${cx + w / 2} ${base} Z`);
  fill(g, under, "#4a3113");
  const list = Array.from({ length: n }, () => {
    const u = (r() - 0.5) * 2;
    const top = Math.cos((u * Math.PI) / 2) ** 1.5 * h;
    const f = r() ** 0.8;
    return { x: cx + (u * w) / 2, y: base - top * (1 - f) + f * 10, r: 8 + r() * 6 };
  }).sort((a, b) => a.y - b.y);
  for (const c of list) {
    const near = 1 - Math.min(1, Math.abs(c.x - 1085) / 760);
    coin(g, c.x, c.y, c.r, near * 0.75 + (1 - (base - c.y) / (h + 1)) * -0.1 + r() * 0.42);
  }
}
function goblet(g: G, x: number, y: number, k: number, a = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(k, k);
  const p = new Path2D("M-22 -70 H22 C22 -44 12 -32 5 -28 V-10 C14 -8 20 -4 20 0 H-20 C-20 -4 -14 -8 -5 -10 V-28 C-12 -32 -22 -44 -22 -70Z");
  fill(g, p, "#c8953c", LINE, 3);
  within(g, p, () => {
    hatch(g, rect(2, -80, 30, 90), [0, -80, 30, 90], { a: 1.2, gap: 4, w: 1.6, c: "#4d3312" });
    stroke(g, [-16, -66, -13, -44], "#fff0bf", 3);
  });
  for (const gx of [-12, 0, 12]) fill(g, disc(gx, -56, 4.5), gx ? "#2f7d6a" : "#c22a40", LINE, 1.6);
  fill(g, disc(0, -70, 22, 5), "#6e4a1b", LINE, 2.4);
  g.restore();
}
function chest(g: G, x: number, y: number, k: number) {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  fill(g, new Path2D("M-92 -76 C-92 -138 92 -138 92 -76 L84 -92 H-84Z"), "#4b3021", LINE, 4);
  hatch(g, new Path2D("M-92 -76 C-92 -138 92 -138 92 -76 L84 -92 H-84Z"), [-92, -140, 184, 70], { a: 0.1, gap: 6, w: 1.6, c: "#1d110b" });
  fill(g, disc(0, -80, 86, 16), "#8f6423");
  const r = rng(77);
  for (let i = 0; i < 46; i++) coin(g, -76 + r() * 152, -96 + r() * 22, 9 + r() * 4, 0.35 + r() * 0.6);
  const body = poly([-92, -76, 92, -76, 86, 0, -86, 0]);
  fill(g, body, "#5d3d29", LINE, 4);
  within(g, body, () => {
    for (const yy of [-52, -27]) stroke(g, [-100, yy, 100, yy], "#22140d", 3);
    shade(g, 10, -80, 90, 80, "right", { gap: 3.4, w: 2, c: "#1d110b" });
  });
  for (const sx of [-70, 58]) {
    fill(g, rect(sx, -78, 14, 78), "#a87c34", LINE, 2.4);
    for (const yy of [-66, -38, -10]) fill(g, disc(sx + 7, yy, 2.6), "#fbe7b4");
  }
  fill(g, poly([-15, -82, 15, -82, 15, -52, 0, -42, -15, -52]), "#c8953c", LINE, 3);
  fill(g, disc(0, -64, 4), LINE);
  g.restore();
}
function plinth(g: G, x: number, y: number, w: number) {
  const p = rect(x - w * 0.36, y + 24, w * 0.72, FLOOR + 30 - y);
  fill(g, p, "#5f5a62", LINE, 3);
  within(g, p, () => {
    shade(g, x - w * 0.36, y, w * 0.4, 400, "left", { gap: 3, w: 2.2, c: "#1a181d" });
    for (let i = 0; i < 5; i++) stroke(g, [x - w * 0.22 + (i * w * 0.44) / 4, y + 46, x - w * 0.22 + (i * w * 0.44) / 4, FLOOR + 20], "#2b282f", 3.4);
    stroke(g, [x + w * 0.35, y + 26, x + w * 0.35, FLOOR + 30], "#fff0cf", 2.4);
  });
  for (const [dw, yy, h, c] of [[0.56, 0, 15, "#8d8790"], [0.46, 14, 13, "#6b666e"]] as const) {
    fill(g, rect(x - w * dw, y + yy, w * dw * 2, h), c, LINE, 3);
    stroke(g, [x - w * dw + 4, y + yy + 3, x + w * dw - 4, y + yy + 3], "#fff4da", 2);
  }
  fill(g, disc(x, y + 1, w * 0.5, 9), "#d8cfc4", LINE, 2.4);
  // The brass plate where the name goes.
  const half = w * 0.2 + 52;
  fill(g, rect(x - half, y + 50, half * 2, 60), "#c8993f", LINE, 2.6);
  fill(g, rect(x - half + 4, y + 54, half * 2 - 8, 52), "#d9ac52");
  stroke(g, [x - half + 4, y + 54, x + half - 4, y + 54], "#fff0c0", 1.8);
  for (const s of [-1, 1]) fill(g, disc(x + s * (half - 8), y + 80, 2.6), "#6e4a1b");
}

export function chamber(g: G) {
  masonry(g, 0, 0, 1600, FLOOR + 40, { seed: 17, row: 48, fill: "#2b231f", line: "#0f0b09", lit: "#76604c", w: 1.9 });
  // Three bays of vault, the middle one open to the sky.
  for (const [x, w] of [[90, 420], [810, 550], [1420, 380]] as const) {
    const a = arch(x, FLOOR, w, 620, 0.62);
    fill(g, a, x === 810 ? "#3a2c22" : "#17120f", LINE, 4);
    g.strokeStyle = "#a08060";
    g.lineWidth = 2.4;
    g.stroke(arch(x - 9, FLOOR, w + 18, 632, 0.62));
    g.strokeStyle = "#0d0a08";
    g.lineWidth = 15;
    g.stroke(arch(x - 22, FLOOR, w + 44, 650, 0.62));
    g.strokeStyle = "#5b493b";
    g.lineWidth = 9;
    g.stroke(arch(x - 22, FLOOR, w + 44, 650, 0.62));
    within(g, a, () => {
      if (x !== 810) return hatch(g, rect(x, 0, w, FLOOR), [x, 0, w, FLOOR], { a: 1, gap: 7, w: 1.4, c: "#0a0706" });
      const l = g.createRadialGradient(1085, 160, 20, 1085, 300, 420);
      l.addColorStop(0, "#f3cf86");
      l.addColorStop(0.3, "#c98f47");
      l.addColorStop(0.75, "#6d4527");
      l.addColorStop(1, "#33231a");
      g.fillStyle = l;
      g.fillRect(x, 0, w, FLOOR);
      for (let i = 0; i < 44; i++) {
        const q = (i / 44) * Math.PI * 2;
        stroke(g, [1085 + Math.cos(q) * 130, 210 + Math.sin(q) * 130, 1085 + Math.cos(q) * 620, 210 + Math.sin(q) * 620], i % 2 ? "rgba(255,240,196,.24)" : "rgba(60,34,16,.34)", i % 2 ? 4 : 6);
      }
    });
  }
  for (const x of [40, 560, 760, 1410]) {
    const p = rect(x - 22, 0, 44, FLOOR + 10);
    fill(g, p, "#4c3f36", LINE, 3);
    within(g, p, () => {
      shade(g, x - 22, 0, 26, FLOOR, "left", { gap: 3, w: 2, c: "#15100d" });
      stroke(g, [x + 17, 0, x + 17, FLOOR], "#e8bf86", 2);
    });
    fill(g, rect(x - 32, FLOOR - 24, 64, 34), "#5f5044", LINE, 3);
  }
  fill(g, rect(0, FLOOR, 1600, 120), "#2a201a", LINE, 3);
  for (let i = 0; i < 4; i++) stroke(g, [0, FLOOR + 6 + i * i * 9, 1600, FLOOR + 6 + i * i * 9], "#0f0b09", 2.4);
  // The dais.
  for (const [w, y, c] of [[860, FLOOR + 30, "#6e2434"], [760, FLOOR + 6, "#8c2a3e"]] as const) {
    fill(g, poly([1085 - w / 2, y, 1085 + w / 2, y, 1085 + w / 2 + 18, y + 26, 1085 - w / 2 - 18, y + 26]), c, LINE, 3);
    stroke(g, [1085 - w / 2 + 4, y + 3, 1085 + w / 2 - 4, y + 3], "#f08a94", 2);
    stroke(g, [1085 - w / 2 - 8, y + 20, 1085 + w / 2 + 8, y + 20], "#c8953c", 3);
  }
  heap(g, 250, FLOOR + 34, 560, 170, 620, 3);
  chest(g, 470, FLOOR + 40, 1.05);
  heap(g, 1560, FLOOR + 40, 360, 210, 520, 5);
  goblet(g, 330, FLOOR - 92, 0.95, 0.24);
  goblet(g, 1520, FLOOR - 142, 0.9, -0.2);
  for (const p of PLINTHS) plinth(g, p.x, p.y, p.w);
  heap(g, 60, FLOOR + 100, 380, 96, 260, 8);
  heap(g, 640, FLOOR + 96, 300, 54, 170, 11);
  heap(g, 1090, FLOOR + 110, 520, 44, 190, 13);
  heap(g, 1500, FLOOR + 106, 300, 70, 200, 12);
  goblet(g, 700, FLOOR + 74, 0.72, 1.3);
  // The shaft of light over everything.
  g.save();
  g.globalCompositeOperation = "lighter";
  const b = g.createLinearGradient(1085, -40, 1085, FLOOR + 60);
  b.addColorStop(0, "rgba(255,226,160,.2)");
  b.addColorStop(1, "rgba(255,200,110,.03)");
  g.fillStyle = b;
  g.fill(poly([1000, -20, 1170, -20, 1500, FLOOR + 40, 670, FLOOR + 40]));
  g.restore();
  const d = g.createLinearGradient(0, 0, 820, 0);
  d.addColorStop(0, "rgba(12,8,7,.97)");
  d.addColorStop(0.55, "rgba(12,8,7,.72)");
  d.addColorStop(1, "rgba(12,8,7,0)");
  g.fillStyle = d;
  g.fillRect(0, 0, 1600, 760);
  const e = g.createLinearGradient(0, 640, 0, 760);
  e.addColorStop(0, "rgba(12,8,7,0)");
  e.addColorStop(1, "rgba(12,8,7,.9)");
  g.fillStyle = e;
  g.fillRect(0, 640, 1600, 120);
}

/** The cloth thrown over a relic that is not yours yet. */
export const CLOTH_BOX = [0, 0, 240, 240] as const;
export function cloth(g: G, seed: number) {
  const r = rng(seed + 40);
  const top = 26 + r() * 18;
  const lean = (r() - 0.5) * 30;
  const p = new Path2D(`M${120 + lean} ${top} C${152 + lean} ${top - 6} 176 ${top + 34} 182 92 C188 140 204 176 222 214 C206 226 196 208 184 218 C172 230 158 212 146 222 C134 232 122 214 108 222 C96 230 84 212 70 220 C58 228 40 210 20 216 C38 174 50 140 58 96 C64 40 90 ${top + 4} ${120 + lean} ${top}Z`);
  fill(g, p, "#8c1a2c", LINE, 3);
  within(g, p, () => {
    const l = g.createLinearGradient(30, 20, 210, 220);
    l.addColorStop(0, "rgba(255,140,150,.4)");
    l.addColorStop(0.5, "rgba(0,0,0,0)");
    l.addColorStop(1, "rgba(20,0,6,.6)");
    g.fillStyle = l;
    g.fillRect(0, 0, 240, 240);
    for (let i = 0; i < 9; i++) {
      const x = 28 + i * 23;
      const q = new Path2D(`M${120 + lean + (x - 120) * 0.12} ${top + 6} C${120 + (x - 120) * 0.5} ${70 + r() * 20} ${x + (r() - 0.5) * 16} 140 ${x} 230`);
      g.strokeStyle = "#3c0a14";
      g.lineWidth = 6;
      g.stroke(q);
      g.strokeStyle = "#e0647a";
      g.lineWidth = 1.5;
      g.translate(-4, 0);
      g.stroke(q);
      g.translate(4, 0);
    }
    g.strokeStyle = "#3c0a14";
    g.lineWidth = 13;
    g.stroke(p);
    g.strokeStyle = "#d9a441";
    g.lineWidth = 8;
    g.stroke(new Path2D("M20 216 C40 210 58 228 70 220 C84 212 96 230 108 222 C122 214 134 232 146 222 C158 212 172 230 184 218 C196 208 206 226 222 214"));
  });
  g.strokeStyle = LINE;
  g.lineWidth = 3;
  g.stroke(p);
}
