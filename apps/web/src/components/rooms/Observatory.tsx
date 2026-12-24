import type { LabHostState, LabLines, LabSmall, LabWorld, LearnSummary } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { hourName } from "../../lib/sky";
import { useRecords } from "../lab/api";
import { scoreText } from "../lab/Brains";
import { arch, disc, fill, hatch, hole, poly, rect, rng, shade, stroke, T, within, type G } from "../realm/sanctuary/pen";
import { backWall, cobweb, column, plank, skirting, table } from "../realm/sanctuary/parts";
import { sheet } from "../realm/sanctuary/rooms/kit";
import { sky } from "./country";
import { at, Room, TALL, useBeat, useRoom, type RoomObject } from "./Room";
import { WorldSign } from "./signs";
import "./observatory.css";

/**
 * The observatory: one iron dome over four places. The globes of the languages, the writing machine,
 * the great telescope under the slit with the nine worlds in their glasses, and the chart where every
 * trained model is a star: as high as its mark, further right the younger it is.
 */
/** Beyond the last spot: on a phone the eye goes further right. */
const WORLD = 3330;
const S = { globes: 0, press: 860, scope: 1720, chart: 2580 };
const FLOOR = -10;
/** The dome is far: it barely moves when one walks. */
const FAR = 0.25;
const MID = 0.55;
const SPRING = -196;
/** The middle of the dome, where all its ribs meet, and its slit. */
const APEX = 1130;
const SLIT: [number, number] = [1010, 1250];
const LINE = "#0b0d12";
const IRON = "#2b3140";
const IRON_LIT = "#7f8ca8";
const BRASS = T.brass;
const LIT = T.brassLit;
const TAU = Math.PI * 2;

export const WORLDS: LabWorld[] = ["village", "cachecache", "football", "marcheurs", "circuit", "labyrinthe", "equilibre", "chasse", "ecosysteme"];

/** What a slit cut in iron shows that a window does not: the river of stars, once the sun is gone. */
function deepSky(g: G, a: number, b: number, hour: ReturnType<typeof hourName>) {
  if (hour === "day") return;
  const v = g.createLinearGradient(0, -TALL, 0, SPRING);
  v.addColorStop(0, "rgba(8,14,32,.94)");
  v.addColorStop(1, "rgba(14,24,52,.5)");
  g.fillStyle = v;
  g.fillRect(a, -TALL, b - a, TALL);
  const r = rng(31);
  for (let i = 0; i < (b - a) * 0.75; i++) {
    const x = a + r() * (b - a);
    // Most of them follow a slanted river.
    const river = i % 3 > 0;
    const y = river ? -TALL + ((x * 0.55) % 170) + (r() + r() - 1) * 46 : -TALL + r() * 180;
    fill(g, disc(x, y, 0.3 + r() ** 5 * 1.7), `rgba(${r() > 0.85 ? "255,214,180" : "226,234,255"},${(0.25 + r() * 0.7).toFixed(2)})`);
  }
}

/* ── The dome ── */

/** Where a rib that leaves the ring at x stands at height y: all of them lean to the apex. */
const rib = (x: number, y: number) => {
  const f = Math.min(1, (SPRING - y) / 190);
  return x + (APEX - x) * (0.42 * f * f);
};
const ribPath = (x: number) => Array.from({ length: 13 }, (_, i) => [rib(x, SPRING - i * 14.5), SPRING - i * 14.5]).flat();

