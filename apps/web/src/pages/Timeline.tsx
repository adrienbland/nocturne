import type { TimelineItem, TimelineKind } from "@nocturne/shared";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Icon } from "../components/Icon";
import { WeekTimetable } from "../components/School";
import { YearWheel } from "../components/home/YearWheel";
import { YearPath } from "../components/YearPath";
import { Empty, LoadError, PageHeader, Segmented, Skeleton, Tabs } from "../components/ui";
import { plain, splitTitle } from "../lib/titles";
import { useT, type MessageKey } from "../i18n";
import { getPrefs } from "../lib/prefs";
import { useLibrary, useTimeline } from "../lib/queries";
import { useMenu } from "../components/ContextMenu";
import { copyText, type MenuEntry } from "../lib/menu";
import { downloadIcs } from "../lib/ics";

/* ── geometry ─────────────────────────────────────────────── */

const DAY = 86_400_000;
const ZOOMS = [
  { key: "semester", px: 7 },
  { key: "month", px: 22 },
  { key: "week", px: 64 },
] as const;
const LANES: TimelineKind[] = ["exam", "deadline", "unit", "boss"];
const ROW = 46; // px per stacked row inside a lane
const HEADER = 64;
const UNIT_PAD = 22; // room for the lane title above the block rows

const locale = () => (getPrefs().lang === "fr" ? "fr-FR" : "en-GB");
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const parse = (s: string) => (s.length === 10 ? new Date(`${s}T00:00:00`).getTime() : Date.parse(s));
const daysFromToday = (t: number) => Math.round((startOfDay(t) - startOfDay(Date.now())) / DAY);

interface Placed {
  item: TimelineItem;
  x: number;
  w: number;
  row: number;
  /** Other items on the same day, shown with this one. */
  others: TimelineItem[];
}

/**
 * Prosits: one row per block, each bar cut where the next one starts (an aller often falls on
 * the previous retour's day).
 */
function packUnits(items: TimelineItem[], x0: number, px: number): { placed: Placed[]; rows: number } {
  const groups = [...new Set(items.map((i) => i.group ?? -1))].sort((a, b) => b - a);
  const placed: Placed[] = [];
  for (const [row, g] of groups.entries()) {
    const own = items.filter((i) => (i.group ?? -1) === g).sort((a, b) => parse(a.start) - parse(b.start));
    own.forEach((item, k) => {
      const s = parse(item.start);
      const e = item.end ? parse(item.end) : s;
      const x = ((startOfDay(s) - x0) / DAY) * px;
      let w = ((startOfDay(e) - startOfDay(s)) / DAY + 1) * px;
      const next = own[k + 1];
      if (next) w = Math.min(w, ((startOfDay(parse(next.start)) - x0) / DAY) * px - x - 3);
      placed.push({ item, x, w: Math.max(w, 18), row, others: [] });
    });
  }
  return { placed, rows: Math.max(groups.length, 1) };
}

/** Greedy row packing so markers and labels on close dates never overlap; same-day items share one marker. */
function pack(all: TimelineItem[], x0: number, px: number, labelPx: (i: TimelineItem) => number): { placed: Placed[]; rows: number } {
  const byDay = new Map<number, TimelineItem[]>();
  for (const i of all) {
    const d = startOfDay(parse(i.start));
    byDay.set(d, [...(byDay.get(d) ?? []), i]);
  }
  const items = [...byDay.values()].map((list) => list.sort((a, b) => Number(a.done) - Number(b.done)));
  const rowsEnd: number[] = [];
  const placed = items.map(([first, ...others]) => {
    const item = first!;
    const s = parse(item.start);
    const e = item.end ? parse(item.end) : s;
    const x = ((startOfDay(s) - x0) / DAY) * px + (item.kind === "unit" ? 0 : px / 2);
    const w = item.kind === "unit" ? Math.max(((startOfDay(e) - startOfDay(s)) / DAY + 1) * px, 18) : 0;
    const extent = Math.max(w, labelPx(item) + (others.length ? 28 : 0));
    let row = rowsEnd.findIndex((end) => end < x - 8);
    if (row < 0) {
      row = rowsEnd.length;
      rowsEnd.push(0);
    }
    rowsEnd[row] = x + extent;
    return { item, x, w, row, others };
  });
  return { placed, rows: Math.max(rowsEnd.length, 1) };
}

