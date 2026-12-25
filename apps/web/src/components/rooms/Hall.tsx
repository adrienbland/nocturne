import type { RpgStat } from "@nocturne/shared";
import { useMemo, useRef, useState } from "react";
import { useT } from "../../i18n";
import { daysUntil } from "../../lib/date";
import { useBosses, useEvents, useRpg } from "../../lib/queries";
import { hourName } from "../../lib/sky";
import { sound } from "../../lib/sound";
import { Drawing } from "../hall/Drawing";
import { drawCat, newCat } from "../realm/sanctuary/beasts";
import { dailyOf, letters, wholeOf } from "../games/gates";
import { useArcade } from "../games/queries";
import { tell } from "../realm/moments";
import { arcade, backWall, candelabra, candelabraTips, chair, chandelier, chandelierTips, cobweb, column, gothicWindow, plank, post, rose, sconce, table, vault } from "../realm/sanctuary/parts";
import { flame } from "../realm/sanctuary/light";
import { armour, flames } from "../realm/sanctuary/rooms/kit";
import { arch, disc, fill, hatch, hole, masonry, poly, rect, rng, shade, stroke, T, within, type G } from "../realm/sanctuary/pen";
import { useReliquary } from "../realm/secrets/queries";
import { RelicArt } from "../realm/secrets/RelicArt";
import { tale } from "../realm/secrets/tales";
import { BEASTS, beastOf, H as BEAST_H, W as BEAST_W } from "../realm/spells/bosses/index";
import { usePrefs } from "../../lib/prefs";
import { StatGlyph } from "../StatGlyph";
import { STATS } from "../ui";
import { sky } from "./country";
import { at, Room, TALL, useRoom, type RoomLayer, type RoomObject } from "./Room";
import "./hall.css";

/**
 * The great hall. One long nave: the throne between the four banners, the dens where the beasts wait
 * behind their bars, the plinths of the relics, and at the end the table of games.
 */
const S = { throne: 0, dens: 900, relics: 1800, table: 2700 };
const WORLD = S.table + 760;
const F = -14;
const X = (s: number, sx: number) => at(s, sx, 1);
const P = { throne: X(S.throne, 905), stand: X(S.throne, 566), door: X(S.throne, 452), dens: X(S.dens, 860), relics: X(S.relics, 870), table: X(S.table, 860) };

/* ── The wall: high windows between the pillars, a dado of small arches ── */
const BAY = 210;
function wall(g: G, a: number, b: number) {
  backWall(g, a, -TALL, b - a, TALL, 8, { row: 25, fill: "#2f2b31" });
  const first = Math.floor(a / BAY) * BAY;
  const n = Math.ceil((b - first) / BAY) + 1;
  for (let i = 0; i < n; i++) {
    const x = first + i * BAY;
    gothicWindow(g, x + BAY / 2, -128, 74, 186, { lights: 2, seed: i });
    // The light that comes in, laid on the wall under it.
    const l = g.createLinearGradient(0, -128, 0, -20);
    l.addColorStop(0, "rgba(185,198,236,.16)");
    l.addColorStop(1, "rgba(185,198,236,0)");
    g.fillStyle = l;
    g.fill(poly([x + BAY / 2 - 38, -120, x + BAY / 2 + 38, -120, x + BAY / 2 + 86, -20, x + BAY / 2 - 12, -20]));
  }
  arcade(g, first, F, n * BAY, 74, n * 7);
  plank(g, a, F - 84, b - a, 8, 3, "#4b3a33");
  for (let i = 0; i <= n; i++) {
    const x = first + i * BAY;
    column(g, x, -TALL + 34, F, 30, { seed: 3 });
    sconce(g, x, -146);
    const l = g.createRadialGradient(x, -164, 3, x, -164, 108);
    l.addColorStop(0, "rgba(255,190,104,.42)");
    l.addColorStop(0.4, "rgba(238,140,72,.13)");
    l.addColorStop(1, "rgba(238,140,72,0)");
    g.fillStyle = l;
    g.fillRect(x - 110, -274, 220, 220);
    flame(g, x, -161, 8, 0.4, i);
  }
  vault(g, first, first + n * BAY, -TALL, -TALL + 58, n);
}

