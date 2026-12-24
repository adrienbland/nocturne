import type { ForgeCi, ForgeJournal, ForgeProjectDetail, ForgeProjects } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo, fmtShortDate, todayLocal } from "../../lib/date";
import { hourName } from "../../lib/sky";
import { sfx } from "../../lib/sound";
import { ciTone, fk } from "../forge/common";
import { hubLink } from "../forge/github/shared";
import { heatSince, strokes } from "../forge/smith/blade";
import { Fire, heatOf } from "../forge/smith/fire";
import { Logo } from "../Logo";
import { arch, disc, fill, hatch, hole, masonry, poly, rect, rng, shade, stroke, T, within, type G } from "../realm/sanctuary/pen";
import { barrel, beams, candleStick, chain, crate, ladder, plank, post, table } from "../realm/sanctuary/parts";
import { sword } from "../realm/sanctuary/rooms/forge";
import { flame } from "../realm/sanctuary/light";
import { sheet } from "../realm/sanctuary/rooms/kit";
import { sky } from "./country";
import { at, Room, TALL, useRoom, type RoomObject } from "./Room";
import "./smithy.css";

/**
 * Forge: the smithy. At the first spot the hearth, as high as the commits of the week, the anvil with
 * the project at work and a mark for each branch under way, the blades of the other projects on the
 * wall. Then an iron tree whose leaves are the repositories, the bells of the CI over the street door,
 * the workbench, and the desk where the day is written down.
 */
/** Beyond the last spot: on a phone the eye goes further right. */
const WORLD = 4000;
const D = 0.62;
const S = { projects: 0, git: 860, github: 1700, code: 2560, journal: 3400 };
const F = -14;
const INK = "#0b0b0d";
const LIT = "#f2ede3";

const HEARTH = at(S.projects, 800, D);
const ANVIL = at(S.projects, 650, 1);
const TREE = at(S.git, 800, D);
const CART = at(S.git, 1010, 1);
const DOOR = at(S.github, 840, D);
const BENCH = at(S.code, 650, 1);
const STONE = at(S.code, 1075, 1);
const DESK = at(S.journal, 690, 1);
const NAILS = at(S.journal, 940, D);
const swordX = (i: number) => at(S.projects, 944 + i * 45, D);
const bellX = (i: number) => DOOR - 214 + i * 62;

/** Soot-black bricks, iron ties, a small high window every bay. */
function wall(g: G, a: number, b: number) {
  masonry(g, a, -TALL, b - a, TALL, { seed: 31, row: 17, fill: "#292326", line: "#0d0a0b", lit: "#57494a" });
  const bay = 420;
  for (let x = Math.floor(a / bay) * bay + 90; x < b; x += bay) {
    const o = arch(x, -236, 58, 74, 0.7);
    fill(g, arch(x - 9, -232, 76, 88, 0.7), "#3b3436", INK, 1.6);
    hole(g, o);
    for (const k of [15, 29, 43]) stroke(g, [x + k, -236, x + k, -312], INK, 4);
    stroke(g, [x, -266, x + 58, -266], INK, 4);
    g.strokeStyle = "#cfc6b8";
    g.lineWidth = 1.1;
    g.stroke(arch(x - 4, -234, 66, 80, 0.7));
    plank(g, x - 14, -236, 86, 7, 3);
  }
  // Soot, and the dark of the corners.
  const v = g.createLinearGradient(0, -TALL, 0, 0);
  v.addColorStop(0, "rgba(9,7,8,.72)");
  v.addColorStop(0.4, "rgba(9,7,8,.18)");
  v.addColorStop(1, "rgba(9,7,8,.62)");
  g.fillStyle = v;
  g.fillRect(a, -TALL, b - a, TALL);
}
const glow = (g: G, x: number, y: number, r: number, a: number, c = "240,112,44") => {
  const l = g.createRadialGradient(x, y, 6, x, y, r);
  l.addColorStop(0, `rgba(${c},${a})`);
  l.addColorStop(0.45, `rgba(${c},${a * 0.32})`);
  l.addColorStop(1, `rgba(${c},0)`);
  g.fillStyle = l;
  g.fillRect(x - r, y - r, r * 2, r * 2);
};

