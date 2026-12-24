import type { Container } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, type CSSProperties } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { hourName } from "../../lib/sky";
import { barrel, beams, candelabra, candelabraTips, candleStick, chain, chandelier, chandelierTips, crate, ladder, plank, post, sconce, skull, table } from "../realm/sanctuary/parts";
import { arch, disc, fill, hatch, hole, masonry, poly, rect, rng, shade, stroke, T, within, type G } from "../realm/sanctuary/pen";
import { flame } from "../realm/sanctuary/light";
import { flames, sheet } from "../realm/sanctuary/rooms/kit";
import { GAME, tone } from "../server/docker/common";
import type { Pulse } from "../server/Pulse";
import { sky } from "./country";
import { at, Room, TALL, useBeat, useRoom, type RoomObject } from "./Room";
import { radius, train, WheelArt } from "./wheels";

/**
 * Server: the engine tower. The great brass wheel is the machine; it drives one iron wheel per group
 * of containers, all in one train: a click of a tooth, more often when the processor works. A group
 * that is stopped has come off the train and lies on the floor; a sick one is red and smokes. The
 * mercury is the processor's temperature. Along the wall, one piece of furniture per page.
 */
const WORLD = 3500;
const D = 0.62;
const S = { pulse: 0, boxes: 420, apps: 860, games: 1300, net: 1740, door: 2180, auto: 2620, lights: 3060, log: 3500 };
const F = -14;

/** Courses of stone, tall windows on the night, timber above; the light falls from the windows. */
const BAY = 330;
function wall(g: G, a: number, b: number) {
  masonry(g, a, -TALL, b - a, TALL, { seed: 21, row: 25, fill: "#2a292f", line: "#0f0f12", lit: "#5d5a60" });
  for (let x = Math.floor(a / BAY) * BAY + 150; x < b + 80; x += BAY) {
    const [w, h, y] = [58, 172, -122];
    const out = arch(x - w / 2 - 12, y, w + 24, h + 18, 0.9);
    fill(g, out, "#45444b", "#0b0b0d", 1.6);
    within(g, out, () => shade(g, x + w / 2, y - h - 18, 14, h + 20, "right", { gap: 1.8, w: 1.2, fade: 1.1 }));
    const inn = arch(x - w / 2, y, w, h, 0.9);
    hole(g, inn);
    within(g, inn, () => {
      g.strokeStyle = "rgba(11,11,13,.9)";
      g.lineWidth = 1;
      g.beginPath();
      for (let d = -h; d < h; d += 12) (g.moveTo(x - w / 2, y + d), g.lineTo(x + w / 2, y + d - w), g.moveTo(x - w / 2, y + d - w), g.lineTo(x + w / 2, y + d));
      g.stroke();
      stroke(g, [x, y, x, y - h], "#0b0b0d", 6);
      stroke(g, [x + 1.5, y, x + 1.5, y - h], "#8f8b84", 1);
    });
    g.strokeStyle = "#d9d2c3";
    g.lineWidth = 1.2;
    g.stroke(arch(x - w / 2 - 6, y, w + 12, h + 9, 0.9));
    fill(g, rect(x - w / 2 - 18, y, w + 36, 9), "#56545b", "#0b0b0d", 1.2);
    stroke(g, [x - w / 2 - 18, y, x + w / 2 + 18, y], "#f2ede3", 1.2);
  }
  // The dark comes back between the windows.
  for (let x = Math.floor(a / BAY) * BAY + 150 - BAY / 2; x < b + BAY; x += BAY) {
    const v = g.createLinearGradient(x - 110, 0, x + 110, 0);
    v.addColorStop(0, "rgba(11,11,13,0)");
    v.addColorStop(0.5, "rgba(11,11,13,.62)");
    v.addColorStop(1, "rgba(11,11,13,0)");
    g.fillStyle = v;
    g.fillRect(x - 110, -TALL, 220, TALL);
  }
  // A lamp on the wall here and there, and what it warms.
  for (let x = Math.floor(a / BAY) * BAY + 150 - BAY / 2; x < b + BAY; x += BAY) {
    const y = -196;
    const l = g.createRadialGradient(x, y, 4, x, y, 130);
    l.addColorStop(0, "rgba(238,138,58,.5)");
    l.addColorStop(0.35, "rgba(238,138,58,.17)");
    l.addColorStop(1, "rgba(238,138,58,0)");
    g.fillStyle = l;
    g.fillRect(x - 130, y - 130, 260, 260);
    sconce(g, x, y + 16);
    flame(g, x, y + 1, 9, 0.4, x);
  }
  const v = g.createLinearGradient(0, -120, 0, 0);
  v.addColorStop(0, "rgba(11,11,13,0)");
  v.addColorStop(1, "rgba(11,11,13,.8)");
  g.fillStyle = v;
  g.fillRect(a, -120, b - a, 120);
}

