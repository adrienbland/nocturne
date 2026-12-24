import type { ThemeId } from "@nocturne/shared";
import { arch, disc, fill, hatch, masonry, poly, rect, shade, stroke, within, type G } from "../../realm/sanctuary/pen";
import { GOLD, IRON, LEATHER, NIGHT, solid, STEEL, type Metal } from "../hero";

/** The keeper's table: every thing on it is a setting, and shows how it is set. */
export const DESK_BOX = [0, 0, 1600, 596] as const;
export interface Desk {
  theme: ThemeId;
  lang: "fr" | "en";
  minutes: number;
  life: 0 | 1 | 2;
  sound: boolean;
  notify: boolean;
  locked: boolean;
  keys: number;
}
export type Thing = "theme" | "lang" | "focus" | "life" | "sound" | "notify" | "keys" | "tfa";
/** Where each thing is: left, top, width, height. */
export const SPOT: Record<Thing, readonly [number, number, number, number]> = {
  theme: [44, 40, 250, 400],
  lang: [322, 236, 214, 204],
  focus: [566, 176, 136, 264],
  life: [724, 150, 214, 290],
  sound: [958, 26, 156, 230],
  notify: [1120, 176, 160, 264],
  keys: [1310, 46, 246, 176],
  tfa: [1318, 266, 236, 174],
};
/** The drawers under the table, one for each group of settings. */
export const DRAWERS = 8;
export const drawer = (i: number) => [14 + i * 197, 488, 185, 92] as const;
const LINE = "#08080a";
const TABLE = 440;
const WOOD: Metal = { c: "#6b4730", lit: "#b98256", dark: "#2c1a10" };

const SKY: Record<ThemeId, [top: string, low: string, moon: string, hill: string, lit: string]> = {
  nocturne: ["#0c1030", "#3a2a5c", "#f2ede4", "#14101f", "#d7263c"],
  bloodmoon: ["#1c0509", "#6b1424", "#f0707e", "#1b070b", "#ff9a5c"],
  eclipse: ["#08080c", "#4a2a12", "#050506", "#0c0a0a", "#f39e50"],
  ivory: ["#7fb0d8", "#f7dfb0", "#fff6da", "#8f7f63", "#bc1d33"],
  verdigris: ["#04191a", "#1f5a50", "#d9f2e0", "#071312", "#5fe0b4"],
  frost: ["#0a1a3c", "#7ba0d8", "#eef6ff", "#1a2a4a", "#c9dcfa"],
};

function glow(g: G, x: number, y: number, r: number, c: string, a = 1) {
  const l = g.createRadialGradient(x, y, 0, x, y, r);
  l.addColorStop(0, c);
  l.addColorStop(1, "transparent");
  g.save();
  g.globalAlpha *= a;
  g.globalCompositeOperation = "lighter";
  g.fillStyle = l;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}
const at = (g: G, x: number, y: number, draw: () => void) => {
  g.save();
  g.translate(x, y);
  draw();
  g.restore();
};
const box: [number, number, number, number] = [-200, -460, 400, 520];