/** The great hood over the bed of coals. */
function hearth(g: G, heat: number) {
  const x = HEARTH;
  const w = 206;
  const hood = poly([x - w / 2 - 26, -178, x + w / 2 + 26, -178, x + 62, -292, x + 62, -TALL, x - 62, -TALL, x - 62, -292]);
  fill(g, rect(x - w / 2, -180, w, 180), "#130e0f", INK, 2);
  within(g, rect(x - w / 2, -180, w, 180), () => {
    masonry(g, x - w / 2, -180, w, 180, { row: 14, seed: 4, fill: "#231919", line: "#080506", lit: "#4a2f28" });
    glow(g, x, -60, 170, 0.12 + heat * 0.5);
    shade(g, x - w / 2, -180, w, 120, "top", { gap: 2.4, w: 2, c: "#050304" });
  });
  for (const s of [x - w / 2 - 34, x + w / 2]) {
    masonry(g, s, -186, 34, 186, { row: 24, seed: 8, fill: "#4b464b" });
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.strokeRect(s, -186, 34, 186);
    stroke(g, s < x ? [s + 33, -184, s + 33, 0] : [s + 1.5, -184, s + 1.5, 0], heat ? "#f0a060" : T.stoneLit, 1.6);
  }
  within(g, hood, () => {
    masonry(g, x - 140, -TALL, 280, 190, { row: 19, seed: 12, fill: "#474147" });
    const v = g.createLinearGradient(0, -240, 0, -178);
    v.addColorStop(0, "rgba(240,112,44,0)");
    v.addColorStop(1, `rgba(240,112,44,${0.1 + heat * 0.25})`);
    g.fillStyle = v;
    g.fillRect(x - 140, -240, 280, 62);
  });
  hatch(g, poly([x + 8, -178, x + w / 2 + 26, -178, x + 62, -292, x + 62, -TALL, x + 8, -TALL]), [x, -TALL, 140, 190], { a: 1.25, gap: 4.4, w: 1.2, c: "#131012" });
  g.strokeStyle = INK;
  g.lineWidth = 2.2;
  g.stroke(hood);
  stroke(g, [x - w / 2 - 25, -179, x - 61, -291, x - 61, -TALL], "#a9a3a2", 1.4);
  // The lintel and its rivets.
  fill(g, rect(x - w / 2 - 42, -196, w + 84, 20), "#2b2c33", INK, 2);
  stroke(g, [x - w / 2 - 41, -194.500, x + w / 2 + 41, -194.500], "#c6c9d4", 1.4);
  for (let i = 0; i <= 10; i++) fill(g, disc(x - w / 2 - 32 + (i * (w + 64)) / 10, -186, 2.8), "#8d8b90", INK, 0.9);
  // The raised bed.
  masonry(g, x - w / 2, -50, w, 50, { row: 16, seed: 15, fill: "#4a4247" });
  fill(g, rect(x - w / 2 - 6, -57, w + 12, 11), "#5b565c", INK, 1.8);
  stroke(g, [x - w / 2 - 5, -56, x + w / 2 + 5, -56], heat ? "#ffc78e" : T.stoneLit, 1.6);
  const nook = arch(x - 24, -5, 48, 36, 0.5);
  fill(g, nook, "#0c0909", INK, 1.6);
  for (let i = 0; i < 4; i++) stroke(g, [x - 18, -8 - i * 7, x + 18, -9 - i * 7], i % 2 ? T.woodLit : T.wood, 5);
}