/* ── The floor: slabs, and the long red carpet ── */
function floor(g: G, a: number, b: number) {
  fill(g, rect(a, F, b - a, -F + 2), "#403c42");
  for (let x = Math.floor(a / 46) * 46, i = 0; x < b; x += 46, i++) {
    if (i % 2) fill(g, poly([x, F, x + 46, F, x + 42, 2, x - 4, 2]), "#2c292e");
    stroke(g, [x, F, x - 4, 2], "#131215", 1.1);
  }
  stroke(g, [a, F + 0.6, b, F + 0.6], "#a7a0a0", 1.1);
}
/** A cloth hung from a rail, gathered at the side: it frames each place of the hall. */
function drape(g: G, x: number, w: number, dir: 1 | -1) {
  const p = new Path2D();
  p.moveTo(x, -TALL);
  p.lineTo(x + dir * w, -TALL);
  p.bezierCurveTo(x + dir * w * 0.96, -TALL + 120, x + dir * w * 0.42, -176, x + dir * w * 0.3, -146);
  p.bezierCurveTo(x + dir * w * 0.5, -96, x + dir * w * 0.46, -40, x + dir * w * 0.52, F + 2);
  p.lineTo(x, F + 2);
  p.closePath();
  fill(g, p, "#74162a", "#12060a", 1.6);
  within(g, p, () => {
    for (let k = 0; k < 7; k++) {
      const f = (k + 0.4) / 7;
      const top = x + dir * w * f;
      const waist = x + dir * w * 0.3 * f;
      const foot = x + dir * w * 0.52 * f;
      const fold = new Path2D();
      fold.moveTo(top, -TALL);
      fold.bezierCurveTo(top - dir * w * 0.06, -TALL + 120, waist + dir * 8, -190, waist, -146);
      fold.bezierCurveTo(waist + dir * 7, -96, foot - dir * 3, -46, foot, 0);
      g.strokeStyle = "#3b0915";
      g.lineWidth = 5 + (k % 3) * 2;
      g.stroke(fold);
      g.save();
      g.translate(-dir * 3.4, 0);
      g.strokeStyle = k % 2 ? "#a92640" : "#d04a5e";
      g.lineWidth = k % 2 ? 1.5 : 1;
      g.stroke(fold);
      g.restore();
    }
  });
  // The cord that holds it.
  fill(g, rect(x + (dir > 0 ? 0 : -w * 0.32), -152, w * 0.32, 8), T.brass, "#1b130a", 1);
  for (let i = 0; i < 5; i++) stroke(g, [x + dir * (4 + i * w * 0.06), -152, x + dir * (8 + i * w * 0.06), -144], T.brassLit, 1);
  for (const k of [0, 8]) (stroke(g, [x + dir * (w * 0.3 - k), -146, x + dir * (w * 0.32 - k), -116], T.brass, 2.4), fill(g, poly([x + dir * (w * 0.32 - k) - 4, -100, x + dir * (w * 0.32 - k), -118, x + dir * (w * 0.32 - k) + 4, -100]), T.brassLit, "#1b130a", 0.8));
}