/* ── page ─────────────────────────────────────────────────── */

type View = "year" | "path" | "week" | "calendar";

export function TimelinePage() {
  const t = useT();
  const [, navigate] = useLocation();
  const view = (new URLSearchParams(useSearch()).get("v") as View | null) ?? "year";
  const views: [View, string][] = [
    ["year", t("sky.yearTab")],
    ["path", t("path.view.path")],
    ["week", t("path.view.week")],
    ["calendar", t("path.view.calendar")],
  ];
  return (
    <>
      <PageHeader title={t("nav.timeline")} lead={t(view === "year" ? "sky.yearLead" : "path.lead")} />
      <Tabs
        label={t("path.views")}
        value={view}
        options={views}
        onChange={(v) => navigate(v === "year" ? "/timeline" : `/timeline?v=${v}`, { replace: true })}
      />
      {view === "year" ? <YearWheel /> : view === "path" ? <YearPath /> : view === "week" ? <WeekTimetable /> : <CalendarView />}
    </>
  );
}

function CalendarView() {
  const t = useT();
  const tl = useTimeline();
  const [zoom, setZoom] = useState(1);
  const [hidden, setHidden] = useState<Set<TimelineKind>>(new Set());
  const [showDone, setShowDone] = useState(false);
  const [focus, setFocus] = useState<TimelineItem | null>(null);
  const [pinned, setPinned] = useState<TimelineItem | null>(null);
  const lib = useLibrary();
  const scroller = useRef<HTMLDivElement>(null);
  const px = ZOOMS[zoom]!.px;

  const all = tl.data ?? [];
  const visible = all.filter((i) => !hidden.has(i.kind) && (showDone || !i.done || i.kind === "unit" || daysFromToday(parse(i.start)) >= -14));

  // Range: one month before the earliest thing (or today) to two months after the latest.
  const range = useMemo(() => {
    const today = startOfDay(Date.now());
    const times = all.flatMap((i) => [parse(i.start), i.end ? parse(i.end) : parse(i.start)]);
    const min = Math.min(today - 30 * DAY, ...times);
    const max = Math.max(today + 120 * DAY, ...times);
    const a = new Date(min);
    const b = new Date(max);
    return { from: new Date(a.getFullYear(), a.getMonth() - 1, 1).getTime(), to: new Date(b.getFullYear(), b.getMonth() + 2, 1).getTime() };
  }, [all]);
  const days = Math.round((range.to - range.from) / DAY);
  const width = days * px;
  const xOf = (time: number) => ((startOfDay(time) - range.from) / DAY) * px;
  const todayX = xOf(Date.now()) + px / 2;

  const lanes = LANES.filter((k) => !hidden.has(k)).map((kind) => {
    const items = visible.filter((i) => i.kind === kind);
    const { placed, rows } = kind === "unit" ? packUnits(items, range.from, px) : pack(items, range.from, px, (i) => 34 + Math.min(i.title.length, 34) * 7.2);
    return { kind, placed, rows, count: items.length, pad: kind === "unit" ? UNIT_PAD : 0 };
  });

  // Keep the date under the viewport centre when zooming; start on today.
  const centre = useRef<number | null>(null);
  const zoomTo = (z: number) => {
    const el = scroller.current;
    if (el) centre.current = (el.scrollLeft + el.clientWidth / 2) / px;
    setZoom(Math.max(0, Math.min(ZOOMS.length - 1, z)));
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !tl.data) return;
    if (centre.current === null) el.scrollLeft = todayX - el.clientWidth * 0.3;
    else el.scrollLeft = centre.current * px - el.clientWidth / 2;
    centre.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [px, Boolean(tl.data)]);
  const goToday = () => scroller.current?.scrollTo({ left: todayX - scroller.current.clientWidth * 0.3, behavior: "smooth" });

  // Drag to pan with a mouse; touch and trackpads scroll natively.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let start: { x: number; left: number } | null = null;
    let moved = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      start = { x: e.clientX, left: el.scrollLeft };
      moved = false;
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      if (Math.abs(dx) > 4) {
        moved = true;
        el.style.cursor = "grabbing";
      }
      el.scrollLeft = start.left - dx;
    };
    const up = () => {
      start = null;
      el.style.cursor = "";
    };
    const click = (e: MouseEvent) => {
      if (moved) {
        e.stopPropagation();
        e.preventDefault();
        moved = false;
      }
    };
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoomTo(zoom + (e.deltaY < 0 ? 1 : -1));
      } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && !e.shiftKey) {
        // Vertical wheel scrolls the timeline horizontally.
        el.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    el.addEventListener("click", click, true);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      el.removeEventListener("click", click, true);
      el.removeEventListener("wheel", wheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, Boolean(tl.data)]);

  const months = useMemo(() => {
    const out: { x: number; w: number; label: string; year: number; current: boolean }[] = [];
    const d = new Date(range.from);
    const now = new Date();
    while (d.getTime() < range.to) {
      const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      out.push({
        x: xOf(d.getTime()),
        w: ((next.getTime() - d.getTime()) / DAY) * px,
        label: new Intl.DateTimeFormat(locale(), { month: "long" }).format(d),
        year: d.getFullYear(),
        current: d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(),
      });
      d.setMonth(d.getMonth() + 1);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, px]);

  const shown = pinned ?? focus;
  const upcoming = visible.filter((i) => i.kind !== "unit" && !i.done && daysFromToday(parse(i.start)) >= 0).slice(0, 12);
  const laneLabel: Record<TimelineKind, MessageKey> = {
    exam: "timeline.lane.exam",
    deadline: "timeline.lane.deadline",
    unit: "timeline.lane.unit",
    boss: "timeline.lane.boss",
  };

  return (
    <>
      {tl.isError ? (
        <LoadError onRetry={() => void tl.refetch()} />
      ) : !tl.data ? (
        <Skeleton className="h-80" />
      ) : (
        <>
          {/* Controls */}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {LANES.map((k) => {
              const on = !hidden.has(k);
              const n = all.filter((i) => i.kind === k).length;
              return (
                <button
                  key={k}
                  aria-pressed={on}
                  onClick={() => setHidden((h) => (h.has(k) ? new Set([...h].filter((x) => x !== k)) : new Set([...h, k])))}
                  className={on ? "pill-line" : "pill-ghost text-ivory-500 line-through"}
                >
                  <span className={on ? "" : "opacity-40"}>
                    <LaneSwatch kind={k} />
                  </span>
                  {t(laneLabel[k])}
                  <span className="num text-xs font-normal text-ivory-400">{n}</span>
                </button>
              );
            })}
            <button aria-pressed={showDone} onClick={() => setShowDone((v) => !v)} className={showDone ? "pill-ivory" : "pill-ghost text-ivory-400"}>
              {t("timeline.showDone")}
            </button>
            <div className="flex items-center gap-2 md:ml-auto">
              <Segmented label={t("path.view.calendar")} value={zoom} options={ZOOMS.map((z, i) => [i, t(`timeline.zoom.${z.key}` as MessageKey)] as const)} onChange={zoomTo} />
              <button className="pill-ghost" onClick={goToday}>
                {t("timeline.today")}
              </button>
            </div>
          </div>

          {!all.length ? (
            <Empty
              action={
                <Link href="/exams" className="pill-red">
                  {t("exams.add")}
                </Link>
              }
            >
              {t("timeline.empty")}
            </Empty>
          ) : (
            <div className="panel overflow-hidden">
              <div className="flex">
                {/* Lane labels (sticky column) */}
                <div className="hidden w-32 shrink-0 border-r border-ink-700 sm:block" aria-hidden="true">
                  <div style={{ height: HEADER }} />
                  {lanes.map((l) => (
                    <div
                      key={l.kind}
                      className="relative border-t border-ink-800 px-4 pt-3 text-[13px] text-ivory-300"
                      style={{ height: l.rows * ROW + 16 + l.pad }}
                    >
                      <span className="flex items-center gap-2">
                        <LaneSwatch kind={l.kind} />
                        {t(laneLabel[l.kind])}
                      </span>
                      {l.kind === "unit" &&
                        [...new Set(l.placed.map((p) => p.item.group))].map((g, row) =>
                          g === null || g === undefined ? null : (
                            <span key={g} className="num absolute right-3 text-xs text-ivory-500" style={{ top: 8 + UNIT_PAD + row * ROW + 7 }}>
                              {t("timeline.block", { n: g })}
                            </span>
                          ),
                        )}
                    </div>
                  ))}
                </div>

                {/* Scrollable band */}
                <div
                  ref={scroller}
                  className="timeline-scroll relative min-w-0 flex-1 cursor-grab select-none overflow-x-auto overflow-y-hidden"
                  tabIndex={0}
                  aria-label={t("nav.timeline")}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowRight") scroller.current!.scrollLeft += px * 7;
                    if (e.key === "ArrowLeft") scroller.current!.scrollLeft -= px * 7;
                    if (e.key === "+" || e.key === "=") zoomTo(zoom + 1);
                    if (e.key === "-") zoomTo(zoom - 1);
                  }}
                >
                  <div className="relative" style={{ width, height: HEADER + lanes.reduce((a, l) => a + l.rows * ROW + 16 + l.pad, 0) }}>
                    {/* Months: engraved names behind everything */}
                    {months.map((m) => (
                      <div key={`${m.year}-${m.label}`} className="absolute inset-y-0 border-l border-ink-700/70" style={{ left: m.x, width: m.w }}>
                        <div className="sticky left-0 inline-flex items-baseline gap-2 px-3 pt-2.5">
                          <span className={`title text-[15px] capitalize ${m.current ? "text-ivory-50" : "text-ivory-300"}`}>{m.label}</span>
                          <span className="num text-xs text-ivory-500">{m.year}</span>
                        </div>
                        {px >= 7 && (
                          <span
                            aria-hidden="true"
                            className="month-engraving pointer-events-none absolute bottom-2 left-3 whitespace-nowrap capitalize"
                            style={{ fontSize: Math.min(m.w / (m.label.length * 0.9), 120) }}
                          >
                            {m.label}
                          </span>
                        )}
                      </div>
                    ))}

                    <DayTicks from={range.from} days={days} px={px} />

                    {/* Lanes */}
                    {(() => {
                      let y = HEADER;
                      return lanes.map((l) => {
                        const top = y;
                        y += l.rows * ROW + 16 + l.pad;
                        return (
                          <div key={l.kind} className="absolute inset-x-0 border-t border-ink-800" style={{ top, height: l.rows * ROW + 16 + l.pad }}>
                            {l.placed.map((p) => (
                              <Marker
                                key={p.item.id}
                                p={l.pad ? { ...p, row: p.row + l.pad / ROW } : p}
                                px={px}
                                active={shown?.id === p.item.id}
                                onFocus={() => setFocus(p.item)}
                                onBlur={() => setFocus(null)}
                                onPick={() => setPinned((cur) => (cur?.id === p.item.id ? null : p.item))}
                              />
                            ))}
                          </div>
                        );
                      });
                    })()}

                    {/* Today */}
                    <div className="pointer-events-none absolute inset-y-0 z-[1]" style={{ left: todayX }}>
                      <div className="absolute inset-y-0 -left-px w-[2px] bg-crimson-500" />
                      <div className="absolute -left-[13px] top-[34px] grid size-[26px] place-items-center rounded-full border border-crimson-500 bg-ink-950">
                        <svg viewBox="0 0 16 16" className="size-3.5 text-crimson-500" aria-hidden="true">
                          <path d="M10.8 2.2a6 6 0 1 0 3 8.6A5 5 0 0 1 10.8 2.2Z" fill="currentColor" />
                        </svg>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Cartouche: details of the hovered / pinned item */}
              <Cartouche
                item={shown}
                others={shown ? (lanes.flatMap((l) => l.placed).find((p) => p.item.id === shown.id)?.others ?? []) : []}
                pinned={Boolean(pinned)}
                onClose={() => setPinned(null)}
                onPick={setPinned}
              />
            </div>
          )}

          <Undated groups={lib.data?.groups ?? []} />
          {upcoming.length > 0 && <Upcoming items={upcoming} />}
        </>
      )}
    </>
  );
}