interface Hung {
  name: string;
  title: string;
  hot: number;
  dirty: boolean;
}
function rack(g: G, list: Hung[]) {
  const [a, b] = [swordX(0) - 30, swordX(Math.max(3, list.length - 1)) + 30];
  plank(g, a, -216, b - a, 13, 4);
  plank(g, a, -150, b - a, 9, 6);
  list.forEach((p, i) => {
    const x = swordX(i);
    stroke(g, [x - 8, -204, x - 8, -196, x - 5, -193], "#c6c9d4", 2);
    stroke(g, [x + 8, -204, x + 8, -196, x + 5, -193], "#c6c9d4", 2);
    g.save();
    g.translate(x, -190);
    g.scale(1.62, 1.62);
    sword(g, 0, 0, 74, 0, { hot: p.hot, blade: p.hot ? "#8a7f80" : "#6e707b" });
    g.restore();
  });
}
/** The big anvil on its stump; the marks on its side are the branches under way. */
function anvil(g: G, x: number, marks: number, heat: number) {
  fill(g, poly([x - 40, F + 10, x - 35, F - 34, x + 38, F - 34, x + 44, F + 10]), T.wood, INK, 2);
  for (let k = -30; k < 40; k += 11) stroke(g, [x + k, F + 8, x + k * 0.96, F - 32], "#1b1411", 1.4);
  for (const y of [F - 24, F - 2]) (stroke(g, [x - 39, y, x + 42, y], "#26262b", 6), stroke(g, [x - 39, y - 2, x + 42, y - 2], "#8d8b90", 1));
  const p = new Path2D(`M${x - 30} ${F - 34} L${x - 22} ${F - 46} C${x - 13} ${F - 52} ${x - 13} ${F - 60} ${x - 21} ${F - 66} L${x - 44} ${F - 70} L${x - 44} ${F - 84} L${x + 34} ${F - 84} C${x + 54} ${F - 83} ${x + 72} ${F - 78} ${x + 84} ${F - 71} C${x + 64} ${F - 65} ${x + 42} ${F - 63} ${x + 24} ${F - 61} C${x + 14} ${F - 55} ${x + 14} ${F - 50} ${x + 23} ${F - 46} L${x + 34} ${F - 34} Z`);
  fill(g, p, "#3f414b", INK, 2.2);
  hatch(g, p, [x - 44, F - 66, 130, 34], { a: 1.3, gap: 3.4, w: 1.1, c: "#15151a" });
  stroke(g, [x - 43, F - 83, x + 34, F - 83, x + 62, F - 79.500], heat ? "#ffdcb0" : "#c6c9d4", 2);
  for (let i = 0; i < Math.min(12, marks); i++) {
    const [mx, my] = [x - 36 + (i % 6) * 10, F - 78 + Math.floor(i / 6) * 7];
    stroke(g, [mx, my, mx + 4.500, my + 4.500], "#ffb86c", 1.8);
  }
}
function bellows(g: G, x: number) {
  const y = F - 64;
  fill(g, poly([x - 62, y + 4, x - 24, y - 6, x - 24, y + 14, x - 62, y + 11]), "#26262b", "#8d8b90", 1.4);
  for (const s of [x - 10, x + 58]) post(g, s, y + 22, 9, -y - 12 - 22 + 8, 4);
  plank(g, x - 26, y + 13, 104, 9, 4);
}
/** An iron tree against the wall: a leaf a repository. */
const LEAVES = [
  [-122, -98], [-66, -138], [6, -158], [76, -138], [128, -98], [-156, -56], [158, -56], [-24, -104], [44, -96],
] as const;
function tree(g: G, n: number) {
  const x = TREE;
  const bar = (pts: number[], w: number) => {
    const p = new Path2D(`M${pts[0]} ${pts[1]} C${pts.slice(2).join(" ")}`);
    for (const [c, k] of [[INK, w + 3], ["#3a3b43", w], ["#a9abb6", Math.max(0.9, w * 0.2)]] as const) {
      g.strokeStyle = c;
      g.lineWidth = k;
      g.lineCap = "round";
      g.save();
      if (c === "#a9abb6") g.translate(-w * 0.26, 0);
      g.stroke(p);
      g.restore();
    }
  };
  LEAVES.slice(0, Math.max(5, Math.min(LEAVES.length, n))).forEach(([lx, ly], i) => bar([x + (i % 2 ? 4 : -4), -30 - i * 6, x + lx * 0.12, -62 - i * 5, x + lx * 0.72, ly + 46, x + lx, ly], 5 - i * 0.2));
  bar([x, F + 4, x - 8, -44, x + 9, -74, x, -112], 13);
  // Curls at the foot, as a smith does.
  for (const s of [-1, 1]) bar([x, F - 6, x + s * 30, F - 32, x + s * 52, F - 4, x + s * 34, F - 3], 5);
}
function cart(g: G, ahead: number) {
  const x = CART;
  const wheel = (cx: number) => {
    g.strokeStyle = INK;
    g.lineWidth = 11;
    g.stroke(disc(cx, F - 14, 22));
    g.strokeStyle = "#5b4335";
    g.lineWidth = 7;
    g.stroke(disc(cx, F - 14, 22));
    for (let i = 0; i < 4; i++) stroke(g, [cx - Math.cos(i * 0.785) * 20, F - 14 - Math.sin(i * 0.785) * 20, cx + Math.cos(i * 0.785) * 20, F - 14 + Math.sin(i * 0.785) * 20], "#8a7768", 3);
    fill(g, disc(cx, F - 14, 5), "#a58a5c", INK, 1.4);
  };
  for (let i = 0; i < Math.min(9, ahead); i++) crate(g, x - 58 + (i % 4) * 29 + (i > 3 ? 14 : 0) - (i > 6 ? 72 : 0), F - 54 - Math.floor(i / 4) * 25 + (i > 6 ? 0 : 0), 28, 24, i);
  plank(g, x - 72, F - 54, 144, 12, 5);
  stroke(g, [x + 70, F - 48, x + 128, F - 70], INK, 9);
  stroke(g, [x + 70, F - 48, x + 128, F - 70], T.wood, 6);
  wheel(x - 40);
  wheel(x + 40);
}
/** The door on the street, at night; the beam where the bells hang. */
function street(g: G) {
  const x = DOOR;
  fill(g, arch(x - 92, F + 6, 184, 142, 0.62), "#4c464a", INK, 2.2);
  within(g, arch(x - 92, F + 6, 184, 142, 0.62), () => shade(g, x - 92, -180, 40, 180, "left", { gap: 2.4, w: 1.6, fade: 1.1 }));
  hole(g, arch(x - 68, F + 6, 136, 118, 0.62));
  // Roofs across the street.
  for (const [k, w, h] of [[-66, 52, 34], [-10, 44, 52], [36, 40, 28]] as const) {
    fill(g, poly([x + k, F + 6, x + k, F - h, x + k + w / 2, F - h - 24, x + k + w, F - h, x + k + w, F + 6]), "#141318", "#4a4650", 1);
    fill(g, rect(x + k + w / 2 - 4, F - h + 12, 8, 12), "#ffb86c");
  }
  g.strokeStyle = LIT;
  g.lineWidth = 1.4;
  g.stroke(arch(x - 92, F + 6, 184, 142, 0.62));
  plank(g, x - 250, -180, 500, 14, 5);
  for (const s of [-236, 232]) (stroke(g, [x + s, -166, x + s + (s < 0 ? 26 : -26), -166, x + s, -134], INK, 7), stroke(g, [x + s, -166, x + s, -134], "#3a3b43", 4));
}
function workbench(g: G) {
  const x = BENCH;
  table(g, x, F, 330, 74, 5);
  // The board of tools behind it.
  g.save();
  g.translate(34, 14);
  fill(g, rect(x + 18, -218, 290, 106), "#33261f", INK, 2);
  hatch(g, rect(x + 18, -218, 290, 106), [x + 18, -218, 290, 106], { a: 0.02, gap: 7, w: 0.9, c: "#1a1310" });
  stroke(g, [x + 19, -217, x + 307, -217], "#8a7768", 1.3);
  const tool = (cx: number, l: number, head: () => void) => (stroke(g, [cx, -206, cx, -206 + l], INK, 7), stroke(g, [cx, -206, cx, -206 + l], "#7d5b42", 4.4), stroke(g, [cx - 1.2, -204, cx - 1.2, -208 + l], "#c9a98a", 0.9), head());
  for (const [k, l, s] of [[56, 62, 1.1], [98, 50, 0.85]] as const) tool(x + k, l, () => (fill(g, rect(x + k - 15 * s, -206 + l - 4, 30 * s, 15 * s), "#5a5c66", INK, 1.6), stroke(g, [x + k - 14 * s, -205 + l - 3, x + k + 14 * s, -205 + l - 3], "#d7d9e2", 1.3)));
  for (const k of [132, 152, 172]) (stroke(g, [x + k, -204, x + k, -166], "#7d5b42", 6), stroke(g, [x + k, -166, x + k, -130 + (k % 3) * 5], "#c6c9d4", 3));
  for (const s of [-1, 1]) (stroke(g, [x + 212 + s * 8, -204, x + 212 - s * 6, -160, x + 212 + s * 12, -124], INK, 6), stroke(g, [x + 212 + s * 8, -204, x + 212 - s * 6, -160, x + 212 + s * 12, -124], "#6a6c76", 3.6));
  sheet(g, x + 240, -206, 52, 70, 0.04, 4, { seal: true });
  g.restore();
  // On the bench: a vice, a pot of quills, a drawing.
  fill(g, poly([x + 8, F - 74, x + 12, F - 94, x + 54, F - 94, x + 58, F - 74]), "#3f414b", INK, 2);
  fill(g, rect(x + 16, F - 112, 12, 19), "#5a5c66", INK, 1.8);
  fill(g, rect(x + 37, F - 112, 12, 19), "#5a5c66", INK, 1.8);
  stroke(g, [x + 49, F - 101, x + 78, F - 101], "#8d8b90", 4);
  stroke(g, [x + 76, F - 111, x + 76, F - 91], "#c6c9d4", 3);
  fill(g, rect(x + 29, F - 124, 7, 22), "#ffb45e", INK, 1.2);
  sheet(g, x + 136, F - 92, 76, 16, 0, 5);
  barrel(g, x + 368, F, 40, 54);
}
function stone(g: G) {
  const p = new Path2D(`M${STONE - 52} ${F + 8} C${STONE - 58} ${F - 24} ${STONE - 34} ${F - 48} ${STONE - 6} ${F - 48} C${STONE + 28} ${F - 50} ${STONE + 50} ${F - 24} ${STONE + 52} ${F + 8} Z`);
  fill(g, p, "#55525a", INK, 2.2);
  hatch(g, p, [STONE - 56, F - 50, 110, 60], { a: 0.9, gap: 5, w: 1.1, c: "#222026" });
  stroke(g, [STONE - 40, F - 33, STONE - 8, F - 47, STONE + 26, F - 42], LIT, 1.4);
}
function desk(g: G, open: boolean) {
  const x = DESK;
  table(g, x, F, 230, 70, 8);
  if (open)
    for (const s of [-1, 1]) {
      const p = new Path2D();
      const c = x + 112;
      p.moveTo(c, F - 74);
      p.bezierCurveTo(c + s * 22, F - 90, c + s * 60, F - 84, c + s * 84, F - 76);
      p.lineTo(c + s * 74, F - 116);
      p.bezierCurveTo(c + s * 52, F - 124, c + s * 18, F - 128, c, F - 112);
      p.closePath();
      fill(g, p, "#e8dfca", INK, 2);
      for (let i = 0; i < 6; i++) stroke(g, [c + s * 10, F - 108 + i * 5.4, c + s * 40, F - 114 + i * 5.6, c + s * (66 - (i % 3) * 9), F - 109 + i * 5.6], i === 1 && s > 0 ? "#d7263d" : "#4b4238", 1.1);
    }
  candleStick(g, x + 24, F - 70, 26, 8);
  flame(g, x + 24, F - 101, 7, 0.6);
  stroke(g, [x + 204, F - 70, x + 216, F - 116], LIT, 2.4);
  fill(g, poly([x + 196, F - 70, x + 199, F - 86, x + 212, F - 86, x + 215, F - 70]), "#2b2c33", "#8d8b90", 1.2);
}
function floor(g: G, a: number, b: number) {
  fill(g, rect(a, F, b - a, 20), "#3b3537");
  const r = rng(18);
  for (let x = a; x < b; x += 40 + r() * 46) stroke(g, [x, F, x - 5, 0], "#0f0c0d", 1.5);
  stroke(g, [a, F + 0.5, b, F + 0.5], "#d9cfc0", 1.4);
}