function dome(g: G, a: number, b: number) {
  // The wall under the ring.
  backWall(g, a, SPRING, b - a, -SPRING, 33, { row: 23, fill: "#2f3239" });
  for (let x = Math.floor(a / 215) * 215 + 60; x < b; x += 215) column(g, x, SPRING, FLOOR, 20, { seed: 5 });
  // The shell: plates between the ribs, each with its rivets, darker as they go up.
  const step = 80;
  const x0 = Math.floor((a - 700) / step) * step + 10;
  for (let x = x0; x < b + 700; x += step) {
    const l = ribPath(x);
    const r = ribPath(x + step);
    const back = [];
    for (let i = r.length - 2; i >= 0; i -= 2) back.push(r[i]!, r[i + 1]!);
    const p = poly([...l, ...back]);
    const near = 1 - Math.min(1, Math.abs(x + step / 2 - APEX) / 900);
    fill(g, p, `rgb(${Math.round(24 + near * 16)},${Math.round(28 + near * 20)},${Math.round(39 + near * 28)})`);
    hatch(g, p, [Math.min(x, rib(x, -TALL)) - 10, -TALL - 4, step + 260, TALL + SPRING + 8], { a: 1.35, gap: 6, w: 0.7, c: "#0d1017", alpha: 0.6 });
    for (const y of [-238, -284, -330]) {
      stroke(g, [rib(x, y), y, rib(x + step, y), y], "#0d1017", 1.4);
      stroke(g, [rib(x, y), y + 1.4, rib(x + step, y), y + 1.4], "rgba(150,170,215,.28)", 0.7);
      for (const f of [0.18, 0.5, 0.82]) fill(g, disc(rib(x, y) + (rib(x + step, y) - rib(x, y)) * f, y + 5, 1.3), "#4d5872");
    }
  }
  // The slit, wide open, and its two rails.
  const L = ribPath(SLIT[0]);
  const R = ribPath(SLIT[1]);
  const gap: number[] = [];
  for (let i = R.length - 2; i >= 0; i -= 2) gap.push(R[i]!, R[i + 1]!);
  hole(g, poly([...L, ...gap]));
  for (let x = x0; x < b + 700; x += step) {
    if (x > SLIT[0] - 6 && x < SLIT[1] + 6) continue;
    const p = ribPath(x);
    stroke(g, p, "#0b0d12", 9);
    stroke(g, p, "#39425a", 6);
    stroke(g, p.map((v, i) => (i % 2 ? v : v + (x < APEX ? 2 : -2))), "rgba(170,190,235,.55)", 1);
  }
  for (const [side, p] of [[-1, L], [1, R]] as const) {
    stroke(g, p, LINE, 17);
    stroke(g, p, "#4a5470", 13);
    stroke(g, p.map((v, i) => (i % 2 ? v : v - side * 5)), "#c3d0f2", 1.4);
    stroke(g, p, "#1b2130", 1);
    for (let i = 2; i < p.length - 2; i += 2) fill(g, disc(p[i]!, p[i + 1]!, 2), "#8c9abd", LINE, 0.7);
  }
  // The great ring that carries the dome, cut in degrees.
  const ring = rect(a, SPRING - 9, b - a, 22);
  fill(g, ring, BRASS, LINE, 1.6);
  stroke(g, [a, SPRING - 7, b, SPRING - 7], LIT, 1.6);
  shade(g, a, SPRING - 6, b - a, 19, "bottom", { gap: 2.4, w: 1, c: "#5c4726", fade: 1.3 });
  g.fillStyle = "#221708";
  g.font = "700 8.5px Archivo, sans-serif";
  g.textAlign = "center";
  for (let i = Math.ceil(a / 9); i * 9 < b; i++) {
    const x = i * 9;
    stroke(g, [x, SPRING - 8, x, SPRING - (i % 10 ? (i % 5 ? 4 : 1) : -3)], "#2b1d0c", i % 5 ? 0.8 : 1.3);
    if (i % 10 === 0) g.fillText(String((((i * 1) % 360) + 360) % 360), x, SPRING + 11);
  }
}

/* ── Glass and brass ── */

/** The rings of an armillary sphere. */
function rings(g: G, x: number, y: number, r: number) {
  for (const [ry, a, w] of [
    [0.34, -0.42, 5],
    [0.92, 0.5, 4],
    [0.2, 1.15, 4],
  ] as const) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    const e = disc(0, 0, r, r * ry);
    g.strokeStyle = LINE;
    g.lineWidth = w + 2;
    g.stroke(e);
    g.strokeStyle = BRASS;
    g.lineWidth = w;
    g.stroke(e);
    g.strokeStyle = LIT;
    g.lineWidth = 1;
    g.stroke(disc(0, -w * 0.25, r, r * ry));
    g.restore();
  }
}
const stand = (g: G, x: number, h: number, w = 46) => {
  fill(g, poly([x - w / 2, FLOOR, x - w / 5, FLOOR - 12, x + w / 5, FLOOR - 12, x + w / 2, FLOOR]), "#5b3b22", LINE, 1.3);
  fill(g, rect(x - 4, FLOOR - h, 8, h - 11), "#6a4629", LINE, 1.2);
  fill(g, disc(x, FLOOR - h * 0.55, 7, 5), "#7c5533", LINE, 1);
  stroke(g, [x - 2, FLOOR - h, x - 2, FLOOR - 13], "#c79b68", 1);
};