/* ── pieces ───────────────────────────────────────────────── */

function LaneSwatch({ kind }: { kind: TimelineKind }) {
  const cls: Record<TimelineKind, string> = {
    exam: "size-2.5 rounded-full bg-crimson-500",
    deadline: "size-2 rotate-45 bg-ivory-100",
    unit: "h-1.5 w-3.5 rounded-sm border border-ivory-400",
    boss: "size-2.5 rounded-[3px] border border-ember-400",
  };
  return <span aria-hidden="true" className={`inline-block shrink-0 ${cls[kind]}`} />;
}

function DayTicks({ from, days, px }: { from: number; days: number; px: number }) {
  const ticks: ReactNode[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(from + i * DAY + 12 * 3600_000);
    const monday = d.getDay() === 1;
    const weekend = d.getDay() === 0 || d.getDay() === 6;
    if (px >= 18 || monday) {
      ticks.push(
        <div key={i} className="absolute" style={{ left: i * px, top: 34, width: px }}>
          {weekend && px >= 18 && <div className="absolute inset-x-0 top-[30px] h-[2000px] bg-ink-950/40" />}
          <div className={`h-2 border-l ${monday ? "border-ivory-500/60" : "border-ink-600"}`} />
          {(px >= 18 || monday) && (
            <span className={`num absolute left-1 top-2 text-[11px] ${monday ? "text-ivory-400" : "text-ivory-500"}`}>
              {px >= 64 ? new Intl.DateTimeFormat(locale(), { weekday: "short", day: "numeric" }).format(d) : d.getDate()}
            </span>
          )}
        </div>,
      );
    }
  }
  return <>{ticks}</>;
}

