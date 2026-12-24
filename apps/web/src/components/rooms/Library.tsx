import { useMemo, useState, type CSSProperties } from "react";
import { useLocation } from "wouter";
import { useT } from "../../i18n";
import { daysUntil, fmtShortDate } from "../../lib/date";
import { hourName } from "../../lib/sky";
import { calmMotion } from "../../lib/transition";
import { useExams, useLibrary } from "../../lib/queries";
import { arch, disc, fill, hatch, poly, rect, rng, shade, stroke, T, type G } from "../realm/sanctuary/pen";
import { backWall, bookcase, books, candelabra, candelabraTips, candleStick, chair, column, gothicWindow, hourglass, ladder, plank, post, skirting, skull, spine, table, vault, type Spine } from "../realm/sanctuary/parts";
import { sheet } from "../realm/sanctuary/rooms/kit";
import { currentUnit, isBound, reads, useAhead, useStudy } from "../school/library";
import { sky } from "./country";
import { at, Room, TALL, useBeat, useRoom, type RoomObject } from "./Room";
import "./library.css";

/**
 * The library. At the door, the cases of the blocks, a book a unit, cast once it is handed back, and
 * the open book on the table. Further on the desk of the exams, its hourglass that empties as the
 * day comes near; at the end the corner where one revises: the seven candles, the cards in boxes.
 */
/** Beyond the last spot: on a phone the eye goes further right. */
const WORLD = 2700;
const S = { door: 0, exams: 1120, read: 2060 };
/** The cases stand a little behind. */
const D = 0.55;
const CASE = 108;
const STEP = 123;
const caseX = (i: number) => at(S.door, 566 + i * STEP, D);
const FLOOR = -10;

interface Bookcase {
  id: string;
  label: string;
  files: number;
  units: { bound: boolean; now: boolean }[];
}

/** The long wall: vaults, tall windows, and the upper gallery with books nobody reaches. */
function wall(g: G, a: number, b: number) {
  backWall(g, a, -TALL, b - a, TALL, 21, { row: 24 });
  const r = rng(44);
  for (let x = Math.floor(a / 330) * 330 + 140; x < b; x += 330) {
    gothicWindow(g, x, -128, 78, 176, { lights: 2 });
    column(g, x + 165, -334, FLOOR + 6, 24, { seed: 3 });
  }
  vault(g, Math.floor(a / 330) * 330 - 25, Math.floor(a / 330) * 330 - 25 + 330 * Math.ceil((b - a) / 330 + 1), -TALL, -306, Math.ceil((b - a) / 330 + 1));
  // The gallery: a rail, and a row of books behind it.
  for (let x = Math.floor(a / 330) * 330 + 200; x < b; x += 330) {
    const list: Spine[] = Array.from({ length: 15 }, () => spine(r, 30));
    fill(g, rect(x, -246, 110, 40), "#1b1715", T.joint, 1);
    books(g, x + 3, -208, list.slice(0, 14), r);
    plank(g, x - 4, -208, 118, 5, 3);
    fill(g, rect(x, -198, 110, 40), "#1b1715", T.joint, 1);
    books(g, x + 3, -160, list.slice(2).map((s) => ({ ...s, h: s.h * 0.94 })), r);
    plank(g, x - 4, -160, 118, 5, 4);
  }
  g.fillStyle = "rgba(11,11,13,.34)";
  g.fillRect(a, -TALL, b - a, TALL);
}