/** One globe a language. */
const GLOBE = (i: number) => at(S.globes, 640 + i * 132, 1);
const SEAS = ["#27405f", "#5a2432", "#2f5146", "#5e4a24"];
function globe(g: G, x: number, y: number, r: number, seed: number, lit: boolean) {
  const ball = disc(x, y, r);
  fill(g, ball, SEAS[seed % 4]!, LINE, 1.4);
  within(g, ball, () => {
    const k = rng(seed * 7 + 2);
    for (let i = 0; i < 6; i++) {
      const [cx, cy, s] = [x - r + k() * r * 2, y - r + k() * r * 2, r * (0.22 + k() * 0.36)];
      const n = 9;
      const pts = Array.from({ length: n }, (_, j) => [cx + Math.cos((j / n) * TAU) * s * (0.6 + k() * 0.7), cy + Math.sin((j / n) * TAU) * s * (0.4 + k() * 0.6)]).flat();
      fill(g, poly(pts), "#cdb98f", "#4c3b1f", 1);
    }
    g.strokeStyle = "rgba(242,237,227,.22)";
    g.lineWidth = 0.7;
    for (const f of [0.3, 0.68, 1]) g.stroke(disc(x, y, r * f, r));
    for (const f of [-0.5, 0, 0.5]) stroke(g, [x - r, y + r * f, x + r, y + r * f], "rgba(242,237,227,.2)", 0.7);
    // Shade on the side away from the slit.
    for (let i = 0; i < 12; i++) {
      g.strokeStyle = `rgba(8,9,13,${0.7 - i * 0.05})`;
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(x + r * 0.42, y - r * 0.3, r * (1.62 - i * 0.055), 0.6 * Math.PI, 1.05 * Math.PI);
      g.stroke();
    }
    if (!lit) ((g.fillStyle = "rgba(10,11,15,.45)"), g.fill(ball));
  });
  g.strokeStyle = BRASS;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(x, y, r + 5, -0.35 * Math.PI, 0.72 * Math.PI);
  g.stroke();
  g.strokeStyle = LIT;
  g.lineWidth = 1;
  g.stroke();
}
function globes(g: G, due: number[]) {
  // The wall of rolls behind, one book ladder of alphabets.
  const n = Math.max(1, due.length);
  for (let i = 0; i < n; i++) {
    const r = 40 - (i % 2) * 6;
    stand(g, GLOBE(i), 62);
    globe(g, GLOBE(i), FLOOR - 62 - r - 4, r, i, due.length ? due[i]! > 0 : false);
  }
  // Tablets one learned from: an alphabet, half cut.
  const x = at(S.globes, 1098, 1);
  fill(g, rect(x - 44, FLOOR - 150, 88, 140), "#4b4d55", LINE, 1.5);
  shade(g, x + 8, FLOOR - 150, 36, 140, "right", { gap: 2.2, w: 1.1, fade: 1.12 });
  stroke(g, [x - 44, FLOOR - 150, x + 44, FLOOR - 150], "#aab4cc", 1.4);
  g.fillStyle = "#cfc9be";
  g.font = "800 17px Archivo, sans-serif";
  g.textAlign = "center";
  ["A α あ", "B β い", "C γ う", "D δ え", "E ε お"].forEach((s, i) => {
    g.globalAlpha = i < 3 ? 0.95 : 0.35;
    g.fillText(s, x - 2, FLOOR - 126 + i * 26);
  });
  g.globalAlpha = 1;
}

/** The writing machine: round keys in steps, a sheet in the roller. */
const DESK = at(S.press, 640, 1);
function machine(g: G) {
  table(g, DESK, FLOOR, 330, 56, 6);
  const y = FLOOR - 56;
  const x = DESK + 100;
  sheet(g, x + 74, y - 122, 74, 78, -0.02, 6, { tone: "#e7dcc2", lines: 5 });
  fill(g, poly([x - 6, y, x + 6, y - 40, x + 142, y - 40, x + 154, y]), "#20242e", LINE, 1.6);
  hatch(g, poly([x - 6, y, x + 6, y - 40, x + 142, y - 40, x + 154, y]), [x - 6, y - 40, 160, 40], { a: 0.2, gap: 3, w: 0.8, c: "#0b0d12" });
  fill(g, rect(x + 12, y - 62, 124, 24), "#2d3342", LINE, 1.5);
  stroke(g, [x + 12, y - 61, x + 136, y - 61], "#aebcdd", 1.4);
  fill(g, rect(x - 8, y - 72, 164, 13), "#15181f", LINE, 1.3);
  stroke(g, [x - 8, y - 70, x + 156, y - 70], "#8592b1", 1);
  for (const sx of [x - 14, x + 154]) fill(g, rect(sx, y - 75, 9, 19), BRASS, LINE, 1.1);
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 11; i++) {
      const kx = x + 14 + i * 12 + row * 2;
      const ky = y - 31 + row * 11;
      fill(g, disc(kx, ky, 4.3), (i + row * 4) % 13 === 5 ? T.crimson : "#e7dcc2", LINE, 1);
      stroke(g, [kx - 2.4, ky - 2, kx + 1, ky - 3], "#ffffff", 0.8);
    }
  // Reels of paper that were already typed.
  for (let i = 0; i < 4; i++) {
    const [rx, ry] = [DESK + 28 + (i % 2) * 24 + (i > 1 ? 8 : 0), y - 11 - Math.floor(i / 2) * 20];
    fill(g, disc(rx, ry, 11), "#d7cbb0", LINE, 1.1);
    for (const f of [0.72, 0.45]) ((g.strokeStyle = "#7d6f55"), (g.lineWidth = 0.8), g.stroke(disc(rx, ry, 11 * f)));
    fill(g, disc(rx, ry, 2.6), "#3a2f20");
  }
  // A rack of lead letters against the wall.
  const c = at(S.press, 1024, 1);
  fill(g, rect(c, FLOOR - 168, 150, 158), "#3a2b20", LINE, 1.5);
  for (let r = 0; r < 6; r++)
    for (let i = 0; i < 6; i++) {
      const [bx, by] = [c + 6 + i * 23.4, FLOOR - 162 + r * 25.4];
      fill(g, rect(bx, by, 21, 22), "#191410", "#0b0b0d", 1);
      g.fillStyle = (i * 5 + r * 3) % 7 === 0 ? "#e2cd9f" : "#8f97aa";
      g.font = "800 12px Archivo, sans-serif";
      g.textAlign = "center";
      g.fillText(String.fromCharCode(65 + ((r * 6 + i) % 26)), bx + 10.500, by + 15.500);
    }
  stroke(g, [c, FLOOR - 168, c + 150, FLOOR - 168], "#c79b68", 1.5);
}