function windowOn(g: G, id: ThemeId) {
  const [top, low, moon, hill, lit] = SKY[id];
  const [x, , w] = SPOT.theme;
  const cx = x + w / 2;
  fill(g, arch(x + 6, 424, w - 12, 376, 0.8), "#5a5662", LINE, 4);
  shade(g, x + 6, 48, 22, 376, "left", { gap: 4, w: 2, c: "#26242c" });
  const hole = arch(x + 28, 412, w - 56, 342, 0.8);
  within(g, hole, () => {
    const s = g.createLinearGradient(0, 70, 0, 412);
    s.addColorStop(0, top);
    s.addColorStop(1, low);
    g.fillStyle = s;
    g.fillRect(x, 40, w, 400);
    if (id !== "ivory") for (let i = 0; i < 46; i++) fill(g, disc(x + 30 + ((i * 73) % 190), 80 + ((i * 47) % 220), i % 5 ? 1.1 : 2), "#fff8e8");
    glow(g, cx + 8, 186, 150, id === "eclipse" ? "rgba(255,170,90,.75)" : id === "bloodmoon" ? "rgba(255,90,110,.6)" : "rgba(255,250,225,.5)");
    fill(g, disc(cx + 8, 186, 46), moon, id === "eclipse" ? "#ffd9a0" : undefined, 3);
    if (id !== "eclipse") within(g, disc(cx + 8, 186, 46), () => hatch(g, disc(cx - 14, 186, 46), [cx - 70, 130, 130, 110], { a: 0, gap: 4.5, w: 1.6, c: hill, alpha: 0.55 }));
    fill(g, poly([x, 330, x + 50, 296, x + 96, 322, x + 150, 280, x + 200, 316, x + w, 290, x + w, 420, x, 420]), hill, undefined);
    fill(g, poly([x + 80, 412, x + 80, 310, x + 74, 310, x + 92, 276, x + 110, 310, x + 104, 310, x + 104, 340, x + 146, 340, x + 146, 318, x + 140, 318, x + 154, 292, x + 168, 318, x + 162, 318, x + 162, 412]), LINE);
    for (const [a, b] of [[88, 322], [116, 356], [130, 356], [150, 330]] as const) (glow(g, x + a + 3, b + 5, 18, lit), fill(g, rect(x + a, b, 6, 11), lit));
  });
  g.lineWidth = 5;
  g.strokeStyle = LINE;
  g.stroke(hole);
  stroke(g, [cx, 72, cx, 412], "#1a181e", 7);
  stroke(g, [x + 28, 250, x + w - 28, 250], "#1a181e", 7);
  fill(g, rect(x - 4, 412, w + 8, 20), "#6b6772", LINE, 3);
  stroke(g, [x, 415, x + w, 415], "#a9a4b0", 2);
}

function book(g: G, lang: string) {
  const other = lang === "fr" ? "EN" : "FR";
  at(g, 429, TABLE, () => {
    // The stand, the two covers, then the pages.
    solid(g, poly([-62, 0, 62, 0, 44, -44, -44, -44]), WOOD, { box });
    solid(g, new Path2D("M-100 -58L-96 -178C-60 -192 -24 -186 0 -170C24 -186 60 -192 96 -178L100 -58C62 -70 26 -64 0 -46C-26 -64 -62 -70 -100 -58Z"), { c: "#8f1d30", lit: "#e2566c", dark: "#4a0b16" }, { box });
    for (const s of [-1, 1]) {
      const page = new Path2D(`M0 -56C${s * 24} -72 ${s * 58} -78 ${s * 90} -68L${s * 87} -182C${s * 56} -194 ${s * 24} -190 0 -174Z`);
      fill(g, page, s < 0 ? "#f4e8cd" : "#dccba6", LINE, 2.4);
      within(g, page, () => hatch(g, rect(s < 0 ? -16 : 0, -200, 16, 160), [-16, -200, 32, 160], { a: 0, gap: 3.4, w: 1, c: "#8a7650", alpha: 0.7 }));
    }
    g.textAlign = "center";
    g.fillStyle = "#7c1424";
    g.font = "800 50px Archivo, sans-serif";
    g.fillText(lang.toUpperCase(), -46, -108);
    g.globalAlpha = 0.3;
    g.fillStyle = "#2a1c10";
    g.fillText(other, 46, -108);
    g.globalAlpha = 1;
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) stroke(g, [s * 20, -92 + i * 11, s * 76, -96 + i * 11], "#7a6641", 2);
    fill(g, poly([-6, -178, 8, -178, 8, -20, 1, -30, -6, -20]), "#d7a848", LINE, 1.6);
  });
}