function countdown(item: TimelineItem, t: ReturnType<typeof useT>) {
  const n = daysFromToday(parse(item.start));
  if (n === 0) return t("timeline.d0");
  return n > 0 ? t("timeline.dIn", { n }) : t("timeline.dAgo", { n: -n });
}

function Marker({
  p,
  px,
  active,
  onFocus,
  onBlur,
  onPick,
}: {
  p: Placed;
  px: number;
  active: boolean;
  onFocus: () => void;
  onBlur: () => void;
  onPick: () => void;
}) {
  const t = useT();
  const { item } = p;
  const style: CSSProperties = { left: p.x, top: 8 + p.row * ROW };
  const n = daysFromToday(parse(item.start));
  const [, go] = useLocation();
  const menu = useMenu(
    (): MenuEntry[] => [
      { label: t("ops.open"), icon: "external", run: () => go(item.href) },
      item.unitId && item.kind !== "unit" && { label: t("menu.openUnit"), icon: "courses", run: () => go(`/courses/${item.unitId}`) },
      item.kind !== "unit" && {
        label: t("menu.addCalendar"),
        icon: "calendar",
        run: () => downloadIcs({ title: item.title, start: item.start, location: item.meta, description: item.subtitle }),
      },
      {
        label: t("menu.copyDetails"),
        run: () => void copyText([item.title, item.subtitle, fmtWhen(item), item.meta].filter(Boolean).join("\n"), t("ops.copied")),
      },
    ],
    item.title,
  );
  const common = {
    ...menu,
    onMouseEnter: onFocus,
    onMouseLeave: onBlur,
    onFocus,
    onBlur,
    onClick: onPick,
    "aria-label": `${[item, ...p.others].map((i) => i.title).join(", ")}, ${countdown(item, t)}`,
  };

  if (item.kind === "unit")
    return (
      <button
        {...common}
        title={[item.title, item.subtitle].filter(Boolean).join(", ")}
        className={`absolute z-[2] flex h-[30px] items-center justify-center rounded before:absolute before:inset-x-0 before:-inset-y-[5px] border px-1.5 text-left text-xs transition-colors ${
          active
            ? "border-ivory-100 bg-ink-700 text-white"
            : item.done
              ? "border-transparent bg-ivory-300/80 text-ink-950"
              : n <= 0
                ? "border-transparent bg-crimson-500 text-white"
                : "border-ivory-500/50 bg-ink-950 text-ivory-200"
        }`}
        style={{ ...style, width: p.w }}
      >
        <span className="truncate whitespace-nowrap">
          <b className="font-semibold">{p.w < 64 ? (/\d+$/.exec(item.title)?.[0] ?? item.title) : item.title}</b>
          {p.w > 140 && item.subtitle ? ` ${item.subtitle}` : ""}
        </span>
      </button>
    );

  const urgent = !item.done && n >= 0 && n <= 3;
  const glyph =
    item.kind === "exam" ? (
      <span
        className={`seal-mark grid size-[30px] place-items-center rounded-full text-xs font-bold text-white ${item.done ? "bg-ink-600" : "bg-crimson-500"} `}
      >
        <span className="num">{new Date(parse(item.start)).getDate()}</span>
      </span>
    ) : item.kind === "deadline" ? (
      <span className="grid size-[30px] place-items-center">
        <span className={`size-3 rotate-45 ${item.done ? "border border-ivory-500" : urgent ? "bg-ember-400" : "bg-ivory-100"}`} />
      </span>
    ) : (
      <span className="grid size-[30px] place-items-center">
        <span className={`size-3.5 rounded-[3px] border-2 ${item.done ? "border-ink-600" : "border-ember-400"}`} />
      </span>
    );

  return (
    <button {...common} className="group absolute z-[2] flex items-center gap-2 text-left before:absolute before:-inset-x-1 before:-inset-y-[5px]" style={{ ...style, transform: "translateX(-15px)" }}>
      {glyph}
      {px >= 7 && (
        <span
          className={`whitespace-nowrap rounded bg-ink-950/85 px-1 text-[13px] leading-tight ${active ? "text-white" : item.done ? "text-ivory-500 line-through decoration-ink-600" : "text-ivory-200"} group-hover:text-white`}
        >
          <span className="block max-w-[260px] truncate">
            {plain(item.title)}
            {p.others.length > 0 && <span className="num ml-1.5 rounded-full bg-ink-700 px-1.5 text-xs text-ivory-200">+{p.others.length}</span>}
          </span>
          <span className={`num block text-xs ${urgent ? "text-crimson-300" : "text-ivory-500"}`}>{countdown(item, t)}</span>
        </span>
      )}
    </button>
  );
}

