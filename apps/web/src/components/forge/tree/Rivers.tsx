import type { GitTreePage } from "@nocturne/shared";
import { dtf } from "../../../lib/intl";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { fmtShortDate } from "../../../lib/date";
import { Empty, Segmented } from "../../ui";
import { TONES_CLASS, toneOf } from "./look";
import { build } from "./model";

/**
 * A project seen from far: time from left to right, the main branch as the trunk, every other one a
 * river that leaves it, swells with the commits, and flows back at its merge or stops where the work did.
 */
const SPANS = { m3: 92, y1: 365, all: 0 } as const;
type Span = keyof typeof SPANS;
const MOST = 28;
const STEP = 5;
const DAY = 86_400_000;

interface River {
  id: number;
  name: string;
  tone: number;
  n: number;
  from: number;
  to: number;
  /** Rows of the commit it left from and of its merge, -1 when there is none. */
  fork: number;
  merged: number;
  tip: string;
  times: number[];
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export default function Rivers({ data, onOpen, loading, onMore, most = MOST }: { data: GitTreePage; onOpen: (h: string) => void; loading: boolean; onMore: () => void; most?: number }) {
  const t = useT();
  const [span, setSpan] = useState<Span | null>(null);
  const [aim, setAim] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setRoom(Math.round(e!.contentRect.width)));
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, []);

  const m = useMemo(() => build(data, { branch: null, author: null, remotes: true, line: false }, 0), [data]);
  // Work put aside is not drawn here: it must not stretch the time either.
  const [oldest, newest] = useMemo(() => {
    const aside = new Set(data.stashes.map((s) => s.h));
    let [a, b] = [Infinity, 0];
    for (const c of data.commits) if (!aside.has(c.h)) [a, b] = [Math.min(a, c.t), Math.max(b, c.t)];
    return [a * 1000, b * 1000];
  }, [data]);
  const age = (Date.now() - oldest) / DAY;
  // The shortest period that holds the whole project, or its last year.
  const now: Span = span ?? (age < 100 ? "all" : (Date.now() - newest) / DAY < 60 ? "m3" : "y1");
  const end = Math.max(newest, now === "all" ? newest : Date.now());
  const start = now === "all" ? oldest : Math.max(oldest, end - SPANS[now] * DAY);
  const W = Math.max(room, room < 640 ? 760 : 0);

  const rivers = useMemo(() => {
    const times = m.g.strands.map(() => [] as number[]);
    m.list.forEach((c, r) => times[m.g.strand[r]!]!.push(c.t * 1000));
    const stashes = new Set(data.stashes.map((s) => s.h));
    const all: River[] = m.g.strands
      .map((s, id) => ({ id, name: s.name, tone: s.tone, n: times[id]!.filter((x) => x >= start).length, from: Math.min(...times[id]!), to: Math.max(...times[id]!), fork: s.fork, merged: s.merged, tip: m.list[s.first]!.h, times: times[id]! }))
      .filter((r) => r.n > 0 && !stashes.has(r.tip));
    const main = m.main >= 0 ? m.g.strand[m.main]! : (all[0]?.id ?? 0);
    // The big and the long ones first, and what is still open before what is over.
    const weight = (r: River) => r.n + Math.sqrt((r.to - Math.max(start, r.from)) / DAY) * 2 + (r.merged < 0 ? 4 : 0);
    const rest = all.filter((r) => r.id !== main).sort((a, b) => weight(b) - weight(a));
    return { trunk: all.find((r) => r.id === main) ?? null, rest: rest.slice(0, most), all: rest.length };
  }, [m, start, data.stashes, most]);

  const drawn = useMemo(() => {
    if (!W || end <= start) return null;
    const L = 8;
    const R = 40;
    const x = (ms: number) => L + ((ms - start) / (end - start)) * (W - L - R);
    // Commits per step, spread over their neighbours: how wide the river is there.
    const n = Math.ceil(W / STEP) + 1;
    const flow = (times: number[]) => {
      const bins = new Float32Array(n);
      for (const ms of times) if (ms >= start) bins[Math.max(0, Math.min(n - 1, Math.round(x(ms) / STEP)))]! += 1;
      const out = new Float32Array(n);
      const K = [0.06, 0.12, 0.2, 0.24, 0.2, 0.12, 0.06];
      for (let i = 0; i < n; i++) if (bins[i]) for (let k = -3; k <= 3; k++) if (i + k >= 0 && i + k < n) out[i + k]! += bins[i]! * K[k + 3]!;
      return out;
    };
    const flows = new Map(([...(rivers.trunk ? [rivers.trunk] : []), ...rivers.rest] as River[]).map((r) => [r.id, flow(r.times)]));
    const peak = Math.max(0.3, ...[...flows.values()].map((f) => Math.max(...f)));
    const wide = (id: number, i: number, most: number) => 2.2 + Math.sqrt((flows.get(id)?.[i] ?? 0) / peak) * most;
    const at = (r: number) => m.list[r]!.t * 1000;

    /* Rows above and below the trunk, the nearest free one first. */
    const taken = new Map<number, [number, number][]>();
    const track = new Map<number, number>();
    const parent = (r: River) => (r.fork >= 0 && r.fork < m.list.length ? m.g.strand[r.fork]! : -1);
    const into = (r: River) => (r.merged >= 0 ? m.g.strand[r.merged]! : -1);
    const spans = new Map(
      rivers.rest.map((r) => {
        const x0 = x(Math.max(start, r.fork >= 0 && r.fork < m.list.length ? Math.min(at(r.fork), r.from) : r.from));
        const x1 = Math.max(x0 + 26, x(r.merged >= 0 ? Math.max(r.to, at(r.merged)) : r.to));
        return [r.id, [x0, x1] as [number, number]];
      }),
    );
    for (const r of [...rivers.rest].sort((a, b) => spans.get(a.id)![0] - spans.get(b.id)![0])) {
      const [x0, x1] = spans.get(r.id)!;
      const until = Math.max(x1, x0 + 26 + (r.name || "?").slice(0, 26).length * 6.4) + 14;
      for (let k = 1; ; k++) {
        const side = [k, -k].find((s) => (taken.get(s) ?? []).every(([a, b]) => until < a || x0 > b));
        if (side === undefined) continue;
        taken.set(side, [...(taken.get(side) ?? []), [x0, until]]);
        track.set(r.id, side);
        break;
      }
    }
    const up = Math.max(0, ...[...track.values()]);
    const down = Math.max(0, ...[...track.values()].map((k) => -k));
    const TRACK = up + down > 9 ? 28 : 38;
    const mid = 26 + up * TRACK + 10;
    // The names of the releases stand just under the trunk.
    const flagged = data.refs.some((r) => r.kind === "tag" && m.at.has(r.h) && at(m.at.get(r.h)!) >= start) ? 14 : 0;
    const level = (id: number) => mid - (track.get(id) ?? 0) * TRACK - Math.sign(track.get(id) ?? 0) * 6 + ((track.get(id) ?? 0) < 0 ? flagged : 0);
    const H = mid + down * TRACK + flagged + 46;

    const shape = (x0: number, x1: number, y: (px: number) => number, w: (px: number) => number) => {
      const tops: string[] = [];
      const lows: string[] = [];
      const steps = Math.max(4, Math.ceil((x1 - x0) / STEP));
      for (let i = 0; i <= steps; i++) {
        const px = x0 + ((x1 - x0) * i) / steps;
        const [cy, half] = [y(px), w(px) / 2];
        tops.push(`${px.toFixed(1)} ${(cy - half).toFixed(1)}`);
        lows.push(`${px.toFixed(1)} ${(cy + half).toFixed(1)}`);
      }
      return `M${tops.join("L")}L${lows.reverse().join("L")}Z`;
    };
    const list = rivers.rest.map((r) => {
      const [x0, x1] = spans.get(r.id)!;
      const own = level(r.id);
      const known = (id: number) => id >= 0 && (id === rivers.trunk?.id || track.has(id));
      const y0 = known(parent(r)) ? level(parent(r)) : own;
      const y1 = known(into(r)) ? level(into(r)) : own;
      const bend = Math.min(34, (x1 - x0) / 2);
      return {
        ...r,
        open: r.merged < 0,
        x: x0,
        label: { x: Math.min(x0 + (y0 === own ? 0 : bend * 0.8), W - 6 - (r.name || "?").slice(0, 26).length * 6.4), y: own - 9 - Math.max(0, wide(r.id, Math.round((x0 + bend) / STEP), 15) / 2 - 3) },
        end: { x: x1, y: own },
        d: shape(
          x0,
          x1,
          (px) => y0 + (own - y0) * smooth((px - x0) / bend) + (y1 - own) * smooth((px - (x1 - bend)) / bend),
          (px) => wide(r.id, Math.round(px / STEP), 15) * Math.min(1, 0.6 + (px - x0) / 30),
        ),
      };
    });
    const T = rivers.trunk;
    const trunk = T && { ...T, d: shape(x(Math.max(start, T.from)), x(T.to), () => mid, (px) => wide(T.id, Math.round(px / STEP), 22) + 1.5) };

    /* Months, or years when there are many. */
    const ticks: { x: number; text: string }[] = [];
    const days = (end - start) / DAY;
    const every = days < 45 ? 0 : days < 420 ? 1 : days < 1100 ? 3 : 12;
    const d = new Date(start);
    if (!every) {
      const gap = Math.max(1, Math.round(days / 8));
      for (d.setHours(0, 0, 0, 0), d.setDate(d.getDate() + 1); d.getTime() < end; d.setDate(d.getDate() + gap)) ticks.push({ x: x(d.getTime()), text: fmtShortDate(d.toISOString()) });
    } else
      for (d.setDate(1), d.setHours(0, 0, 0, 0), d.setMonth(d.getMonth() + 1); d.getTime() < end; d.setMonth(d.getMonth() + 1)) {
        if (d.getMonth() % every) continue;
        ticks.push({ x: x(d.getTime()), text: d.getMonth() === 0 || every === 12 ? String(d.getFullYear()) : dtf(document.documentElement.lang || "fr", { month: "short" }).format(d) });
      }
    const flags: { x: number; name: string; h: string }[] = [];
    for (const r of data.refs.filter((r) => r.kind === "tag" && m.at.has(r.h)).sort((a, b) => a.t - b.t)) {
      const ms = at(m.at.get(r.h)!);
      if (ms < start) continue;
      const px = x(ms);
      if (!flags.length || px - flags[flags.length - 1]!.x > 14 + flags[flags.length - 1]!.name.length * 6.2) flags.push({ x: px, name: r.name, h: r.h });
    }
    return { H, mid, list, trunk, ticks: ticks.filter((k, i) => !i || k.x - ticks[i - 1]!.x > 26), flags };
  }, [W, rivers, m, start, end, data.refs]);

  /* The latest first: on a phone the drawing opens on today. */
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (pane.current) pane.current.scrollLeft = pane.current.scrollWidth;
  }, [W, now]);

  const said = drawn && (drawn.list.find((r) => r.id === aim) ?? (aim !== null && drawn.trunk?.id === aim ? drawn.trunk : null));
  const tell = (r: River) => {
    const day = (ms: number) => fmtShortDate(new Date(ms).toISOString());
    const what = r.id === rivers.trunk?.id ? "" : ` ${t(r.merged < 0 ? "tree.rivers.open" : "tree.rivers.merged")}`;
    return `${t("tree.rivers.one", { name: r.name || t("tree.unnamed"), n: r.times.length, from: day(r.from), to: day(r.to) }).replace("..", ".")}${what ? `${what[0]}${what.slice(1, 2).toUpperCase()}${what.slice(2)}.` : ""}`;
  };
  const press = (r: River) => ({
    role: "button",
    tabIndex: 0,
    "aria-label": tell(r),
    className: "cursor-pointer outline-none",
    onClick: () => onOpen(r.tip),
    onKeyDown: (e: React.KeyboardEvent) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen(r.tip)),
    onPointerEnter: () => setAim(r.id),
    onPointerLeave: () => setAim(null),
    onFocus: () => setAim(r.id),
    onBlur: () => setAim(null),
  });

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <p className="max-w-[62ch] text-[15px] leading-relaxed text-ivory-300" aria-live="polite">
          {said ? tell(said) : t("tree.rivers.lead")}
        </p>
        <Segmented
          label={t("tree.rivers.span")}
          value={now}
          onChange={setSpan}
          options={[
            ["m3", t("tree.rivers.m3")],
            ["y1", t("tree.rivers.y1")],
            ["all", t("tree.rivers.all")],
          ]}
        />
      </div>
      <div ref={box} className={TONES_CLASS}>
        {!rivers.trunk && !rivers.rest.length ? (
          <Empty>{t("tree.rivers.empty")}</Empty>
        ) : (
          drawn && (
            <div ref={pane} className="scrollbar-thin overflow-x-auto overscroll-x-contain">
              <svg width={W} height={drawn.H} className="block">
                {drawn.ticks.map((k) => (
                  <g key={k.x}>
                    <line x1={k.x} x2={k.x} y1={12} y2={drawn.H - 22} stroke="#2C2C31" strokeWidth={1} />
                    <text x={k.x + 4} y={drawn.H - 8} fontSize={11} fill="#9A958D">
                      {k.text}
                    </text>
                  </g>
                ))}
                {[...drawn.list].reverse().map((r) => (
                  <g key={r.id} {...press(r)} opacity={aim !== null && aim !== r.id ? 0.35 : 1} style={{ transition: "opacity .16s" }}>
                    <path d={r.d} stroke="transparent" strokeWidth={14} fill="none" />
                    <path d={r.d} style={{ fill: toneOf(r.tone) }} fillOpacity={r.open ? 1 : 0.62} stroke={aim === r.id ? "#F2EDE3" : "none"} strokeWidth={1} />
                    {r.open && <circle cx={r.end.x} cy={r.end.y} r={4} style={{ stroke: toneOf(r.tone) }} strokeWidth={2} fill="#0E0E10" />}
                  </g>
                ))}
                {drawn.trunk && (
                  <g {...press(drawn.trunk)} opacity={aim !== null && aim !== drawn.trunk.id ? 0.5 : 1} style={{ transition: "opacity .16s" }}>
                    <path d={drawn.trunk.d} style={{ fill: toneOf(drawn.trunk.tone) }} />
                  </g>
                )}
                {drawn.flags.map((f) => (
                  <g key={f.name} className="cursor-pointer" onClick={() => onOpen(f.h)}>
                    <line x1={f.x} x2={f.x} y1={drawn.mid - 15} y2={drawn.mid + 15} stroke="#0E0E10" strokeWidth={4} />
                    <line x1={f.x} x2={f.x} y1={drawn.mid - 15} y2={drawn.mid + 15} stroke="#F2EDE3" strokeWidth={1.4} />
                    <text x={f.x + 5} y={drawn.mid + 21} fontSize={11} fontWeight={600} fill="#CFC9BE" stroke="#0E0E10" strokeWidth={3} style={{ paintOrder: "stroke" }}>
                      {f.name}
                    </text>
                  </g>
                ))}
                {drawn.list.map((r) => (
                  <text key={r.id} x={r.label.x} y={r.label.y} fontSize={11.5} fontWeight={550} fill={aim === r.id ? "#F7F3EC" : "#CFC9BE"} stroke="#0E0E10" strokeWidth={3} style={{ paintOrder: "stroke", pointerEvents: "none" }} opacity={aim !== null && aim !== r.id ? 0.35 : 1}>
                    {(r.name || t("tree.unnamed")).slice(0, 26)}
                  </text>
                ))}
              </svg>
            </div>
          )
        )}
      </div>
      <p className="mt-2 text-[13px] text-ivory-500">
        {rivers.all > rivers.rest.length && `${t("tree.rivers.more", { n: rivers.rest.length, all: rivers.all })} `}
        {data.next && (
          <>
            {t("tree.rivers.partial")}{" "}
            <button className="link min-h-10 text-[13px]" disabled={loading} onClick={onMore}>
              {t(loading ? "tree.more" : "tree.rivers.load")}
            </button>
          </>
        )}
      </p>
    </section>
  );
}