/** The great telescope: its fork, its counterweight, and the tube that looks out of the slit. */
const PIER = at(S.scope, 742, 1);
export const EYE = { x: PIER - 78, y: FLOOR - 104, r: 44 };
function telescope(g: G) {
  // Steps, and the pier.
  fill(g, rect(PIER - 104, FLOOR - 12, 212, 12), "#3f434d", LINE, 1.4);
  stroke(g, [PIER - 104, FLOOR - 12, PIER + 108, FLOOR - 12], "#9aa6c2", 1.2);
  fill(g, poly([PIER - 34, FLOOR - 12, PIER - 22, FLOOR - 102, PIER + 30, FLOOR - 102, PIER + 42, FLOOR - 12]), "#353a46", LINE, 1.5);
  shade(g, PIER + 4, FLOOR - 102, 38, 90, "right", { gap: 2, w: 1.3, fade: 1.12 });
  stroke(g, [PIER - 22, FLOOR - 101, PIER - 33, FLOOR - 13], "#9aa6c2", 1.4);
  const a = -0.62;
  g.save();
  g.translate(PIER + 6, FLOOR - 128);
  g.rotate(a);
  const tube = (x: number, r: number, w: number, c: string, lit: string) => {
    const p = rect(x, -r, w, 2 * r);
    fill(g, p, c, LINE, 1.6);
    shade(g, x, r * 0.05, w, r * 0.95, "bottom", { gap: 2.3, w: 1.6, c: "#0a0c11", fade: 1.12 });
    stroke(g, [x + 1, -r * 0.62, x + w - 1, -r * 0.62], lit, r * 0.13);
    stroke(g, [x + 1, -r + 1, x + w - 1, -r + 1], lit, 1);
  };
  tube(-92, 14, 40, BRASS, LIT);
  tube(-54, 20, 120, "#2d3546", "#8fa0c8");
  tube(64, 27, 156, "#333c50", "#a2b3dc");
  tube(218, 32, 20, BRASS, LIT);
  for (const x of [-54, 60, 112, 168]) {
    const r = x < 60 ? 22 : 29;
    fill(g, rect(x, -r, 7, r * 2), BRASS, LINE, 1.2);
    stroke(g, [x + 2, -r + 1, x + 2, r * 0.3], LIT, 1.1);
  }
  // The finder, on its back, and the wheel of the focus.
  fill(g, rect(4, -40, 92, 11), BRASS, LINE, 1.2);
  stroke(g, [5, -37, 95, -37], LIT, 1.4);
  for (const x of [20, 74]) fill(g, rect(x, -30, 5, 10), "#5c4726", LINE, 1);
  fill(g, disc(-28, 27, 10), BRASS, LINE, 1.3);
  for (let i = 0; i < 8; i++) stroke(g, [-28, 27, -28 + Math.cos((i / 8) * TAU) * 9, 27 + Math.sin((i / 8) * TAU) * 9], "#4a371b", 1);
  g.restore();
  // The great gear it turns on.
  fill(g, disc(PIER + 6, FLOOR - 124, 36), "#8a7048", LINE, 1.6);
  for (let i = 0; i < 40; i++) {
    const t = (i / 40) * TAU;
    stroke(g, [PIER + 6 + Math.cos(t) * 36, FLOOR - 124 + Math.sin(t) * 36, PIER + 6 + Math.cos(t) * 40, FLOOR - 124 + Math.sin(t) * 40], BRASS, 2.6);
  }
  hatch(g, disc(PIER + 6, FLOOR - 124, 34), [PIER - 30, FLOOR - 160, 72, 72], { a: 0.9, gap: 3.4, w: 0.8, c: "#3b2b12" });
  for (const r of [28, 13]) ((g.strokeStyle = LIT), (g.lineWidth = 1.2), g.stroke(disc(PIER + 6, FLOOR - 124, r)));
  fill(g, disc(PIER + 6, FLOOR - 124, 6), LIT, LINE, 1.2);
  // What is seen in it is thrown on a great glass, in front.
  const e = EYE;
  fill(g, rect(e.x - 5, e.y + e.r, 10, FLOOR - 12 - e.y - e.r), BRASS, LINE, 1.2);
  fill(g, poly([e.x - 26, FLOOR - 12, e.x - 10, FLOOR - 22, e.x + 10, FLOOR - 22, e.x + 26, FLOOR - 12]), BRASS, LINE, 1.2);
  stroke(g, [e.x - 2, e.y + e.r + 6, e.x - 2, FLOOR - 22], LIT, 1.4);
}
/** The two shelves of the nine worlds. */
const CASE = at(S.scope, 900, 1);
const jarAt = (i: number) => (i < 5 ? { x: CASE + 30 + i * 47, y: -32 } : { x: CASE + 53 + (i - 5) * 47, y: -101 });
function cabinet(g: G) {
  const w = 248;
  fill(g, rect(CASE, FLOOR - 160, w, 160), "#2a1d14", LINE, 1.6);
  hatch(g, rect(CASE, FLOOR - 160, w, 160), [CASE, FLOOR - 160, w, 160], { a: 1.57, gap: 9, w: 0.8, c: "#17100a" });
  for (const y of [-101, -32]) plank(g, CASE, y, w, 7, 4, "#6a4629");
  for (const x of [CASE - 7, CASE + w - 3]) {
    fill(g, rect(x, FLOOR - 168, 10, 168), "#5b3b22", LINE, 1.3);
    stroke(g, [x + 2, FLOOR - 167, x + 2, FLOOR - 1], "#c79b68", 1);
  }
  plank(g, CASE - 13, FLOOR - 174, w + 26, 9, 7, "#6a4629");
  stroke(g, [CASE - 13, FLOOR - 174, CASE + w + 13, FLOOR - 174], LIT, 1.2);
}
/** Behind the globes, the long case of the rolls: maps nobody unrolled yet. */
function rolls(g: G) {
  const r = rng(12);
  for (const x0 of [at(S.globes, 566, MID), at(S.globes, 836, MID)]) {
    fill(g, rect(x0, -178, 236, 168), "#241a13", LINE, 1.5);
    for (let c = 0; c < 6; c++)
      for (let l = 0; l < 4; l++) {
        const [x, y] = [x0 + 4 + c * 38.4, -174 + l * 41];
        fill(g, rect(x, y, 35, 38), "#130e0a", "#0b0b0d", 1);
        const n = Math.floor(r() * 4);
        for (let i = 0; i < n; i++) {
          const [cx, cy, q] = [x + 8 + i * 9.500, y + 30 - (i % 2) * 9, 5 + r() * 2.500];
          fill(g, disc(cx, cy, q), r() > 0.75 ? "#8c3a46" : "#cbbd9c", LINE, 0.9);
          g.strokeStyle = "#6b5c46";
          g.lineWidth = 0.7;
          g.stroke(disc(cx, cy, q * 0.5));
        }
      }
    plank(g, x0 - 6, -186, 248, 8, 3, "#5b3b22");
  }
  g.fillStyle = "rgba(11,13,18,.3)";
  g.fillRect(at(S.globes, 550, MID), -190, 540, 184);
}