function metaLabel(item: TimelineItem, t: ReturnType<typeof useT>) {
  if (!item.meta) return "";
  if (item.kind === "exam") return t(`exams.kind.${item.meta}` as MessageKey);
  if (item.kind === "deadline") return t(`deadlines.cat.${item.meta}` as MessageKey);
  return item.meta;
}

function fmtWhen(item: TimelineItem) {
  const s = new Date(parse(item.start));
  const opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" };
  const day = new Intl.DateTimeFormat(locale(), opts).format(s);
  if (item.start.length === 10) {
    if (!item.end) return day;
    return `${day} – ${new Intl.DateTimeFormat(locale(), opts).format(new Date(parse(item.end)))}`;
  }
  const time = new Intl.DateTimeFormat(locale(), { hour: "2-digit", minute: "2-digit" }).format(s);
  const end = item.end ? `–${new Intl.DateTimeFormat(locale(), { hour: "2-digit", minute: "2-digit" }).format(new Date(parse(item.end)))}` : "";
  return `${day}, ${time}${end}`;
}

/** Blocks whose prosits have no dates yet (the timetable has not named their sessions). */
function Undated({
  groups,
}: {
  groups: {
    number: number | null;
    label: string;
    title: string | null;
    units: { number: number | null; startsOn?: string | null; endsOn?: string | null }[];
  }[];
}) {
  const t = useT();
  const rows = groups
    .map((g) => ({ g, n: g.units.filter((u) => u.number !== null && !u.startsOn && !u.endsOn).length }))
    .filter((r) => r.n > 0 && r.g.number !== null);
  if (!rows.length) return null;
  return (
    <p className="mt-4 text-sm text-ivory-400">
      {rows.map((r, i) => (
        <span key={r.g.number}>
          {i > 0 && ", "}
          {t("timeline.undated", { block: [r.g.label, r.g.title].filter(Boolean).join(" — "), n: r.n })}
        </span>
      ))}
    </p>
  );
}