const LEATHERS = ["#7a2434", "#2f4a3e", "#87602f", "#3c4a5e", "#6f5b3c"];
/** One case a block: its units in the lit row, its files on the other shelves. */
function shelves(g: G, list: Bookcase[]) {
  list.forEach((c, i) => {
    const x = caseX(i);
    const h = 268;
    const y = FLOOR;
    const r = rng(i * 13 + 5);
    bookcase(g, x, y, CASE, h, 5);
    const rh = h / 5;
    // The row of the units, at the height of the eye.
    const n = c.units.length;
    const w = Math.min(13, (CASE - 10) / Math.max(1, n) - 1.4);
    g.fillStyle = "rgba(238,150,72,.13)";
    g.fillRect(x, y - rh * 3 + 5, CASE, rh - 5);
    c.units.forEach((u, k) => {
      const bx = x + 6 + k * (w + 1.4);
      const by = y - rh * 2 ;
      const bh = 37 + ((k * 7) % 5) + (u.now ? 5 : 0);
      const p = rect(bx, by - bh, w, bh);
      if (u.bound) {
        fill(g, p, LEATHERS[i % LEATHERS.length]!, "#0b0b0d", 1);
        shade(g, bx + w * 0.55, by - bh, w * 0.45, bh, "right", { gap: 1.6, w: 0.9, fade: 1.2 });
        stroke(g, [bx + 1.4, by - bh + 1, bx + 1.4, by - 1], "rgba(255,240,214,.75)", 1.1);
        g.fillStyle = "#e2cd9f";
        for (const f of [0.82, 0.72, 0.18]) g.fillRect(bx + 1.6, by - bh * f, w - 3, 1.5);
      } else {
        fill(g, p, "#141114");
        hatch(g, p, [bx, by - bh, w, bh], { a: 0.95, gap: 3, w: 0.8, c: "#8f887b" });
        g.setLineDash([3, 2]);
        g.strokeStyle = u.now ? "#f2ede3" : "#a8a094";
        g.lineWidth = 1;
        g.stroke(p);
        g.setLineDash([]);
      }
      if (u.now) fill(g, poly([bx + w / 2 - 2.6, by - bh - 3, bx + w / 2 + 2.6, by - bh - 3, bx + w / 2 + 2.6, by - bh + 17, bx + w / 2, by - bh + 13, bx + w / 2 - 2.6, by - bh + 17]), "#D7263D", "#0b0b0d", 0.7);
    });
    // The files: as many books as there are, four shelves at most.
    let left = Math.min(58, c.files);
    for (const row of [3, 1, 4, 0]) {
      const here = Math.min(left, 12);
      left -= here;
      if (!here) break;
      books(g, x + 5, y - rh * row, Array.from({ length: here }, (_, k) => ({ ...spine(r, 38), w: 5 + r() * 3.6, lean: k === here - 1 && here < 12 ? 0.2 : 0 })), r);
    }
    // The number of the block, on its brass plate.
    const plate = rect(x + CASE / 2 - 13, y - h - 24, 26, 18);
    fill(g, plate, T.brass, T.joint, 1.2);
    g.fillStyle = "#1b140a";
    g.font = "800 14px Archivo, sans-serif";
    g.textAlign = "center";
    g.fillText(/\d+/.exec(c.label)?.[0] ?? "", x + CASE / 2, y - h - 10);
    if (c.units.some((u) => u.now)) ladder(g, x + CASE - 14, y, y - h + 30, { over: 10 });
  });
}
function floor(g: G, a: number, b: number) {
  fill(g, rect(a, FLOOR, b - a, -FLOOR + 2), "#2c2622");
  const r = rng(9);
  for (let x = a; x < b; x += 40 + r() * 60) stroke(g, [x, FLOOR + 1, x - 5, 0], "#120f0d", 1);
  stroke(g, [a, FLOOR, b, FLOOR], "#a08a75", 1.2);
  skirting(g, a, FLOOR + 0.5, 0);
  // A long carpet, worn.
  fill(g, rect(at(S.door, 610, 1), FLOOR + 2, 560, 5), "#6d1524", "#0b0b0d", 0.8);
}
/** The round table and its open book. */
const TABLE = at(S.door, 852, 1);
function openBook(g: G, x: number, y: number, w: number, at01: number | null) {
  for (const s of [-1, 1]) {
    const p = new Path2D();
    p.moveTo(x, y - 3);
    p.bezierCurveTo(x + s * w * 0.12, y - 17, x + s * w * 0.4, y - 15, x + s * w * 0.5, y - 8);
    p.lineTo(x + s * w * 0.5, y - 1);
    p.lineTo(x, y);
    p.closePath();
    fill(g, p, "#e7dcc2", "#0b0b0d", 1.3);
    for (let i = 0; i < 4; i++) stroke(g, [x + s * w * 0.09, y - 12 + i * 2.6, x + s * w * 0.42, y - 11.500 + i * 2.6], "#6b5c46", 0.7);
  }
  fill(g, rect(x - w / 2 - 3, y - 1.500, w + 6, 3.500), "#5a1722", "#0b0b0d", 1);
  if (at01 !== null) fill(g, poly([x + w * 0.2, y - 13, x + w * 0.27, y - 13, x + w * 0.27, y + 3 + at01 * 12, x + w * 0.235, y + at01 * 12, x + w * 0.2, y + 3 + at01 * 12]), "#D7263D", "#0b0b0d", 0.7);
}
function doorSide(g: G, last: number | null) {
  table(g, TABLE - 90, FLOOR, 200, 60, 3);
  openBook(g, TABLE - 28, FLOOR - 60, 84, last);
  candelabra(g, TABLE + 62, FLOOR - 60, 40, 3);
  const r = rng(3);
  books(g, TABLE - 86, FLOOR - 12, [], r);
  for (let i = 0; i < 5; i++) plank(g, TABLE - 70 + (i % 2) * 5, FLOOR - 8 - i * 7, 50 - i * 3, 7, i + 2, ["#5b2029", "#2f3b36", "#6b5a49", "#46424a", "#7a2434"][i]!);
  chair(g, TABLE + 150, FLOOR, -1, 74);
}
/** The desk of the exams: a slope, the sheet on it, an hourglass as tall as a child. */
const DESK = at(S.exams, 706, 1);
const GLASS = at(S.exams, 1040, 1);
const BOARD = at(S.exams, 806, 1);
function examSide(g: G, next: number | null, wait: number) {
  // The slope.
  post(g, DESK - 9, FLOOR - 84, 18, 84, 3);
  fill(g, poly([DESK - 36, FLOOR, DESK - 22, FLOOR - 9, DESK + 22, FLOOR - 9, DESK + 36, FLOOR]), T.wood, T.joint, 1.2);
  const top = poly([DESK - 62, FLOOR - 82, DESK + 58, FLOOR - 104, DESK + 64, FLOOR - 90, DESK - 56, FLOOR - 68]);
  fill(g, top, "#6a4d31", T.joint, 1.4);
  stroke(g, [DESK - 62, FLOOR - 82, DESK + 58, FLOOR - 104], "#d8b684", 1.4);
  hatch(g, top, [DESK - 62, FLOOR - 104, 126, 36], { a: 0.2, gap: 3.5, w: 0.7 });
  // The board of those that wait.
  const h = 122;
  for (const x of [BOARD + 6, BOARD + 172]) post(g, x, FLOOR - h - 26, 9, h + 26, 5);
  fill(g, rect(BOARD, FLOOR - h - 14, 188, h - 22), "#2f2925", "#0b0b0d", 1.4);
  hatch(g, rect(BOARD, FLOOR - h - 14, 188, h - 22), [BOARD, FLOOR - h - 14, 188, h - 22], { a: 0.05, gap: 5, w: 0.9, c: "#1a1613" });
  plank(g, BOARD - 6, FLOOR - h - 22, 200, 9, 5);
  for (let i = 0; i < Math.min(4, wait); i++) sheet(g, BOARD + 30 + i * 43, FLOOR - h - 6 + ((i * 7) % 8), 36, 54, (((i * 53) % 9) - 4) / 60, i + 3, { tone: "#cfc3a8" });
  // The hourglass, on its plinth: sixty days of sand.
  fill(g, rect(GLASS - 40, FLOOR - 24, 80, 24), T.stone, T.joint, 1.3);
  shade(g, GLASS - 40, FLOOR - 24, 80, 24, "right", { gap: 2, w: 1, fade: 1.2 });
  stroke(g, [GLASS - 40, FLOOR - 24, GLASS + 40, FLOOR - 24], T.bone, 1.3);
  hourglass(g, GLASS, FLOOR - 24, 128, next === null ? 0 : Math.min(1, next / 60));
  skull(g, DESK + 92, FLOOR, 1.5, -1);
}
/** Where one revises: a long table, the boxes of cards, the seven candles, a chair with ears. */
const BENCH = at(S.read, 606, 1);
function readSide(g: G, boxes: number[], due: number) {
  table(g, BENCH, FLOOR, 470, 62, 5);
  const y = FLOOR - 62;
  const most = Math.max(1, ...boxes);
  boxes.forEach((n, i) => {
    const x = BENCH + 236 + i * 45;
    const hh = n ? 7 + (n / most) * 24 : 0;
    if (n) {
      for (let k = 0; k < hh; k += 3) fill(g, rect(x + 3 + ((k * 7) % 3), y - 22 - k - 2, 30, 3), ["#cfc3a8", "#e7dcc2"][(k / 3) % 2]!, "#17120d", 0.5);
      stroke(g, [x + 4, y - 22 - hh, x + 32, y - 22 - hh], ["#8d8778", "#D7263D", "#c49b56", "#f2ede3"][i]!, 2);
    }
    fill(g, rect(x, y - 24, 38, 24), "#5e4027", "#0b0b0d", 1.2);
    stroke(g, [x + 1, y - 23, x + 37, y - 23], "#d8b684", 1.1);
    hatch(g, rect(x, y - 24, 38, 24), [x, y - 24, 38, 24], { a: 0.08, gap: 4, w: 0.7 });
    fill(g, disc(x + 19, y - 11, 3), T.brassLit, "#0b0b0d", 0.8);
  });
  // What is due now, in the middle of the leather.
  fill(g, rect(BENCH + 168, y - 2, 60, 3), "#7c1423", "#0b0b0d", 0.8);
  for (let k = 0; k < Math.min(16, Math.ceil(due / 3)); k++) fill(g, rect(BENCH + 180 + ((k * 5) % 4), y - 5 - k * 2.6, 34, 2.8), k % 2 ? "#cfc3a8" : "#efe4c8", "#17120d", 0.5);
  // The great chair.
  const c = BENCH + 520;
  fill(g, arch(c - 32, FLOOR - 8, 64, 116, 0.5), "#5a1722", "#0b0b0d", 1.6);
  hatch(g, arch(c - 32, FLOOR - 8, 64, 116, 0.5), [c - 32, FLOOR - 124, 64, 116], { a: 0.9, gap: 4, w: 0.9, c: "#2c0a11" });
  for (const [dx, dy] of [[-14, -92], [14, -92], [0, -74], [-14, -56], [14, -56]] as const) fill(g, disc(c + dx, FLOOR + dy, 2), T.brassLit);
  fill(g, rect(c - 38, FLOOR - 42, 76, 16), "#7a2434", "#0b0b0d", 1.4);
  for (const s of [-1, 1]) fill(g, rect(c + s * 37 - 7, FLOOR - 58, 14, 56), "#6b1c2a", "#0b0b0d", 1.4);
  stroke(g, [c - 32, FLOOR - 60, c - 32, FLOOR - 96], "#d7465a", 1.2);
}

