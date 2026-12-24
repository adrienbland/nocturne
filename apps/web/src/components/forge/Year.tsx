import type { GitCalendar, GitDayCommit } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtDayMonth, fmtWeekday } from "../../lib/date";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { Skeleton } from "../ui";
import { Bars } from "../charts";
import { dayKey } from "./smith/blade";
import "./smith/smith.css";

/** A year of one's own commits: a square a day, what each day held, and how steady it was. */

type Days = Record<string, number>;
export const useCalendar = () =>
  useQuery({
    queryKey: ["git", "heatmap"],
    // An agent from before the calendar by repository answers with the days alone.
    queryFn: async () => {
      const r = await api<GitCalendar | Days>("/api/git/heatmap");
      return "repos" in r ? (r as GitCalendar).repos : { "": r as Days };
    },
    staleTime: 300_000,
    retry: false,
  });

const DAYS = 365;
const LEFT = 18;
const TOP = 18;
/** Cold coal, then hotter and hotter. */
const TONES = ["#262124", "#6d2118", "#c4401f", "#f58f3e", "#ffe8bd"];
/** Four lumps, none of them square, in a side of 1. */
const LUMPS = ["M.1.24.34.02.8.06 1 .38.9.84.52 1 .12.88 0 .5Z", "M.02.36.26.06.66 0 .96.22 1 .7.72.98.24.94.04.74Z", "M.18.06.6.02.98.2.94.66.74.96.3 1 .02.72 0 .28Z", "M0 .3.3 0 .74.08 1 .5.86.9.42 1 .1.86.06.56Z"];
const noon = (key: string) => new Date(`${key}T12:00:00`);
const longDay = (key: string) => `${fmtWeekday(noon(key))} ${fmtDayMonth(noon(key))}`;

function useDays(days: Days) {
  return useMemo(() => {
    const now = new Date();
    const list = Array.from({ length: DAYS }, (_, i) => {
      const key = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (DAYS - 1 - i), 12));
      return { key, n: days[key] ?? 0 };
    });
    const busy = list.filter((d) => d.n).map((d) => d.n).sort((a, b) => a - b);
    // Four shades with as many days in each: a quiet project shows its rhythm as well as a busy one.
    const cut = [0.4, 0.7, 0.92].map((q) => busy[Math.floor(q * (busy.length - 1))] ?? 1);
    let [run, longest] = [0, 0];
    for (const d of list) longest = Math.max(longest, (run = d.n ? run + 1 : 0));
    // Today is not over: a day without a commit yet breaks nothing.
    let streak = 0;
    for (let i = list.length - (list[list.length - 1]!.n ? 1 : 2); i >= 0 && list[i]!.n; i--) streak++;
    const best = list.reduce((a, b) => (b.n > a.n ? b : a), list[0]!);
    const week = Array.from({ length: 7 }, (_, k) => ({ at: fmtWeekday(new Date(2024, 0, 1 + k, 12)), v: list.reduce((a, d) => a + (d.n && (noon(d.key).getDay() + 6) % 7 === k ? d.n : 0), 0) }));
    return { week, list, total: busy.reduce((a, b) => a + b, 0), active: busy.length, longest, streak, best, tone: (n: number) => (n ? 1 + cut.filter((c) => n > c).length : 0) };
  }, [days]);
}

