import type { ConstellationGraph, ConstellationLayers, LayerKind } from "@nocturne/shared";
import { dtf } from "../../../lib/intl";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useLocation, useSearch } from "wouter";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtAgo, fmtDayMonth } from "../../../lib/date";
import { openMenu } from "../../../lib/menu";
import { getPrefs } from "../../../lib/prefs";
import { Empty, Etching, LoadError } from "../../ui";
import { onceToday, useLife } from "../alive";
import { Sky, type Insets } from "./engine";
import { Line, Sign, StarField } from "./kit";
import { eveningOf } from "./evening";
import { Ground } from "./Ground";
import type { Places } from "./layout";
import { build, connect, filtered, fold, hash, layersOf, NO_FILTER, passes, type Filters, type Model } from "./model";
import { Ruler } from "./Ruler";
import { StarPanel } from "./StarPanel";
import { FilterPanel, MARKS, PathPanel, TextList, TodoPanel } from "./Tools";

const Reader = lazy(() => import("./Reader"));

/* ── Where the stars were last time ── */

const PLACES = "nocturne.sky.places";
const WHOLE = "nocturne.sky.whole";
const code = (id: string) => hash(id).toString(36);
function known(m: Model): Map<string, [number, number]> {
  try {
    const all = JSON.parse(localStorage.getItem(PLACES) ?? "{}") as Record<string, [number, number]>;
    return new Map(m.ids.flatMap((id) => (all[code(id)] ? [[id, all[code(id)]!] as const] : [])));
  } catch {
    return new Map();
  }
}
function keep(m: Model, p: Places) {
  try {
    localStorage.setItem(PLACES, JSON.stringify(Object.fromEntries(m.ids.map((id, i) => [code(id), [Math.round(p.x[i]! * 10) / 10, Math.round(p.y[i]! * 10) / 10]]))));
  } catch {
    // No room left: the sky is worked out again next time, the same.
  }
}