function hourglass(g: G, minutes: number) {
  const f = minutes / 50;
  at(g, 634, TABLE, () => {
    glow(g, 0, -120, 130, "rgba(255,196,110,.32)");
    const glass = new Path2D("M-42 -226C-46 -166 -8 -146 -8 -128C-8 -110 -46 -90 -42 -30H42C46 -90 8 -110 8 -128C8 -146 46 -166 42 -226Z");
    fill(g, glass, "rgba(150,190,220,.2)", undefined);
    within(g, glass, () => {
      const up = -132 - 88 * f;
      fill(g, rect(-60, up, 120, -130 - up), "#efb04a");
      fill(g, new Path2D(`M-60 -30V${-34 - 12 * (1 - f)}Q0 ${-60 - 30 * (1 - f)} 60 ${-34 - 12 * (1 - f)}V-30Z`), "#efb04a");
      stroke(g, [0, -130, 0, -40], "#ffd98c", 3);
      hatch(g, rect(-60, up, 34, 200), [-60, up, 60, 220], { a: 0.8, gap: 4, w: 1.3, c: "#8a5a1c" });
      stroke(g, [-28, -212, -30, -182], "#ffffff", 5);
      stroke(g, [-28, -68, -30, -48], "#ffffff", 4);
    });
    g.lineWidth = 3;
    g.strokeStyle = "#dfeaf2";
    g.stroke(glass);
    for (const x of [-52, 52]) solid(g, rect(x - 5, -230, 10, 206), GOLD, { box, cut: 3 });
    for (const y of [-248, -28]) solid(g, new Path2D(`M-64 ${y + 4}Q-64 ${y} -58 ${y}H58Q64 ${y} 64 ${y + 4}V${y + 22}Q64 ${y + 28} 58 ${y + 28}H-58Q-64 ${y + 28} -64 ${y + 22}Z`), WOOD, { box });
  });
}

function flame(g: G, x: number, y: number, on: boolean) {
  fill(g, poly([x - 8, y + 54, x - 8, y + 3, x, y, x + 8, y + 5, x + 8, y + 54]), "#eadcbb", LINE, 2);
  shade(g, x + 1, y + 4, 7, 50, "right", { gap: 2.4, w: 1.3, c: "#8b7a56" });
  stroke(g, [x, y, x, y - 9], LINE, 2.4);
  if (!on) return stroke(g, [x, y - 14, x + 5, y - 28, x - 3, y - 42, x + 4, y - 58], "rgba(230,230,240,.35)", 2.4);
  glow(g, x, y - 20, 110, "rgba(255,170,80,.55)");
  fill(g, new Path2D(`M${x} ${y - 46}C${x + 15} ${y - 24} ${x + 11} ${y - 5} ${x} ${y - 4}C${x - 11} ${y - 5} ${x - 13} ${y - 20} ${x} ${y - 46}Z`), "#ffb14e");
  fill(g, new Path2D(`M${x} ${y - 28}C${x + 7} ${y - 16} ${x + 5} ${y - 7} ${x} ${y - 6}C${x - 5} ${y - 7} ${x - 6} ${y - 15} ${x} ${y - 28}Z`), "#fff2cf");
}
function candles(g: G, life: number) {
  at(g, 831, TABLE, () => {
    solid(g, new Path2D("M-52 0C-50 -16 -20 -18 -12 -30V-150H12V-30C20 -18 50 -16 52 0Z"), GOLD, { box, cut: 5 });
    solid(g, disc(0, -92, 19, 14), GOLD, { box, cut: 5 });
    g.lineCap = "round";
    for (const s of [-1, 1]) {
      const arm = new Path2D(`M0 -110C${s * 30} -84 ${s * 84} -96 ${s * 80} -152`);
      g.strokeStyle = LINE;
      g.lineWidth = 17;
      g.stroke(arm);
      g.strokeStyle = GOLD.c;
      g.lineWidth = 11;
      g.stroke(arm);
      g.strokeStyle = GOLD.lit;
      g.lineWidth = 3;
      g.stroke(arm);
    }
    for (const x of [-80, 0, 80]) solid(g, poly([x - 20, -166, x + 20, -166, x + 11, -146, x - 11, -146]), GOLD, { box, cut: 4 });
    flame(g, 0, -220, true);
    flame(g, -80, -220, life > 0);
    flame(g, 80, -220, life > 1);
  });
}

