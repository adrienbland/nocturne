import type { BudgetOverview, BudgetPerson, BudgetRecurring } from "@nocturne/shared";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useT } from "../../i18n";
import { hourName } from "../../lib/sky";
import { sound } from "../../lib/sound";
import { calmMotion } from "../../lib/transition";
import { euro, fmtDay, fmtMonth, thisMonth, useAccounts, useEnvelopes, useLearning, useOperations, useOverview, useRecurring, useSavings, useShared } from "../budget/data";
import { useCategoryName } from "../budget/parts";
import { until, Weight } from "../budget/vault/Chains";
import { Safe } from "../budget/vault/Doors";
import { Bar, Slips } from "../budget/vault/Things";
import { levelOf } from "../budget/vault/Wall";
import { Chest, Coin, GOLD, Pile, Purse, Scale, VaultInk } from "../budget/vault/pieces";
import { bars } from "../budget/vault/sums";
import { initials } from "../Monogram";
import { arch, disc, fill, hatch, hole, masonry, poly, rect, rng, shade, stroke, within, type G } from "../realm/sanctuary/pen";
import { backWall, banner, barrel, candelabra, candelabraTips, candleStick, chain, chandelier, chandelierTips, cobweb, column, crate, plank, post, sack, sconce, skull, table, vault } from "../realm/sanctuary/parts";
import { flame } from "../realm/sanctuary/light";
import { flames, sheet } from "../realm/sanctuary/rooms/kit";
import { sky } from "./country";
import { at, Room, TALL, useBeat, useRoom, type RoomObject } from "./Room";
import "./vault.css";

/**
 * The vault under the citadel. One long gallery: the round door and the counting table, the register,
 * the shelves of chests, the wall of chains, the slips to file, the niches of the savings, the great
 * scale, the twelve piles of the year, the slate where one tries things, the table among friends, and
 * at the end the lockers. Between the pillars the hoard can be seen, in another room.
 */
const S = { over: 0, ops: 460, env: 920, rec: 1380, sort: 1840, save: 2300, rep: 2760, year: 3220, what: 3680, share: 4140, acc: 4600 };
const WORLD = S.acc + 640;
const F = -12;
const X = (s: number, sx: number) => at(s, sx, 1);
/** Each place at the same distance on the right of its words. */
const P = {
  table: X(S.over, 742),
  door: X(S.over, 985),
  desk: X(S.ops, 800),
  shelf: X(S.env, 860),
  beam: X(S.rec, 860),
  sort: X(S.sort, 850),
  save: X(S.save, 870),
  scale: X(S.rep, 860),
  year: X(S.year, 870),
  slate: X(S.what, 830),
  share: X(S.share, 870),
  lock: X(S.acc, 870),
};
const DOOR_Y = -152;
const BOARD = 390;

/* ── Far away: the hoard, seen between the pillars ── */
function hoard(g: G, a: number, b: number) {
  const v = g.createLinearGradient(0, -TALL, 0, 0);
  v.addColorStop(0, "#070607");
  v.addColorStop(0.6, "#171110");
  v.addColorStop(1, "#4a3419");
  g.fillStyle = v;
  g.fillRect(a, -TALL, b - a, TALL);
  const r = rng(31);
  // Pillars of the room behind, then hills of gold.
  for (let x = Math.floor(a / 96) * 96; x < b; x += 96) {
    fill(g, rect(x, -TALL, 15, TALL), "#1d1716", "#0a0808", 1);
    stroke(g, [x + 12.5, -TALL, x + 12.5, 0], "#5b4630", 1);
  }
  for (let layer = 0; layer < 3; layer++) {
    const base = -84 + layer * 32;
    const p = new Path2D();
    p.moveTo(a, 0);
    for (let x = a; x <= b; x += 8) p.lineTo(x, base - Math.abs(Math.sin(x / (61 + layer * 17) + layer * 2)) * (64 - layer * 14) - Math.sin(x / 23 + layer) * 3);
    p.lineTo(b, 0);
    p.closePath();
    fill(g, p, ["#4b3818", "#77592a", "#a5813f"][layer]!, "#1c140a", 1.2);
    within(g, p, () => {
      for (let i = 0; i < (b - a) / 7; i++) {
        const x = a + r() * (b - a);
        const y = base - 74 + r() * 110;
        fill(g, disc(x, y, 3.6, 1.7), r() > 0.72 ? ["#8a6c36", "#c49b56", "#f3dc9b"][layer]! : ["#5b431d", "#8b6f3c", "#c9a352"][layer]!, "#1c140a", 0.6);
      }
    });
  }
}

/* ── The wall, its arches open on it ── */
const BAY = 230;
function wall(g: G, a: number, b: number) {
  backWall(g, a, -TALL, b - a, TALL, 12, { row: 24, fill: "#312e33" });
  const first = Math.floor(a / BAY) * BAY;
  for (let x = first; x < b + BAY; x += BAY) {
    const cx = x + BAY / 2;
    const [w, h, y] = [96, 196, -46];
    const out = arch(cx - w / 2 - 13, y, w + 26, h + 17, 0.75);
    fill(g, out, "#4c4950", "#0b0b0d", 1.6);
    within(g, out, () => shade(g, cx + w / 2 - 4, y - h - 18, 18, h + 20, "right", { gap: 1.8, w: 1.2, fade: 1.12 }));
    const inn = arch(cx - w / 2, y, w, h, 0.75);
    hole(g, inn);
    // A portcullis: it is seen, it is not taken.
    within(g, inn, () => {
      for (let k = -w / 2 + 8; k < w / 2; k += 16) (stroke(g, [cx + k, y, cx + k, y - h], "#0b0b0d", 5), stroke(g, [cx + k, y, cx + k, y - h], "#46444b", 3), stroke(g, [cx + k + 1, y, cx + k + 1, y - h], "#a5a4ab", 0.7));
      for (let k = 22; k < h; k += 34) (stroke(g, [cx - w / 2, y - k, cx + w / 2, y - k], "#0b0b0d", 5), stroke(g, [cx - w / 2, y - k, cx + w / 2, y - k], "#46444b", 3), stroke(g, [cx - w / 2, y - k - 1, cx + w / 2, y - k - 1], "#a5a4ab", 0.7));
    });
    g.strokeStyle = "#d9b765";
    g.globalAlpha = 0.55;
    g.lineWidth = 1.3;
    g.stroke(inn);
    g.globalAlpha = 1;
    fill(g, rect(cx - w / 2 - 20, y, w + 40, 9), "#5b585f", "#0b0b0d", 1.2);
    stroke(g, [cx - w / 2 - 20, y, cx + w / 2 + 20, y], "#f0dcae", 1);
    column(g, x, -TALL + 40, F + 4, 27, { seed: 5 });
  }
  vault(g, first, first + BAY * Math.ceil((b - first) / BAY + 1), -TALL, -TALL + 62, Math.ceil((b - first) / BAY + 1));
  // The lamps on the pillars, and what they warm.
  for (let x = first; x < b + BAY; x += BAY) {
    const y = -158;
    const l = g.createRadialGradient(x, y, 4, x, y, 120);
    l.addColorStop(0, "rgba(255,184,92,.5)");
    l.addColorStop(0.35, "rgba(238,150,72,.17)");
    l.addColorStop(1, "rgba(238,150,72,0)");
    g.fillStyle = l;
    g.fillRect(x - 120, y - 120, 240, 240);
    sconce(g, x, y + 16);
    flame(g, x, y + 1, 8, 0.4, x);
  }
  const v = g.createLinearGradient(0, -110, 0, 0);
  v.addColorStop(0, "rgba(11,11,13,0)");
  v.addColorStop(1, "rgba(11,9,9,.86)");
  g.fillStyle = v;
  g.fillRect(a, -110, b - a, 110);
}