/** The places of the stars: known, or worked out aside so that the page never stops. */
function usePlaces(m: Model | null, edition: number): { m: Model; p: Places } | null {
  const [out, set] = useState<{ m: Model; p: Places } | null>(null);
  const before = useRef<{ ids: string[]; p: Places; edition: number } | null>(null);
  useEffect(() => {
    if (!m) return;
    const b = before.current;
    // Only the layers changed: the notes stay where they are.
    if (b && b.edition === edition && b.ids.length === m.n && b.ids.every((id, i) => id === m.ids[i])) return set({ m, p: b.p });
    const done = (p: Places) => {
      before.current = { ids: m.ids, p, edition };
      keep(m, p);
      set({ m, p });
    };
    const input = m.layoutInput(known(m));
    if (!input.x.some(Number.isNaN)) return done({ x: input.x, y: input.y });
    const w = new Worker(new URL("./layout.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<Places & { ms: number }>) => {
      performance.measure("nocturne:sky-layout", { start: performance.now() - e.data.ms, duration: e.data.ms });
      done(e.data);
    };
    w.postMessage(input);
    return () => w.terminate();
  }, [m, edition]);
  return out;
}

const useWide = () => {
  const q = "(min-width: 768px)";
  const [on, set] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const f = () => set(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return on;
};

type Panel = "star" | "filters" | "todo" | "path" | "search" | null;

export function Atlas() {
  const t = useT();
  const [, go] = useLocation();
  const asked = new URLSearchParams(useSearch()).get("n");
  const life = useLife();
  const wide = useWide();
  const graph = useQuery({ queryKey: ["constellation"], queryFn: () => api<ConstellationGraph>("/api/constellation"), staleTime: 60_000, structuralSharing: (old, now) => ((old as ConstellationGraph | undefined)?.version === (now as ConstellationGraph).version ? old : now) });
  const [layers, setLayers] = useState<ReadonlySet<LayerKind>>(new Set());
  const around = useQuery({ queryKey: ["constellation", "layers"], queryFn: () => api<ConstellationLayers>("/api/constellation/layers"), enabled: layers.size > 0, staleTime: 60_000, placeholderData: keepPreviousData });
  const model = useMemo(() => (graph.data ? build(graph.data, layersOf(around.data, layers)) : null), [graph.data, around.data, layers]);
  const [edition, setEdition] = useState(0);
  const placed = usePlaces(model, edition);

  const root = useRef<HTMLDivElement>(null);
  const sky = useRef<Sky | null>(null);
  const [ready, setReady] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  /** The star that is picked, by its name: indexes change when the vault does. */
  const [star, setStar] = useState<string | null>(null);
  const [inside, setInside] = useState(false);
  const [depth, setDepth] = useState(1);
  const [more, setMore] = useState(0);
  const [filters, setFilters] = useState<Filters>(NO_FILTER);
  const [ends, setEnds] = useState<[string | null, string | null]>([null, null]);
  const [rank, setRank] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [text, setText] = useState(false);
  const [full, setFull] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [news, setNews] = useState("");

  const m = placed?.m ?? null;
  const at = useMemo(() => {
    const i = star === null || !m ? -1 : m.stars.findIndex((s) => s.id === star);
    return i < 0 ? null : i;
  }, [m, star]);
  const live = useRef({ m, at, inside, depth });
  live.current = { m, at, inside, depth };

  const pick = useCallback((i: number | null, fly = false) => {
    const { m } = live.current;
    if (!m) return;
    sky.current?.select(i, fly);
    setStar(i === null ? null : m.stars[i]!.id);
    setPanel((p) => (i === null ? (p === "star" ? null : p) : "star"));
  }, []);
  const enter = useCallback((i: number, d: number) => {
    const { m } = live.current;
    if (!m) return;
    setDepth(d);
    setMore(sky.current?.enter(i, d) ?? 0);
    setStar(m.stars[i]!.id);
    setPanel("star");
  }, []);

  // The engine lives as long as the page; React only tells it what changed.
  useEffect(() => {
    if (!root.current) return;
    const f = dtf(getPrefs().lang === "fr" ? "fr-FR" : "en-GB", { month: "long" });
    const s = new Sky(root.current, Array.from({ length: 12 }, (_, k) => f.format(new Date(2024, k, 5))), {
      // On a phone the sheet hides half of the sky: the star comes up to where it can be seen.
      select: (i) => pick(i, i !== null && !matchMedia("(min-width: 768px)").matches && live.current.at !== i),
      dive: (i) => enter(i, live.current.depth),
      local: (i) => setInside(i !== null),
      time: (r, on) => (setRank(r), setPlaying(on)),
      moved: (i, x, y) => {
        const { m } = live.current;
        if (!m || i >= m.n) return;
        placedRef.current!.p.x[i] = x;
        placedRef.current!.p.y[i] = y;
        keep(m, placedRef.current!.p);
      },
    });
    sky.current = s;
    if (import.meta.env.DEV) (window as { nocturneSky?: Sky }).nocturneSky = s;
    return () => {
      s.destroy();
      sky.current = null;
    };
  }, [pick, enter]);
  const placedRef = useRef(placed);
  placedRef.current = placed;

  const first = useRef(true);
  useEffect(() => {
    if (!placed || !sky.current) return;
    sky.current.setModel(placed.m, placed.p.x, placed.p.y);
    setReady(true);
    if (!first.current) return;
    first.current = false;
    const start = asked ? placed.m.find(asked) : undefined;
    if (start !== undefined) pick(start, true);
    else if (life > 0 && onceToday("constellation")) sky.current.unfold();
    // A constellation whose notes are all mastered is told once, and its figure drawn again.
    const was = new Set((localStorage.getItem(WHOLE) ?? "").split("\n"));
    const whole = placed.m.regions.flatMap((r, g) => (r.whole ? [{ r, g }] : []));
    const fresh = whole.find(({ r }) => !was.has(r.path || "/"));
    localStorage.setItem(WHOLE, whole.map(({ r }) => r.path || "/").join("\n"));
    if (fresh) {
      const id = setTimeout(() => {
        sky.current?.complete(fresh.g);
        setNews(t("sky.whole", { name: fresh.r.name }));
        setTimeout(() => setNews(""), 9000);
      }, 3200);
      return () => clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed]);
  useEffect(() => sky.current?.setLife(life), [life]);

  const mask = useMemo(() => (m && filtered(filters) ? Uint8Array.from(m.stars, (s) => Number(passes(s, filters))) : null), [m, filters]);
  const shown = useMemo(() => (mask && m ? mask.subarray(0, m.n).reduce((a, b) => a + b, 0) : (m?.n ?? 0)), [mask, m]);
  useEffect(() => sky.current?.filter(mask), [mask, placed]);

  const way = useMemo(() => {
    const [a, b] = ends.map((e) => (e && m ? m.find(e) : undefined));
    return panel === "path" && m && a !== undefined && b !== undefined ? connect(m, a, b) : null;
  }, [ends, m, panel]);
  useEffect(() => {
    if (panel === "path" || !way) sky.current?.show(way);
  }, [way, panel, placed]);

  const side = panel !== null && panel !== "search";
  const insets = useMemo((): Insets => {
    if (wide) return { top: full ? 20 : 68, right: side ? 360 : 0, bottom: 70, left: 0 };
    const h = root.current?.clientHeight ?? 700;
    return { top: full ? 64 : 156, right: 0, bottom: side ? h * 0.48 + 8 : 74, left: 0 };
  }, [wide, side, full]);
  useEffect(() => {
    sky.current?.setInsets(insets);
    sky.current?.cover();
  }, [insets, ready, panel, news]);

  const close = () => {
    setPanel(null);
    if (panel === "path") setEnds([null, null]);
    if (panel === "star") pick(null);
    root.current?.focus({ preventScroll: true });
  };
  const toggle = (p: Exclude<Panel, null>) => {
    if (panel === p) return close();
    if (p !== "star") sky.current?.select(null), setStar(null);
    setPanel(p);
  };
  const open = (i: number) => {
    const s = m!.stars[i]!;
    if (s.item) go(s.item.link);
    else setReading(s.id);
  };
  const wholeScreen = () => {
    if (full) {
      setFull(false);
      if (document.fullscreenElement) void document.exitFullscreen();
    } else {
      setFull(true);
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  };
  useEffect(() => {
    const f = () => !document.fullscreenElement && setFull(false);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  const picture = async () => {
    if (!m || !sky.current) return;
    const blob = await sky.current.picture("Constellation", `${t("sky.count", { n: m.n })}, ${t("sky.links", { n: m.links.length / 2 })}. ${t("sky.on", { date: fmtDayMonth(new Date()) })}`);
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "constellation.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const again = () => {
    localStorage.removeItem(PLACES);
    setEdition(edition + 1);
  };

  const keys = (e: KeyboardEvent) => {
    if (e.target !== root.current || e.ctrlKey || e.metaKey || e.altKey || !sky.current) return;
    const s = sky.current;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (dir) {
      const i = s.step(dir[0]!, dir[1]!);
      if (i !== null) (pick(i), s.reveal(i));
    } else if (e.key === "Enter" && at !== null) open(at);
    else if (e.key === " " && at !== null) inside ? s.leave() : enter(at, depth);
    else if (e.key === "+" || e.key === "=") s.zoomBy(1.5);
    else if (e.key === "-") s.zoomBy(1 / 1.5);
    else if (e.key === "0") s.fit();
    else if (e.key === "/") root.current?.querySelector<HTMLInputElement>("[role=combobox]")?.focus();
    else if (e.key === "r") chance();
    else if (e.key === "Escape") {
      if (inside) s.leave();
      else if (panel) close();
      else if (full) wholeScreen();
      else s.fit();
    } else return;
    e.preventDefault();
    s.skip();
  };

  const tool = (p: Exclude<Panel, null | "star">, glyph: "filter" | "path" | "todo", label: string, count = 0) => (
    <button
      className={`${panel === p ? "pill-ivory" : "pill-ghost"} h-10 gap-2 px-3`}
      aria-pressed={panel === p}
      aria-label={label}
      onClick={() => toggle(p)}
      title={label}
    >
      <Line name={glyph} />
      {!side && <span className="max-md:hidden">{label}</span>}
      {count > 0 && <span className={`num grid min-w-5 place-items-center rounded-full px-1 text-[11px] ${panel === p ? "bg-ink-950 text-ivory-50" : "bg-ivory-100 text-ink-950"}`}>{count}</span>}
    </button>
  );
  const others = (touch: boolean, x: number, y: number) =>
    openMenu({
      x,
      y,
      touch,
      title: t("sky.others"),
      entries: [
        ...(evening === null ? [] : [{ label: t("sky.evening"), icon: "note" as const, run: () => pick(evening, true) }]),
        { label: t("sky.chance"), icon: "refresh", hint: touch ? undefined : "R", run: chance },
        "sep",
        { label: t("sky.text"), icon: "contracts", run: () => setText(true) },
        { label: t("sky.whole.view"), icon: "target", run: () => sky.current?.fit() },
        { label: t("sky.picture"), icon: "download", run: () => void picture() },
        "sep",
        { label: t("sky.reset"), icon: "refresh", hint: touch ? undefined : t("sky.resetHint"), run: again },
      ],
    });

  const evening = useMemo(() => (m ? eveningOf(m, new Date().toDateString()) : null), [m]);
  const chance = () => m && (pick(Math.floor(Math.random() * m.n), true), root.current?.focus({ preventScroll: true }));
  const words = at !== null && m ? m.stars[at]! : null;
  const nothing = graph.data && (!graph.data.configured || !graph.data.stars.length);
  if (graph.isError) return <LoadError onRetry={() => void graph.refetch()} />;
  if (nothing)
    return (
      <>
        <h1 className="display text-[clamp(2.4rem,6vw,4.5rem)]">Constellation</h1>
        <Empty title={t(graph.data.configured ? "sky.empty" : "sky.none")}>{t(graph.data.configured ? "sky.emptyHint" : "sky.noneHint")}</Empty>
      </>
    );
  return (
    <>
      <div
        ref={root}
        role="application"
        tabIndex={0}
        aria-label={m ? t("sky.label", { n: m.n, c: m.regions.length }) : t("sky.drawing")}
        onKeyDown={keys}
        onContextMenu={(e) => {
          if ((e.target as Element).closest("[data-over]")) return;
          e.preventDefault();
          e.stopPropagation();
          others(false, e.clientX, e.clientY);
        }}
        className={`group/sky touch-none select-none overflow-hidden outline-none focus-visible:shadow-[inset_0_0_0_2px_#F0707F] ${full ? "night fixed inset-0 z-30 bg-ink-950" : "night [[data-theme=ivory]_&]:bg-ink-950 fixed inset-x-0 bottom-[var(--bar-h)] top-0 md:bottom-0 md:left-[var(--sidebar-w)]"}`}
      >
        <Ground />
        <div
          className="pointer-events-none absolute inset-0 z-[1] bg-[linear-gradient(rgb(14_14_16/.97),rgb(14_14_16/.9)_8.4rem,transparent_11.5rem)] md:bg-[linear-gradient(rgb(14_14_16/.94),rgb(14_14_16/.55)_4.5rem,transparent_11rem),linear-gradient(0deg,rgb(14_14_16/.96),rgb(14_14_16/.6)_4.5rem,transparent_8rem)] opacity-0 transition-opacity duration-300 group-data-[near=true]/sky:opacity-100"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 z-[1] hidden bg-[linear-gradient(90deg,rgb(14_14_16/.9),transparent_12rem),linear-gradient(270deg,rgb(14_14_16/.8),transparent_11rem)] opacity-0 transition-opacity duration-300 group-data-[near=true]/sky:opacity-100 md:block"
          aria-hidden="true"
        />
        <Cartouche model={m} full={full} news={news} wide={wide} side={side} />
        {!ready && <p className="voice absolute inset-0 grid place-items-center text-[17px] text-ivory-400">{t("sky.drawing")}</p>}

        {m && (
          <>
            <div data-over className={`absolute right-2 z-[2] flex gap-0.5 md:right-4 ${full ? "top-3 md:top-4" : "top-[6.6rem] md:top-[4.4rem]"} ${panel === "search" ? "left-2" : ""} ${side && wide ? "w-[21.5rem] items-center" : "items-center md:w-64 md:flex-col md:items-end"}`}>
              {(wide || panel === "search") && <StarField model={m} onPick={(i) => (pick(i, true), root.current?.focus({ preventScroll: true }))} label={t("sky.search")} autoFocus={!wide} className={`min-w-0 flex-1 ${side || !wide ? "mr-1.5" : "mb-1.5 w-full"}`} />}
              {!wide && (
                <button className="pill-ghost size-10 px-0" onClick={() => toggle("search")} aria-label={panel === "search" ? t("sky.s.close") : t("sky.search")}>
                  {panel === "search" ? (
                    <Line name="x" className="size-4" />
                  ) : (
                    <svg viewBox="0 0 20 20" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
                      <path d="M8.8 3.5a5.3 5.3 0 1 0 0 10.6 5.3 5.3 0 0 0 0-10.6ZM12.7 12.7l3.8 3.8" />
                    </svg>
                  )}
                </button>
              )}
              {(wide || panel !== "search") && (
                <>
                  {tool("filters", "filter", t("sky.filters"), filtered(filters))}
                  {tool("path", "path", t("sky.path"))}
                  {tool("todo", "todo", t("sky.lists"))}
                  <button className="pill-ghost h-10 gap-2 px-3" onClick={wholeScreen} aria-label={t(full ? "sky.unfull" : "sky.full")} title={t(full ? "sky.unfull" : "sky.full")}>
                    <Line name={full ? "x" : "full"} />
                  </button>
                  <button className="pill-ghost size-10 px-0" onClick={(e) => others(!wide, e.clientX - 200, e.clientY + 18)} aria-haspopup="menu" aria-label={t("sky.others")} title={t("sky.others")}>
                    <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                      <path d="M4.5 10h.1M10 10h.1M15.5 10h.1" />
                    </svg>
                  </button>
                </>
              )}
            </div>

            {wide && !side && evening !== null && (
              <div data-over className="absolute left-4 top-[13.2rem] z-[2] w-[12.6rem] transition-opacity duration-300 group-data-[near=true]/sky:pointer-events-none group-data-[near=true]/sky:opacity-0 max-lg:hidden">
                <button className="group/eve block w-full rounded-lg bg-ink-950/60 p-3.5 text-left shadow-[inset_0_0_0_1px_rgb(255_210_125/.35)] transition-[background-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:bg-ink-950/90 hover:shadow-[inset_0_0_0_1px_rgb(255_210_125/.9),0_0_30px_rgb(255_190_100/.25)]" onClick={() => pick(evening, true)}>
                  <span className="flex items-center gap-2 text-[13px] text-[#ffd27d]">
                    <svg viewBox="0 0 24 24" className="size-5 transition-transform duration-500 group-hover/eve:rotate-90" fill="currentColor" aria-hidden="true">
                      <path d="M12 0c.7 8 3.500 11 12 12-8.500 1-11.300 4-12 12-.7-8-3.500-11-12-12 8.500-1 11.300-4 12-12Z" />
                    </svg>
                    {t("sky.evening")}
                  </span>
                  <span className="title mt-1.5 line-clamp-2 block text-[16px] leading-tight text-ivory-50">{m.stars[evening]!.title}</span>
                  <span className="mt-1 block text-[13px] leading-snug text-ivory-300">{t("sky.eveningWhy", { ago: fmtAgo(new Date(m.stars[evening]!.modified * 1000).toISOString()) })}</span>
                </button>
                <button className="link mt-2 px-3.5 text-[13px]" onClick={chance}>
                  {t("sky.chance")}
                </button>
              </div>
            )}
            {wide && !side && (
              <ul data-over aria-label={t("sky.legend")} className="absolute bottom-[5.6rem] left-4 z-[2] text-[13px]">
                {MARKS.map((k) => {
                  const on = filters.states.includes(k);
                  return (
                    <li key={k}>
                      <button aria-pressed={on} onClick={() => setFilters({ ...filters, states: on ? filters.states.filter((x) => x !== k) : [...filters.states, k] })} className={`flex h-8 items-center gap-2 rounded-full pl-1.5 pr-3 transition-colors ${on ? "bg-ivory-100/[.12] text-ivory-50" : "text-ivory-400 hover:text-ivory-50"}`}>
                        <Sign mark={k} size={20} />
                        {t(`sky.m.${k}`)}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {wide && (
              <div data-over className={`absolute bottom-[5.6rem] z-[2] flex flex-col transition-[right] duration-200 ${side ? "right-[23.4rem]" : "right-4"}`}>
                {(
                  [
                    ["plus", "sky.zoomIn", () => sky.current?.zoomBy(1.6)],
                    ["minus", "sky.zoomOut", () => sky.current?.zoomBy(1 / 1.6)],
                    ["whole", "sky.whole.view", () => (inside ? sky.current?.leave() : undefined, sky.current?.fit())],
                  ] as const
                ).map(([g, l, run]) => (
                  <button key={g} className="pill-ghost size-10 px-0" onClick={run} aria-label={t(l)} title={t(l)}>
                    <Line name={g} />
                  </button>
                ))}
              </div>
            )}

            {panel === "star" && at !== null && (
              <StarPanel
                key={star}
                model={m}
                at={at}
                inside={inside}
                depth={depth}
                more={more}
                onPick={(i) => (inside ? enter(i, depth) : pick(i, true))}
                onOpen={() => open(at)}
                onEnter={(d) => enter(at, d)}
                onLeave={() => (sky.current?.leave(), sky.current?.flyTo(at))}
                onPath={() => (setEnds([m.stars[at]!.id, null]), toggle("path"))}
                onClose={() => (inside && sky.current?.leave(), close())}
              />
            )}
            {panel === "filters" && (
              <FilterPanel
                model={m}
                value={filters}
                shown={shown}
                onChange={setFilters}
                layers={layers}
                onLayer={(k) => {
                  const next = new Set(layers);
                  if (!next.delete(k)) next.add(k);
                  setLayers(next);
                }}
                data={around.data}
                onClose={close}
              />
            )}
            {panel === "todo" && <TodoPanel model={m} onPick={(i) => pick(i, true)} onOpen={open} onClose={close} />}
            {panel === "path" && (
              <PathPanel
                model={m}
                from={ends[0] ? (m.find(ends[0]) ?? null) : null}
                to={ends[1] ? (m.find(ends[1]) ?? null) : null}
                path={way}
                onFrom={(i) => setEnds([m.stars[i]!.id, ends[1]])}
                onTo={(i) => setEnds([ends[0], m.stars[i]!.id])}
                onSwap={() => setEnds([ends[1], ends[0]])}
                onPick={(i) => pick(i, true)}
                onClear={() => setEnds([null, null])}
                onClose={close}
              />
            )}
            {(wide || !side) && (
              <div className={side && wide ? "absolute inset-y-0 z-[2] left-0 right-[22.5rem] [pointer-events:none] [&>*]:[pointer-events:auto]" : ""}>
                <Ruler model={m} marks={wide ? 120 : 56} rank={rank} playing={playing} onRank={(r) => (inside && sky.current?.leave(), sky.current?.setTime(r))} onPlay={(on) => sky.current?.play(on)} />
              </div>
            )}
          </>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {words && t("sky.at", { title: words.title, folder: words.folder || t("sky.root"), links: t("sky.links", { n: words.degree }), state: words.status ?? "" })}
      </p>
      {text && m && <TextList model={m} onPick={(i) => (setText(false), pick(i, true))} onOpen={(i) => (setText(false), open(i))} onClose={() => setText(false)} />}
      {reading && m && (
        <Suspense fallback={null}>
          <Reader
            path={reading}
            title={m.stars[m.find(reading) ?? 0]!.title}
            vault={m.graph.vaultName}
            onLink={(text) => {
              const from = m.find(reading);
              if (from === undefined) return false;
              const w = fold(text.trim());
              const to = m.near[from]!.find((o) => fold(m.stars[o]!.title) === w || fold(m.stars[o]!.id).endsWith(`${w}.md`));
              if (to === undefined) return false;
              setReading(null);
              pick(to, true);
              return true;
            }}
            onClose={() => setReading(null)}
          />
        </Suspense>
      )}
    </>
  );
}

/** The name of the chart, under tonight's moon. */
function Cartouche({ model, full, news, wide, side }: { model: Model | null; full: boolean; news: string; wide: boolean; side: boolean }) {
  const t = useT();
  // Close to the stars, the whole window is theirs.
  const away = `transition-opacity duration-300 group-data-[near=true]/sky:opacity-0 ${wide && side ? "opacity-0" : ""}`;
  return (
    <div className={`pointer-events-none absolute left-4 z-[2] flex items-center gap-3 md:left-6 md:items-start md:gap-4 ${full ? "top-3 md:top-5" : "top-[6.7rem] md:top-[4.6rem]"}`}>
      <Etching lines={26} className={`size-10 shrink-0 md:hidden ${away}`} />
      <Etching lines={44} className={`hidden size-[5.2rem] shrink-0 md:block ${away}`} />
      <div className="min-w-0 md:pt-1.5">
        <div className={away}>
        <h1 className="display sr-only text-[2.05rem] md:not-sr-only">Constellation</h1>
        <svg viewBox="0 0 230 9" className="mt-2.5 hidden h-[9px] w-[230px] text-ivory-300 md:block" fill="none" stroke="currentColor" aria-hidden="true">
          <path d="M0 3h103M0 6h97M230 3H127M230 6h-97" strokeWidth=".9" />
          <path d="m115 .8 4 3.7-4 3.7-4-3.7Z" fill="currentColor" stroke="none" />
          <path d="M105 4.5h3M122 4.5h3" strokeWidth="1.6" />
        </svg>
        {model && (
          <p className="num hidden text-[13px] leading-snug text-ivory-400 md:mt-2 md:block">
            {t("sky.count", { n: model.n })}, {t("sky.links", { n: model.links.length / 2 })}
            <span className="block text-ivory-500">{t("sky.on", { date: fmtDayMonth(new Date()) })}</span>
          </p>
        )}
        </div>
        <p data-over role="status" className={`voice rounded-xl py-1 text-[15px] max-md:absolute max-md:left-0 max-md:top-[2.9rem] max-md:text-[13.5px] max-md:leading-snug max-md:w-[calc(100vw-2rem)] max-md:text-center md:mt-3 md:max-w-[13rem] text-sage-400 group-data-[near=true]/sky:bg-ink-950 md:-ml-[6.2rem] ${news && !side ? "" : "hidden"}`}>
          {news}
        </p>
        {model && model.graph.skipped > 0 && <p className="mt-2 max-w-[15rem] text-[12.5px] text-ember-400">{t("sky.skipped", { n: model.graph.skipped })}</p>}
      </div>
    </div>
  );
}