const ROAR = 14_000;
export function Smithy() {
  const t = useT();
  const { spot, phone } = useRoom()!;
  const near = (x: number) => Math.abs(spot.x - x) < 500;
  const projects = useQuery({ queryKey: fk.projects, queryFn: () => api<ForgeProjects>("/api/forge/projects"), staleTime: 60_000 }).data;
  const ci = useQuery({ queryKey: fk.ci, queryFn: () => api<Record<string, ForgeCi | null>>("/api/forge/ci"), staleTime: 60_000, enabled: near(S.github) }).data;
  const code = useQuery({ queryKey: ["code"], queryFn: () => api<{ projects: { id: string; name: string; updatedAt: string }[] }>("/api/code/projects"), enabled: near(S.code), staleTime: 60_000 }).data;
  const journal = useQuery({ queryKey: fk.journal, queryFn: () => api<ForgeJournal>("/api/forge/journal"), enabled: near(S.journal), staleTime: 60_000, retry: false }).data;
  const live = (projects?.projects ?? []).filter((p) => p.repo && !p.hidden);
  const pinned = localStorage.getItem("nocturne.forge.bench");
  const first = live.find((p) => p.name === pinned) ?? live.find((p) => p.status === "active") ?? live[0];
  const detail = useQuery({ queryKey: fk.project(first?.name ?? ""), queryFn: () => api<ForgeProjectDetail>(`/api/forge/projects/${encodeURIComponent(first!.name)}`), enabled: Boolean(first) && near(S.projects), staleTime: 600_000 }).data;
  const marks = detail?.branches.filter((b) => !b.main && b.ahead > 0).length ?? 0;
  const week = live.reduce((n, p) => n + strokes(p.repo!.activity, 7).reduce((a, d) => a + d.n, 0), 0);
  const ahead = live.reduce((n, p) => n + p.repo!.ahead, 0);
  const others = live.filter((p) => p !== first).slice(0, 5);

  /* What the hand does to the room. */
  const [blown, setBlown] = useState(0);
  const breath = useRef<number[]>([]);
  const lungs = useRef<HTMLSpanElement>(null);
  const [roar, setRoar] = useState(false);
  useEffect(() => {
    if (!roar) return;
    const id = setTimeout(() => (setRoar(false), setBlown(0)), ROAR);
    return () => clearTimeout(id);
  }, [roar]);
  useEffect(() => {
    if (!blown || roar) return;
    const id = setTimeout(() => setBlown(0), 4000);
    return () => clearTimeout(id);
  }, [blown, roar]);
  const blow = () => {
    lungs.current?.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    lungs.current?.firstElementChild?.animate([{ transform: "none" }, { transform: "scaleY(.35)" }, { transform: "none" }], { duration: 620, easing: "ease-in-out" });
    const now = performance.now();
    breath.current = [...breath.current.filter((x) => now - x < 4200), now];
    setBlown((n) => Math.min(3, n + 1));
    if (breath.current.length >= 5) (setRoar(true), sfx.anvil());
  };
  const [pull, setPull] = useState<"" | "no" | "yes">("");
  const tug = () => {
    // It knows who worked at night and at day: a hundred commits in the week.
    const worthy = week >= 100;
    setPull("");
    requestAnimationFrame(() => setPull(worthy ? "yes" : "no"));
    if (worthy) sfx.anvil();
  };

  const heat = heatOf(week);
  const now = roar ? 1.35 : Math.min(1.1, heat + (heat || blown ? blown * 0.1 : 0));
  const said = week ? t(week === 1 ? "room.smithy.week1" : "room.smithy.week", { n: week }) : t("room.smithy.cold");
  const door = near(S.projects);
  const objects: RoomObject[] = [
    { id: "fire", x: HEARTH, y: -50, w: 200, h: 132, depth: D, label: t("room.smithy.fire"), value: said, to: "/git", main: door, className: "room-flat", children: <Fire heat={now} side={14} className="absolute inset-x-0 bottom-0 h-[185%] w-full" /> },
    { id: "bellows", x: at(S.projects, 948, 1), y: F - 40, w: 112, h: 58, label: t("room.smithy.bellows"), run: blow, className: "smithy-bellows", children: <span ref={lungs}><Lungs /></span> },
  ];
  if (first) objects.push({ id: "anvil", x: ANVIL + 14, y: F, w: 140, h: 104, label: t("room.smithy.anvil", { name: first.title }), value: detail ? t(marks > 1 ? "room.smithy.marks" : marks ? "room.smithy.marks1" : "room.smithy.nomarks", { n: marks }) : undefined, to: `/projects/${first.name}`, main: door, className: "smithy-anvil", children: <Bar hot={heatSince(first.repo?.last?.date)} /> });
  others.forEach((p, i) =>
    objects.push({
      id: `s-${p.name}`,
      x: swordX(i),
      y: -66,
      w: 40,
      h: 176,
      depth: D,
      label: p.title,
      value: p.repo!.dirty ? t("room.smithy.moving", { n: p.repo!.dirty }) : p.repo!.last ? fmtAgo(p.repo!.last.date) : undefined,
      to: `/projects/${p.name}`,
      className: "smithy-sword",
      children: (
        <span className="smithy-seal">
          <Logo kind="project" name={p.name} size={26} />
        </span>
      ),
    }),
  );
  live.slice(0, LEAVES.length).forEach((p, i) => {
    const [lx, ly] = LEAVES[i]!;
    const r = p.repo!;
    objects.push({
      id: `l-${p.name}`,
      x: TREE + lx,
      y: ly + 23,
      w: 46,
      h: 46,
      depth: D,
      label: p.title,
      value: [r.branch, r.dirty ? t("room.smithy.moving", { n: r.dirty }) : t("room.smithy.clean")].filter(Boolean).join(", "),
      to: `/git?repo=${encodeURIComponent(p.name)}`,
      main: near(S.git) && i < 2,
      className: `smithy-leaf ${r.dirty || r.ahead ? "is-hot" : ""}`,
      children: <Logo kind="project" name={p.name} size={28} />,
    });
    const run = ci?.[p.name];
    if (i < 7 && ci)
      objects.push({
        id: `b-${p.name}`,
        x: bellX(i) + 15,
        y: -108,
        w: 46,
        h: 62,
        depth: D,
        label: t("room.smithy.bell", { name: p.title }),
        value: run ? `${t(`forge.ci.${ciTone(run)}`)}, ${fmtAgo(run.at)}` : t("room.smithy.bell.none"),
        to: r.slug ? hubLink(r.slug, "actions") : "/github",
        main: near(S.github) && i < 3,
        className: "smithy-bell",
        children: <Bell tone={run ? ciTone(run) : "none"} />,
      });
  });
  objects.push({ id: "cart", x: CART + 10, y: F + 8, w: 190, h: 130, label: t("room.smithy.cart"), value: ahead ? t("room.smithy.cart.n", { n: ahead }) : t("room.smithy.cart.0"), to: "/git", main: near(S.git), className: "room-flat" });
  objects.push({ id: "bench", x: BENCH + 164, y: F, w: 300, h: 204, label: t("room.smithy.tools"), value: code ? (code.projects.length ? t("room.smithy.tools.n", { n: code.projects.length }) : t("room.smithy.tools.0")) : undefined, to: code?.projects[0] ? `/code/${code.projects[0].id}` : "/code", main: near(S.code), className: "room-flat" });
  objects.push({ id: "stone", x: STONE, y: F - 34, w: 54, h: 132, label: t("room.smithy.stone"), value: pull ? t(`room.smithy.stone.${pull}`) : undefined, run: tug, className: "smithy-stone", children: <Stuck pull={pull} /> });
  const last = journal?.entries[0];
  objects.push({ id: "book", x: DESK + 112, y: F - 70, w: 180, h: 60, label: t("room.smithy.book"), value: last ? t("room.smithy.book.last", { day: fmtShortDate(`${last.date}T12:00:00`) }) : t("room.smithy.book.0"), to: "/journal", main: near(S.journal), className: "room-flat" });
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 6 + i);
    return journal?.entries.some((e) => e.date === todayLocal(d)) ?? false;
  });
  objects.push({ id: "nails", x: NAILS, y: -118, w: 176, h: 60, depth: D, label: t("room.smithy.nails"), value: t("room.smithy.nails.n", { n: days.filter(Boolean).length }), to: "/journal?t=weeks", main: near(S.journal), className: "room-flat" });

  const hour = hourName();
  const hung = others.map((p) => ({ name: p.name, title: p.title, hot: heatSince(p.repo?.last?.date), dirty: p.repo!.dirty > 0 }));
  const warm = Math.round(heat * 5) / 5;
  return (
    <Room
      id="forge"
      world={WORLD}
      objects={objects}
      fold={week > 0 && <span>{t("room.smithy.fold", { n: week })}</span>}
      layers={[
        { depth: 0, key: hour, draw: (g, a, b) => sky(g, a, b, hour, [700, -250, 70]) },
        { depth: 0.3, draw: wall },
        {
          depth: D,
          key: `${warm}/${hung.map((h) => h.hot.toFixed(1)).join()}/${live.length}/${days.map(Number).join("")}`,
          draw: (g, a, b) => {
            beams(g, a, -TALL + 34, b - a, 140, 5);
            glow(g, HEARTH, -90, 420, 0.1 + warm * 0.34);
            hearth(g, warm);
            rack(g, hung);
            glow(g, TREE, -110, 230, 0.16);
            tree(g, live.length);
            glow(g, DOOR, -60, 260, 0.13, "150,170,220");
            street(g);
            glow(g, at(S.code, 800, D), -140, 300, 0.24);
            glow(g, at(S.journal, 730, D), -130, 300, 0.26);
            // Seven holes in a plank, a nail in each day that was written.
            plank(g, NAILS - 92, -170, 184, 40, 7);
            days.forEach((on, i) => {
              const nx = NAILS - 72 + i * 24;
              fill(g, disc(nx, -150, on ? 6.5 : 3), on ? "#c6c9d4" : INK, INK, 1.4);
              if (on) stroke(g, [nx - 3, -153, nx + 1, -154], "#fff", 1.4);
            });
          },
        },
        {
          depth: 1,
          key: `${marks}/${ahead}/${Boolean(last)}/${warm > 0}`,
          draw: (g, a, b) => {
            floor(g, a, b);
            glow(g, at(S.projects, 800, 1), F, 380, 0.1 + heat * 0.2);
            anvil(g, ANVIL, marks, warm);
            bellows(g, at(S.projects, 948, 1));
            barrel(g, at(S.projects, 1068, 1), F + 4, 58, 72);
            chain(g, at(S.projects, 1120, 1), -TALL, at(S.projects, 1120, 1), -150);
            cart(g, ahead);
            ladder(g, at(S.github, 1070, 1), F, F - 190, { over: 0 });
            crate(g, at(S.github, 620, 1), F, 56, 48, 2);
            workbench(g);
            stone(g);
            desk(g, true);
          },
        },
      ]}
    >
      {roar && <span className="smithy-roar" aria-hidden="true" data-phone={phone || undefined} />}
    </Room>
  );
}