/** The chart of the models, in its brass frame, and the armillary sphere beside it. */
const NEAR = 0.8;
const CHART = { x: at(S.chart, 610, NEAR), y: -178, w: 336, h: 146 };
const chartX = (f: number) => CHART.x + 22 + f * (CHART.w - 44);
const chartY = (f: number) => CHART.y + CHART.h - 14 - f * (CHART.h - 32);
function chart(g: G, stars: Star[]) {
  const { x, y, w, h } = CHART;
  fill(g, rect(x - 9, y - 9, w + 18, h + 18), BRASS, LINE, 1.6);
  stroke(g, [x - 8, y - 7.500, x + w + 8, y - 7.500], LIT, 1.5);
  hatch(g, rect(x - 9, y - 9, w + 18, h + 18), [x - 9, y - 9, w + 18, h + 18], { a: 0.8, gap: 4, w: 0.7, c: "#5c4726" });
  const p = rect(x, y, w, h);
  fill(g, p, "#0f1c33", LINE, 1.6);
  within(g, p, () => {
    for (let i = 1; i < 8; i++) ((g.strokeStyle = `rgba(190,208,245,${i % 2 ? 0.1 : 0.2})`), (g.lineWidth = 0.8), g.stroke(disc(x + w * 0.62, y + h * 1.12, i * 34)));
    for (let i = 0; i < 16; i++) stroke(g, [x + w * 0.62, y + h * 1.12, x + w * 0.62 + Math.cos(Math.PI + (i / 15) * Math.PI) * 420, y + h * 1.12 + Math.sin(Math.PI + (i / 15) * Math.PI) * 420], "rgba(190,208,245,.11)", 0.8);
    const r = rng(8);
    for (let i = 0; i < 90; i++) fill(g, disc(x + r() * w, y + r() * h, 0.4 + r() * 0.7), `rgba(226,234,255,${0.2 + r() * 0.4})`);
    const line = [...stars].sort((a, b) => a.fx - b.fx);
    if (line.length > 1) stroke(g, line.flatMap((s) => [chartX(s.fx), chartY(s.fy)]), "rgba(226,234,255,.5)", 1);
  });
  for (const [cx, cy] of [[x - 4, y - 4], [x + w + 4, y - 4], [x - 4, y + h + 4], [x + w + 4, y + h + 4]] as const) fill(g, disc(cx, cy, 3), LIT, LINE, 1);
}
const BALL = at(S.chart, 1072, 1);
function sphere(g: G) {
  stand(g, BALL, 64, 74);
  const y = FLOOR - 128;
  rings(g, BALL, y, 58);
  fill(g, disc(BALL, y, 15), "#3a5686", LINE, 1.4);
  hatch(g, disc(BALL, y, 15), [BALL - 15, y - 15, 30, 30], { a: 0.8, gap: 3, w: 0.9, c: "#101a2d" });
  stroke(g, [BALL - 44, y + 44, BALL + 44, y - 44], LIT, 1.4);
}
/** The column of mercury that says how hot the card is. */
const MERC = { x: at(S.chart, 988, 1), low: FLOOR - 28, high: FLOOR - 150 };
function mercury(g: G, temp: number | null) {
  const { x, low, high } = MERC;
  fill(g, rect(x - 17, high - 22, 34, low - high + 50), "#4a3523", LINE, 1.4);
  stroke(g, [x - 17, high - 21, x + 17, high - 21], "#c79b68", 1.3);
  fill(g, rect(x - 11, high - 14, 22, low - high + 32), "#d9d2c3", LINE, 0.8);
  for (let i = 0; i <= 12; i++) stroke(g, [x + 3, low - (i / 12) * (low - high), x + (i % 3 ? 7 : 10), low - (i / 12) * (low - high)], "#2b1d0c", i % 3 ? 0.7 : 1.2);
  stroke(g, [x - 3, high - 6, x - 3, low + 4], "#8f887b", 5);
  stroke(g, [x - 3, high - 6, x - 3, low + 4], "#f7f3ec", 3.4);
  fill(g, disc(x - 3, low + 8, 6), temp === null ? "#8f887b" : T.crimson, LINE, 1);
  if (temp !== null) stroke(g, [x - 3, low + 8, x - 3, low - Math.max(0, Math.min(1, (temp - 30) / 60)) * (low - high)], T.crimson, 3);
}