function bell(g: G, on: boolean) {
  at(g, 1036, 0, () => {
    solid(g, rect(-9, 26, 18, 50), IRON, { box: [-100, 0, 200, 260], cut: 4 });
    if (on) glow(g, 0, 160, 140, "rgba(255,214,120,.4)");
    g.save();
    if (on) {
      g.translate(0, 74);
      g.rotate(0.14);
      g.translate(0, -74);
    }
    fill(g, disc(6, 222, 15), "#3a2a16", LINE, 3);
    solid(g, new Path2D("M-16 72H16C40 80 44 124 48 158C52 186 66 194 70 212H-70C-66 194 -52 186 -48 158C-44 124 -40 80 -16 72Z"), GOLD, { box: [-100, 50, 200, 200] });
    stroke(g, [-52, 176, 52, 176], GOLD.dark, 4);
    stroke(g, [-52, 180, 52, 180], GOLD.lit, 1.6);
    g.restore();
    if (on) {
      for (const s of [-1, 1])
        for (const r of [94, 112]) {
          g.beginPath();
          g.arc(0, 160, r - 6, s > 0 ? -0.5 : Math.PI - 0.5, s > 0 ? 0.5 : Math.PI + 0.5);
          g.strokeStyle = "rgba(255,226,160,.55)";
          g.lineWidth = 4;
          g.stroke();
        }
      return;
    }
    // A cloth tied round it: not a sound.
    const wrap: Metal = { c: "#3c4a78", lit: "#8ea2e0", dark: "#151b34" };
    solid(g, new Path2D("M-30 100C-52 130 -58 170 -78 236C-50 226 -40 244 -20 232C0 246 22 228 40 242C52 226 66 240 78 232C58 170 52 130 30 100Z"), wrap, { box: [-100, 80, 200, 180] });
    solid(g, new Path2D("M-36 96Q0 84 36 96L38 112Q0 100 -38 112Z"), { c: "#a51b32", lit: "#f0707f", dark: "#4a0b16" }, { box: [-100, 80, 200, 60], cut: 4 });
  });
}

function raven(g: G, awake: boolean) {
  at(g, 1200, TABLE, () => {
    solid(g, poly([-40, 0, 40, 0, 26, -14, -26, -14]), WOOD, { box, cut: 4 });
    solid(g, rect(-6, -104, 12, 92), WOOD, { box, cut: 3 });
    solid(g, rect(-52, -112, 104, 13), WOOD, { box, cut: 4 });
    if (awake) glow(g, 6, -190, 110, "rgba(150,180,255,.32)");
    // Tail, body, wing, head.
    fill(g, poly([30, -150, 66, -88, 48, -84, 40, -92, 34, -78, 14, -128]), "#14141c", "#5b6690", 2);
    const body = awake ? "M-6 -230C-34 -228 -38 -196 -34 -170C-30 -136 -14 -112 10 -112C38 -114 44 -146 36 -170C30 -192 18 -200 16 -212C14 -226 4 -232 -6 -230Z" : "M0 -200C-30 -198 -44 -172 -40 -146C-36 -122 -16 -112 8 -112C36 -114 46 -140 38 -164C32 -186 20 -202 0 -200Z";
    solid(g, new Path2D(body), { ...NIGHT, c: "#1b1d2b", lit: "#8296d8" }, { box });
    solid(g, new Path2D("M4 -186C32 -178 44 -146 34 -112C20 -118 4 -136 0 -160C-2 -172 -2 -180 4 -186Z"), { ...NIGHT, c: "#12131d", lit: "#6f82c4" }, { box, cut: 5 });
    if (awake) {
      solid(g, poly([-30, -218, -66, -204, -30, -200]), { c: "#4b4d58", lit: "#b7bccd", dark: "#1a1b22" }, { box, cut: 3 });
      glow(g, -14, -212, 14, "rgba(255,90,90,.9)");
      fill(g, disc(-14, -212, 4.6), "#ff5a5a", LINE, 1.6);
      // The letter in its beak.
      g.save();
      g.translate(-64, -186);
      g.rotate(-0.16);
      fill(g, rect(-26, -4, 50, 34), "#f4e8cd", LINE, 2.6);
      stroke(g, [-26, -4, -1, 16, 24, -4], "#7a6641", 2.4);
      fill(g, disc(-1, 15, 6), "#d7263c", LINE, 1.6);
      g.restore();
    } else {
      solid(g, new Path2D("M-34 -170C-44 -170 -48 -154 -46 -138L-30 -150Z"), { c: "#4b4d58", lit: "#b7bccd", dark: "#1a1b22" }, { box, cut: 3 });
      g.beginPath();
      g.arc(-16, -176, 7, 0.2, 2.9);
      g.strokeStyle = "#b9c4ee";
      g.lineWidth = 2.6;
      g.stroke();
      g.fillStyle = "#b9c4ee";
      g.font = "700 26px Archivo, sans-serif";
      g.fillText("z", -58, -206);
      g.font = "700 18px Archivo, sans-serif";
      g.fillText("z", -40, -226);
    }
    for (const x of [-10, 12]) stroke(g, [x, -114, x - 2, -100], "#c8a562", 4);
  });
}