/* ── What stands in the nave ── */
function throne(g: G, x: number) {
  // Three steps, the carpet down them.
  for (const [w, y] of [[396, 0], [330, -13], [264, -26]] as const) {
    fill(g, rect(x - w / 2, F + y - 13, w, 14), "#565259", "#0f0e11", 1.4);
    hatch(g, rect(x - w / 2, F + y - 8, w, 9), [x - w / 2, F + y - 8, w, 9], { a: 0.8, gap: 3.4, w: 0.8, c: "#29262c" });
    stroke(g, [x - w / 2, F + y - 12.4, x + w / 2, F + y - 12.4], "#d8cdbb", 1.2);
  }
  fill(g, poly([x - 44, F - 39, x + 44, F - 39, x + 62, F, x - 62, F]), "#8c1a2c", "#1b060b", 1.2);
  for (const s of [-1, 1]) stroke(g, [x + s * 38, F - 39, x + s * 55, F], T.brassLit, 1.6);
  for (const y of [-13, -26]) stroke(g, [x - 55, F + y, x + 55, F + y], "#4a0c18", 2.4);
  const y = F - 39;
  // The back, as high as a door, with its five points.
  const back = new Path2D(`M${x - 46} ${y} V${y - 128} L${x - 52} ${y - 150} L${x - 38} ${y - 140} L${x - 26} ${y - 168} L${x - 13} ${y - 152} L${x} ${y - 196} L${x + 13} ${y - 152} L${x + 26} ${y - 168} L${x + 38} ${y - 140} L${x + 52} ${y - 150} L${x + 46} ${y - 128} V${y} Z`);
  fill(g, back, "#3b2a24", "#0b0708", 2);
  within(g, back, () => {
    shade(g, x + 10, y - 200, 44, 200, "right", { gap: 2.2, w: 1.5, fade: 1.12, c: "#150d0b" });
    stroke(g, [x - 43, y, x - 43, y - 128, x - 37, y - 136, x - 26, y - 160, x - 13, y - 146, x, y - 186], "#c39b74", 1.6);
  });
  const pad = arch(x - 32, y - 34, 64, 104, 0.8);
  fill(g, pad, "#8c1a2c", "#0b0708", 1.6);
  within(g, pad, () => {
    for (let j = 0; j < 6; j++) for (let i = 0; i < 5; i++) {
      const [bx, by] = [x - 32 + i * 16 + (j % 2 ? 8 : 0), y - 46 - j * 17];
      stroke(g, [bx - 8, by - 8.5, bx, by, bx + 8, by - 8.5], "#4f0f1c", 1.3);
      stroke(g, [bx - 7, by - 9.5, bx, by - 2, bx + 6, by - 9], "#cf4358", 0.7);
      fill(g, disc(bx, by, 1.7), T.brassLit);
    }
  });
  g.strokeStyle = T.brass;
  g.lineWidth = 2;
  g.stroke(pad);
  // The moon at its top, the two spheres.
  fill(g, disc(x, y - 158, 11), T.brass, "#0b0708", 1.2);
  fill(g, disc(x + 4.4, y - 160, 8.6), "#3b2a24");
  for (const [dx, dy] of [[-52, -153], [52, -153], [0, -200], [-26, -172], [26, -172]] as const) (fill(g, disc(x + dx, y + dy, 4), T.brass, "#0b0708", 1), fill(g, disc(x + dx - 1.2, y + dy - 1.2, 1.2), "#fff2cf"));
  // Seat and arms.
  fill(g, rect(x - 44, y - 38, 88, 11), "#a9293f", "#0b0708", 1.4);
  stroke(g, [x - 42, y - 36.500, x + 42, y - 36.500], "#e0647a", 1.2);
  fill(g, rect(x - 48, y - 28, 96, 28), "#3b2a24", "#0b0708", 1.6);
  arcade(g, x - 40, y - 2, 80, 22, 5);
  for (const s of [-1, 1]) {
    post(g, x + s * 52 - 6, y - 62, 12, 62, 4);
    fill(g, poly([x + s * 40, y - 70, x + s * 64, y - 70, x + s * 66, y - 60, x + s * 40, y - 60]), "#5f4638", "#0b0708", 1.4);
    stroke(g, [x + s * 40, y - 69, x + s * 64, y - 69], "#c39b74", 1.2);
    fill(g, disc(x + s * 63, y - 66, 7), "#5f4638", "#0b0708", 1.4);
    fill(g, disc(x + s * 63, y - 66, 3), T.brass);
  }
}
function lectern(g: G, x: number) {
  fill(g, poly([x - 26, F, x - 15, F - 9, x + 15, F - 9, x + 26, F]), "#3a2b24", "#0b0b0d", 1.4);
  post(g, x - 5, F - 72, 10, 64, 4);
  fill(g, poly([x - 40, F - 70, x + 40, F - 70, x + 46, F - 84, x - 46, F - 84]), "#5f4638", "#0b0b0d", 1.5);
  stroke(g, [x - 46, F - 83, x + 46, F - 83], "#c39b74", 1.3);
}
/** The door to the rest of the citadel, ajar. */
function gate(g: G, x: number) {
  const out = arch(x - 47, F, 94, 176, 0.8);
  fill(g, out, "#57535a", "#0b0b0d", 1.8);
  within(g, out, () => {
    shade(g, x + 30, F - 180, 18, 180, "right", { gap: 1.8, w: 1.3, fade: 1.12 });
    for (let k = 1; k < 9; k++) stroke(g, [x - 47, F - k * 19, x - 34, F - k * 19 + 2], "#1b1a1e", 1.2);
    for (let k = 1; k < 9; k++) stroke(g, [x + 47, F - k * 19, x + 34, F - k * 19 + 2], "#1b1a1e", 1.2);
  });
  const inn = arch(x - 34, F, 68, 158, 0.8);
  fill(g, inn, "#120b0a", "#0b0b0d", 1.5);
  within(g, inn, () => {
    const l = g.createLinearGradient(0, F, 0, F - 158);
    l.addColorStop(0, "#f0a656");
    l.addColorStop(0.5, "#7a3d1c");
    l.addColorStop(1, "#1a0d0a");
    g.fillStyle = l;
    g.fillRect(x - 10, F - 158, 44, 158);
    // The stair that climbs behind it.
    for (let k = 0; k < 8; k++) fill(g, rect(x - 4 + k * 5, F - 10 - k * 11, 44, 12), k % 2 ? "#4b2b1a" : "#5e361f", "#160c08", 0.9);
    // The leaf, its nails and its ring.
    fill(g, poly([x - 34, F, x - 34, F - 160, x - 2, F - 154, x - 2, F + 6]), "#4d392f", "#0b0708", 1.6);
    for (const k of [-26, -18, -10]) stroke(g, [x + k, F, x + k, F - 156], "#22170f", 1.4);
    for (const y of [30, 78, 122]) {
      fill(g, poly([x - 34, F - y, x - 4, F - y + 2, x - 8, F - y - 4, x - 34, F - y - 7]), "#26262b", "#8d8b90", 0.8);
      for (const k of [-29, -20, -12]) fill(g, disc(x + k, F - y - 3, 1.3), "#b9b8be");
    }
    g.strokeStyle = T.brass;
    g.lineWidth = 2;
    g.stroke(disc(x - 9, F - 62, 5));
  });
  fill(g, poly([x - 58, F + 2, x + 58, F + 2, x + 50, F - 7, x - 50, F - 7]), "#5b585f", "#0b0b0d", 1.2);
  stroke(g, [x - 50, F - 6.400, x + 50, F - 6.400], "#d8cdbb", 1.1);
}