/** A flame on its wick; it leans when the beat says. */
function Flame({ x, y, k = 1, beat = 0 }: { x: number; y: number; k?: number; beat?: number }) {
  const lean = [0, 7, -5, 3, -8, 2][beat % 6]!;
  return (
    <span className="lib-flame" style={{ left: x, bottom: y, "--k": k } as CSSProperties} aria-hidden="true">
      <i style={{ transform: `rotate(${lean}deg) scaleY(${1 + lean / 50})` }} />
    </span>
  );
}

const CANDLES = 7;
export function LibraryRoom() {
  const t = useT();
  const { phone, spot, scale } = useRoom()!;
  const [, go] = useLocation();
  const lib = useLibrary().data;
  const exams = useExams().data;
  const study = useStudy().data;
  const ahead = useAhead().data;
  const beat = useBeat(3800);
  const [out, setOut] = useState(false);
  const [globe, setGlobe] = useState(0);
  const now = useMemo(() => currentUnit(lib), [lib]);
  const cases = useMemo<Bookcase[]>(
    () =>
      [...(lib?.groups ?? [])]
        .filter((g) => g.number !== null && g.units.some((u) => u.number !== null))
        .sort((a, b) => a.number! - b.number!)
        .slice(-5)
        .map((g) => ({
          id: String(g.number),
          label: [g.label, g.title].filter(Boolean).join(", "),
          files: g.units.reduce((n, u) => n + u.fileCount + u.noteCount, 0),
          units: g.units.filter((u) => u.number !== null).map((u) => ({ bound: isBound(u), now: u.id === now?.id })),
        })),
    [lib, now],
  );
  const last = useMemo(() => reads().find((r) => r.at < 0.97), []);
  const coming = (exams ?? []).filter((e) => daysUntil(e.startsAt) >= 0).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const next = coming[0];
  const left = next ? daysUntil(next.startsAt) : null;
  const due = ahead?.days[0]?.due ?? 0;
  const boxes = ahead ? [ahead.boxes.fresh, ahead.boxes.learning, ahead.boxes.known, ahead.boxes.solid] : [];
  const week = study?.days.slice(-CANDLES) ?? [];

  const objects: RoomObject[] = [];
  const [door, desk, read] = [spot.x < 700, spot.x === S.exams, spot.x === S.read];
  cases.forEach((c, i) => {
    const bound = c.units.filter((u) => u.bound).length;
    objects.push({
      id: `case-${c.id}`,
      x: caseX(i) + CASE / 2,
      y: FLOOR,
      w: CASE,
      h: 262,
      depth: D,
      label: c.label,
      value: t("room.library.case", { n: bound, m: c.units.length }),
      run: () => {
        const el = document.getElementById(`g-${c.id}`);
        if (el) el.scrollIntoView({ block: "center", behavior: calmMotion() ? "auto" : "smooth" });
        else go("/courses");
      },
      main: door && c.units.some((u) => u.now),
      className: "lib-case",
    });
  });
  const book = last ? { label: last.name.replace(/\.\w{1,5}$/, ""), value: t("room.library.left", { p: Math.round(last.at * 100) }), to: `/courses/${last.unitId}?f=${encodeURIComponent(`${last.root}:${last.path}`)}` } : now ? { label: now.title || now.label, value: now.label, to: `/courses/${now.id}` } : null;
  if (book) objects.push({ id: "book", x: TABLE - 28, y: FLOOR - 58, w: 96, h: 30, ...book, main: door, className: "lib-book" });
  if (!out)
    objects.push({
      id: "lights",
      x: TABLE + 62,
      y: FLOOR - 60,
      w: 44,
      h: 66,
      label: t("room.library.candles"),
      run: () => setOut(true),
      className: "lib-lights",
      children: candelabraTips(22, 0, 40, 3).map(([x, y], i) => <Flame key={i} x={x * scale} y={-y * scale - 4} k={scale} beat={beat + i * 2} />),
    });
  else objects.push({ id: "lights", x: TABLE + 62, y: FLOOR - 60, w: 44, h: 66, label: t("room.library.dark"), run: () => setOut(false) });

  /* The exams */
  if (next)
    objects.push({
      id: "next",
      x: DESK - 2,
      y: FLOOR - 72,
      w: 96,
      h: 88,
      label: next.title,
      value: `${fmtShortDate(next.startsAt)}, ${t(left === 0 ? "timeline.d0" : left === 1 ? "room.library.day1" : "room.library.days", { n: left! })}`,
      to: `/exams#exam-${next.id}`,
      main: desk,
      className: "lib-next",
      children: (
        <span className="lib-sheet">
          <b className="figure">{left}</b>
        </span>
      ),
    });
  if (coming.length > 1) objects.push({ id: "wait", x: BOARD + 94, y: FLOOR - 34, w: 188, h: 104, label: t("desk.others"), value: t("room.library.waiting", { n: coming.length - 1 }), to: "/exams", className: "room-flat" });
  objects.push({ id: "glass", x: GLASS, y: FLOOR - 24, w: 76, h: 130, label: t("room.library.sand"), value: left === null ? t("room.library.noExam") : t(left === 1 ? "room.library.day1" : "room.library.days", { n: left }), to: "/exams", main: desk, className: "room-flat" });
  objects.push({
    id: "globe",
    x: at(S.exams, 1132, 1),
    y: FLOOR,
    w: 76,
    h: 104,
    label: t("room.library.globe"),
    run: () => setGlobe((n) => (n >= 4 ? 0 : n + 1)),
    className: "lib-globe",
    children: <Globe turn={globe} />,
  });

  /* The candles of the week and the cards */
  week.forEach((d, i) => {
    const share = d.met ? 1 : Math.min(1, (d.cards / Math.max(1, study!.goal.cards) + d.quizzes / Math.max(1, study!.goal.quizzes)) / 2);
    const h = 18 + share * 30;
    objects.push({
      id: `wick-${d.date}`,
      x: BENCH + 24 + i * 20,
      y: FLOOR - 62,
      w: 17,
      h: h + 20,
      label: new Date(`${d.date}T12:00`).toLocaleDateString(document.documentElement.lang || "fr", { weekday: "long", day: "numeric" }),
      value: t("track.cell", { c: d.cards, q: d.quizzes }),
      to: "/revision",
      children: (
        <>
          <span className="lib-wax" style={{ height: h * scale }} data-lit={d.met || undefined} />
          {d.met && <Flame x={8.5 * scale} y={h * scale + 1} k={scale} beat={beat + i} />}
        </>
      ),
    });
  });
  if (ahead)
    objects.push(
      { id: "due", x: BENCH + 198, y: FLOOR - 60, w: 60, h: 54, label: t("room.library.cards"), value: t("rev.cardsLeft", { n: due }), to: "/revision", main: read },
      { id: "boxes", x: BENCH + 322, y: FLOOR - 62, w: 178, h: 62, label: t("deck.boxes"), value: t("room.library.known", { n: ahead.boxes.known + ahead.boxes.solid, m: Object.values(ahead.boxes).reduce((a, b) => a + b, 0) }), to: "/revision", main: read, className: "lib-boxes" },
    );

  const hour = hourName();
  const fold = [due > 0 && t("rev.cardsLeft", { n: due }), left !== null && left <= 60 && t(left === 1 ? "room.library.foldExam1" : "room.library.foldExam", { n: left })].filter(Boolean).join(", ");
  return (
    <Room
      id="school"
      world={WORLD}
      objects={objects}
      fold={fold && <span>{fold}</span>}
      layers={[
        { depth: 0, key: hour, draw: (g, a, b) => sky(g, a, b, hour, [820, -236, 70]) },
        { depth: 0.3, draw: wall },
        { depth: D, key: cases.map((c) => `${c.id}${c.files}${c.units.map((u) => `${+u.bound}${+u.now}`).join("")}`).join(), draw: (g) => shelves(g, cases) },
        {
          depth: 1,
          key: `${last?.at.toFixed(1)}/${left}/${coming.length}/${boxes.join()}/${due}`,
          draw: (g, a, b) => {
            floor(g, a, b);
            doorSide(g, last?.at ?? null);
            examSide(g, left, coming.length - 1);
            readSide(g, boxes, due);
            candleStick(g, DESK + 40, FLOOR - 100, 12, 5);
          },
        },
      ]}
    >
      <span className="lib-glow" data-at={read ? "read" : desk ? "desk" : phone ? "phone" : "door"} data-out={out || undefined} aria-hidden="true" />
      {out && (
        <span className="lib-dark" aria-hidden="true">
          {EYES.map(([x, y, d], i) => (
            <i key={i} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${d}s` }} data-shut={(beat + i) % 5 === 0 || undefined} />
          ))}
        </span>
      )}
    </Room>
  );
}
const EYES: [number, number, number][] = [
  [47, 44, 0.7],
  [58, 28, 1.5],
  [66, 57, 1.1],
  [81, 38, 2.3],
  [92, 60, 1.9],
];

/** A globe on its foot. Each push turns it by a quarter; after a whole turn it has something to show. */
function Globe({ turn }: { turn: number }) {
  const open = turn === 4;
  return (
    <svg viewBox="-38 -104 76 104" className="size-full overflow-visible" aria-hidden="true">
      <path d="M-24 0H24L14 -8H-14ZM-3 -8H3V-30H-3Z" fill="#4d433d" stroke="#0b0b0d" strokeWidth="1.300" />
      <path d="M-30 -62A30 30 0 0 0 30 -62" fill="none" stroke="#a58a5c" strokeWidth="4" />
      <path d="M-30 -62A30 30 0 0 0 30 -62" fill="none" stroke="#e2cd9f" strokeWidth="1" />
      <g>
        <path d="M-26 -62A26 26 0 0 0 26 -62Z" fill="#6b4a2b" stroke="#0b0b0d" strokeWidth="1.300" />
        <path d="M-20 -54H18M-14 -46H13M-22 -58H22" stroke="#2b1b0e" fill="none" />
      </g>
      {open && (
        <g className="lib-bottle">
          <path d="M-9 -62V-80Q-9 -84 -6 -86V-97H-1V-86Q2 -84 2 -80V-62Z" fill="#263a30" stroke="#0b0b0d" strokeWidth="1.200" />
          <path d="M-8 -78H1V-69H-8Z" fill="#e7dcc2" />
          <path d="M-7 -80V-64M-4.500 -96V-87" stroke="#9fc4af" strokeWidth="1" />
          <path d="M8 -62V-68M4.500 -62H11.500M4 -80Q4 -69 8 -69 12 -69 12 -80Z" fill="#d7263d" fillOpacity=".75" stroke="#f2ede3" strokeWidth="1" />
        </g>
      )}
      <g className="lib-lid" data-open={open || undefined}>
        <path d="M-26 -62A26 26 0 0 1 26 -62Z" fill="#8a6a3f" stroke="#0b0b0d" strokeWidth="1.300" />
        <g clipPath="url(#lib-half)" key={turn} className={turn ? "lib-spin" : undefined}>
          <path d="M-20 -78Q-8 -86 0 -76 -2 -66 -14 -66ZM6 -80Q18 -80 22 -70 16 -63 8 -68Z" fill="#3a2b1a" />
          <path d="M-60 -72Q-48 -80 -40 -70 -42 -64 -54 -64Z" fill="#3a2b1a" />
        </g>
        <path d="M-24 -72H24M-16 -82H16M-14 -62Q-14 -80 0 -88 14 -80 14 -62" stroke="#2b1b0e" fill="none" strokeWidth=".8" />
        <path d="M-22 -68Q-16 -84 -3 -87" stroke="#f0d9ac" fill="none" strokeWidth="1.400" />
      </g>
      <clipPath id="lib-half">
        <path d="M-26 -62A26 26 0 0 1 26 -62Z" />
      </clipPath>
    </svg>
  );
}