function rack(g: G, keys: number) {
  const [x, y, w] = SPOT.keys;
  solid(g, new Path2D(`M${x} ${y + 26}Q${x + w / 2} ${y - 16} ${x + w} ${y + 26}V${y + 60}H${x}Z`), WOOD, { box: [x, y - 20, w, 90] });
  for (let i = 0; i < 6; i++) {
    const kx = x + 26 + i * 39;
    const ky = y + 48;
    fill(g, disc(kx, ky, 5), "#c8a562", LINE, 2);
    if (i >= keys) {
      // Nothing hangs here yet: its shadow only.
      g.setLineDash([4, 5]);
      g.strokeStyle = "rgba(230,220,200,.32)";
      g.lineWidth = 2;
      g.stroke(disc(kx, ky + 20, 12));
      stroke(g, [kx, ky + 32, kx, ky + 86], "rgba(230,220,200,.32)", 2);
      g.setLineDash([]);
      continue;
    }
    const m = [GOLD, IRON, STEEL][i % 3]!;
    g.lineWidth = 11;
    g.strokeStyle = LINE;
    g.stroke(disc(kx, ky + 18, 12));
    g.lineWidth = 6;
    g.strokeStyle = m.c;
    g.stroke(disc(kx, ky + 18, 12));
    solid(g, poly([kx - 4, ky + 32, kx + 4, ky + 32, kx + 4, ky + 66, kx + 16, ky + 66, kx + 16, ky + 74, kx + 4, ky + 74, kx + 4, ky + 80, kx + 14, ky + 80, kx + 14, ky + 90, kx - 4, ky + 90]), m, { box: [kx - 20, ky, 50, 110], cut: 3, line: 2 });
  }
}

