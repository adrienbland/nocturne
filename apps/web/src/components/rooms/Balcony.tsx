import type { DailyContract, DeadlineItem } from "@nocturne/shared";
import { useEffect, useMemo, useState } from "react";
import { useT } from "../../i18n";
import { daysUntil, fmtShortDate, todayLocal } from "../../lib/date";
import { moonPhase, moonPhaseName } from "../../lib/moon";
import { usePrefs } from "../../lib/prefs";
import { useDeadlines, useHabits, useToday } from "../../lib/queries";
import { splitTitle } from "../../lib/titles";
import { lastSevenDays } from "../Habits";
import { arch, disc, fill, hatch, masonry, poly, rect, rng, shade, stroke, T, type G } from "../realm/sanctuary/pen";
import { candleStick, chain, plank, post, table } from "../realm/sanctuary/parts";
import { sheet } from "../realm/sanctuary/rooms/kit";
import { BalconyMoon } from "../realm/moon/BalconyMoon";
import { useTown } from "../realm/moon/place";
import { openNight } from "../realm/secrets/overlays";
import { citadel, heaven, mist, range, road, wood } from "./country";
import { Lantern } from "./lantern";
import { useHere } from "../home/awake";
import { at, Room, useBeat, useRoom, type RoomObject } from "./Room";

/**
 * Today: the balcony under the moon. One lantern per thing due today, out once it is done; tonight's
 * moon, its ring the way to the next level. Along the terrace: the stair of the months (Timeline),
 * the notices (Contracts), the milestones over the road (Deadlines), the seven bells (Habits).
 */