function floor(g: G, a: number, b: number) {
  fill(g, rect(a, FLOOR, b - a, -FLOOR + 2), "#20242d");
  for (let x = Math.floor(a / 46) * 46; x < b; x += 46) stroke(g, [x, FLOOR + 1, x - 7, 0], "#0c0e13", 1);
  stroke(g, [a, FLOOR, b, FLOOR], "#8d99b5", 1.2);
  // The meridian of the house: a line of brass from one end to the other.
  stroke(g, [a, FLOOR + 5.500, b, FLOOR + 5.500], BRASS, 2);
  skirting(g, a, FLOOR + 0.5, 0);
}

/* ── What it shows ── */

interface Star {
  id: string;
  name: string;
  score: number | null;
  to: string;
  at: string;
  fx: number;
  fy: number;
}
/** The shuttle that nobody announced. */

export function Observatory() {
  const t = useT();
  const { spot, scale, phone } = useRoom()!;
  const here = spot.x >= S.chart ? "chart" : spot.x >= S.scope ? "scope" : spot.x >= S.press ? "press" : "globes";
  const beat = useBeat(4200);
  const [shut, setShut] = useState(false);
  const [visited, setVisited] = useState(false);
  const gaze = useRef(0);
  useEffect(() => () => clearTimeout(gaze.current), []);
  const learn = useQuery({ queryKey: ["learn", "summary"], queryFn: () => api<LearnSummary | null>("/api/learn/summary"), retry: false, staleTime: 30_000 }).data;
  const records = useRecords().data;
  const labs = here === "chart" || here === "scope";
  const lines = useQuery({ queryKey: ["lab", "lines"], queryFn: () => api<LabLines>("/api/lab/lines"), enabled: labs, staleTime: 5000 }).data?.lines;
  const small = useQuery({ queryKey: ["lab", "small"], queryFn: () => api<LabSmall[]>("/api/lab/small"), enabled: labs, staleTime: 30_000 }).data;
  const host = useQuery({ queryKey: ["lab", "models"], queryFn: () => api<LabHostState>("/api/lab/models"), enabled: labs, retry: false, staleTime: 5000, refetchInterval: (q) => (q.state.data?.job ? 5000 : false) }).data;
  const name = (w: string) => t(`lab.w.${w}` as MessageKey);

  const stars = useMemo<Star[]>(() => {
    const list = [
      ...(lines ?? []).flatMap((l) => {
        const v = l.versions.find((x) => x.runId === l.active) ?? l.versions[0];
        return v ? [{ id: l.id, name: l.name, score: v.scores.find((s) => s.who === "lora")?.score ?? null, to: "/models?v=atelier", at: v.at }] : [];
      }),
      ...(small ?? []).map((s) => ({ id: s.id, name: s.name, score: s.score as number | null, to: `/models?v=petits&id=${s.id}`, at: s.at })),
    ]
      .sort((a, b) => a.at.localeCompare(b.at))
      .slice(-14);
    // One place each, in the order they were taught; the height alone is a measure.
    return list.map((s, i) => ({ ...s, fx: (i + 0.5) / list.length, fy: s.score ?? 0.06 }));
  }, [lines, small]);
  const training = host?.job?.kind === "train" ? host.job : null;
  const day = records?.challenge;
  const due = learn?.languages.slice(0, 4) ?? [];
  const best = learn?.typing.bestWpm;
  const temp = host?.gpu?.temp ?? null;

  const objects: RoomObject[] = [];
  for (const [i, l] of due.entries()) objects.push({ id: `lang-${l.id}`, x: GLOBE(i), y: FLOOR, w: 84, h: 152, label: l.name, value: l.due ? t("obs.globe", { n: l.due }) : t("obs.globeDone"), to: "/languages", main: here === "globes", className: "obs-globe" });
  if (!due.length) objects.push({ id: "lang", x: GLOBE(0), y: FLOOR, w: 84, h: 152, label: t("nav.languages"), value: t("obs.globeNone"), to: "/languages", main: here === "globes", className: "obs-globe" });
  objects.push({ id: "press", x: DESK + 174, y: FLOOR - 54, w: 176, h: 134, label: t("obs.press"), value: best ? t("obs.pressBest", { n: Math.round(best) }) : t("obs.pressNone"), to: "/typing", main: here === "press", className: "obs-lit" });

  const shown = training ? null : day;
  objects.push({
    id: "eye",
    x: EYE.x,
    y: EYE.y + EYE.r,
    w: EYE.r * 2,
    h: EYE.r * 2,
    label: t("obs.scope"),
    value: training ? t("obs.scopeRun", { name: training.name, p: Math.round(training.progress * 100) }) : day ? (day.best ? t("obs.scopeDone", { s: scoreText(day.world, day.best.score) }) : t("obs.scopeDay", { name: name(day.world) })) : undefined,
    ...(training ? { to: "/models?v=atelier" } : { to: day ? `/simulations/${day.world}?defi=1` : "/simulations" }),
    main: here === "scope",
    className: "obs-eye",
    children: (
      <span
        className="obs-glass"
        data-done={day?.best ? "" : undefined}
        onPointerEnter={() => (gaze.current = window.setTimeout(() => setVisited(true), 4200))}
        onPointerLeave={() => clearTimeout(gaze.current)}
      >
        {training ? (
          <>
            <svg viewBox="0 0 88 88" className="absolute inset-0" aria-hidden="true">
              <circle cx="44" cy="44" r="36" fill="none" stroke="rgb(242 237 227 / .18)" strokeWidth="5" strokeDasharray="2 3" />
              <circle cx="44" cy="44" r="36" fill="none" stroke="#e8485c" strokeWidth="5" pathLength="100" strokeDasharray={`${training.progress * 100} 100`} transform="rotate(-90 44 44)" />
            </svg>
            <b className="figure num">{Math.round(training.progress * 100)}</b>
          </>
        ) : (
          shown && <WorldSign world={shown.world} />
        )}
      </span>
    ),
  });
  objects.push({ id: "shutter", x: at(S.scope, 1150, 1), y: FLOOR - 60, w: 40, h: 96, label: t("obs.shutter"), value: t(shut ? "obs.shut" : "obs.open"), run: () => setShut(!shut), className: "obs-cord", children: <Winch turned={shut} /> });
  WORLDS.forEach((w, i) => {
    const p = jarAt(i);
    const b = records?.best.find((r) => r.world === w);
    objects.push({ id: `w-${w}`, x: p.x, y: p.y, w: 42, h: 54, label: name(w), value: b ? t("obs.dome", { s: scoreText(w, b.score) }) : t("obs.domeNone"), to: `/simulations/${w}`, className: "obs-jar", children: <span data-lit={b ? "" : undefined}><WorldSign world={w} /></span> });
  });
  if (here === "chart" || !phone) {
    if (!stars.length) objects.push({ id: "chart", x: CHART.x + CHART.w / 2, y: CHART.y + CHART.h, w: CHART.w, h: CHART.h, depth: NEAR, label: t("obs.chart"), value: t("obs.chartNone"), to: "/models", main: here === "chart", className: "room-flat" });
    stars.forEach((s, i) => {
      const r = 13;
      objects.push({ id: `s-${s.id}`, x: chartX(s.fx), y: chartY(s.fy) + r, w: r * 2, h: r * 2, depth: NEAR, label: s.name, value: s.score === null ? t("obs.starOld") : t("obs.star", { p: Math.round(s.score * 100) }), to: s.to, main: here === "chart" && i >= stars.length - 2, className: "obs-star", children: <Shine on={(beat + i) % 5 === 0} hollow={s.score === null} /> });
    });
  }
  objects.push({ id: "heat", x: MERC.x, y: FLOOR, w: 38, h: 168, label: t("obs.heat"), value: temp === null ? t("obs.heatNone") : t("obs.heatAt", { n: temp, p: Math.round((host?.gpu?.busy ?? 0) * 100) }), to: "/models?v=atelier", main: here === "chart", className: "obs-lit" });

  const hour = hourName();
  const fold = training ? t("obs.foldRun", { name: training.name, p: Math.round(training.progress * 100) }) : day && !day.best ? t("obs.fold") : "";
  return (
    <Room
      id="lab"
      world={WORLD}
      objects={objects}
      fold={fold && <span>{fold}</span>}
      layers={[
        { depth: 0, key: hour, draw: (g, a, b) => (sky(g, a, b, hour, [760, -300, 40]), deepSky(g, a, b, hour)) },
        { depth: FAR, draw: dome },
        { depth: MID, draw: (g) => (rolls(g), cobweb(g, at(S.press, 1010, MID), -186, 1, 40)) },
        { depth: NEAR, key: stars.map((s) => `${s.id}${s.fy}`).join(), draw: (g) => chart(g, stars) },
        {
          depth: 1,
          key: `${due.map((l) => l.due).join()}/${temp}`,
          draw: (g, a, b) => {
            floor(g, a, b);
            globes(g, due.map((l) => l.due));
            machine(g);
            cabinet(g);
            telescope(g);
            mercury(g, temp);
            sphere(g);
            fill(g, arch(at(S.scope, 1131, 1), FLOOR, 38, 50, 0.4), "#353a46", LINE, 1.4);
          },
        },
      ]}
    >
      <span className="obs-glow" data-at={here} data-shut={shut || undefined} data-lit={training ? "" : undefined} aria-hidden="true" />
      {shut && (
        <svg className="obs-dark" viewBox="0 0 900 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          {/* What the dome keeps for those who close it: somebody asleep up there. */}
          <path d="M520 190Q470 150 520 112L526 78 552 100Q584 90 612 100L638 78 644 112Q672 130 660 168 720 160 762 184 806 212 780 234 720 246 640 238 560 240 520 190" />
          <path d="M556 140q9 8 18 0M598 140q9 8 18 0M582 154l5 5 5-5" />
          {CAT.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={i % 3 ? 2.4 : 3.6} />
          ))}
        </svg>
      )}
      {visited && <Visitor onEnd={() => setVisited(false)} scale={scale} />}
    </Room>
  );
}
const CAT = [[520, 112], [526, 78], [552, 100], [612, 100], [638, 78], [644, 112], [660, 168], [762, 184], [780, 234], [640, 238], [520, 190]] as const;