const DEN = { w: 138, h: 196, gap: 172 };
function den(g: G, x: number, lit: boolean) {
  const out = arch(x - DEN.w / 2 - 14, F, DEN.w + 28, DEN.h + 22, 0.62);
  fill(g, out, "#5a565d", "#0b0b0d", 2);
  within(g, out, () => {
    shade(g, x + DEN.w / 2 - 4, F - DEN.h - 24, 20, DEN.h + 24, "right", { gap: 1.8, w: 1.4, fade: 1.12 });
    for (let k = 1; k < 12; k++) for (const s of [-1, 1]) stroke(g, [x + s * (DEN.w / 2 + 14), F - k * 19, x + s * (DEN.w / 2), F - k * 19 + 3], "#1b1a1e", 1.3);
  });
  const inn = arch(x - DEN.w / 2, F, DEN.w, DEN.h, 0.62);
  hole(g, inn);
  fill(g, inn, "#0b090b");
  within(g, inn, () => {
    const l = g.createRadialGradient(x, F - 30, 4, x, F - 60, 150);
    l.addColorStop(0, lit ? "rgba(215,38,61,.46)" : "rgba(160,150,170,.2)");
    l.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = l;
    g.fillRect(x - 100, F - 220, 200, 220);
  });
  g.strokeStyle = "#0b0b0d";
  g.lineWidth = 2.4;
  g.stroke(inn);
  fill(g, poly([x - 11, F - DEN.h - 6, x + 11, F - DEN.h - 6, x + 8, F - DEN.h - 27, x - 8, F - DEN.h - 27]), "#77747a", "#0b0b0d", 1.4);
}
function plinth(g: G, x: number, h: number, w = 74) {
  for (const [ww, y, hh] of [[w + 20, 0, 9], [w + 8, 9, 6], [w - 8, 15, h - 27]] as const) {
    fill(g, rect(x - ww / 2, F - y - hh, ww, hh), "#565259", "#0f0e11", 1.4);
    shade(g, x + ww / 2 - 18, F - y - hh, 18, hh, "right", { gap: 2, w: 1.3, fade: 1.14 });
    stroke(g, [x - ww / 2, F - y - hh + 0.7, x + ww / 2, F - y - hh + 0.7], "#cfc4b2", 1);
  }
  fill(g, rect(x - w / 2 - 4, F - h, w + 8, 12), "#6d6870", "#0f0e11", 1.4);
  stroke(g, [x - w / 2 - 4, F - h + 0.8, x + w / 2 + 4, F - h + 0.8], "#f0dcae", 1.2);
  // A cushion of velvet.
  fill(g, new Path2D(`M${x - w * 0.4} ${F - h} Q${x - w * 0.46} ${F - h - 11} ${x - w * 0.32} ${F - h - 10} H${x + w * 0.32} Q${x + w * 0.46} ${F - h - 11} ${x + w * 0.4} ${F - h} Z`), "#8c1a2c", "#1b060b", 1.3);
  stroke(g, [x - w * 0.32, F - h - 8.500, x + w * 0.3, F - h - 8.500], "#e0647a", 1);
  for (const s of [-1, 1]) fill(g, disc(x + s * w * 0.42, F - h - 2, 2.6), T.brass, "#1b130a", 0.8);
}
function shelves(g: G, x: number) {
  for (const s of [-78, 70]) post(g, x + s, F - 212, 8, 212, 5);
  fill(g, rect(x - 70, F - 208, 140, 208), "#1b1413", "#0b0708", 1.4);
  for (let j = 0; j < 4; j++) {
    const y = F - 12 - j * 50;
    plank(g, x - 72, y, 144, 6, j + 2);
    const l = g.createRadialGradient(x, y - 20, 2, x, y - 20, 70);
    l.addColorStop(0, "rgba(255,200,120,.2)");
    l.addColorStop(1, "rgba(255,200,120,0)");
    g.fillStyle = l;
    g.fillRect(x - 70, y - 48, 140, 48);
  }
  plank(g, x - 86, F - 220, 172, 11, 9);
  fill(g, poly([x - 86, F - 220, x, F - 248, x + 86, F - 220]), "#4d392f", "#0b0708", 1.6);
  stroke(g, [x - 84, F - 221, x, F - 246, x + 84, F - 221], "#c39b74", 1.3);
  fill(g, disc(x, F - 230, 6), T.brass, "#0b0708", 1);
}
/** The table of games: a board seen across, a hand of cards, two dice; the pieces stand on it by themselves. */
function gaming(g: G, x: number) {
  chair(g, x - 142, F, 1, 74);
  chair(g, x + 142, F, -1, 74);
  table(g, x - 96, F, 192, 66, 3);
  const y = F - 66;
  const l = g.createRadialGradient(x, y - 24, 4, x, y - 24, 130);
  l.addColorStop(0, "rgba(255,196,112,.3)");
  l.addColorStop(1, "rgba(255,196,112,0)");
  g.fillStyle = l;
  g.fillRect(x - 130, y - 154, 260, 260);
  // The board, eight by four squares one can see.
  const at = (u: number, v: number): [number, number] => [x + (u - 0.5) * (150 - v * 34), y - 1 - v * 15];
  fill(g, poly([...at(-0.05, -0.12), ...at(1.05, -0.12), ...at(1.05, 1.1), ...at(-0.05, 1.1)]), "#6b2434", "#0b0708", 1.8);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) fill(g, poly([...at(i / 8, j / 4), ...at((i + 1) / 8, j / 4), ...at((i + 1) / 8, (j + 1) / 4), ...at(i / 8, (j + 1) / 4)]), (i + j) % 2 ? "#f0dfb6" : "#2a1b20");
  stroke(g, [...at(-0.05, -0.12), ...at(1.05, -0.12)], "#e6c987", 1.4);
  // The cloth, taken off and thrown over a chair.
  const c = new Path2D(`M${x + 122} ${F - 76} Q${x + 146} ${F - 86} ${x + 168} ${F - 74} L${x + 172} ${F - 26} L${x + 160} ${F - 34} L${x + 148} ${F - 18} L${x + 136} ${F - 32} L${x + 124} ${F - 22} Z`);
  fill(g, c, "#8f1f33", "#0f0a0c", 1.8);
  within(g, c, () => {
    for (const d of [130, 142, 154, 165]) (stroke(g, [x + d, F - 78, x + d + 3, F - 20], "#4d0d1a", 3), stroke(g, [x + d - 3, F - 78, x + d, F - 22], "#e0647a", 1));
  });
  candelabra(g, x + 204, F, 92, 3);
  flames(g, candelabraTips(x + 204, F, 92, 3), 3, 0.4);
}

