import type { GitTreePage } from "@nocturne/shared";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { fmtAgo, fmtDateTime } from "../../../lib/date";
import type { MenuEntry } from "../../../lib/menu";
import { useMenu } from "../../ContextMenu";
import { edgeIndex, type Edge } from "./layout";
import { edgePath, initials, laneX, PAD, TONES_CLASS, toneOf, type Size } from "./look";
import { lineage, WORK, type Label, type Model } from "./model";
import { Ruler } from "./Ruler";

/**
 * The tree itself. The page scrolls, not a box inside it; only the rows on screen exist, with a few
 * more on each side. The lanes have their own sideways scroll, on their own.
 */
const EXTRA = 14;
const STEP = 8;

/** The rows on screen, by steps: scrolling draws something new only now and then. */
function useSeen(box: React.RefObject<HTMLElement | null>, n: number, H: number): [number, number] {
  const [seen, setSeen] = useState<[number, number]>([0, 40]);
  useLayoutEffect(() => {
    const look = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const a = Math.floor(Math.max(0, -r.top) / H / STEP) * STEP;
      const b = Math.ceil(Math.max(0, innerHeight - r.top) / H / STEP) * STEP;
      setSeen((o) => (o[0] === a && o[1] === b ? o : [a, b]));
    };
    look();
    addEventListener("scroll", look, { passive: true });
    addEventListener("resize", look);
    return () => (removeEventListener("scroll", look), removeEventListener("resize", look));
  }, [box, n, H]);
  return [Math.max(0, Math.min(n - 1, seen[0]) - EXTRA), Math.min(n - 1, seen[1] + EXTRA)];
}

export interface DrawingProps {
  data: GitTreePage;
  model: Model;
  size: Size;
  thumb: boolean;
  /** Height of what stays at the top of the page. */
  over: number;
  selected: string | null;
  onSelect: (h: string | null) => void;
  /** Rows found by the search; the others step back. */
  found: Uint8Array | null;
  words: string[];
  lanes: number | null;
  onLanes: (w: number) => void;
  menu: (row: number) => MenuEntry[];
  onEnd: () => void;
  ruler: boolean;
  /** Something is open beside: the names of the authors leave their room. */
  tight?: boolean;
  label: string;
}