/** What carries the wheels: beams, iron brackets, two long shafts. */
function frame(g: G, a: number, b: number, wheels: { x: number; y: number; r: number }[]) {
  beams(g, a, -TALL + 70, b - a, 150, 5);
  for (const w of wheels) {
    stroke(g, [w.x, w.y, w.x, -TALL + 74], "#0b0b0d", 8);
    stroke(g, [w.x, w.y, w.x, -TALL + 74], "#2f2925", 5.4);
    stroke(g, [w.x - 2, w.y, w.x - 2, -TALL + 74], "#8a7768", 0.9);
    fill(g, poly([w.x - 11, w.y + 13, w.x + 11, w.y + 13, w.x + 7, w.y - 15, w.x - 7, w.y - 15]), "#26262b", "#8d8b90", 1);
  }
}

/* ── The floor and its furniture ── */
function floor(g: G, a: number, b: number) {
  fill(g, rect(a, F, b - a, 20), "#47464d");
  const r = rng(8);
  for (let x = a; x < b; x += 46 + r() * 50) stroke(g, [x, F, x - 5, 0], "#141417", 1.3);
  hatch(g, rect(a, F + 5, b - a, 12), [a, F + 5, b - a, 12], { a: 0.8, gap: 4, w: 0.8, c: "#1d1c21" });
  stroke(g, [a, F + 0.5, b, F + 0.5], "#f2ede3", 1.4);
}
/** An iron grille over the dark: what comes in, comes in here. */
function gate(g: G, x: number) {
  const o = arch(x - 82, F, 164, 142, 0.62);
  fill(g, o, "#4c4a51", "#0b0b0d", 2);
  within(g, o, () => shade(g, x - 82, F - 142, 30, 142, "left", { gap: 2, w: 1.4, fade: 1.12 }));
  const i = arch(x - 62, F, 124, 120, 0.62);
  fill(g, i, "#060607", "#0b0b0d", 1.6);
  within(g, i, () => {
    const r = rng(3);
    for (let k = 0; k < 7; k++) {
      const [ex, ey] = [x - 48 + r() * 96, F - 20 - r() * 72];
      for (const s of [-3.4, 3.4]) fill(g, disc(ex + s, ey, 1.5, 1), "#ef4640");
    }
    for (let k = -54; k <= 54; k += 18) (stroke(g, [x + k, F, x + k, F - 126], "#0b0b0d", 6), stroke(g, [x + k, F, x + k, F - 126], "#4b4a50", 3.8), stroke(g, [x + k + 1.2, F, x + k + 1.2, F - 126], "#b9b4aa", 0.8));
    for (const y of [-26, -58, -90]) (stroke(g, [x - 62, F + y, x + 62, F + y], "#0b0b0d", 6), stroke(g, [x - 62, F + y, x + 62, F + y], "#4b4a50", 3.6), stroke(g, [x - 62, F + y - 1.4, x + 62, F + y - 1.4], "#b9b4aa", 0.8));
  });
  g.strokeStyle = "#f2ede3";
  g.lineWidth = 1.2;
  g.stroke(arch(x - 82, F, 164, 142, 0.62));
}
function door(g: G, x: number) {
  const o = arch(x - 66, F, 132, 146, 0.7);
  fill(g, o, "#4c4a51", "#0b0b0d", 2);
  const i = arch(x - 50, F, 100, 126, 0.7);
  fill(g, i, "#4d3b30", "#0b0b0d", 1.6);
  within(g, i, () => {
    for (let k = -50; k < 50; k += 17) (stroke(g, [x + k, F, x + k, F - 130], "#17110d", 1.6), stroke(g, [x + k + 2, F, x + k + 2, F - 130], "#8a7768", 0.7));
    hatch(g, i, [x - 50, F - 126, 100, 126], { a: 1.5, gap: 4, w: 0.6, c: "#2f2925" });
    for (const y of [-30, -88]) (stroke(g, [x - 50, F + y, x + 26, F + y], "#0b0b0d", 9), stroke(g, [x - 50, F + y, x + 26, F + y], "#26262b", 7), stroke(g, [x - 50, F + y - 3, x + 26, F + y - 3], "#b9b4aa", 0.9));
  });
  fill(g, disc(x + 33, F - 58, 9), "#a58a5c", "#0b0b0d", 1.4);
  fill(g, disc(x + 33, F - 60, 2.2), "#0b0b0d");
  stroke(g, [x + 33, F - 59, x + 33, F - 53], "#0b0b0d", 2);
  g.strokeStyle = "#f2ede3";
  g.lineWidth = 1.2;
  g.stroke(o);
  // The keys on their nail.
  for (let k = 0; k < 4; k++) {
    const kx = x + 88 + k * 15;
    const l = 30 + ((k * 7) % 12);
    stroke(g, [kx, F - 118, kx, F - 118 + l], "#a58a5c", 2.6);
    g.strokeStyle = "#e2cd9f";
    g.lineWidth = 2;
    g.stroke(disc(kx, F - 123, 5));
    stroke(g, [kx, F - 118 + l - 2, kx + 6, F - 118 + l - 2, kx + 6, F - 118 + l - 7], "#e2cd9f", 1.8);
  }
  plank(g, x + 78, F - 134, 66, 6, 3);
}
/** A drum with pins and its levers: what happens by itself. */
function drum(g: G, x: number) {
  for (const s of [-84, 74]) post(g, x + s, F - 84, 12, 84, 3);
  const b = rect(x - 72, F - 76, 144, 50);
  fill(g, b, "#6d5836", "#0b0b0d", 1.6);
  shade(g, x - 72, F - 76, 144, 50, "bottom", { gap: 2.3, w: 1.6, fade: 1.12, c: "#2b2114" });
  const r = rng(12);
  for (let i = 0; i < 46; i++) {
    const [px, py] = [x - 66 + Math.floor(r() * 17) * 8, F - 72 + Math.floor(r() * 6) * 8];
    fill(g, disc(px, py, 1.8), "#f2dfb0", "#2b2114", 0.7);
  }
  stroke(g, [x - 72, F - 76, x + 72, F - 76], "#f2dfb0", 1.4);
  for (let i = 0; i < 9; i++) {
    const lx = x - 64 + i * 16;
    const up = [12, 4, 18, 8, 14, 3, 10, 16, 6][i]!;
    stroke(g, [lx, F - 78, lx, F - 100 - up], "#0b0b0d", 4.4);
    stroke(g, [lx, F - 78, lx, F - 100 - up], "#8d8b90", 2.4);
    fill(g, disc(lx, F - 102 - up, 4.4), i === 4 ? "#d7263d" : "#d9d2c3", "#0b0b0d", 1);
  }
}
/** An organ of keys and candles. */
function organ(g: G, x: number) {
  for (let i = 0; i < 13; i++) {
    const h = 76 + 46 * Math.sin(((i + 0.5) / 13) * Math.PI);
    const p = rect(x - 78 + i * 12, F - 46 - h, 10, h);
    fill(g, p, "#6e6a70", "#0b0b0d", 1.2);
    shade(g, x - 78 + i * 12, F - 46 - h, 10, h, "left", { gap: 1.8, w: 1.2, fade: 1.2 });
    stroke(g, [x - 70 + i * 12, F - 46 - h, x - 70 + i * 12, F - 50], "#f2ede3", 0.9);
    fill(g, poly([x - 77 + i * 12, F - 66, x - 69 + i * 12, F - 66, x - 73 + i * 12, F - 58]), "#0b0b0d");
  }
  fill(g, rect(x - 92, F - 48, 184, 48), "#3a2d26", "#0b0b0d", 1.6);
  hatch(g, rect(x - 92, F - 48, 184, 48), [x - 92, F - 48, 184, 48], { a: 1.5, gap: 5, w: 0.8, c: "#1a1410" });
  for (let i = 0; i < 24; i++) fill(g, rect(x - 84 + i * 7, F - 44, 6, 11), "#f2ede3", "#0b0b0d", 0.8);
  for (let i = 0; i < 24; i++) if (i % 7 !== 2 && i % 7 !== 6) fill(g, rect(x - 80 + i * 7, F - 44, 4, 6.5), "#0b0b0d");
  stroke(g, [x - 92, F - 48, x + 92, F - 48], "#d9d2c3", 1.2);
  candelabra(g, x + 130, F, 78, 5);
  flames(g, candelabraTips(x + 130, F, 78, 5), 2.8, 0.3);
}
function lectern(g: G, x: number) {
  fill(g, poly([x - 34, F, x - 22, F - 9, x + 22, F - 9, x + 34, F]), "#3a2d26", "#0b0b0d", 1.4);
  post(g, x - 7, F - 72, 14, 66, 4);
  fill(g, poly([x - 62, F - 70, x + 62, F - 70, x + 70, F - 84, x - 70, F - 84]), "#4d3b30", "#0b0b0d", 1.5);
  // The great book, open.
  for (const s of [-1, 1]) {
    const p = new Path2D();
    p.moveTo(x, F - 86);
    p.bezierCurveTo(x + s * 16, F - 98, x + s * 44, F - 92, x + s * 62, F - 88);
    p.lineTo(x + s * 56, F - 126);
    p.bezierCurveTo(x + s * 40, F - 131, x + s * 14, F - 136, x, F - 124);
    p.closePath();
    fill(g, p, "#e6dfd1", "#0b0b0d", 1.6);
    for (let i = 0; i < 7; i++) stroke(g, [x + s * 8, F - 120 + i * 4.6, x + s * 30, F - 124 + i * 4.8, x + s * (50 - (i % 3) * 7), F - 120 + i * 4.8], i === 2 && s > 0 ? "#d7263d" : "#4b4238", 0.9);
  }
  table(g, x + 70, F, 90, 40, 3);
  candleStick(g, x + 90, F - 40, 16, 6);
  flame(g, x + 90, F - 60, 5, 0.5);
  for (let i = 0; i < 4; i++) fill(g, rect(x + 116 + (i % 2) * 2, F - 47 - i * 7, 38, 6.4), ["#7c1424", "#34343a", "#553d2f", "#3f7560"][i]!, "#0b0b0d", 1);
}
function furniture(g: G) {
  const X = (s: number, sx: number) => at(s, sx, 1);
  // Containers: a stack of crates and its ladder.
  let x = X(S.boxes, 760);
  crate(g, x, F, 62, 54, 1);
  crate(g, x + 66, F, 56, 48, 2);
  crate(g, x + 22, F - 54, 58, 46, 3);
  crate(g, x + 126, F, 66, 58, 4);
  crate(g, x + 118, F - 58, 48, 40, 5);
  barrel(g, x + 222, F, 34, 44);
  ladder(g, x + 266, F, F - 130, { over: 0 });
  // Apps: a cabinet of drawers, each with its label.
  x = X(S.apps, 740);
  fill(g, rect(x, F - 140, 262, 140), "#3a2d26", "#0b0b0d", 2);
  plank(g, x - 9, F - 150, 280, 11, 4);
  for (let j = 0; j < 4; j++)
    for (let k = 0; k < 6; k++) {
      const [bx, by] = [x + 7 + k * 41.500, F - 134 + j * 33];
      const out = (k * 5 + j * 3) % 11 === 4;
      const b = rect(bx, by, 38, 29);
      fill(g, b, out ? "#6b5545" : "#4d3b30", "#0b0b0d", 1.5);
      hatch(g, b, [bx, by, 38, 29], { a: 0.03, gap: 4.2, w: 0.7, c: "#2b211a" });
      stroke(g, [bx + 1, by + 28, bx + 1, by + 1, bx + 37, by + 1], "#8a7768", 0.9);
      fill(g, rect(bx + 9, by + 7, 20, 8), "#e6dfd1", "#0b0b0d", 0.8);
      stroke(g, [bx + 12, by + 11, bx + 24, by + 11], "#4b4238", 0.8);
      fill(g, disc(bx + 19, by + 21, 2.6), "#a58a5c", "#0b0b0d", 0.8);
      if (out) (shade(g, bx, by + 29, 38, 8, "top", { gap: 1.6, w: 1.4, fade: 1.2, c: "#0b0b0d" }), fill(g, poly([bx + 6, by, bx + 14, by - 9, bx + 28, by - 7, bx + 30, by]), "#cfc3a8", "#0b0b0d", 0.8));
    }
  stroke(g, [x + 262, F - 140, x + 262, F], "#d9d2c3", 1.1);
  // Games: a table, the pieces, the skull that keeps the score.
  x = X(S.games, 770);
  table(g, x, F, 220, 60, 2);
  for (let k = 0; k < 8; k++) for (let j = 0; j < 2; j++) fill(g, poly([x + 24 + k * 14 - j * 4, F - 67 + j * 4, x + 38 + k * 14 - j * 4, F - 67 + j * 4, x + 34 + k * 14 - j * 4, F - 63 + j * 4, x + 20 + k * 14 - j * 4, F - 63 + j * 4]), (k + j) % 2 ? "#e6dfd1" : "#7c1424", "#0b0b0d", 0.7);
  for (const [k, h, c] of [[1, 22, "#f2ede3"], [3, 30, "#f2ede3"], [5, 18, "#2b2a30"], [6, 27, "#2b2a30"]] as const) {
    const px = x + 30 + k * 14;
    fill(g, poly([px - 6, F - 66, px + 6, F - 66, px + 3, F - 70, px + 2, F - 66 - h * 0.6, px - 2, F - 66 - h * 0.6, px - 3, F - 70]), c, "#8f8b84", 0.9);
    fill(g, disc(px, F - 66 - h * 0.75, 4.2), c, "#8f8b84", 0.9);
  }
  skull(g, x + 178, F - 67, 1.5, -1);
  chandelier(g, x + 110, -TALL, F - 118, 104);
  flames(g, chandelierTips(x + 110, F - 118, 104), 2.6, 0.7);
  gate(g, X(S.net, 880));
  door(g, X(S.door, 830));
  drum(g, X(S.auto, 880));
  organ(g, X(S.lights, 850));
  lectern(g, X(S.log, 850));
  // Pulse: the glass and its mercury, on its board.
  x = GLASS;
  fill(g, arch(x - 24, F, 48, 196, 0.6), "#3a2d26", "#0b0b0d", 1.6);
  hatch(g, arch(x - 24, F, 48, 196, 0.6), [x - 24, F - 196, 48, 196], { a: 1.5, gap: 4, w: 0.8, c: "#1a1410" });
  g.strokeStyle = "#a58a5c";
  g.lineWidth = 1.3;
  g.stroke(arch(x - 19, F - 5, 38, 185, 0.6));
  for (let i = 0; i <= 12; i++) stroke(g, [x + 7, F - 38 - i * 10, x + (i % 2 ? 11 : 16), F - 38 - i * 10], i >= 10 ? "#f0707f" : "#d9d2c3", i % 2 ? 0.8 : 1.4);
  stroke(g, [x - 2, F - 34, x - 2, F - 164], "#0b0b0d", 9);
  stroke(g, [x - 2, F - 34, x - 2, F - 164], "#2c2e36", 6.4);
  sheet(g, x + 62, F - 120, 34, 46, 0.05, 4, { seal: true });
  chain(g, x - 60, -TALL, x - 60, F - 180);
}
const GLASS = 620;