export function Year({ only, title }: { only?: string; title?: ReactNode }) {
  const t = useT();
  const q = useCalendar();
  const [repo, setRepo] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [aim, setAim] = useState<string | null>(null);
  const kept = only ?? repo;
  const days = useMemo(() => {
    if (kept !== null) return q.data?.[kept] ?? {};
    const sum: Days = {};
    for (const r of Object.values(q.data ?? {})) for (const [d, n] of Object.entries(r)) sum[d] = (sum[d] ?? 0) + n;
    return sum;
  }, [q.data, kept]);
  const y = useDays(days);
  const repos = useMemo(() => {
    const [since, today] = [y.list[0]!.key, y.list[y.list.length - 1]!.key];
    return Object.entries(q.data ?? {})
      .map(([name, d]) => ({ name, n: Object.entries(d).reduce((a, [k, n]) => a + (k >= since && k <= today ? n : 0), 0) }))
      .filter((r) => r.name && r.n)
      .sort((a, b) => b.n - a.n);
  }, [q.data, y.list]);
  if (q.isError) return null;
  if (!q.data) return <Skeleton className="h-40" />;
  const said = aim ?? picked;
  const split = said && kept === null ? repos.filter((r) => q.data[r.name]?.[said]).map((r) => `${r.name} ${q.data[r.name]![said]}`) : [];
  const count = (n: number) => t(n === 1 ? "year.one" : "year.many", { n });
  return (
    <section aria-label={t("git.heatmap")}>
      {title}
      {!only && repos.length > 1 && (
        <div className="scrollbar-none -mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label={t("year.filter")}>
          {[{ name: "", n: repos.reduce((a, r) => a + r.n, 0) }, ...repos.slice(0, 8)].map((r) => (
            <button key={r.name} className={`${(repo ?? "") === r.name ? "pill-ivory" : "pill-line"} shrink-0`} aria-pressed={(repo ?? "") === r.name} onClick={() => setRepo(r.name || null)}>
              {r.name ? <Logo kind="project" name={r.name} size={18} /> : null}
              {r.name || t("year.all")} <span className="num text-[13px] font-normal opacity-70">{r.n}</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,1fr)_13rem]">
        <div className="smith-bed night min-w-0 self-start px-4 pb-2 pt-4 sm:px-5">
          <Squares list={y.list} tone={y.tone} aim={aim} picked={picked} onAim={setAim} onPick={(d) => setPicked((p) => (p === d ? null : d))} count={count} />
          <p className="mt-2 min-h-5 text-[13px] text-ivory-400" aria-live="polite">
            {said ? `${longDay(said)} : ${count(days[said] ?? 0)}${split.length > 1 ? ` (${split.join(", ")})` : split.length ? `, ${split[0]!.replace(/ \d+$/, "")}` : ""}` : t("year.hint")}
          </p>
        </div>
        <dl className="grid grid-cols-2 content-start gap-x-6 gap-y-3 text-[13px] text-ivory-400 sm:grid-cols-4 lg:grid-cols-[1fr_auto] lg:items-baseline lg:gap-y-2">
          {(
            [
              ["year.total", y.total],
              ["year.active", y.active],
              ["year.streak", t("year.days", { n: y.streak })],
              ["year.longest", t("year.days", { n: y.longest })],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="lg:contents">
              <dt>{t(k)}</dt>
              <dd className="num text-[15px] font-semibold text-ivory-100 lg:text-right">{v}</dd>
            </div>
          ))}
          <div className="col-span-full mt-2 max-lg:hidden">
            <dt className="mb-1">{t("smith.git.week")}</dt>
            <dd>
              <Bars bare height={64} label={t("smith.git.week")} points={y.week} say={count} />
            </dd>
          </div>
          {y.best.n > 0 && (
            <div className="col-span-full border-t border-ink-700/80 pt-2.5 max-lg:hidden">
              <button className="link text-left text-[13px]" onClick={() => setPicked(y.best.key)}>
                {t("year.best", { day: fmtDayMonth(noon(y.best.key)), n: y.best.n })}
              </button>
            </div>
          )}
        </dl>
      </div>
      {picked && <Day key={picked} date={picked} only={kept} list={y.list} onMove={setPicked} onClose={() => setPicked(null)} />}
    </section>
  );
}

/** A column a week, Monday on top. One drawing: the day is found under the finger. */
function Squares({ list, tone, aim, picked, onAim, onPick, count }: { list: { key: string; n: number }[]; tone: (n: number) => number; aim: string | null; picked: string | null; onAim: (d: string | null) => void; onPick: (d: string) => void; count: (n: number) => string }) {
  const t = useT();
  const pane = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setRoom(Math.floor(e!.contentRect.width)));
    if (pane.current) o.observe(pane.current);
    return () => o.disconnect();
  }, []);
  const pad = (noon(list[0]!.key).getDay() + 6) % 7;
  const weeks = Math.ceil((list.length + pad) / 7);
  const step = Math.max(16, Math.min(21, (room - LEFT) / weeks));
  const side = step - 2;
  const W = LEFT + weeks * step;
  const H = TOP + 7 * step;
  // On a phone it opens on today, not on last year.
  useEffect(() => {
    if (pane.current) pane.current.scrollLeft = pane.current.scrollWidth;
  }, [W]);
  const place = (i: number) => ({ x: LEFT + Math.floor((i + pad) / 7) * step, y: TOP + ((i + pad) % 7) * step });
  const months = useMemo(() => {
    const f = new Intl.DateTimeFormat(document.documentElement.lang || "fr", { month: "short" });
    return list.flatMap((d, i) => (d.key.endsWith("-01") && i + pad < (weeks - 2) * 7 ? [{ i, text: f.format(noon(d.key)) }] : []));
  }, [list, pad, weeks]);
  const names = useMemo(() => {
    const f = new Intl.DateTimeFormat(document.documentElement.lang || "fr", { weekday: "narrow" });
    // The first of January 2024 was a Monday.
    return [0, 2, 4].map((k) => [k, f.format(new Date(2024, 0, 1 + k, 12))] as const);
  }, []);
  const under = (e: { clientX: number; clientY: number; currentTarget: Element }) => {
    const b = e.currentTarget.getBoundingClientRect();
    const [c, r] = [Math.floor((e.clientX - b.left - LEFT) / step), Math.floor((e.clientY - b.top - TOP) / step)];
    return c < 0 || r < 0 || r > 6 ? null : (list[c * 7 + r - pad]?.key ?? null);
  };
  const at = (key: string | null) => (key ? list.findIndex((d) => d.key === key) : -1);
  const ring = (key: string | null, color: string) => {
    const i = at(key);
    if (i < 0) return null;
    const p = place(i);
    return <rect x={p.x - 1.5} y={p.y - 1.5} width={side + 3} height={side + 3} rx={3.5} fill="none" stroke={color} strokeWidth={1.5} />;
  };
  const squares = useMemo(
    () =>
      list.map((d, i) => {
        const p = place(i);
        return <path key={d.key} d={LUMPS[(i * 7) % 4]} transform={`translate(${p.x} ${p.y}) scale(${side})`} fill={TONES[tone(d.n)]} />;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, tone, step, pad],
  );
  return (
    <div ref={pane} className="scrollbar-none overflow-x-auto overscroll-x-contain">
      <svg
        width={W}
        height={H + 2}
        className="block cursor-pointer rounded-sm outline-none focus-visible:ring-1 focus-visible:ring-ivory-300"
        role="application"
        tabIndex={0}
        aria-label={`${t("git.heatmap")}. ${t("year.hint")}`}
        onPointerMove={(e) => e.pointerType === "mouse" && onAim(under(e))}
        onPointerLeave={() => onAim(null)}
        onBlur={() => onAim(null)}
        onClick={(e) => {
          const d = under(e);
          if (d) onPick(d);
        }}
        onKeyDown={(e) => {
          const by = ({ ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 } as Record<string, number>)[e.key];
          const now = at(aim ?? picked);
          if (by) onAim(list[Math.max(0, Math.min(list.length - 1, (now < 0 ? list.length - 1 : now) + (now < 0 ? 0 : by)))]!.key);
          else if ((e.key === "Enter" || e.key === " ") && now >= 0) onPick(list[now]!.key);
          else return;
          e.preventDefault();
        }}
      >
        <title>{aim ? `${longDay(aim)} : ${count(list[at(aim)]?.n ?? 0)}` : ""}</title>
        {room > 0 && (
          <>
            {months.map((m) => (
              <text key={m.i} x={place(m.i).x} y={11} fontSize={11} fill="#9A958D">
                {m.text}
              </text>
            ))}
            {names.map(([k, n]) => (
              <text key={k} x={0} y={TOP + k * step + side - 2} fontSize={10.5} fill="#858078">
                {n}
              </text>
            ))}
            {squares}
            {ring(picked, "#F2EDE3")}
            {ring(aim, "#B5B0A8")}
          </>
        )}
      </svg>
    </div>
  );
}

const FEW = 6;
/** What was done that day, repository by repository; each commit opens in its tree. */
function Day({ date, only, list, onMove, onClose }: { date: string; only: string | null; list: { key: string; n: number }[]; onMove: (d: string) => void; onClose: () => void }) {
  const t = useT();
  const q = useQuery({ queryKey: ["git", "day", date], queryFn: () => api<GitDayCommit[]>(`/api/forge/day?date=${date}`), staleTime: 60_000, retry: false });
  const [open, setOpen] = useState<string | null>(null);
  const groups = new Map<string, GitDayCommit[]>();
  for (const c of q.data ?? []) if (only === null || c.repo === only) groups.set(c.repo, [...(groups.get(c.repo) ?? []), c]);
  const i = list.findIndex((d) => d.key === date);
  const before = list.slice(0, i).reverse().find((d) => d.n)?.key;
  const after = list.slice(i + 1).find((d) => d.n)?.key;
  const step = (to: string | undefined, label: string, turn: string) => (
    <button className="pill-ghost size-10 px-0" disabled={!to} aria-label={label} title={label} onClick={() => to && onMove(to)}>
      <Icon name="back" className={`size-[18px] ${turn}`} />
    </button>
  );
  const day = longDay(date);
  return (
    <div className="panel mt-4 p-5">
      <div className="mb-2 flex items-center gap-1">
        <h3 className="title mr-auto text-[17px] text-ivory-50">{`${day[0]!.toUpperCase()}${day.slice(1)}`}</h3>
        {step(before, t("year.before"), "")}
        {step(after, t("year.after"), "rotate-180")}
        <button className="link ml-2 min-h-10 text-sm" onClick={onClose}>
          {t("common.close")}
        </button>
      </div>
      {q.isError ? (
        <p className="text-sm text-ivory-300">{(q.error as Error).message}</p>
      ) : !q.data ? (
        <Skeleton className="h-24" />
      ) : !groups.size ? (
        <p className="text-sm text-ivory-400">{t("year.none")}</p>
      ) : (
        <div className="grid gap-x-12 gap-y-6 lg:grid-cols-2">
          {[...groups].map(([repo, commits]) => (
            <div key={repo} className={`min-w-0 ${groups.size === 1 ? "lg:col-span-2" : ""}`}>
              {only === null && (
                <Link href={`/git?repo=${encodeURIComponent(repo)}`} className="mb-1 flex min-h-10 items-center gap-2.5 font-semibold text-ivory-100 hover:text-white">
                  <Logo kind="project" name={repo} size={22} />
                  <span className="min-w-0 truncate">{repo}</span>
                  <span className="num text-[13px] font-normal text-ivory-500">{commits.length}</span>
                </Link>
              )}
              <ul>
                {(open === repo ? commits : commits.slice(0, FEW)).map((c) => (
                  <li key={c.h} className="row">
                    <Link href={`/git?repo=${encodeURIComponent(repo)}&commit=${c.h}`} className="flex min-h-10 items-baseline gap-3 py-2 text-sm text-ivory-200 hover:text-white">
                      <time className="num shrink-0 text-[13px] text-ivory-500" dateTime={c.at}>
                        {new Date(c.at).toLocaleTimeString(document.documentElement.lang || "fr", { hour: "2-digit", minute: "2-digit" })}
                      </time>
                      <span className="min-w-0 flex-1 truncate" title={c.s}>
                        {c.s}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {commits.length > FEW && open !== repo && (
                <button className="link min-h-10 text-sm" onClick={() => setOpen(repo)}>
                  {t("year.rest", { n: commits.length - FEW })}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