/* ── Where one walks ── */
function floor(g: G, a: number, b: number) {
  fill(g, rect(a, F, b - a, 16), "#3d3a3e");
  const r = rng(6);
  for (let x = a; x < b; x += 52 + r() * 60) stroke(g, [x, F, x - 6, 0], "#121113", 1.3);
  hatch(g, rect(a, F + 5, b - a, 10), [a, F + 5, b - a, 10], { a: 0.8, gap: 4, w: 0.8, c: "#1d1b1f" });
  stroke(g, [a, F + 0.5, b, F + 0.5], "#f0dcae", 1.3);
}
/** A wall of stone in front of the pillars, for what must hang or be let into it. */
function slab(g: G, x: number, w: number, h: number, seed: number) {
  const o = rect(x - w / 2, F - h, w, h);
  masonry(g, x - w / 2, F - h, w, h, { seed, row: 23, fill: "#3a373d", line: "#131215", lit: "#6d696f" });
  shade(g, x + w / 2 - 34, F - h, 34, h, "right", { gap: 2.2, w: 1.5, fade: 1.13 });
  g.strokeStyle = "#0b0b0d";
  g.lineWidth = 2;
  g.stroke(o);
  fill(g, rect(x - w / 2 - 8, F - h - 10, w + 16, 11), "#5b585f", "#0b0b0d", 1.3);
  stroke(g, [x - w / 2 - 8, F - h - 10, x + w / 2 + 8, F - h - 10], "#f0dcae", 1.2);
}
function ledge(g: G, x: number, y: number, w: number) {
  fill(g, rect(x - w / 2, y, w, 7), "#4b4a52", "#0b0b0d", 1.2);
  hatch(g, rect(x - w / 2, y, w, 7), [x - w / 2, y, w, 7], { a: 0.8, gap: 3, w: 0.8, c: "#1f1e24" });
  stroke(g, [x - w / 2, y + 0.6, x + w / 2, y + 0.6], "#c3c2c8", 1);
}
function furniture(g: G) {
  // The round door: its steps, its frame in the wall.
  slab(g, P.door, 300, 300, 4);
  for (const [w, y] of [[190, -8], [156, -16]] as const) (fill(g, rect(P.door - w / 2, F + y, w, 9), "#5b585f", "#0b0b0d", 1.2), stroke(g, [P.door - w / 2, F + y, P.door + w / 2, F + y], "#f0dcae", 1));
  banner(g, P.door - 128, F - 268, 30, 92, "key");
  // The counting table.
  table(g, P.table - 128, F, 236, 62, 4);
  candelabra(g, P.table - 96, F - 62, 44, 3);
  flames(g, candelabraTips(P.table - 96, F - 62, 44, 3), 2.8, 0.4);
  sack(g, P.table + 134, F, 1.15);
  // On its left, what was brought in and not put away yet, and the board of the notices.
  barrel(g, 60, F, 40, 52);
  barrel(g, 108, F, 36, 46);
  sack(g, 156, F, 1.25);
  crate(g, 196, F, 66, 50, 3);
  sack(g, 226, F - 50, 0.95);
  for (const s of [-72, 62]) post(g, BOARD + s, F - 128, 10, 128, 6);
  fill(g, rect(BOARD - 78, F - 128, 156, 84), "#5f4638", "#0b0b0d", 1.6);
  hatch(g, rect(BOARD - 78, F - 128, 156, 84), [BOARD - 78, F - 128, 156, 84], { a: 0.05, gap: 5, w: 0.9, c: "#2b1d17" });
  plank(g, BOARD - 86, F - 136, 172, 9, 4);
  chandelier(g, 628, -TALL, -238, 112);
  flames(g, chandelierTips(628, -238, 112), 2.6, 0.7);

  // The register, on its slope.
  let x = P.desk;
  fill(g, poly([x - 40, F, x - 26, F - 10, x + 26, F - 10, x + 40, F]), "#3a2b24", "#0b0b0d", 1.4);
  post(g, x - 9, F - 76, 18, 68, 4);
  fill(g, poly([x - 74, F - 74, x + 74, F - 74, x + 82, F - 88, x - 82, F - 88]), "#5f4638", "#0b0b0d", 1.5);
  stroke(g, [x - 82, F - 88, x + 82, F - 88], "#b98a66", 1.3);
  table(g, x + 118, F, 128, 54, 7);
  candleStick(g, x + 138, F - 54, 18, 6);
  flame(g, x + 138, F - 76, 5.5, 0.5);
  for (let i = 0; i < 5; i++) fill(g, rect(x + 196 + (i % 2) * 3, F - 61 - i * 7, 40, 6.4), ["#7c1424", "#34343a", "#553d2f", "#a58a5c", "#7a2434"][i]!, "#0b0b0d", 1);

  // The shelves of the envelopes.
  x = P.shelf;
  for (const s of [-168, 158]) post(g, x + s, F - 158, 10, 158, 5);
  for (const y of [0, 78]) ledge(g, x, F - y - 7, 344);
  plank(g, x - 176, F - 162, 352, 8, 5);

  // The beam the chains hang from.
  x = P.beam;
  plank(g, x - 200, -232, 400, 15, 9);
  for (const s of [-190, 176]) post(g, x + s, -232, 14, 220, 8);
  for (let i = 0; i < 6; i++) fill(g, disc(x - 150 + i * 60, -214, 4.4), "#4b4a52", "#0b0b0d", 1.2);

  // The pigeonholes, and the table where the slips wait.
  x = P.sort;
  fill(g, rect(x + 6, F - 164, 190, 164), "#2b201a", "#0b0b0d", 2);
  const r = rng(17);
  for (let j = 0; j < 5; j++)
    for (let k = 0; k < 5; k++) {
      const [bx, by] = [x + 12 + k * 36, F - 158 + j * 31];
      fill(g, rect(bx, by, 32, 26), "#0c0a0a", "#0b0b0d", 1);
      const n = Math.floor(r() * 5);
      for (let i = 0; i < n; i++) fill(g, poly([bx + 3 + r() * 3, by + 24 - i * 3, bx + 27 + r() * 3, by + 24 - i * 3, bx + 27, by + 21 - i * 3, bx + 4, by + 21 - i * 3]), i % 2 ? "#cdbf9f" : "#a89871", "#2b2114", 0.6);
      stroke(g, [bx, by + 26, bx + 32, by + 26], "#9a7a62", 1.1);
    }
  plank(g, x, F - 172, 202, 9, 3);
  table(g, x - 176, F, 164, 56, 2);
  candleStick(g, x - 34, F - 56, 15, 5);
  flame(g, x - 34, F - 75, 5, 0.5);

  // The niches.
  x = P.save;
  slab(g, x, 400, 178, 9);
  for (let i = 0; i < 4; i++) niche(g, x - 147 + i * 98, F - 20, 80, 122);

  // The plinth of the great scale.
  x = P.scale;
  for (const [w, h] of [[250, 9], [204, 18], [160, 27]] as const) (fill(g, rect(x - w / 2, F - h, w, 10), "#57545b", "#0b0b0d", 1.3), stroke(g, [x - w / 2, F - h, x + w / 2, F - h], "#f0dcae", 1));
  for (const s of [-1, 1]) (candelabra(g, x + s * 184, F, 74, 3), flames(g, candelabraTips(x + s * 184, F, 74, 3), 2.8, 0.4));

  // The long shelf of the year.
  x = P.year;
  ledge(g, x, F - 40, 408);
  for (const s of [-180, -62, 56, 170]) fill(g, poly([x + s, F - 33, x + s + 14, F - 33, x + s + 10, F - 8, x + s + 4, F - 8]), "#26262b", "#8d8b90", 1);
  for (let i = 0; i < 12; i++) fill(g, poly([x - 192 + i * 33.5, F - 172, x - 170 + i * 33.5, F - 172, x - 170 + i * 33.5, F - 150, x - 181 + i * 33.5, F - 143, x - 192 + i * 33.5, F - 150]), i % 3 ? "#4a3626" : "#6b1c2a", "#0b0b0d", 1);
  chain(g, x - 200, F - 176, x + 204, F - 176, 6);

  // The slate on its easel, and a spyglass for what is far.
  x = P.slate;
  for (const s of [-1, 1]) (stroke(g, [x + s * 26, F - 176, x + s * 92, F], "#0b0b0d", 9), stroke(g, [x + s * 26, F - 176, x + s * 92, F], "#5f4638", 6.4), stroke(g, [x + s * 26 - 2, F - 176, x + s * 92 - 2, F], "#b98a66", 1));
  plank(g, x - 122, F - 40, 244, 7, 5);
  spyglass(g, x + 218, F);

  // The table among friends.
  x = P.share;
  fill(g, poly([x - 34, F, x - 20, F - 14, x + 20, F - 14, x + 34, F]), "#3a2b24", "#0b0b0d", 1.4);
  post(g, x - 10, F - 58, 20, 46, 6);
  fill(g, disc(x, F - 60, 196, 15), "#5f4638", "#0b0b0d", 1.8);
  hatch(g, disc(x, F - 60, 196, 15), [x - 196, F - 76, 392, 32], { a: 0.04, gap: 3.6, w: 0.8, c: "#3a2b24" });
  g.strokeStyle = "#b98a66";
  g.lineWidth = 1.3;
  g.beginPath();
  g.ellipse(x, F - 60, 194, 13.500, 0, Math.PI, 0);
  g.stroke();
  g.save();
  g.beginPath();
  g.ellipse(x, F - 53, 196, 15, 0, 0, Math.PI);
  g.lineWidth = 6;
  g.strokeStyle = "#2b1d17";
  g.stroke();
  g.restore();

  // The lockers, let into the last wall; it ends on a skull that keeps them.
  x = P.lock;
  slab(g, x, 412, 176, 6);
  for (let j = 0; j < 2; j++) for (let k = 0; k < 4; k++) fill(g, rect(x - 190 + k * 97, F - 160 + j * 74, 89, 62), "#0d0c0e", "#0b0b0d", 1.5);
  skull(g, x + 236, F, 1.7, -1);
  cobweb(g, x + 200, F - 164, -1, 34);
}
function niche(g: G, x: number, y: number, w: number, h: number) {
  const o = arch(x - w / 2 - 6, y, w + 12, h + 8, 0.55);
  fill(g, o, "#5b585f", "#0b0b0d", 1.4);
  const i = arch(x - w / 2, y, w, h, 0.55);
  fill(g, i, "#0d0b0b", "#0b0b0d", 1.4);
  within(g, i, () => {
    const l = g.createRadialGradient(x, y - h + 26, 2, x, y - h + 26, h * 0.9);
    l.addColorStop(0, "rgba(255,206,120,.62)");
    l.addColorStop(0.5, "rgba(238,160,80,.16)");
    l.addColorStop(1, "rgba(238,160,80,0)");
    g.fillStyle = l;
    g.fillRect(x - w, y - h, w * 2, h);
  });
  stroke(g, [x, y - h, x, y - h + 13], "#a58a5c", 1.6);
  flame(g, x, y - h + 24, 5, 0.4, x);
  ledge(g, x, y, w + 16);
}
function spyglass(g: G, x: number, y: number) {
  for (const s of [-30, 4, 34]) (stroke(g, [x, y - 78, x + s, y], "#0b0b0d", 6), stroke(g, [x, y - 78, x + s, y], "#6d5836", 3.8));
  g.save();
  g.translate(x, y - 82);
  g.rotate(-0.42);
  for (const [a, b, h] of [[-52, -14, 11], [-14, 28, 15], [28, 74, 20]] as const) {
    fill(g, rect(a, -h / 2, b - a, h), "#a58a5c", "#0b0b0d", 1.4);
    shade(g, a, -h / 2, b - a, h, "bottom", { gap: 1.8, w: 1.2, fade: 1.2, c: "#4b3a1a" });
    stroke(g, [a, -h / 2 + 1.5, b, -h / 2 + 1.5], "#f3dc9b", 1.2);
    fill(g, rect(b - 5, -h / 2 - 2, 6, h + 4), "#e2cd9f", "#0b0b0d", 1);
  }
  g.restore();
}
/** Nearer than all the rest, in the dark: the pillars one walks past. */
function near(g: G, a: number, b: number) {
  for (const s of Object.values(S)) {
    const x = s * 1.25 + 1172;
    if (x < a - 60 || x > b + 60) continue;
    fill(g, rect(x, -TALL, 44, TALL), "#0d0c0e", "#000", 1.5);
    stroke(g, [x + 1.5, -TALL, x + 1.5, 0], "#7b6440", 1.2);
    fill(g, poly([x - 12, 0, x - 12, -18, x, -30, x + 44, -30, x + 56, -18, x + 56, 0]), "#0d0c0e", "#000", 1.2);
    stroke(g, [x - 12, -18, x, -30, x + 44, -30], "#7b6440", 1.1);
  }
}