interface Group {
  id: string;
  label: string;
  list: Container[];
  state: "on" | "off" | "sick";
}
export function groups(all: Container[], names: { alone: string; games: string }): Group[] {
  const m = new Map<string, Container[]>();
  for (const c of all) {
    const k = c.owner === "game" || GAME.test(c.name) ? "\u0001games" : (c.project ?? "\u0002alone");
    m.set(k, [...(m.get(k) ?? []), c]);
  }
  return [...m].map(([id, list]) => ({
    id,
    list,
    label: id === "\u0001games" ? names.games : id === "\u0002alone" ? names.alone : id,
    state: list.some((c) => tone(c) === "bad") ? "sick" : list.some((c) => c.state === "running") ? "on" : "off",
  }));
}

export function Tower() {
  const t = useT();
  const { phone } = useRoom()!;
  // The pages below ask more often; here once in a while is enough.
  const pulse = useQuery({ queryKey: ["pulse"], queryFn: () => api<Pulse>("/api/host/pulse"), refetchInterval: 30_000, retry: false }).data;
  const all = useQuery({ queryKey: ["containers"], queryFn: () => api<Container[]>("/api/server/containers"), refetchInterval: 60_000, retry: false }).data;
  const list = useMemo(() => groups(all ?? [], { alone: t("room.tower.alone"), games: t("room.tower.games") }), [all, t]);
  const cpu = pulse?.cpu.use ?? 0;
  const heat = pulse?.cpu.temp ?? null;
  const beat = useBeat(Math.round(5200 - 4200 * Math.min(1, cpu * 1.4)), !!pulse);

  const { on, off, shape } = useMemo(() => {
    const teeth = (g: Group) => Math.round(12 + 6.5 * Math.sqrt(g.list.length));
    const up = list.filter((g) => g.state !== "off").sort((a, b) => Number(b.state === "sick") - Number(a.state === "sick") || (a.id < " " ? 1 : 0) - (b.id < " " ? 1 : 0) || b.list.length - a.list.length);
    const mixed = up.filter((_, i) => i % 2 === 0).concat(up.filter((_, i) => i % 2).reverse());
    const wheels = train([{ id: "host", n: 46 }, ...mixed.map((g) => ({ id: g.id, n: teeth(g) }))], at(S.pulse, 830, D), -196, -258, -62);
    let x = (wheels.at(-1)?.x ?? 0) + (wheels.at(-1)?.r ?? 0) + 40;
    const down = list
      .filter((g) => g.state === "off")
      .map((g) => {
        const n = teeth(g);
        x += radius(n) * 2 + 12;
        return { id: g.id, n, r: radius(n), x: x - radius(n), y: F - radius(n) - 3 };
      });
    return { on: wheels, off: down, shape: wheels.map((w) => `${w.id}${w.n}`).join() };
  }, [list]);

  const say = (g: Group) => t("room.tower.group", { n: g.list.length, m: t(g.state === "sick" ? "room.tower.sick" : g.state === "off" ? "room.tower.off" : "server.c.running") });
  const go = (g: Group) => (g.list.length === 1 ? `/server/containers?c=${encodeURIComponent(g.list[0]!.name)}` : `/server/containers?g=${encodeURIComponent(g.id < " " ? g.id.slice(1) : g.id)}`);
  const objects: RoomObject[] = on.map((w) => {
    const g = list.find((x) => x.id === w.id);
    const box = (w.r + 5) * 2;
    return {
      id: w.id,
      x: w.x,
      y: w.y + box / 2,
      w: box,
      h: box,
      depth: D,
      label: g ? g.label : (pulse?.host ?? "…"),
      value: g ? say(g) : t("room.tower.load", { n: Math.round(cpu * 100) }),
      to: g ? go(g) : "/server?t=history",
      main: !g || g.state === "sick",
      className: "room-wheel",
      children: (
        <>
          <span className="room-turn" style={{ "--a": `${((w.a * 180) / Math.PI).toFixed(2)}deg`, "--step": `${((w.dir * 360) / w.n).toFixed(3)}deg`, "--n": beat % 100000 } as CSSProperties}>
            <WheelArt n={w.n} tone={!g ? "brass" : g.state === "sick" ? "sick" : "iron"} />
          </span>
          {g?.state === "sick" && <Smoke beat={beat} />}
        </>
      ),
    };
  });
  for (const w of off) {
    const g = list.find((x) => x.id === w.id)!;
    objects.push({ id: w.id, x: w.x, y: w.y + w.r + 5, w: w.r * 2 + 10, h: w.r * 2 + 10, depth: D, label: g.label, value: say(g), to: go(g), className: "room-wheel", children: <WheelArt n={w.n} tone="still" /> });
  }
  const f = heat === null ? 0 : Math.max(0.03, Math.min(1, (heat - 30) / 60));
  objects.push({
    id: "heat",
    x: GLASS,
    y: F,
    w: 52,
    h: 196,
    label: t("room.tower.heat"),
    value: heat === null ? "–" : `${Math.round(heat)} °C`,
    to: "/server?t=history",
    main: true,
    className: "room-flat",
    children: (
      <span className="absolute" style={{ left: "46.1%", bottom: 27, width: 5, height: `${8 + f * 120}px`, marginLeft: -2.5, transform: phone ? "scale(.8)" : undefined, transformOrigin: "bottom", background: (heat ?? 0) >= 85 ? "#ef4640" : "#d7263d", borderRadius: 3, boxShadow: "0 0 0 1px #0b0b0d, inset 1px 0 0 rgb(255 255 255/.4)" }}>
        <span className="absolute -bottom-[9px] -left-[5px] size-[15px] rounded-full bg-crimson-500" style={{ boxShadow: "0 0 0 1px #0b0b0d, inset 2px 2px 0 rgb(255 255 255/.45)" }} />
      </span>
    ),
  });

  const hour = hourName();
  return (
    <Room
      id="server"
      world={WORLD}
      objects={objects}
      fold={pulse && <span className={(heat ?? 0) >= 85 ? "text-loss-500" : ""}>{t("room.tower.fold", { n: Math.round(cpu * 100), t: heat === null ? "–" : Math.round(heat) })}</span>}
      layers={[
        { depth: 0, key: hour, draw: (g, a, b) => sky(g, a, b, hour, [700, -230, 90]) },
        { depth: 0.3, draw: wall },
        { depth: D, key: shape, draw: (g, a, b) => frame(g, a, b, on) },
        {
          depth: 1,
          draw: (g, a, b) => {
            floor(g, a, b);
            furniture(g);
          },
        },
      ]}
    />
  );
}

/** Three curls that change place at each beat. */
function Smoke({ beat }: { beat: number }) {
  return (
    <svg viewBox="0 0 60 90" className="room-smoke" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <path key={i} d="M30 88C20 74 40 66 30 52 20 40 38 34 30 18" fill="none" stroke="#cfc9be" strokeWidth="2" strokeLinecap="round" style={{ opacity: 0.25 + ((beat + i) % 3) * 0.22, transform: `translate(${(i - 1) * 11}px, ${-((beat + i) % 3) * 7}px)`, transition: "all 1.2s ease-out" }} />
      ))}
    </svg>
  );
}