const WORLD = 1840;
const RAIL = -76;
/** Where each page looks. */
const S = { home: 0, stair: 460, notices: 920, stones: 1380, bells: 1840 };
/** Her middle and her radius: over the citadel at home, smaller and aside on the way along the terrace. */
type Disc = [x: number, y: number, r: number];
const MOON: Record<"home" | "way" | "phone" | "phoneWay", Disc> = { home: [952, -150, 156], way: [1086, -126, 62], phone: [426, -112, 92], phoneWay: [440, -112, 46] };
/** The sky turns by a quarter of a degree a minute: it is cut again every ten. */
function useTenMinutes() {
  const now = () => Math.floor(Date.now() / 600_000) * 600_000;
  const [t, setT] = useState(now);
  useEffect(() => {
    const id = setInterval(() => setT(now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return t;
}

/** The balustrade, all along; the furniture stands in front of it. */
function terrace(g: G, x0: number, x1: number) {
  const r = rng(3);
  fill(g, rect(x0, -12, x1 - x0, 12), "#3a393f");
  masonry(g, x0, -12, x1 - x0, 12, { row: 12, seed: 4, fill: "#38373d" });
  stroke(g, [x0, -12, x1, -12], T.bone, 1.2);
  for (let x = Math.ceil(x0 / 26) * 26; x < x1; x += 26) {
    if (((x / 26) % 9) + 9 === 9 || (x / 26) % 9 === 0) continue;
    // A baluster: two bellies and a neck.
    const p = new Path2D();
    const y = -12;
    p.moveTo(x - 7, y);
    p.lineTo(x - 7, y - 4);
    p.lineTo(x - 4, y - 7);
    p.bezierCurveTo(x - 11, y - 16, x - 9, y - 25, x - 3.4, y - 33);
    p.bezierCurveTo(x - 2.6, y - 38, x - 3, y - 42, x - 4, y - 45);
    p.lineTo(x - 7, y - 47);
    p.lineTo(x - 7, y - 53);
    p.lineTo(x + 7, y - 53);
    p.lineTo(x + 7, y - 47);
    p.lineTo(x + 4, y - 45);
    p.bezierCurveTo(x + 3, y - 42, x + 2.6, y - 38, x + 3.4, y - 33);
    p.bezierCurveTo(x + 9, y - 25, x + 11, y - 16, x + 4, y - 7);
    p.lineTo(x + 7, y - 4);
    p.lineTo(x + 7, y);
    p.closePath();
    fill(g, p, "#3f3e45", "#0b0b0d", 1.4);
    hatch(g, p, [x - 11, y - 52, 22, 52], { a: 1.2, gap: 2.2, w: 0.8, c: "#17171a" });
    stroke(g, [x + 6.4, y - 52, x + 6.4, y - 47.500, x + 3.4, y - 45, x + 2.4, y - 35, x + 6, y - 26, x + 7.8, y - 18, x + 5.6, y - 10, x + 3.4, y - 7, x + 6.4, y - 4], T.bone, 1);
  }
  for (let x = Math.ceil(x0 / 234) * 234; x < x1; x += 234) {
    const b = rect(x - 17, RAIL + 8, 34, -RAIL - 8);
    fill(g, b, "#47464d", "#0b0b0d", 1.4);
    shade(g, x - 17, RAIL + 8, 34, 70, "left", { gap: 2, w: 1.3, fade: 1.12, c: "#17171a" });
    const m = arch(x - 9, -18, 18, 38, 0.8);
    fill(g, m, "#2b2a30", "#0b0b0d", 1);
    hatch(g, m, [x - 9, -56, 18, 38], { a: 0.8, gap: 2.4, w: 0.7 });
    stroke(g, [x + 17, RAIL + 9, x + 17, -12], T.bone, 1.1);
  }
  // The rail.
  fill(g, rect(x0, RAIL, x1 - x0, 11), "#56545b", "#0b0b0d", 1.4);
  for (let x = x0; x < x1; x += 60 + r() * 90) stroke(g, [x, RAIL + 1, x - 2, RAIL + 10], "#1d1c21", 1);
  hatch(g, rect(x0, RAIL + 5, x1 - x0, 6), [x0, RAIL + 5, x1 - x0, 6], { a: 0.9, gap: 3, w: 0.7, c: "#1d1c21" });
  stroke(g, [x0, RAIL + 0.6, x1, RAIL + 0.6], "#f2ede3", 1.5);
}

/** Twelve steps, one a month from September. */
const STEP = 32;
const stairX = at(S.stair, 690, 1);
export const schoolMonth = (d = new Date()) => (d.getMonth() + 4) % 12;
function stair(g: G) {
  for (let i = 11; i >= 0; i--) {
    const x = stairX + i * STEP;
    const h = 16 + i * 9.5;
    const now = i === schoolMonth();
    const past = i < schoolMonth();
    const b = rect(x, -h, STEP + 1, h);
    fill(g, b, past ? "#6b6870" : now ? "#77747a" : "#232228", "#0b0b0d", 1.2);
    if (past || now) shade(g, x, -h, STEP, h, "bottom", { gap: 2.4, w: 1.2, fade: 1.06, c: "#26252b" });
    else hatch(g, b, [x, -h, STEP, h], { a: 0.95, gap: 4, w: 0.8, c: "#4a4950" });
    fill(g, rect(x - 3, -h - 4, STEP + 4, 5), past || now ? "#a29c92" : "#34343a", "#0b0b0d", 1);
    stroke(g, [x - 3, -h - 4, x + STEP, -h - 4], past || now ? "#f2ede3" : "#8f887b", 1.3);
  }
}
/** A board of notices, one sheet a contract; the seal comes when it is kept. */
const boardX = at(S.notices, 680, 1);
function notices(g: G, list: DailyContract[]) {
  const [w, h] = [400, 146];
  for (const x of [boardX + 12, boardX + w - 22]) post(g, x, -164, 11, 164, 4);
  plank(g, boardX - 10, -168, w + 20, 9, 5);
  const back = rect(boardX, -158, w, h - 26);
  fill(g, back, "#2f2925", "#0b0b0d", 1.4);
  hatch(g, back, [boardX, -158, w, h - 26], { a: 0.04, gap: 5, w: 0.9, c: "#1a1613" });
  shade(g, boardX, -158, w, 40, "top", { gap: 2, w: 1.4, fade: 1.2, c: "#0d0b0a" });
  // Nothing to keep today: what the last ones left behind, a few nails and a torn corner.
  if (!list.length) {
    for (const [dx, dy] of [[58, -132], [139, -120], [214, -136], [286, -118], [351, -131]] as const) fill(g, disc(boardX + dx, dy, 2.6), "#8d8a92", "#0b0b0d", 1);
    fill(g, poly([boardX + 129, -128, boardX + 156, -124, boardX + 147, -112, boardX + 139, -115, boardX + 131, -106]), "#8f866f", "#0b0b0d", 1);
  }
  const shown = list.slice(0, 9);
  const step = Math.min(74, (w - 50) / Math.max(1, shown.length));
  shown.forEach((c, i) => {
    const big = c.priority <= 2 ? 1.14 : 1;
    sheet(g, boardX + 44 + i * step, -150 + ((i * 37) % 11), 44 * big, 62 * big, (((i * 53) % 9) - 4) / 55, i + 3, { seal: c.completed, tone: c.completed ? "#8f866f" : c.priority === 1 ? "#efe4c8" : "#cfc3a8" });
  });
}
/** Milestones: the next ones due, tall when they are close. */
const stonesX = at(S.stones, 700, 1);
function milestone(g: G, x: number, h: number, late: boolean, near: boolean) {
  const p = arch(x - 21, 0, 42, h, 0.55);
  fill(g, p, near ? "#5b5960" : "#2b2a30", "#0b0b0d", 1.6);
  if (near) shade(g, x - 21, -h, 42, h, "left", { gap: 2.2, w: 1.4, fade: 1.12, c: "#1d1c21" });
  else hatch(g, p, [x - 21, -h, 42, h], { a: 0.95, gap: 3.2, w: 0.8, c: "#5d5a60" });
  g.strokeStyle = late ? "#ef4640" : near ? "#f2ede3" : "#a8a39a";
  g.lineWidth = late ? 2 : 1.3;
  g.stroke(arch(x - 21, 0, 42, h, 0.55));
  fill(g, poly([x - 30, 0, x - 24, -7, x + 25, -7, x + 31, 0]), "#38373d", "#0b0b0d", 1);
}
/** The frame of the seven bells. */
const bellsX = at(S.bells, 670, 1);
const BELL = 60;
function belfry(g: G) {
  const w = BELL * 7 + 20;
  for (const x of [bellsX - 14, bellsX + w - 6]) post(g, x, -166, 14, 166, 6);
  plank(g, bellsX - 30, -172, w + 60, 13, 7);
  for (let i = 0; i < 7; i++) chain(g, bellsX + 40 + i * BELL, -158, bellsX + 40 + i * BELL, -132);
}
function Bell({ held, some, today }: { held: boolean; some: boolean; today: boolean }) {
  const line = today ? "#D7263D" : held ? "#f2ede3" : "#8f887b";
  return (
    <svg viewBox="-24 -54 48 58" className="size-full overflow-visible" aria-hidden="true">
      <path d="M-20 0C-14 -6 -15 -16 -13 -28 -11 -40 -6 -44 0 -45 6 -44 11 -40 13 -28 15 -16 14 -6 20 0Z" fill={held ? "#a58a5c" : some ? "#4a4130" : "#141417"} stroke={line} strokeWidth="1.500" strokeDasharray={held || some ? undefined : "3 2.500"} />
      {held && <path d="M-12 -4C-8 -14 -9 -30 -4 -40M-7 -4C-4 -14 -5 -28 -1 -41" stroke="#f2dfb0" fill="none" />}
      {(held || some) && <path d="M6 -3C5 -16 6 -28 4 -40M10 -3C8 -14 9 -26 7 -36M13.500 -3C11 -10 12 -20 10.500 -30" stroke="#2b2114" strokeWidth="1.300" fill="none" />}
      <circle cy="2.500" r="3.600" fill={held ? "#e2cd9f" : "#26262b"} stroke={line} strokeWidth=".8" />
      <path d="M-4 -46a4 4 0 1 1 8 0" fill="none" stroke={line} strokeWidth="1.600" />
    </svg>
  );
}
/** Pots, a book and a candle on the ledge: somebody lives here. */
function odds(g: G) {
  table(g, at(0, -250, 1), 0, 120, 44, 2);
  candleStick(g, at(S.notices, 1120, 1), RAIL, 13, 5);
}

type Due = { id: string; label: string; done: boolean; late: boolean; to: string; soon: boolean };
/** What today asks for: its contracts, and the deadlines that have come. */
export function dueToday(contracts: DailyContract[], deadlines: DeadlineItem[]): Due[] {
  return [
    ...deadlines.filter((d) => !d.completed && daysUntil(d.dueAt) <= 0).map((d) => ({ id: d.id, label: splitTitle(d.title)[0], done: false, late: daysUntil(d.dueAt) < 0, soon: true, to: "/deadlines" })),
    ...contracts.map((c) => ({ id: c.id, label: c.title, done: c.completed, late: false, soon: c.priority === 1, to: "/contracts" })),
  ];
}

export function Balcony() {
  const t = useT();
  const { bloodmoon, lang } = usePrefs();
  const { phone, spot, scale } = useRoom()!;
  const day = useToday().data;
  const deadlines = useDeadlines().data ?? day?.deadlines;
  const habits = useHabits().data ?? day?.habits;
  const beat = useBeat(4200, useHere());
  const town = useTown();
  const minute = useTenMinutes();
  const contracts = day?.contracts ?? [];
  const due = dueToday(contracts, day?.deadlines ?? []);
  const left = due.filter((d) => !d.done);
  const p = day?.profile;
  const minutes = day?.focus.minutesToday ?? 0;
  const next = useMemo(() => (deadlines ?? []).filter((d) => !d.completed).sort((a, b) => a.dueAt.localeCompare(b.dueAt)).slice(0, 6), [deadlines]);

  const objects: RoomObject[] = [];
  /* The moon */
  const home = spot.x === 0;
  const [moonX, moonY, r] = MOON[phone ? (home ? "phone" : "phoneWay") : home ? "home" : "way"];
  objects.push({
    id: "moon",
    x: moonX,
    y: moonY + r,
    w: r * 2,
    h: r * 2,
    depth: 0.05,
    label: t(`moon.${moonPhaseName(moonPhase())}`),
    value: p && t("room.balcony.level", { n: p.level, m: p.nextLevelEssence - p.essence }),
    run: openNight,
    main: true,
    className: "room-moon",
    children: <BalconyMoon r={r * scale} x={moonX * scale} y={moonY * scale} level={p ? p.essence / p.nextLevelEssence : 0} blood={bloodmoon} beat={beat} />,
  });
  /* The lanterns */
  const word = left.length ? t(left.length === 1 ? "room.balcony.one" : "room.balcony.many", { n: left.length }) : t(due.length ? "room.balcony.done" : "room.balcony.none");
  if (phone) {
    const row = due.length ? due.slice(0, 6) : [null];
    if (home)
      objects.push({
        id: "due",
        x: 22 + row.length * 25,
        y: RAIL + 2,
        w: row.length * 50 - 6,
        h: 66,
        label: t("room.balcony.due"),
        value: word,
        to: "/contracts",
        main: true,
        className: "room-lanterns",
        children: row.map((d, i) => (
          <span key={i} className="w-[34px]">
            <Lantern lit={!!d && !d.done} tone={d?.late ? "#ef4640" : undefined} beat={beat + i * 4} />
          </span>
        )),
      });
  } else {
    const seats = 16;
    const gap = Math.min(76, 1040 / Math.max(1, Math.min(due.length, seats)));
    due.slice(0, seats).forEach((d, i) => {
      const more = i === seats - 1 && due.length > seats;
      objects.push({
        id: d.id,
        x: 26 + i * gap,
        y: RAIL + 2,
        w: 42,
        h: 65,
        label: more ? t("room.balcony.more", { n: due.length - seats + 1 }) : d.label,
        value: more ? undefined : t(d.done ? "room.balcony.out" : d.late ? "room.balcony.late" : "room.balcony.lit"),
        to: d.to,
        children: <Lantern lit={!d.done} tone={d.late ? "#ef4640" : undefined} beat={beat + i * 4} />,
      });
    });
    if (!due.length) objects.push({ id: "none", x: 26, y: RAIL + 2, w: 42, h: 65, label: t("room.balcony.due"), value: word, to: "/contracts", children: <Lantern lit={false} /> });
  }
  /* The stair */
  const m = schoolMonth();
  objects.push({
    id: "month",
    x: stairX + m * STEP + STEP / 2,
    y: -20 - m * 9.5,
    w: 26,
    h: 41,
    label: new Date().toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", { month: "long" }),
    value: t("room.balcony.month", { n: m + 1 }),
    to: "/timeline",
    main: spot.x === S.stair,
    children: <Lantern lit beat={beat + 1} />,
  });
  /* The notices */
  const open = contracts.filter((c) => !c.completed).length;
  objects.push({ id: "board", x: boardX + 200, y: -26, w: 400, h: 130, label: t("contracts.title"), value: t("room.balcony.board", { n: open, m: contracts.length - open }), to: "/contracts", main: spot.x === S.notices, className: "room-flat" });
  /* The milestones */
  next.forEach((d, i) => {
    const n = daysUntil(d.dueAt);
    objects.push({
      id: `stone-${d.id}`,
      x: stonesX + i * 74,
      y: 0,
      w: 46,
      h: stoneH(i),
      label: splitTitle(d.title)[0],
      value: `${fmtShortDate(d.dueAt)}, ${n < 0 ? t("room.balcony.late") : t("room.balcony.days", { n })}`,
      to: "/deadlines",
      main: spot.x === S.stones && i < 3,
      children: spot.x === S.stones && <span className={`figure absolute inset-x-0 top-[30%] text-center text-[24px] ${n < 0 ? "text-loss-500" : n > 14 ? "text-ivory-300" : "text-ivory-50"}`}>{Math.abs(n)}</span>,
    });
  });
  /* The bells */
  const days = lastSevenDays();
  days.forEach((d, i) => {
    const key = todayLocal(d);
    const asked = (habits ?? []).filter((h) => h.createdOn <= key);
    const kept = asked.filter((h) => h.completedDates.includes(key)).length;
    objects.push({
      id: `bell-${key}`,
      x: bellsX + 40 + i * BELL,
      y: -78,
      w: 46,
      h: 56,
      label: d.toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", { weekday: "long", day: "numeric" }),
      value: asked.length ? t("room.balcony.bell", { n: kept, m: asked.length }) : t("room.balcony.nobell"),
      to: "/habits",
      main: spot.x === S.bells && i > 3,
      className: "room-bell",
      children: <Bell held={kept > 0 && kept === asked.length} some={kept > 0} today={i === 6} />,
    });
  });

  const windows = Math.min(40, 4 + Math.round(minutes / 10));
  return (
    <Room
      id="today"
      world={WORLD}
      objects={objects}
      fold={due.length > 0 && <span className={left.some((d) => d.late) ? "text-loss-500" : ""}>{word}</span>}
      layers={[
        { depth: 0, key: `${minute}/${town.lat}/${town.lon}/${moonX}/${bloodmoon}`, draw: (g, a, b) => heaven(g, a, b, { ms: minute, place: town, moon: [moonX, moonY, r], red: bloodmoon }) },
        {
          depth: 0.12,
          draw: (g, a, b) => {
            range(g, a, b, -90, 2.1, 78, "#1c1c21", "#09090b", "#54525a");
            mist(g, a, b, -84, 44, "26,26,31", 4);
            range(g, a, b, -72, 5.4, 48, "#151519", "#060607", "#47454c");
          },
        },
        {
          depth: 0.36,
          key: `${windows}`,
          draw: (g, a, b) => {
            citadel(g, at(S.home, 842, 0.36), -88, 1, windows);
            citadel(g, at(S.bells, 420, 0.36), -80, 0.7, 9);
            mist(g, a, b, -70, 34, "18,18,22", 9);
            wood(g, a, b, -72, 8, 36);
            road(g, at(S.stones, 900, 0.36), 0, -92, 3);
          },
        },
        {
          depth: 1,
          key: `${contracts.map((c) => `${c.id.slice(0, 4)}${c.completed}${c.priority}`).join()}/${next.map((d) => `${d.id.slice(0, 4)}${daysUntil(d.dueAt)}`).join()}/${m}`,
          draw: (g, a, b) => {
            terrace(g, a, b);
            odds(g);
            stair(g);
            notices(g, contracts);
            next.forEach((d, i) => milestone(g, stonesX + i * 74, stoneH(i), daysUntil(d.dueAt) < 0, daysUntil(d.dueAt) <= 14));
            belfry(g);
          },
        },
      ]}
    />
  );
}
const stoneH = (i: number) => 128 - i * 11;