function furniture(g: G) {
  // The throne, and the rose window above it.
  const t = P.throne;
  rose(g, t, -276, 58, 12);
  const l = g.createRadialGradient(t, -250, 20, t, -130, 240);
  l.addColorStop(0, "rgba(215,38,61,.22)");
  l.addColorStop(1, "rgba(215,38,61,0)");
  g.fillStyle = l;
  g.fillRect(t - 240, -TALL, 480, TALL);
  drape(g, t - 306, 78, 1);
  drape(g, t + 312, 78, -1);
  throne(g, t);
  for (const s of [-1, 1]) (candelabra(g, t + s * 172, F - 13, 84, 3), flames(g, candelabraTips(t + s * 172, F - 13, 84, 3), 3.2, 0.4 + s));
  gate(g, P.door);
  lectern(g, P.stand);
  armour(g, 288, F, 1, 118);
  armour(g, 142, F, 1, 118);
  // The brass spyglass that looks at the constellation, by the last window.
  // The dens of the beasts.
  const d = P.dens;
  masonry(g, d - 282, F - 250, 564, 250, { seed: 5, row: 25, fill: "#39353b", line: "#131215", lit: "#726d73" });
  shade(g, d + 230, F - 250, 52, 250, "right", { gap: 2.4, w: 1.6, fade: 1.12 });
  fill(g, rect(d - 292, F - 262, 584, 13), "#5b585f", "#0b0b0d", 1.5);
  stroke(g, [d - 292, F - 261, d + 292, F - 261], "#d8cdbb", 1.3);
  for (let i = -1; i <= 1; i++) den(g, d + i * DEN.gap, false);
  for (const s of [-1, 1]) {
    const x = d + (s * DEN.gap) / 2;
    sconce(g, x, F - 126);
    flame(g, x, F - 141, 7, 0.4, x);
  }
  // Bones that were thrown to them.
  const r = rng(4);
  for (let i = 0; i < 9; i++) {
    const x = d - 250 + r() * 500;
    const a = r() * 0.8 - 0.4;
    stroke(g, [x, F + 4, x + 13 * Math.cos(a), F + 4 + 7 * Math.sin(a)], "#0f0e11", 4);
    stroke(g, [x, F + 4, x + 13 * Math.cos(a), F + 4 + 7 * Math.sin(a)], "#cfc4b2", 2.2);
  }
  // The relics.
  const q = P.relics;
  drape(g, q - 292, 70, 1);
  drape(g, q + 306, 70, -1);
  for (const [dx, h] of [[-190, 88], [-84, 112], [22, 88]] as const) {
    const lamp = g.createRadialGradient(q + dx, F - h - 40, 4, q + dx, F - h - 40, 96);
    lamp.addColorStop(0, "rgba(255,206,130,.34)");
    lamp.addColorStop(1, "rgba(255,206,130,0)");
    g.fillStyle = lamp;
    g.fillRect(q + dx - 100, F - h - 140, 200, 200);
    plinth(g, q + dx, h);
  }
  shelves(g, q + 176);
  gaming(g, P.table);
  for (const s of [P.throne - 210, P.dens - 390, P.relics - 400, P.table - 250]) (chandelier(g, s, -TALL, -262, 96), flames(g, chandelierTips(s, -262, 96), 2.6, 0.7));
}
/** The pillars one walks past, in the dark. */
function near(g: G, a: number, b: number) {
  for (const s of Object.values(S)) {
    const x = s * 1.25 + 1186;
    if (x < a - 60 || x > b + 60) continue;
    fill(g, rect(x, -TALL, 40, TALL), "#0d0b0e", "#000", 1.5);
    for (const k of [1.5, 14, 27]) stroke(g, [x + k, -TALL, x + k, 0], k < 2 ? "#8a5a52" : "#2a2328", 1.2);
    fill(g, poly([x - 12, 0, x - 12, -18, x, -30, x + 40, -30, x + 52, -18, x + 52, 0]), "#0d0b0e", "#000", 1.2);
    stroke(g, [x - 12, -18, x, -30, x + 40, -30], "#8a5a52", 1.1);
  }
}
const LAYERS: RoomLayer[] = [
  { depth: 0.4, draw: wall },
  { depth: 1, draw: (g, a, b) => (floor(g, a, b), furniture(g)) },
];
const NEAR: RoomLayer = { depth: 1.25, draw: near };