function Shine({ on, hollow }: { on: boolean; hollow: boolean }) {
  return (
    <svg viewBox="-13 -13 26 26" className="size-full overflow-visible" data-on={on || undefined} aria-hidden="true">
      <circle r="11" fill="rgb(150 184 255 / .16)" />
      <path d="M0-9 1.700-1.700 9 0 1.700 1.700 0 9-1.700 1.700-9 0-1.700-1.700Z" fill={hollow ? "none" : "#f7f3ec"} stroke="#f7f3ec" strokeWidth={hollow ? 1.1 : 0} />
    </svg>
  );
}
/** The wheel that opens the dome. */
function Winch({ turned }: { turned: boolean }) {
  return (
    <svg viewBox="-20 -96 40 96" className="size-full overflow-visible" aria-hidden="true">
      <path d="M-4-26V-240M4-26V-240" stroke="#8c7a55" strokeWidth="2.200" strokeDasharray="5 2" />
      <g style={{ transform: `translateY(-26px) rotate(${turned ? 220 : 0}deg)` }} className="obs-winch">
        <circle r="17" fill="none" stroke="#0b0d12" strokeWidth="7" />
        <circle r="17" fill="none" stroke="#a58a5c" strokeWidth="4.500" />
        <path d="M0-17V17M-15 8.500 15-8.500M-15-8.500 15 8.500" stroke="#a58a5c" strokeWidth="2.600" />
        <circle r="17.800" fill="none" stroke="#e2cd9f" strokeWidth="1" />
        <circle r="4" fill="#e2cd9f" stroke="#0b0d12" />
        <circle cy="-17" r="3.600" fill="#d7263d" stroke="#0b0d12" />
      </g>
    </svg>
  );
}
/** Once in the slit, for those who look without pressing on. */
function Visitor({ onEnd, scale }: { onEnd: () => void; scale: number }) {
  return (
    <span className="obs-visitor" style={{ "--s": scale } as React.CSSProperties} onAnimationEnd={onEnd} aria-hidden="true">
      <svg viewBox="0 0 60 26">
        <path d="M2 14Q30 28 58 14 46 6 30 6 14 6 2 14Z" fill="#2d3546" stroke="#c3d0f2" strokeWidth="1.200" />
        <path d="M20 7Q30-6 40 7Z" fill="#86a6e8" fillOpacity=".7" stroke="#c3d0f2" strokeWidth="1.200" />
        <path d="M12 14h2M22 17h2M36 17h2M46 14h2" stroke="#ee8a3a" strokeWidth="2.600" strokeLinecap="round" />
      </svg>
    </span>
  );
}