/* ── What moves ── */
const TURNS = 5;
/**
 * The round door. Around it a stud a day of the wait: gold once the day is behind. The wheel gives a notch
 * at each press.
 */
function RoundDoor({ left, turns, open, eye }: { left: number; turns: number; open: boolean; eye: boolean }) {
  const studs = 31;
  return (
    <svg viewBox="-128 -128 256 256" className={`vr-door size-full overflow-visible ${open ? "is-open" : ""}`} aria-hidden="true">
      <circle r="126" fill="#4b4a52" stroke="#0b0b0d" strokeWidth="2.500" />
      <circle r="126" fill="url(#v-shade)" opacity=".5" />
      <circle r="123.500" fill="none" stroke="#a5a4ab" strokeWidth="1.200" />
      {Array.from({ length: studs }, (_, i) => {
        const a = ((i + 0.5) / studs) * Math.PI * 2 - Math.PI / 2;
        const still = i >= studs - left;
        return <circle key={i} cx={(Math.cos(a) * 115).toFixed(1)} cy={(Math.sin(a) * 115).toFixed(1)} r="4.600" fill={still ? "#17151a" : GOLD.mid} stroke={still ? "#8f887b" : GOLD.line} strokeWidth="1.300" strokeDasharray={still ? "2 1.600" : undefined} />;
      })}
      <circle r="103" fill="#050405" stroke="#0b0b0d" strokeWidth="3" />
      {open && <Hoard eye={eye} />}
      <g className="vr-leaf">
        <circle r="101" fill="#3e3f48" stroke="#0b0b0d" strokeWidth="2.500" />
        <circle r="101" fill="url(#v-iron)" opacity=".55" />
        <path d="M-70-71A100 100 0 0 1 58-81" fill="none" stroke="#d5d4da" strokeWidth="2" />
        <circle r="84" fill="none" stroke="#0b0b0d" strokeWidth="5" />
        <circle r="84" fill="none" stroke="#a58a5c" strokeWidth="2.600" />
        {Array.from({ length: 12 }, (_, i) => (
          <g key={i} transform={`rotate(${i * 30})`}>
            <path d="M-6-98H6V-76H-6Z" fill="#6a6971" stroke="#0b0b0d" strokeWidth="1.300" />
            <path d="M-4.500-96.500V-78" stroke="#c3c2c8" strokeWidth="1" />
          </g>
        ))}
        <circle r="56" fill="#2b2c34" stroke="#0b0b0d" strokeWidth="2" />
        <circle r="56" fill="url(#v-shade)" opacity=".6" />
        <g className="vr-wheel" style={{ transform: `rotate(${turns * 72}deg)` }}>
          {[0, 72, 144, 216, 288].map((a) => (
            <g key={a} transform={`rotate(${a})`}>
              <path d="M0 0V-47" stroke="#0b0b0d" strokeWidth="11" strokeLinecap="round" />
              <path d="M0 0V-47" stroke="#a58a5c" strokeWidth="7.500" strokeLinecap="round" />
              <path d="M-2-6V-46" stroke="#f0dcae" strokeWidth="1.300" />
              <circle cy="-51" r="7.500" fill="#d9b765" stroke="#0b0b0d" strokeWidth="1.800" />
              <circle cx="-2" cy="-53" r="2" fill="#fff3cf" />
            </g>
          ))}
          <circle r="30" fill="none" stroke="#0b0b0d" strokeWidth="9" />
          <circle r="30" fill="none" stroke="#a58a5c" strokeWidth="5.500" />
          <circle r="13" fill="#e2cd9f" stroke="#0b0b0d" strokeWidth="2" />
          <circle cy="-2.500" r="3.200" fill="#17100d" />
          <path d="M0-2V7" stroke="#17100d" strokeWidth="3" />
        </g>
      </g>
    </svg>
  );
}
/** What the door keeps, and who keeps it. */
function Hoard({ eye }: { eye: boolean }) {
  return (
    <g>
      <clipPath id="vr-in">
        <circle r="102" />
      </clipPath>
      <g clipPath="url(#vr-in)">
        <rect x="-104" y="-104" width="208" height="208" fill="#1a0f0a" />
        <ellipse cy="60" rx="120" ry="90" fill="#8b6f3c" opacity=".3" />
        {/* its back, its wing folded, its neck laid on the gold */}
        <path d="M-104 34C-88-10-50-38-6-34 40-30 78-4 104 30V104H-104Z" fill="#5a1420" stroke="#17050a" strokeWidth="2.500" />
        <path d="M-88 14-80-6-70-4-62-22-50-17-40-32-28-26-14-40-4-32 12-40 20-28 36-32 42-19 58-19" fill="none" stroke="#c0404f" strokeWidth="2.400" />
        <path d="M-60 40C-46 4-10-12 26-8 10 6 4 20 6 38-14 26-38 28-60 40Z" fill="#3b0c15" stroke="#17050a" strokeWidth="2" />
        <path d="M26-8C2 2-22 14-38 32M26-8C8 6-4 20-10 32" stroke="#8c2233" strokeWidth="1.500" fill="none" />
        <path d="M-104 62C-70 34-30 52 0 44S70 30 104 54V104H-104Z" fill="url(#v-coin)" stroke="#3f2f14" strokeWidth="2" />
        {/* the head */}
        <path d="M-4 62C2 40 26 30 48 34L62 24 64 38C80 44 90 56 92 66 78 74 30 78 6 74-2 72-6 68-4 62Z" fill="#7a1c2c" stroke="#17050a" strokeWidth="2.200" />
        <path d="M4 64C30 68 62 68 90 65" fill="none" stroke="#17050a" strokeWidth="1.800" />
        <path d="M14 66l3 6 4-6M28 67l3 6 4-6M44 67l3 6 4-6" fill="#e6dabd" stroke="#17050a" strokeWidth=".9" />
        <ellipse cx="6" cy="58" rx="2.600" ry="1.800" fill="#17050a" />
        {eye ? (
          <g>
            <path d="M42 50C48 41 60 41 66 50 60 57 48 57 42 50Z" fill="#ffd257" stroke="#17050a" strokeWidth="1.800" />
            <path d="M54 43.500C57 48 57 52 54 56 51 52 51 48 54 43.500Z" fill="#17050a" />
          </g>
        ) : (
          <path d="M42 50C48 55 60 55 66 50" fill="none" stroke="#17050a" strokeWidth="2.600" strokeLinecap="round" />
        )}
        <path d="M-104 88C-60 70-20 84 20 80S80 78 104 84V104H-104Z" fill="url(#v-coin)" stroke="#3f2f14" strokeWidth="2" />
        {!eye && <path className="vr-breath" d="M-4 54c-8-4-4-12-12-14s-6-12-14-12" fill="none" stroke="#cfc3a8" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" />}
      </g>
    </g>
  );
}
/** The tide of the coming weeks, in chalk. */
function Slate({ days: all }: { days: BudgetOverview["forecast"] }) {
  const d = all.slice(0, 62);
  const [W, H] = [224, 120];
  const top = Math.max(1, ...d.map((x) => x.likely));
  const low = Math.min(0, ...d.map((x) => x.likely));
  const x = (i: number) => 12 + (i / Math.max(1, d.length - 1)) * (W - 24);
  const y = (v: number) => H - 14 - ((v - low) / (top - low)) * (H - 34);
  const worst = d.reduce((a, b, i) => (b.likely < d[a]!.likely ? i : a), 0);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="vr-slate size-full overflow-visible" aria-hidden="true">
      <path d={`M-6-6H${W + 6}V${H + 6}H-6Z`} fill="url(#v-grain)" stroke="#0b0b0d" strokeWidth="2" />
      <path d={`M0 0H${W}V${H}H0Z`} fill="#1c2322" stroke="#0b0b0d" strokeWidth="1.500" />
      <path d={`M8 ${y(0)}H${W - 8}`} stroke="#cfd6cf" strokeOpacity=".4" strokeDasharray="3 4" />
      {d.length > 1 && <path d={d.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.likely).toFixed(1)}`).join("")} fill="none" stroke="#f0eee2" strokeWidth="2.200" strokeLinejoin="round" />}
      {d.length > 1 && <circle cx={x(worst)} cy={y(d[worst]!.likely)} r="5" fill="none" stroke={d[worst]!.likely < 0 ? "#ef4640" : "#f3dc9b"} strokeWidth="2" />}
      <circle cx={x(0)} cy={y(d[0]?.likely ?? 0)} r="3.400" fill="rgb(var(--crimson-500))" />
    </svg>
  );
}
/** One sheet a notice, pinned; those that press have a red seal. */
const Notices = ({ n, bad }: { n: number; bad: number }) => (
  <svg viewBox="0 0 150 80" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
    {Array.from({ length: Math.min(6, n) }, (_, i) => (
      <g key={i} transform={`translate(${26 + (i % 3) * 49} ${10 + Math.floor(i / 3) * 36}) rotate(${[-4, 3, -2, 5, -3, 2][i]})`}>
        <path d="M-18 0H18V31L6 33-18 31Z" fill={i % 2 ? "#cdbf9f" : "#e6dabd"} stroke="#2b2114" strokeWidth="1.200" />
        <path d="M-12 10H11M-12 15H8M-12 20H11" stroke="#6b5c46" strokeWidth="1.400" />
        {i < bad ? <circle cx="10" cy="27" r="4.600" fill="rgb(var(--crimson-500))" stroke="#2a0710" strokeWidth="1.100" /> : null}
        <circle cy="3" r="2.200" fill="#d9b765" stroke="#2b2114" strokeWidth=".9" />
      </g>
    ))}
  </svg>
);
/** One length of chain. */
const Links = ({ h }: { h: number }) => <span className="vr-links" style={{ height: h }} aria-hidden="true" />;

/** Hears when a thing has been pressed `n` times without a long pause. */
function useKnocks(n: number, then: () => void) {
  const k = useRef({ n: 0, at: 0 });
  return () => {
    const now = Date.now();
    k.current = { n: now - k.current.at < 4000 ? k.current.n + 1 : 1, at: now };
    if (k.current.n >= n) ((k.current.n = 0), then());
    return k.current.n;
  };
}

export function VaultRoom() {
  const t = useT();
  const { phone, spot, scale } = useRoom()!;
  const { name } = useCategoryName();
  const month = thisMonth();
  const o = useOverview().data;
  const envelopes = useEnvelopes(month).data;
  const recurring = useRecurring().data;
  const learning = useLearning().data;
  const savings = useSavings().data;
  const shared = useShared().data;
  const accounts = useAccounts().data;
  const count = useOperations(new URLSearchParams({ month }).toString()).data;
  const here = (s: number) => Math.abs(spot.x - s) < 30;

  const [turns, setTurns] = useState(0);
  const [awake, setAwake] = useState(false);
  const paid = !!o && o.summary.daysLeft >= 27 && !!o.salary; // the pay has just come
  const [opened, setOpened] = useState(false);
  const open = opened || paid;
  const beat = useBeat(3400, open);
  useEffect(() => {
    if (!opened) return;
    const id = setTimeout(() => (setOpened(false), setAwake(false)), 14_000);
    return () => clearTimeout(id);
  }, [opened]);
  const [mouse, setMouse] = useState<"in" | "looks" | "runs">("in");
  const knock = useKnocks(3, () => {
    if (calmMotion()) return;
    sound.play("squeak");
    setMouse("runs");
    setTimeout(() => setMouse("in"), 2600);
  });
  const [brick, setBrick] = useState(false);

  const s = o?.summary;
  const list = useMemo(() => [...(envelopes?.items ?? [])].sort((a, b) => b.amount + b.carried + b.moved - (a.amount + a.carried + a.moved)).slice(0, 8), [envelopes]);
  const next = useMemo(() => (recurring ?? []).filter((r): r is BudgetRecurring & { nextDate: string } => r.status === "confirmed" && r.cents < 0 && !r.endedOn && !!r.nextDate && until(r.nextDate) >= 0).sort((a, b) => a.nextDate.localeCompare(b.nextDate)).slice(0, 6), [recurring]);
  const people = (shared?.people ?? []).filter((p) => p.balance).slice(0, 5);
  const boxes = (accounts ?? []).filter((a) => !a.archived).slice(0, 8);
  const days = (n: number) => t(n === 0 ? "vault.room.today" : n === 1 ? "vault.room.tomorrow" : "vault.room.days", { n });
  const objects: RoomObject[] = [];

  /* The round door and the table */
  objects.push({
    id: "door",
    x: P.door,
    y: DOOR_Y + 128,
    w: 256,
    h: 256,
    label: t("vault.room.door"),
    value: s ? t("vault.room.pay", { when: days(s.daysLeft) }) : "…",
    run: () => {
      if (open) return void (sound.play(awake ? "snuff" : "breath"), setAwake(!awake));
      sound.play("stone");
      const n = turns + 1;
      setTurns(n);
      if (n % TURNS === 0) setTimeout(() => (sound.play("rank"), setOpened(true)), calmMotion() ? 0 : 420);
    },
    main: here(S.over),
    className: "room-flat vr-press",
    children: <RoundDoor left={Math.min(31, s?.daysLeft ?? 31)} turns={turns} open={open} eye={awake || (open && beat % 7 === 5)} />,
  });
  if (s) {
    const say = s.attention;
    objects.push({
      id: "notices",
      x: BOARD,
      y: F - 46,
      w: 150,
      h: 80,
      label: say.length ? t(say.length === 1 ? "vault.room.notice1" : "vault.room.notices", { n: say.length }) : t("vault.room.noNotice"),
      value: say[0]?.title,
      to: say[0]?.href ?? "/budget",
      className: "room-flat vr-lift",
      children: <Notices n={say.length} bad={say.filter((a) => a.level !== "info").length} />,
    });
    const n = Math.min(8, Math.max(1, s.daysLeft));
    const full = s.remaining <= 0 ? 0 : Math.min(1, 0.25 + s.perDay / 6000);
    objects.push({
      id: "table",
      x: P.table + 14,
      y: F - 62,
      w: 150,
      h: 86,
      label: t("vault.room.left", { amount: euro(s.remaining, { round: true }) }),
      value: t("vault.room.perDay", { amount: euro(s.perDay, { round: true }), n: s.daysLeft }),
      to: "/budget",
      main: here(S.over),
      className: "vr-lift",
      children: (
        <span className="flex h-full items-end justify-center">
          {full > 0 ? (
            Array.from({ length: n }, (_, i) => <Pile key={i} level={1} h={Math.round((24 + 52 * full) * (1 - ((i * 7) % 3) * 0.09))} seed={i} ghost={false} className="-mx-px w-[12%]" />)
          ) : (
            <Purse className="h-3/5 w-auto grayscale" />
          )}
        </span>
      ),
    });
  }

  /* The register */
  objects.push({
    id: "register",
    x: P.desk,
    y: F - 84,
    w: 150,
    h: 62,
    label: t("nav.operations"),
    value: count ? t(count.total === 1 ? "vault.room.ops1" : "vault.room.ops", { n: count.total }) : "…",
    to: "/budget/operations",
    main: here(S.ops),
    className: "vr-lift",
    children: <Book lines={Math.min(16, Math.ceil((count?.total ?? 0) / 4))} />,
  });

  /* The chests: two shelves of four */
  list.forEach((e, i) => {
    const level = levelOf(e);
    objects.push({
      id: `chest-${e.categoryId}`,
      x: P.shelf - 126 + (i % 4) * 84,
      y: F - 7 - (i < 4 ? 0 : 78),
      w: 76,
      h: 58,
      label: name(e.categoryId),
      value: e.left < 0 ? t("vault.room.over", { amount: euro(-e.left) }) : t("vault.room.leftIn", { amount: euro(e.left) }),
      to: "/budget/envelopes",
      main: here(S.env) && i > 0 && i < 4,
      className: "v-host",
      children: <Chest level={level} over={e.left < 0} seed={i} />,
    });
  });
  objects.push({
    id: "hole",
    x: P.shelf + 194,
    y: F,
    w: 30,
    h: 24,
    label: t("vault.room.hole"),
    run: () => {
      if (mouse === "runs") return;
      const n = knock();
      if (n) (sound.play("squeak"), setMouse("looks"), setTimeout(() => setMouse((m) => (m === "looks" ? "in" : m)), 1600));
    },
    children: <Hole state={mouse} />,
  });

  /* The chains: the lower, the sooner */
  next.forEach((r, i) => {
    const n = until(r.nextDate);
    const size = 47;
    const foot = -26 - Math.min(1, n / 31) * 92;
    objects.push({
      id: `chain-${r.id}`,
      x: P.beam - 150 + i * 60,
      y: foot,
      w: size,
      h: 214 + foot,
      label: r.label,
      value: `${euro(-r.cents)}, ${days(n)}`,
      to: "/budget/recurring",
      main: here(S.rec) && i < 3,
      className: "vr-chain room-flat",
      children: (
        <span className="vr-swing">
          <Links h={Math.max(8, 214 + foot - size * 1.02) * scale} />
          <Weight r={r} size={size * scale} />
        </span>
      ),
    });
  });

  /* The slips */
  if (learning) {
    const n = learning.uncategorised + learning.toConfirm;
    objects.push({
      id: "slips",
      x: P.sort - 104,
      y: F - 56,
      w: 96,
      h: 84,
      label: t("nav.sort"),
      value: n ? t(n === 1 ? "vault.room.sort1" : "vault.room.sort", { n }) : t("vault.room.sorted"),
      to: "/budget/sort",
      main: here(S.sort),
      className: "vr-lift",
      children: n ? <Spike n={n} /> : <Slips n={1} className="absolute bottom-0 w-full opacity-40 grayscale" />,
    });
  }

  /* The niches */
  savings?.accounts.slice(0, 4).forEach((a, i) => {
    const b = bars(a.balance, a.ceiling);
    const n = Math.max(a.balance > 0 ? 1 : 0, Math.min(12, Math.round((b.full / Math.max(1, b.total)) * 12)));
    objects.push({
      id: `niche-${a.accountId}`,
      x: P.save - 147 + i * 98,
      y: F - 20,
      w: 78,
      h: 112,
      label: a.name,
      value: euro(a.balance),
      to: "/budget/savings",
      main: here(S.save) && i < 3,
      className: "vr-niche room-flat",
      children: (
        <svg viewBox="-88 -122 176 124" preserveAspectRatio="xMidYMax meet" className="absolute inset-x-0 bottom-0 w-full overflow-visible" aria-hidden="true">
          {Array.from({ length: 12 }, (_, k) => (
            <g key={k} transform={`translate(${((k % 3) - 1) * 55 + (Math.floor(k / 3) % 2 ? 4 : -4)} ${-Math.floor(k / 3) * 18})`}>
              <Bar ghost={k >= n} />
            </g>
          ))}
        </svg>
      ),
    });
  });

  /* The great scale: this month */
  const now = o?.months.at(-1) ?? { income: 0, spent: 0 };
  {
    const most = Math.max(1, now.income, now.spent);
    objects.push({
      id: "scale",
      x: P.scale,
      y: F - 25,
      w: 268,
      h: 160,
      label: t("vault.room.scale"),
      value: t("vault.room.inOut", { a: euro(now.income, { round: true }), b: euro(now.spent, { round: true }) }),
      to: "/budget/reports",
      main: here(S.rep),
      className: "vr-scale room-flat",
      children: <Scale lean={(now.spent - now.income) / most} left={now.income / most} right={now.spent / most} className="size-full" />,
    });
  }

  /* The twelve piles */
  if (o) {
    const months = o.months.slice(-12);
    const most = Math.max(1, ...months.map((m) => m.spent));
    months.forEach((m, i) =>
      objects.push({
        id: `month-${m.month}`,
        x: P.year - 181 + (i + 12 - months.length) * 33.5,
        y: F - 40,
        w: 29,
        h: 98,
        label: fmtMonth(m.month).replace(/^./, (c) => c.toUpperCase()),
        value: t("vault.room.spent", { amount: euro(m.spent, { round: true }) }),
        to: `/budget/operations?month=${m.month}`,
        main: here(S.year) && (m.spent === most || i === months.length - 1),
        className: "vr-lift",
        children: <Pile level={1} h={Math.max(6, (m.spent / most) * 82)} seed={i} ghost={false} className="absolute inset-x-0 bottom-0 w-full" />,
      }),
    );
  }
  const low = o?.forecast.reduce((a, b) => (b.likely < a.likely ? b : a), o.forecast[0]!);
  objects.push({
    id: "slate",
    x: P.slate,
    y: F - 47,
    w: 224,
    h: 120,
    label: t("budget.whatIf"),
    value: low && t("vault.room.low", { amount: euro(low.likely, { round: true }), date: fmtDay(low.date) }),
    to: "/budget/forecast",
    main: here(S.what),
    className: "room-flat vr-lift",
    children: <Slate days={o?.forecast ?? []} />,
  });

  /* Friends */
  people.forEach((p, i) =>
    objects.push({
      id: `seat-${p.id}`,
      x: P.share + (i - (people.length - 1) / 2) * 78,
      y: F - 60,
      w: 58,
      h: 98,
      label: p.name,
      value: t(p.balance > 0 ? "vault.room.owes" : "vault.room.owe", { amount: euro(Math.abs(p.balance)) }),
      to: "/budget/shared",
      main: here(S.share) && i < 3,
      className: "vr-lift",
      children: <Place p={p} most={Math.max(1, ...people.map((x) => Math.abs(x.balance)))} />,
    }),
  );
  if (!people.length) objects.push({ id: "even", x: P.share, y: F - 62, w: 70, h: 60, label: t("nav.shared"), value: t("budget.sharedEven"), to: "/budget/shared", main: here(S.share), className: "vr-lift", children: <Coin size={30 * scale} className="absolute bottom-0 left-1/2 -translate-x-1/2" /> });

  /* The lockers */
  boxes.forEach((a, i) =>
    objects.push({
      id: `box-${a.id}`,
      x: P.lock - 145.500 + (i % 4) * 97,
      y: F - 98 + Math.floor(i / 4) * 74,
      w: 89,
      h: 59,
      label: a.name,
      value: euro(a.balance),
      to: "/budget/accounts",
      main: here(S.acc) && i > 0 && i < 4,
      className: "v-door room-flat",
      children: (
        <span className="absolute inset-0">
          <Safe kind={a.kind === "credit" ? "credit" : "current"} />
        </span>
      ),
    }),
  );
  objects.push({
    id: "stone",
    x: P.lock + 226,
    y: F - 84,
    w: 38,
    h: 22,
    label: t("vault.room.stone"),
    run: () => (sound.play(brick ? "stone" : "drop"), setBrick(!brick)),
    className: "room-flat vr-brick",
    children: <Brick out={brick} />,
  });

  /* A phone shows three things at most: rows become one. */
  const shown = !phone
    ? objects
    : [
        ["chest-", "/budget/envelopes", t("nav.envelopes"), envelopes && t("vault.room.leftIn", { amount: euro(envelopes.items.reduce((n, e) => n + Math.max(0, e.left), 0)) }), S.env],
        ["chain-", "/budget/recurring", t("nav.recurring"), next[0] && `${next[0].label}, ${days(until(next[0].nextDate))}`, S.rec],
        ["niche-", "/budget/savings", t("nav.savings"), savings && euro(savings.total), S.save],
        ["month-", "/budget/year", t("nav.year"), o && t("vault.room.spent", { amount: euro(o.months.reduce((n, m) => n + m.spent, 0), { round: true }) }), S.year],
        ["seat-", "/budget/shared", t("nav.shared"), people[0] && `${people[0].name}, ${t(people[0].balance > 0 ? "vault.room.owes" : "vault.room.owe", { amount: euro(Math.abs(people[0].balance)) })}`, S.share],
        ["box-", "/budget/accounts", t("nav.accounts"), accounts && euro(boxes.reduce((n, a) => n + a.balance, 0)), S.acc],
      ].reduce<RoomObject[]>((all, [id, to, label, value, s]) => row(all, id as string, scale, { to: to as string, label: label as string, value: (value as string) || undefined, main: here(s as number) }), objects);

  const hour = hourName();
  return (
    <>
      <VaultInk />
      <Room
        id="money"
        world={WORLD}
        objects={shown}
        fold={s && <span>{t("vault.room.fold", { amount: euro(s.remaining, { round: true }), when: days(s.daysLeft) })}</span>}
        layers={[
          { depth: 0, key: hour, draw: (g, a, b) => sky(g, a, b, hour, [700, -230, 60]) },
          { depth: 0.18, draw: hoard },
          { depth: 0.42, draw: wall },
          { depth: 1, draw: (g, a, b) => (floor(g, a, b), furniture(g), loose(g)) },
          ...(phone ? [] : [{ depth: 1.25, draw: near }]),
        ]}
      >
        <span className="vr-glow" aria-hidden="true" data-open={open && here(S.over) ? "" : undefined} />
      </Room>
    </>
  );
}

/** The things whose name begins with `id`, held in one that can be pressed. */
function row(all: RoomObject[], id: string, scale: number, o: Pick<RoomObject, "to" | "label" | "value" | "main">): RoomObject[] {
  const mine = all.filter((x) => x.id.startsWith(id));
  if (mine.length < 2) return all;
  const x0 = Math.min(...mine.map((x) => x.x - x.w / 2));
  const x1 = Math.max(...mine.map((x) => x.x + x.w / 2));
  const y0 = Math.min(...mine.map((x) => x.y - x.h));
  const y1 = Math.max(...mine.map((x) => x.y));
  return [
    ...all.filter((x) => !x.id.startsWith(id)),
    {
      ...o,
      id,
      x: (x0 + x1) / 2,
      y: y1,
      w: x1 - x0,
      h: y1 - y0,
      // These two hang where the title of the page is written: they step back for it.
      className: `room-flat ${id === "chain-" || id === "month-" ? "vr-behind" : ""}`,
      children: mine.map((x) => (
        <span key={x.id} className={`vr-one absolute ${x.className ?? ""}`} style={{ left: (x.x - x.w / 2 - x0) * scale, top: (x.y - x.h - y0) * scale, width: x.w * scale, height: x.h * scale }}>
          {x.children}
        </span>
      )),
    },
  ];
}
/** The pillar at the end, one stone of which is not sealed. */
function loose(g: G) {
  const x = P.lock + 226;
  masonry(g, x - 14, F - 190, 60, 190, { seed: 41, row: 24, fill: "#3a373d", line: "#131215", lit: "#6d696f" });
  stroke(g, [x - 14, F - 190, x - 14, F], "#0b0b0d", 2);
  stroke(g, [x - 14, F - 190, x + 46, F - 190], "#f0dcae", 1.1);
}
const Brick = ({ out }: { out: boolean }) => (
  <svg viewBox="0 0 38 22" className={`size-full overflow-visible ${out ? "is-out" : ""}`} aria-hidden="true">
    <path d="M0 0H38V22H0Z" fill="#060505" stroke="#0b0b0d" strokeWidth="1.500" />
    <g>
      <path d="M8 21V9c0-2 2-2 2-4h8c0 2 2 2 2 4v12Z" fill="#9fb7ad" fillOpacity=".3" stroke="#cfe0d8" strokeWidth="1" />
      <path d="M9 21v-6h10v6Z" fill="url(#v-coin)" />
      <path d="M22 12h13v8H22Z" fill="#e6dabd" stroke="#4c3a18" strokeWidth=".8" />
      <text x="28.500" y="18" textAnchor="middle" fontSize="5" fontWeight="700" fill="#4c1a20">
        3,14
      </text>
    </g>
    <g className="vr-brick-stone">
      <path d="M0 0H38V22H0Z" fill="#514d54" stroke="#0b0b0d" strokeWidth="1.800" />
      <path d="M1.500 1.500H36" stroke="#a5a4ab" strokeWidth="1.100" />
      <path d="M22 2 36 18M27 2 36 12M17 2 34 21" stroke="#1d1b1f" strokeWidth=".9" />
    </g>
  </svg>
);
const Hole = ({ state }: { state: "in" | "looks" | "runs" }) => (
  <svg viewBox="0 0 30 24" className="size-full overflow-visible" aria-hidden="true">
    <path d="M3 24V13C3 4 27 4 27 13V24Z" fill="#050404" stroke="#5b585f" strokeWidth="1.800" />
    {state === "looks" && (
      <g fill="#f3dc9b">
        <circle cx="12" cy="17" r="1.500" />
        <circle cx="18" cy="17" r="1.500" />
      </g>
    )}
    {state === "runs" && (
      <g className="vr-mouse">
        <path d="M2 23C2 16 10 14 16 16L22 14C27 16 30 20 31 22L26 24H3Z" fill="#6f6a66" stroke="#0b0b0d" strokeWidth="1.300" />
        <circle cx="21" cy="14" r="3" fill="#8d8781" stroke="#0b0b0d" strokeWidth="1" />
        <circle cx="26" cy="19" r="1" fill="#0b0b0d" />
        <path d="M2 21C-6 20-8 14-14 17" fill="none" stroke="#a58a84" strokeWidth="1.500" strokeLinecap="round" />
        <ellipse cx="34" cy="19" rx="4.500" ry="5" fill={GOLD.mid} stroke={GOLD.line} strokeWidth="1.200" />
      </g>
    )}
  </svg>
);
/** The register, open on this month. */
const Book = ({ lines }: { lines: number }) => (
  <svg viewBox="0 0 150 62" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
    {[-1, 1].map((s) => (
      <g key={s} transform={`translate(75 0) scale(${s} 1)`}>
        <path d="M0 56C18 47 48 50 70 55L62 12C44 7 16 4 0 14Z" fill="#e6dabd" stroke="#2b2114" strokeWidth="1.700" />
        {Array.from({ length: 8 }, (_, i) => (s < 0 ? i : i + 8)).map((k) => k < lines && <path key={k} d={`M8 ${20 + (k % 8) * 4.200}Q30 ${14 + (k % 8) * 4.200} ${46 + (k % 3) * 5} ${17 + (k % 8) * 4.200}`} fill="none" stroke={k === lines - 1 ? "rgb(var(--crimson-500))" : "#5d4c33"} strokeWidth="1.500" />)}
      </g>
    ))}
    <path d="M75 14V57" stroke="#2b2114" strokeWidth="1.500" />
  </svg>
);
/** Slips run through on an iron spike: one for each that waits, thirty at most. */
const Spike = ({ n }: { n: number }) => {
  const k = Math.min(20, Math.max(1, n));
  return (
    <svg viewBox="0 0 96 84" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
      <path d="M46 0 48 80 50 0Z" fill="#a5a4ab" stroke="#111" strokeWidth="1.400" />
      <path d="M26 84C28 78 68 78 70 84Z" fill="#4b4a52" stroke="#111" strokeWidth="1.300" />
      {Array.from({ length: k }, (_, i) => {
        const w = 66 + ((i * 7) % 5) * 4;
        const x = 48 - w / 2 + (((i * 11) % 9) - 4);
        return <path key={i} d={`M${x} ${77 - i * 3.300}l${w} ${((i * 5) % 5) - 2}v3.600H${x}Z`} fill={i % 3 ? "#e6dabd" : "#cdbf9f"} stroke="#4c3a18" strokeWidth=".9" />;
      })}
    </svg>
  );
};
/** Somebody's place: a card with two letters, and the coins between them and me. */
const Place = ({ p, most }: { p: BudgetPerson; most: number }) => {
  const n = Math.max(1, Math.round(7 * Math.sqrt(Math.abs(p.balance) / most)));
  return (
    <svg viewBox="0 0 58 98" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
      <g transform="translate(29 92)">
        {Array.from({ length: n }, (_, i) => (
          <g key={i} transform={`translate(${Math.sin(i * 2.3)} ${-i * 6})`}>
            <path d="M-11-6V0A11 3.400 0 0 0 11 0V-6Z" fill={p.balance > 0 ? GOLD.deep : "#17151a"} stroke={p.balance > 0 ? GOLD.line : "#8f887b"} strokeWidth="1.100" />
            <ellipse cy="-6" rx="11" ry="3.400" fill={p.balance > 0 ? (i === n - 1 ? GOLD.lit : GOLD.mid) : "#232126"} stroke={p.balance > 0 ? GOLD.line : "#8f887b"} strokeWidth="1.100" strokeDasharray={p.balance > 0 ? undefined : "2.500 2"} />
          </g>
        ))}
        <g transform={`translate(0 ${-n * 6 - 12})`}>
          <path d="M-15-26H15V0H-15Z" fill="#e6dabd" stroke="#2b2114" strokeWidth="1.500" transform="rotate(-3)" />
          <text y="-8" textAnchor="middle" fontSize="14" fontWeight="800" fill="#231c13" transform="rotate(-3)">
            {initials(p.name)}
          </text>
        </g>
      </g>
    </svg>
  );
};