/* ── What answers ── */
/** A banner of the hall: as long as its attribute is high. */
function Pennon({ stat }: { stat: RpgStat }) {
  return (
    <span className="hall-pennon" data-stat={stat}>
      <i />
      <StatGlyph stat={stat} className="relative size-1/2" />
    </span>
  );
}
function Cat({ awake }: { awake: boolean }) {
  return (
    <Drawing
      id={`cat${awake}`}
      box={[-24, -26, 48, 28]}
      draw={(g) => {
        const c = newCat(0.1);
        drawCat(g, { ...c, w: { ...c.w, x: 0, y: 0, vx: 0, dir: -1, plan: null, way: null }, act: awake ? "sit" : "sleep" }, 0.4);
      }}
      className="absolute inset-x-0 bottom-0 w-full"
    />
  );
}
/** The beast in its den: seen behind the bars, its number of days hung above. */
function Beast({ id, stat, hp, rage }: { id: string; stat: RpgStat; hp: number; rage: boolean }) {
  const kind = beastOf(id, stat);
  return (
    <span className="hall-den" data-rage={rage || undefined}>
      <Drawing id={`${kind}${hp.toFixed(2)}${rage}`} box={[BEAST_W * 0.14, -20, BEAST_W * 0.72, BEAST_H + 20]} draw={(g) => BEASTS[kind].draw(g, { t: 0.6, hp, rage: rage ? 1 : 0, recoil: 0, strike: 0 })} className="hall-beast" />
      <Bars />
    </span>
  );
}
const Bars = () => (
  <svg viewBox="0 0 138 196" preserveAspectRatio="none" className="hall-bars" aria-hidden="true">
    {[14, 41.500, 69, 96.500, 124].map((x) => (
      <g key={x}>
        <path d={`M${x} -20V196`} stroke="#08080a" strokeWidth="8" />
        <path d={`M${x} -20V196`} stroke="#4b4950" strokeWidth="5" />
        <path d={`M${x - 1.500} -20V196`} stroke="#b5b3ba" strokeWidth="1.200" />
      </g>
    ))}
    {[58, 122, 180].map((y) => (
      <g key={y}>
        <path d={`M0 ${y}H138`} stroke="#08080a" strokeWidth="9" />
        <path d={`M0 ${y}H138`} stroke="#4b4950" strokeWidth="6" />
        <path d={`M0 ${y - 2}H138`} stroke="#b5b3ba" strokeWidth="1.200" />
      </g>
    ))}
  </svg>
);