function Cartouche({
  item,
  others,
  pinned,
  onClose,
  onPick,
}: {
  item: TimelineItem | null;
  others: TimelineItem[];
  pinned: boolean;
  onClose: () => void;
  onPick: (i: TimelineItem) => void;
}) {
  const t = useT();
  const kindLabel: Record<TimelineKind, MessageKey> = {
    exam: "timeline.kind.exam",
    deadline: "timeline.kind.deadline",
    unit: "timeline.kind.unit",
    boss: "timeline.kind.boss",
  };
  return (
    <div className="flex min-h-[92px] flex-wrap items-center gap-x-5 gap-y-3 border-t border-ink-700 px-5 py-4" aria-live="polite">
      {item ? (
        <>
          <div className="w-16 shrink-0 text-center">
            <span
              className={`figure block text-[2.4rem] ${item.done ? "text-ivory-500" : item.kind === "exam" ? "text-crimson-400" : "text-ivory-50"}`}
            >
              {Math.abs(daysFromToday(parse(item.start)))}
            </span>
            <span className="text-xs text-ivory-500">{daysFromToday(parse(item.start)) >= 0 ? t("timeline.daysLeft") : t("timeline.daysAgo")}</span>
          </div>
          <div className="min-w-0 flex-1 basis-[calc(100%-6.5rem)] sm:basis-0">
            <p className="text-xs text-ivory-500">
              <LaneSwatch kind={item.kind} /> <span className="ml-1">{t(kindLabel[item.kind])}</span>
              {item.meta && <span>, {metaLabel(item, t)}</span>}
            </p>
            <p className="title mt-1 text-lg leading-snug text-ivory-50 sm:truncate">{plain(item.title)}</p>
            <p className="mt-0.5 text-sm capitalize-first text-ivory-400 sm:truncate">
              {fmtWhen(item)}
              {item.subtitle ? `, ${item.subtitle}` : ""}
            </p>
            {others.length > 0 && (
              <p className="mt-1 text-xs text-ivory-500">
                {t("timeline.sameDay")}{" "}
                {others.map((o, k) => (
                  <span key={o.id}>
                    {k > 0 && ", "}
                    <button className="text-ivory-300 underline decoration-ink-600 underline-offset-2 hover:text-white" onClick={() => onPick(o)}>
                      {o.title}
                    </button>
                  </span>
                ))}
              </p>
            )}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Link href={item.href} className="pill-line">
              {t("courses.open")}
            </Link>
            {pinned && (
              <button className="pill-ghost size-10 shrink-0 px-0" onClick={onClose} aria-label={t("common.close")}>
                <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                  <path d="M4 4l8 8M12 4l-8 8" />
                </svg>
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="text-sm text-ivory-400">
          <span className="hidden md:inline">{t("timeline.hint")}</span>
          <span className="md:hidden">{t("timeline.hintTouch")}</span>
        </p>
      )}
    </div>
  );
}

function Upcoming({ items }: { items: TimelineItem[] }) {
  const t = useT();
  return (
    <section className="mt-14" aria-labelledby="upcoming">
      <h2 id="upcoming" className="title mb-3 text-[19px] text-ivory-50">
        {t("timeline.upcoming")}
      </h2>
      <ol className="max-w-4xl">
        {items.map((i) => {
          const n = daysFromToday(parse(i.start));
          const [name, where] = splitTitle(i.title);
          return (
            <li key={i.id} className="row -mx-2 rounded-lg hover:bg-ivory-100/[.035]">
              <Link href={i.href} className="group flex items-center gap-4 px-2 py-3">
                <span className="flex w-[4.4rem] shrink-0 items-end gap-1">
                  <span className={`figure text-[2rem] ${n <= 3 ? "text-crimson-400" : n <= 14 ? "text-ivory-50" : "etched"}`}>{n}</span>
                  <span className="text-xs text-ivory-400">{t("path.d")}</span>
                </span>
                <LaneSwatch kind={i.kind} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-[15px] leading-snug text-ivory-100 group-hover:text-white">{name}</span>
                  <span className="mt-0.5 block text-[13px] capitalize-first text-ivory-400">{[fmtWhen(i), where, i.kind === "exam" ? null : i.subtitle].filter(Boolean).join(", ")}</span>
                </span>
                <Icon name="next" className="size-4 shrink-0 text-ivory-500 transition-transform group-hover:translate-x-0.5 group-hover:text-ivory-200" />
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