export function Drawing({ data, model: m, size, thumb, over, selected, onSelect, found, words, lanes, onLanes, menu, onEnd, ruler, tight = false, label }: DrawingProps) {
  const t = useT();
  const { list, g } = m;
  const n = list.length;
  const { H, W } = size;
  const box = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const [first, last] = useSeen(box, n, H);
  const find = useMemo(() => edgeIndex(g.edges, n), [g, n]);
  const edges = useMemo(() => find(first, last), [find, first, last]);

  // How much room the lanes get: all they need, up to a part of the width, or what was dragged.
  const whole = PAD * 2 + g.width * W;
  const [room, setRoom] = useState(900);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setRoom(e!.contentRect.width));
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const least = PAD * 2 + Math.min(g.width, 2) * W;
  // A few branches far away do not push the messages of all the others.
  const usual = useMemo(() => [...g.lane].sort((a, b) => a - b)[Math.floor(n * 0.92)] ?? 0, [g, n]);
  const paneW = Math.round(Math.min(whole, Math.max(least, Math.min(lanes ?? Math.min(PAD * 2 + (usual + 2) * W, room * (thumb ? 0.3 : 0.36)), room * 0.7))));
  const [aside, setAside] = useState(0);
  const onAside = () => {
    const x = Math.round((pane.current?.scrollLeft ?? 0) / W) * W;
    setAside((o) => (o === x ? o : x));
  };

  const [hover, setHover] = useState(-1);
  const row = selected === null ? -1 : (m.at.get(selected) ?? -1);
  const aim = hover >= 0 && hover < n ? hover : -1;
  const lit = useMemo(() => (aim >= 0 ? lineage(m, aim) : null), [m, aim]);

  const rowAt = (e: { clientY: number }) => {
    const r = Math.floor((e.clientY - box.current!.getBoundingClientRect().top) / H);
    return r >= 0 && r < n ? r : -1;
  };
  const aimed = useRef(-1);
  const open = useMenu(
    () => (aimed.current >= 0 ? menu(aimed.current) : []),
    () => list[aimed.current]?.s ?? "",
  );

  /** The lane of a commit comes into sight, without moving the page sideways. */
  const showLane = useCallback(
    (r: number) => {
      const p = pane.current;
      if (!p) return;
      const x = laneX(g.lane[r]!, W);
      if (x < p.scrollLeft + W || x > p.scrollLeft + p.clientWidth - W) p.scrollTo({ left: x - p.clientWidth / 2, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    },
    [g, W],
  );
  useEffect(() => {
    if (row >= 0) showLane(row);
  }, [row, showLane]);

  const goTo = (r: number) => {
    onSelect(list[r]!.h);
    const top = box.current!.getBoundingClientRect().top + r * H;
    if (top < over + H) scrollBy(0, top - over - H * 2);
    else if (top > innerHeight - H * 3) scrollBy(0, top - innerHeight + H * 4);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    const at = row < 0 ? first + EXTRA : row;
    let to = -1;
    if (e.key === "ArrowDown") to = row < 0 ? at : Math.min(n - 1, at + 1);
    else if (e.key === "ArrowUp") to = Math.max(0, at - 1);
    else if (e.key === "ArrowRight") to = m.at.get(list[at]!.p[0] ?? "") ?? -1;
    else if (e.key === "ArrowLeft") {
      // Up the same branch first, then whoever comes from here.
      for (let r = at - 1; r >= 0; r--) {
        if (list[r]!.p[0] !== list[at]!.h) continue;
        if (to < 0 || g.strand[r] === g.strand[at]) to = r;
        if (g.strand[r] === g.strand[at]) break;
      }
    } else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = n - 1;
    else if (e.key === "Escape" && selected) return void (e.preventDefault(), onSelect(null));
    else return;
    e.preventDefault();
    if (to >= 0) goTo(to);
  };

  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (last > n - 60) end.current();
  }, [last, n]);

  /* The edge between lanes and messages can be dragged. */
  const drag = useRef<{ x: number; w: number } | null>(null);
  const grip = {
    onPointerDown: (e: ReactPointerEvent) => (e.stopPropagation(), e.currentTarget.setPointerCapture(e.pointerId), (drag.current = { x: e.clientX, w: paneW })),
    onPointerMove: (e: ReactPointerEvent) => drag.current && onLanes(Math.round(Math.max(least, Math.min(whole, drag.current.w + e.clientX - drag.current.x)))),
    onPointerUp: () => (drag.current = null),
    onPointerCancel: () => (drag.current = null),
  };

  const rows: ReactNode[] = [];
  for (let r = first; r <= last; r++) {
    const c = list[r]!;
    const lane = laneX(g.lane[r]!, W) - aside;
    rows.push(
      <Row
        key={c.h}
        id={`c-${c.h}`}
        top={r * H}
        H={H}
        left={paneW}
        thumb={thumb}
        dense={size.R < 6}
        tight={tight}
        here={r === row}
        aimed={r === aim}
        back={found ? !found[r] : false}
        words={found?.[r] ? words : NONE}
        subject={c.h === WORK ? null : c.s}
        author={data.authors[c.a] ?? ""}
        time={c.t}
        merge={m.merge[r] === 1}
        labels={m.labels.get(c.h)}
        stash={data.stashes.some((s) => s.h === c.h)}
        tone={toneOf(g.strands[g.strand[r]!]!.tone)}
        out={lane > paneW - 4 ? "right" : lane < 4 ? "left" : null}
      />,
    );
  }

  return (
    <div
      ref={box}
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-description={t("tree.pickHint")}
      aria-activedescendant={row >= 0 && row >= first && row <= last ? `c-${selected}` : undefined}
      className={`relative select-none rounded-md outline-none focus-visible:shadow-[0_0_0_2px_#D7263D] ${ruler && n > 60 ? "lg:mr-[4.75rem]" : ""} ${TONES_CLASS}`}
      style={{ height: n * H }}
      onPointerMove={(e) => e.pointerType === "mouse" && !drag.current && setHover(rowAt(e))}
      onPointerLeave={() => setHover(-1)}
      onPointerDown={(e) => (aimed.current = rowAt(e))}
      onClick={(e) => {
        const r = rowAt(e);
        if (r >= 0) onSelect(list[r]!.h);
      }}
      {...open}
      onKeyDown={(e) => {
        aimed.current = row;
        if (row >= 0) open.onKeyDown(e);
        if (!e.defaultPrevented) onKey(e);
      }}
      onContextMenu={(e) => ((aimed.current = rowAt(e)), open.onContextMenu(e))}
    >
      {rows}
      <div ref={pane} className="absolute left-0 top-0 h-full overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ width: paneW }} onScroll={onAside}>
        <div className="relative h-full" style={{ width: whole }}>
          <Lanes model={m} data={data} edges={edges} size={size} first={first} last={last} width={whole} lit={lit} found={found} selected={row} />
        </div>
      </div>
      {whole > least && !thumb && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t("tree.lanes")}
          aria-valuenow={paneW}
          aria-valuemin={least}
          aria-valuemax={whole}
          tabIndex={0}
          className="group absolute top-0 z-[1] h-full w-3 cursor-col-resize outline-none"
          style={{ left: paneW - 6 }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            const by = e.key === "ArrowLeft" ? -W : e.key === "ArrowRight" ? W : 0;
            if (by) (e.preventDefault(), e.stopPropagation(), onLanes(Math.max(least, Math.min(whole, paneW + by))));
          }}
          {...grip}
        >
          <span className={`absolute inset-y-0 left-1/2 w-px transition-colors group-hover:bg-ivory-500 group-focus-visible:bg-crimson-500 ${paneW < whole ? "bg-ink-600" : "bg-transparent"}`} />
        </div>
      )}
      {thumb && paneW < whole && <span className="pointer-events-none absolute top-0 h-full w-px bg-ink-600" style={{ left: paneW }} aria-hidden="true" />}
      {ruler && n > 60 && <Ruler model={m} H={H} over={over} box={box} />}
    </div>
  );
}
const NONE: string[] = [];