function chest(g: G, locked: boolean) {
  at(g, 1436, TABLE, () => {
    if (!locked) {
      glow(g, 0, -100, 150, "rgba(255,200,110,.6)");
      solid(g, new Path2D("M-104 -92L-92 -160C-60 -176 60 -176 92 -160L104 -92Z"), WOOD, { box });
      for (const x of [-66, 58]) solid(g, poly([x, -92, x + 3, -168, x + 14, -168, x + 15, -92]), IRON, { box, cut: 3 });
      fill(g, poly([-96, -92, 96, -92, 84, -104, -84, -104]), "#ffcf70", LINE, 3);
    } else solid(g, new Path2D("M-106 -86C-106 -140 -70 -152 0 -152C70 -152 106 -140 106 -86Z"), WOOD, { box });
    solid(g, rect(-104, -90, 208, 90), WOOD, { box });
    for (const y of [-60, -30]) stroke(g, [-102, y, 102, y], WOOD.dark, 3);
    for (const x of [-76, 58]) solid(g, rect(x, locked ? -144 : -90, 18, locked ? 144 : 90), IRON, { box, cut: 4 });
    solid(g, rect(-106, -98, 212, 14), IRON, { box, cut: 4 });
    // The lock.
    if (locked) {
      g.lineWidth = 14;
      g.strokeStyle = LINE;
      const hoop = new Path2D("M-16 -76V-96A16 16 0 0 1 16 -96V-76");
      g.stroke(hoop);
      g.lineWidth = 8;
      g.strokeStyle = GOLD.lit;
      g.stroke(hoop);
    }
    solid(g, new Path2D("M-26 -78H26V-44C26 -30 14 -24 0 -18C-14 -24 -26 -30 -26 -44Z"), locked ? GOLD : LEATHER, { box, cut: 5 });
    fill(g, disc(0, -58, 6), LINE);
    fill(g, poly([-3, -56, 3, -56, 5, -38, -5, -38]), LINE);
  });
}

export function drawDesk(g: G, d: Desk) {
  g.lineJoin = "round";
  masonry(g, 0, 0, 1600, TABLE, { row: 44, seed: 12, fill: "#4a3740", line: "#1f151b", lit: "#7a5c66", w: 2.2, worn: 0.24 });
  glow(g, 831, 210, 760, d.life ? "rgba(255,150,80,.36)" : "rgba(255,150,80,.2)");
  glow(g, 168, 220, 420, d.theme === "ivory" ? "rgba(255,230,170,.36)" : "rgba(120,130,255,.22)");
  shade(g, 0, 0, 1600, 90, "top", { gap: 5, w: 3.4, c: "#0d080c" });
  // The beam the bell hangs from.
  solid(g, rect(-10, 0, 1620, 28), WOOD, { box: [0, 0, 1600, 40] });
  windowOn(g, d.theme);
  rack(g, d.keys);
  bell(g, d.sound);
  // The table.
  const top = poly([0, TABLE - 8, 1600, TABLE - 8, 1600, 474, 0, 474]);
  fill(g, top, "#7a4f33", LINE, 3);
  stroke(g, [0, TABLE - 6, 1600, TABLE - 6], "#d59a66", 3);
  for (const y of [452, 464]) stroke(g, [0, y, 1600, y], "#4c2e1c", 2, 1.4);
  fill(g, rect(0, 474, 1600, 130), "#4a2e20", LINE, 3);
  shade(g, 0, 474, 1600, 40, "top", { gap: 4, w: 2.8, c: "#120a06" });
  for (let i = 0; i < DRAWERS; i++) {
    const [x, y, w, h] = drawer(i);
    fill(g, rect(x, y, w, h), "#5a3826", LINE, 3);
    within(g, rect(x, y, w, h), () => hatch(g, rect(x, y, w, h), [x, y, w, h], { a: 0.04, gap: 7, w: 1.2, c: "#3a2214", alpha: 0.7 }));
    stroke(g, [x + 4, y + 4, x + w - 4, y + 4], "#a06e48", 2);
    solid(g, disc(x + w / 2, y + h - 18, 8), GOLD, { box: [x, y, w, h], cut: 3 });
  }
  g.fillStyle = "rgba(0,0,0,.42)";
  for (const [x, w] of [[429, 130], [634, 100], [831, 90], [1200, 74], [1436, 150]] as const) {
    g.beginPath();
    g.ellipse(x, TABLE + 6, w, 9, 0, 0, 7);
    g.fill();
  }
  book(g, d.lang);
  hourglass(g, d.minutes);
  candles(g, d.life);
  raven(g, d.notify);
  chest(g, d.locked);
}