export function Hall() {
  const t = useT();
  const { lang } = usePrefs();
  const { phone, spot } = useRoom()!;
  const rpg = useRpg().data;
  const last = useEvents().data?.[0];
  const bosses = useBosses().data;
  const relics = useReliquary().data;
  const arcadeState = useArcade().data;
  const [cat, setCat] = useState(false);
  const pats = useRef(0);
  const here = (s: number) => Math.abs(spot.x - s) < 30;
  const alive = useMemo(() => (bosses ?? []).filter((b) => !b.defeated).sort((a, b) => (a.dueAt ? Date.parse(a.dueAt) : 9e15) - (b.dueAt ? Date.parse(b.dueAt) : 9e15)), [bosses]);
  const fallen = (bosses?.length ?? 0) - alive.length;
  const objects: RoomObject[] = [];

  /* The throne and its banners */
  const most = Math.max(250, ...Object.values(rpg?.stats ?? {}));
  STATS.forEach((s, i) => {
    const v = rpg?.stats[s] ?? 0;
    const h = 84 + 136 * Math.sqrt(v / most);
    objects.push({
      id: `banner-${s}`,
      x: P.throne + [-206, -128, 132, 210][i]!,
      y: -318 + h,
      w: 56,
      h,
      label: t(`stat.${s}`),
      value: t("hall.essence", { n: v.toLocaleString("fr-FR") }),
      to: `/grimoire?stat=${s}`,
      className: "room-flat hall-hang",
      children: <Pennon stat={s} />,
    });
  });
  objects.push(
    {
      id: "throne",
      x: P.throne,
      y: F - 74,
      w: 104,
      h: 62,
      label: t(cat ? "hall.catAwake" : "hall.cat"),
      value: rpg && t("hall.throne", { rank: t(`rank.${rpg.rank}`), n: rpg.level }),
      run: () => {
        pats.current++;
        setCat(!cat || pats.current % 4 !== 0);
        sound.play(cat ? "breath" : "drop");
        // Called often enough, somebody else comes.
        if (pats.current % 4 === 0) tell({ kind: "familiar", how: "call" });
        else tell({ kind: "familiar", how: "pet" });
      },
      main: here(S.throne),
      className: "room-flat hall-lift",
      children: <Cat awake={cat} />,
    },
    { id: "gate", x: P.door, y: F, w: 72, h: 160, label: t("nav.sanctuary"), value: t("hall.gate"), to: "/sanctuary", main: here(S.throne), className: "room-flat hall-glow" },
    {
      id: "lectern",
      x: P.stand,
      y: F - 72,
      w: 92,
      h: 44,
      label: t("nav.grimoire"),
      value: last ? `${last.deltaXp > 0 ? "+" : ""}${last.deltaXp}, ${last.label}` : t("grimoire.eventsEmpty"),
      to: "/grimoire#chronicle",
      className: "hall-lift",
      children: <OpenBook />,
    },
  );

  /* The dens: the three nearest */
  [0, 1, 2].forEach((i) => {
    const b = alive[i];
    const days = b?.dueAt ? daysUntil(b.dueAt) : null;
    objects.push({
      id: `den-${b?.id ?? i}`,
      x: P.dens + (i - 1) * DEN.gap,
      y: F,
      w: DEN.w,
      h: DEN.h,
      label: b?.title ?? t("hall.denEmpty"),
      value: b ? [t("hall.hp", { n: Math.round((b.currentHp / Math.max(1, b.maxHp)) * 100) }), days === null ? "" : days < 0 ? t("hall.past") : days === 0 ? t("hall.today") : t("hall.inDays", { n: days })].filter(Boolean).join(", ") : t("hall.denFree"),
      to: b ? `/bosses#${b.id}` : "/bosses",
      main: here(S.dens),
      className: "room-flat hall-cage",
      children: b ? <Beast id={b.id} stat={b.stat} hp={b.maxHp ? b.currentHp / b.maxHp : 1} rage={!!b.enraged} /> : <span className="hall-den"><Bars /></span>,
    });
  });

  /* The plinths: what is worn; the cupboard: what was found last */
  const found = (relics?.relics ?? []).filter((r) => r.foundAt);
  const worn = found.filter((r) => r.worn).sort((a, b) => a.worn! - b.worn!);
  ([[-84, 112], [-190, 88], [22, 88]] as const).forEach(([dx, h], i) => {
    const r = worn[i];
    objects.push({
      id: `plinth-${i}`,
      x: P.relics + dx,
      y: F - h - 5,
      w: 78,
      h: 78,
      label: r ? tale(r.id, lang).name : t("hall.plinthFree"),
      value: r ? t("relics.worn") : t("relics.wearHint"),
      to: r ? `/relics#${r.id}` : "/relics",
      main: here(S.relics),
      className: "hall-lift",
      children: r ? <RelicArt id={r.id} className="size-full" /> : <span className="hall-void" />,
    });
  });
  objects.push({
    id: "cupboard",
    x: P.relics + 176,
    y: F - 6,
    w: 140,
    h: 204,
    label: t("nav.relics"),
    value: relics ? t("hall.found", { n: found.length, of: relics.relics.length }) : "…",
    to: "/relics",
    className: "room-flat hall-glow",
    children: (
      <span className="hall-shelves">
        {[...found].sort((a, b) => b.foundAt!.localeCompare(a.foundAt!)).slice(0, 12).map((r) => (
          <RelicArt key={r.id} id={r.id} />
        ))}
      </span>
    ),
  });
  /* The table: a piece for each gate, tall by its letter; the letter of all six above them */
  const whole = arcadeState ? wholeOf(arcadeState.gates) : null;
  const daily = arcadeState && dailyOf(arcadeState.today).gate;
  objects.push({
    id: "games",
    x: P.table,
    y: F - 64,
    w: 156,
    h: 142,
    label: whole ? t("hall.gamesRank", { r: whole }) : t("nav.arena"),
    value: daily ? t(arcadeState.daily.score === null ? "hall.gamesDay" : "hall.gamesDone", { g: t(`arena.${daily}`), n: arcadeState.daily.score ?? 0 }) : "…",
    to: "/games",
    main: here(S.table),
    className: "hall-lift hall-glow",
    children: (
      <svg viewBox="0 0 156 142" className="size-full overflow-visible" aria-hidden="true">
        <g transform="translate(78 62) scale(0.74)">
          <path d="M-25 -30H25V6C25 22 12 31 0 37C-12 31 -25 22 -25 6Z" fill={whole ? "#a51b32" : "#2a2730"} stroke="#0a0a0c" strokeWidth="5" />
          <path d="M-25 -30H25V6C25 22 12 31 0 37C-12 31 -25 22 -25 6Z" fill="none" stroke={whole ? "#f0cf8c" : "#77705f"} strokeWidth="2.2" />
          <text y="13" textAnchor="middle" fontSize="36" fontWeight="900" fill={whole ? "#fff3cf" : "#77705f"}>
            {whole ?? "?"}
          </text>
        </g>
        {(arcadeState?.gates ?? []).map((gate, i) => {
          const n = letters(gate);
          const h = 24 + (n ?? 0) * 5;
          const now = gate.id === daily;
          return (
            <g key={gate.id} transform={`translate(${18 + i * 24} ${i % 2 ? 134 : 139})`} fill={n === null ? "#3a3740" : now ? "#ff8a9d" : "#f4e4bd"} stroke="#0a0a0c" strokeWidth="2" strokeLinejoin="round">
              <path d={`M-9 0H9L6 -6L3.500 ${-h + 9}H-3.500L-6 -6Z`} />
              <ellipse cy={-h + 8} rx="6.500" ry="2.600" />
              <circle cy={-h} r="6.200" />
            </g>
          );
        })}
      </svg>
    ),
  });

  const hour = hourName();
  return (
    <Room
      id="rpg"
      world={WORLD}
      objects={objects}
      fold={rpg && <span>{here(S.dens) ? t("hall.foldBosses", { n: alive.length, f: fallen }) : here(S.relics) ? t("hall.found", { n: found.length, of: relics?.relics.length ?? 0 }) : t("hall.throne", { rank: t(`rank.${rpg.rank}`), n: rpg.level })}</span>}
      layers={[{ depth: 0, key: hour, draw: (g, a, b) => sky(g, a, b, hour, [1040, -262, 44]) }, ...LAYERS, ...(phone ? [] : [NEAR])]}
    >
      <span className="hall-air" aria-hidden="true" />
    </Room>
  );
}
const OpenBook = () => (
  <Drawing
    id="book"
    box={[-46, -40, 92, 44]}
    className="absolute inset-x-0 bottom-0 w-full"
    draw={(g) => {
      fill(g, poly([-44, 0, -42, -24, 0, -18, 42, -24, 44, 0, 0, 3]), "#7c1424", "#12060a", 1.5);
      for (const s of [-1, 1]) {
        const p = new Path2D(`M0 -3 C${s * 14} -12 ${s * 30} -11 ${s * 40} -5 L${s * 38} -30 C${s * 28} -36 ${s * 12} -36 0 -28 Z`);
        fill(g, p, s < 0 ? "#e9dfc7" : "#d2c4a4", "#2b2114", 1.2);
        within(g, p, () => {
          for (let k = 0; k < 5; k++) stroke(g, [s * 6, -25 + k * 4.4, s * 34, -28 + k * 4.7], "#6b5a40", 1);
        });
      }
      stroke(g, [0, -28, 0, -2], "#2b2114", 1.6);
      stroke(g, [3, -28, 5, 4, 8, 12], "#d7263d", 2.4);
    }}
  />
);