/* ── Lines and commits ── */

const Lanes = memo(function Lanes({ model: m, data, edges, size, first, last, width, lit, found, selected }: { model: Model; data: GitTreePage; edges: Edge[]; size: Size; first: number; last: number; width: number; lit: Uint8Array | null; found: Uint8Array | null; selected: number }) {
  const { H, W, R } = size;
  const { list, g } = m;
  const n = list.length;
  const top = first * H;
  const stash = new Set(data.stashes.map((s) => s.h));
  const on = (e: Edge) => lit !== null && !e.merge && lit[e.from] === 1 && (e.to >= n || lit[e.to] === 1);
  const line = (e: Edge, i: number) => {
    const child = list[e.from]!.h;
    const bright = on(e);
    return <path key={`${e.from}-${i}`} d={edgePath(e, size, top, n, first, last)} style={{ stroke: toneOf(e.tone) }} strokeWidth={bright ? 3 : 1.8} strokeOpacity={lit ? (bright ? 1 : 0.34) : 1} strokeDasharray={child === WORK || stash.has(child) ? "2 4" : undefined} />;
  };
  const dots = [];
  const now = Date.now() / 1000;
  for (let r = first; r <= last; r++) {
    const c = list[r]!;
    // Still hot: the iron of a commit cools in a day.
    const warm = c.h === WORK ? 0 : 1 - (now - c.t) / 86_400;
    const s = g.strands[g.strand[r]!]!;
    const x = laneX(g.lane[r]!, W);
    const y = r * H + H / 2 - top;
    const tone = toneOf(s.tone);
    const faint = (lit && !lit[r]) || (found && !found[r]);
    const big = R > 6;
    const head = data.head?.h === c.h;
    dots.push(
      <g key={c.h} opacity={faint ? 0.45 : 1}>
        {warm > 0 && (
          <>
            <circle cx={x} cy={y} r={R + (R > 6 ? 8 : 6)} fill="#F0702C" fillOpacity={0.05 + warm * 0.13} />
            <circle cx={x} cy={y} r={R + (R > 6 ? 5 : 3.5)} fill="#F0853A" fillOpacity={0.08 + warm * 0.24} />
          </>
        )}
        {head && <circle cx={x} cy={y} r={(m.merge[r] ? 6 : R) + 3.5} fill="none" strokeWidth={1.6} style={{ stroke: tone }} strokeOpacity={0.55} />}
        {r === selected && <circle cx={x} cy={y} r={(m.merge[r] && big ? 6 : R) + 3.5} fill="none" strokeWidth={2} stroke="#F2EDE3" />}
        {c.h === WORK ? (
          <circle cx={x} cy={y} r={big ? R - 2 : R} fill="#0E0E10" strokeWidth={2} strokeDasharray="3 2.6" style={{ stroke: tone }} />
        ) : stash.has(c.h) ? (
          <rect x={x - R * 0.72} y={y - R * 0.72} width={R * 1.44} height={R * 1.44} rx={2} fill="#0E0E10" strokeWidth={1.8} style={{ stroke: tone }} transform={`rotate(45 ${x} ${y})`} />
        ) : m.merge[r] ? (
          // A merge: a ring around a point, whatever the size.
          <>
            <circle cx={x} cy={y} r={big ? 6 : R} fill="#0E0E10" strokeWidth={2} style={{ stroke: tone }} />
            <circle cx={x} cy={y} r={big ? 2.4 : 1.4} style={{ fill: tone }} />
          </>
        ) : big ? (
          <>
            <circle cx={x} cy={y} r={R} fill="#17171A" strokeWidth={2} style={{ stroke: tone }} />
            <text x={x} y={y + 0.5} textAnchor="middle" dominantBaseline="central" fill="#E6DFD1" fontSize={R * 0.84} fontWeight={650} letterSpacing="-.02em">
              {initials(data.authors[c.a] ?? "")}
            </text>
          </>
        ) : (
          <circle cx={x} cy={y} r={R} strokeWidth={1.5} stroke="#0E0E10" style={{ fill: tone }} />
        )}
      </g>,
    );
  }
  return (
    <svg width={width} height={(last - first + 1) * H} className="absolute left-0 block" style={{ top }} aria-hidden="true">
      <g fill="none" strokeLinecap="round">
        {edges.filter((e) => !on(e)).map(line)}
        {lit && edges.filter(on).map(line)}
      </g>
      {dots}
    </svg>
  );
});