/** What lies on the anvil, as hot as the project. */
function Bar({ hot }: { hot: number }) {
  return (
    <svg viewBox="0 0 140 104" preserveAspectRatio="none" className="size-full overflow-visible" aria-hidden="true">
      <defs>
        <linearGradient id="smithy-bar" x1="0" x2="1">
          <stop offset="0" stopColor="#7c7f8b" />
          <stop offset={0.75 - hot * 0.5} stopColor="#7a5a58" />
          <stop offset="1" stopColor={hot > 0.05 ? "#ffd9a0" : "#a9abb6"} />
        </linearGradient>
      </defs>
      <path d="M10 13H118L134 17 118 21H10Z" fill={hot > 0.05 ? "url(#smithy-bar)" : "#8a8c97"} stroke={INK} strokeWidth="2" />
      <path d="M12 14.500H118" stroke="#fff" strokeOpacity=".7" />
    </svg>
  );
}
function Lungs() {
  return (
    <svg viewBox="0 0 112 58" className="size-full overflow-visible" style={{ transformOrigin: "20% 100%" }} aria-hidden="true">
      <path d="M8 46Q50 -2 100 8V58Q50 58 8 54Z" fill="#6b4638" stroke={INK} strokeWidth="2.200" />
      {[24, 42, 60, 78].map((x, i) => (
        <path key={x} d={`M${x} ${35 - i * 6}Q${x + 5} 46 ${x + 2} 57`} stroke="#1b1010" strokeWidth="2" fill="none" />
      ))}
      <path d="M4 44 98 2 106 7 8 51Z" fill="#7d5b42" stroke={INK} strokeWidth="2" />
      <path d="M8 43 97 4" stroke="#d3b08e" strokeWidth="1.300" />
    </svg>
  );
}
function Bell({ tone }: { tone: "ok" | "failed" | "running" | "other" | "none" }) {
  const color = tone === "failed" ? "#d7263d" : tone === "ok" ? "#a58a5c" : tone === "running" ? "#edaa5a" : "#55555c";
  return (
    <svg viewBox="0 0 46 62" className="size-full overflow-visible" data-tone={tone} aria-hidden="true">
      <path d="M23 0V14" stroke="#8d8b90" strokeWidth="3" />
      <circle cx="23" cy="54" r="5" fill="#26262b" stroke={INK} strokeWidth="1.500" />
      <path d="M23 11C12 13 12 25 11 34 10 42 7 45 3 50H43C39 45 36 42 35 34 34 25 34 13 23 11Z" fill={color} stroke={INK} strokeWidth="2.200" />
      <path d="M17 17C14 24 15 34 11 44" stroke="#fff" strokeOpacity=".65" strokeWidth="2" fill="none" />
      <path d="M29 20 33 46M25 22 28 47" stroke={INK} strokeOpacity=".4" />
      <path d="M6 47H40" stroke={INK} strokeOpacity=".55" />
    </svg>
  );
}
function Stuck({ pull }: { pull: string }) {
  return (
    <svg viewBox="-27 -132 54 132" className="size-full overflow-visible" data-pull={pull || undefined} aria-hidden="true">
      <path d="M-6 -86H6V0H-6Z" fill="#b9bbc6" stroke={INK} strokeWidth="2" />
      <path d="M-2 -84V-2" stroke="#fff" strokeOpacity=".7" strokeWidth="1.500" />
      <path d="M-25 -91Q0 -98 25 -91L23 -83Q0 -90 -23 -83Z" fill="#a58a5c" stroke={INK} strokeWidth="2" />
      <path d="M-4 -94V-118H4V-94Z" fill="#6a1424" stroke={INK} strokeWidth="1.600" />
      <circle cy="-123" r="7" fill="#d7263d" stroke="#e2cd9f" strokeWidth="2.400" />
    </svg>
  );
}