/* ── One line of text ── */

export function Tag({ label: l, tone }: { label: Label; tone: string }) {
  return (
    <span
      className={`inline-flex h-[1.35rem] min-w-0 max-w-[13rem] shrink items-center gap-1 rounded-full px-2 text-[11.5px] font-semibold leading-none ${l.current ? "bg-crimson-600 text-white" : l.kind === "tag" ? "bg-[#a58a5c] text-[#150f08] shadow-[inset_0_1px_0_#f7e6bd,inset_0_0_0_1px_#6a5432]" : "text-ivory-100"}`}
      style={l.current || l.kind === "tag" ? undefined : { boxShadow: `inset 0 0 0 1.5px ${tone}` }}
      title={l.name}
    >
      <svg viewBox="0 0 12 12" className="size-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {l.kind === "tag" ? (
          <path d="M1.6 1.6h4l4.8 4.8-4 4-4.8-4.8zM4 4h.01" />
        ) : l.kind === "remote" ? (
          <path d="M3.2 9.4a2.1 2.1 0 0 1 .1-4.2 3 3 0 0 1 5.7.6 1.8 1.8 0 0 1-.2 3.6z" />
        ) : (
          <path d="M3.4 1.6v8.8M3.4 7.6c0-2.6 5-1.4 5-4.2M8.4 1.6v1.8" />
        )}
      </svg>
      <span className="truncate">{l.name}</span>
      {l.both && (
        <svg viewBox="0 0 12 12" className="size-3 shrink-0 opacity-70" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
          <path d="M3.2 9.4a2.1 2.1 0 0 1 .1-4.2 3 3 0 0 1 5.7.6 1.8 1.8 0 0 1-.2 3.6z" />
        </svg>
      )}
    </span>
  );
}
/** The words looked for, underlined in the text. */
function Marked({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return text;
  const parts = text.split(new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi"));
  return parts.map((p, i) => (i % 2 ? <mark key={i} className="bg-transparent text-ivory-50 underline decoration-crimson-500 decoration-2 underline-offset-4">{p}</mark> : p));
}

interface RowProps {
  id: string;
  top: number;
  H: number;
  left: number;
  thumb: boolean;
  dense: boolean;
  tight: boolean;
  here: boolean;
  aimed: boolean;
  back: boolean;
  words: string[];
  /** Null: the work in progress. */
  subject: string | null;
  author: string;
  time: number;
  merge: boolean;
  labels: Label[] | undefined;
  stash: boolean;
  tone: string;
  out: "left" | "right" | null;
}
const Row = memo(function Row({ id, top, H, left, thumb, dense, tight, here, aimed, back, words, subject, author, time, merge, labels, stash, tone, out }: RowProps) {
  const t = useT();
  const at = new Date(time * 1000).toISOString();
  const most = thumb ? 2 : 3;
  const tags = labels && (
    <span className={`flex min-w-0 items-center gap-1 ${thumb ? "" : "max-w-[55%] shrink-0"}`}>
      {labels.slice(0, most).map((l) => (
        <Tag key={l.kind + l.name} label={l} tone={tone} />
      ))}
      {labels.length > most && <span className="shrink-0 text-[11.5px] text-ivory-400">+{labels.length - most}</span>}
    </span>
  );
  const text = subject === null ? <span className="font-medium text-crimson-400">{t("tree.work")}</span> : stash ? `${t("tree.stash")} : ${subject.replace(/^(WIP on|On) [^:]+: /, "")}` : <Marked text={subject} words={words} />;
  return (
    <div
      id={id}
      role="option"
      aria-selected={here}
      className={`absolute inset-x-0 flex items-center rounded-md pr-3 ${here ? "" : aimed ? "bg-ivory-100/[.045]" : ""} ${back ? "opacity-40" : ""}`}
      style={{ top, height: H, paddingLeft: left + (thumb ? 10 : 14), ...(here && { background: `linear-gradient(90deg, color-mix(in srgb, ${tone} 34%, transparent), rgb(var(--ivory-100) / .07) 70%)` }) }}
    >
      {out && <span className="absolute size-1.5 rounded-full" style={{ left: out === "right" ? left - 7 : 1, background: tone }} aria-hidden="true" />}
      {thumb ? (
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[14.5px] leading-snug ${merge ? "text-ivory-400" : "text-ivory-100"}`}>{text}</span>
          {(!dense || labels) && (
            <span className="mt-0.5 flex min-w-0 items-center gap-2 text-[12px] text-ivory-500">
              {tags}
              {!dense && <span className={`truncate ${labels ? "max-w-[35%] shrink-0" : ""}`}>{subject === null ? "" : labels ? fmtAgo(at) : `${author}, ${fmtAgo(at)}`}</span>}
            </span>
          )}
        </span>
      ) : (
        <>
          <span className={`flex min-w-0 flex-1 items-center gap-2 ${dense ? "text-[13.5px]" : "text-[14.5px]"}`}>
            {tags}
            <span className={`min-w-0 truncate ${merge ? "text-ivory-400" : "text-ivory-100"}`}>{text}</span>
          </span>
          {subject !== null && (
            <>
              {!tight && <span className="ml-4 w-28 shrink-0 truncate text-[13px] text-ivory-500 max-xl:hidden">{author}</span>}
              <time className="ml-4 w-[5.5rem] shrink-0 text-right text-[13px] tabular-nums text-ivory-500" dateTime={at} title={fmtDateTime(at)}>
                {fmtAgo(at)}
              </time>
            </>
          )}
        </>
      )}
    </div>
  );
});
