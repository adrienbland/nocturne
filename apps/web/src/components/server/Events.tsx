import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Fragment, useDeferredValue, useState, type ReactNode } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { Bars } from "../charts";
import { Empty, LoadError, Skeleton } from "../ui";
import { copyText, type MenuEntry } from "../../lib/menu";
import { sound } from "../../lib/sound";
import { useMenu } from "../ContextMenu";
import { useLocation, useSearch } from "wouter";
import { useMarks } from "./engine/marks";
import { Day, Ribbon, Scroll, Stamp } from "./engine/Scroll";
import { clock, dayClock } from "./kit";
import { lng } from "./engine/lng";

export interface HubEvent {
  id: number;
  at: string;
  type: string;
  source: string;
  title: string;
  level: "info" | "success" | "warn" | "error";
  data: Record<string, unknown>;
}
/** The families the filter offers: what comes before the dot. */
const FAMILIES: [string, MessageKey][] = [
  ["", "server.e.all"],
  ["container.", "server.e.containers"],
  ["network.", "server.e.network"],
  ["git.", "server.e.git"],
  ["preview.", "server.e.previews"],
  ["budget.", "server.e.budget"],
  ["rule.", "server.e.rules"],
  ["game.", "server.e.games"],
];
/** What stops, and what answers it: the second says how long it lasted. */
const DOWN = /^(container\.(stopped|unhealthy|looping)|app\.down|game\.crashed)$/;
const UP = /^(container\.(started|healthy)|app\.up|game\.started)$/;
const nameOf = (e: HubEvent) => (typeof e.data?.name === "string" ? e.data.name : null);

export function EventsView() {
  const t = useT();
  const { marks, set } = useMarks();
  const [type, setType] = useState("");
  const [words, setWords] = useState("");
  const find = useDeferredValue(words.trim());
  const day = new URLSearchParams(useSearch()).get("day");
  const [only, setOnly] = useState<string | null>(day && /^\d{4}-\d\d-\d\d$/.test(day) ? day : null);
  const asked = `type=${encodeURIComponent(type)}&q=${encodeURIComponent(find)}`;
  const days30 = useQuery({ queryKey: ["hub-events", "days", asked], queryFn: () => api<{ day: string; n: number; bad: number }[]>(`/api/server/events/days?${asked}`), placeholderData: (x) => x, refetchInterval: 60_000 }).data;
  const q = useInfiniteQuery({
    queryKey: ["hub-events", asked, only],
    queryFn: ({ pageParam }) => api<HubEvent[]>(`/api/server/events?${asked}${only ? `&day=${only}` : ""}${pageParam ? `&before=${pageParam}` : ""}`),
    initialPageParam: 0,
    getNextPageParam: (l) => (l.length === 60 ? l.at(-1)!.id : undefined),
    refetchInterval: 20_000,
  });
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  const list = q.data?.pages.flat() ?? [];
  const days = new Map<string, HubEvent[]>();
  for (const e of list) {
    const d = new Date(e.at).toLocaleDateString("sv");
    days.set(d, [...(days.get(d) ?? []), e]);
  }
  /** How long it was down, for what is back. The list goes back in time. */
  const lasted = new Map<number, number>();
  const back = new Map<string, HubEvent>();
  for (const e of list) {
    const n = nameOf(e);
    if (!n) continue;
    if (UP.test(e.type)) back.set(n, e);
    else if (DOWN.test(e.type) && back.has(n)) {
      lasted.set(back.get(n)!.id, Math.round((Date.parse(back.get(n)!.at) - Date.parse(e.at)) / 60_000));
      back.delete(n);
    }
  }
  const readTo = marks?.readTo ?? null;
  const plain = !find && !only && !type;
  const fresh = readTo === null ? 0 : list.filter((e) => e.id > readTo).length;
  const kept = list.find((e) => readTo !== null && e.id <= readTo);
  const keep = (id: number) => (set({ readTo: id }), sound.play("page"));
  const dayWord = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(lng(), { day: "numeric", month: "short" });
  return (
    <>
      {days30 && (
        <Bars
          className="mb-7"
          height={120}
          now
          label={t("tower.log.days")}
          say={(v) => t("tower.log.n", { n: v })}
          points={days30.map((d) => ({ at: dayWord(d.day), note: d.bad ? t("tower.log.bad", { n: d.bad }) : undefined, v: d.n, bad: d.day === only }))}
          onPick={(i) => setOnly(days30[i]!.day === only ? null : days30[i]!.day)}
        />
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="field min-w-0 flex-1 basis-60 md:max-w-sm" type="search" value={words} onChange={(e) => setWords(e.target.value)} placeholder={t("tower.log.find")} aria-label={t("tower.log.find")} />
        {only && (
          <button className="pill-ivory h-10" onClick={() => setOnly(null)} title={t("tower.log.all")}>
            {t("tower.log.only", { d: dayWord(only) })}
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>
      <div className="scrollbar-none mb-8 flex gap-2 overflow-x-auto max-md:pr-6" role="group" aria-label={t("server.e.filter")}>
        {FAMILIES.map(([id, label]) => (
          <button key={id} aria-pressed={type === id} className={`shrink-0 ${type === id ? "pill-ivory" : "pill-line"}`} onClick={() => setType(id)}>
            {t(label)}
          </button>
        ))}
        {type && !FAMILIES.some(([id]) => id === type) && (
          <button aria-pressed="true" className="pill-ivory shrink-0 font-mono text-[13px]" onClick={() => setType("")}>
            {type}
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>
      {!q.data && <Skeleton className="h-72" />}
      {q.data && !list.length && (find || only || type ? <p className="voice py-6 text-lg text-ivory-300">{t("tower.log.none")}</p> : <Empty title={t("server.e.none")}>{t("server.e.noneLead")}</Empty>)}
      {list.length > 0 && (
        <Scroll>
          {plain && marks && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <p className="title text-[19px] text-ivory-50">
                {readTo === null ? t("eng.log.noMark") : fresh ? t(fresh === 1 ? "eng.log.new1" : "eng.log.new", { n: kept ? fresh : `${fresh}+` }) : t("eng.log.allRead")}
              </p>
              {(readTo === null || fresh > 0) && (
                <button className="pill-ivory" onClick={() => keep(list[0]!.id)}>
                  {t(readTo === null ? "eng.log.lay" : "eng.log.read")}
                </button>
              )}
            </div>
          )}
          {[...days].map(([day, events]) => (
            <Day key={day} at={events[0]!.at}>
              {runs(events, plain ? readTo : null).map((run) => (
                <Fragment key={run[0]!.id}>
                  {plain && kept && kept.id === run[0]!.id && fresh > 0 && <Ribbon>{t("eng.log.mark", { d: dayClock(kept.at) })}</Ribbon>}
                  <Run run={run} lasted={lasted} onKeep={keep} onOnly={(ty) => setType(ty)} />
                </Fragment>
              ))}
            </Day>
          ))}
        </Scroll>
      )}
      {q.hasNextPage && (
        <button className="pill-line mt-6" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          {t("server.e.more")}
        </button>
      )}
    </>
  );
}

/** The same thing said many times in a few minutes is one line, that opens. The bookmark parts a run. */
function runs(list: HubEvent[], mark: number | null): HubEvent[][] {
  const all: HubEvent[][] = [];
  for (const e of list) {
    const last = all.at(-1);
    const parted = mark !== null && last && last.at(-1)!.id > mark && e.id <= mark;
    if (last && !parted && last[0]!.type === e.type && last[0]!.level === e.level && Date.parse(last[0]!.at) - Date.parse(e.at) < 5 * 60_000) last.push(e);
    else all.push([e]);
  }
  return all.flatMap((r) => (r.length > 3 ? [r] : r.map((e) => [e])));
}

interface Acts {
  lasted: Map<number, number>;
  onKeep: (id: number) => void;
  onOnly: (type: string) => void;
}
function Run({ run, ...acts }: { run: HubEvent[] } & Acts) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      {(open ? run : run.slice(0, 1)).map((e, i) => (
        <Line key={e.id} e={e} {...acts}>
          {run.length > 1 && i === 0 && (
            <button className="link text-[13px]" aria-expanded={open} onClick={() => setOpen(!open)}>
              {t(open ? "tower.log.less" : "tower.log.same", { n: run.length - 1 })}
            </button>
          )}
        </Line>
      ))}
    </>
  );
}
function Line({ e, lasted, onKeep, onOnly, children }: { e: HubEvent; children: ReactNode } & Acts) {
  const t = useT();
  const [, go] = useLocation();
  const box = e.type.startsWith("container.") && e.type !== "container.removed" ? nameOf(e) : null;
  const mins = lasted.get(e.id);
  const menu = useMenu(
    (): MenuEntry[] => [
      ...(box ? [{ label: t("eng.log.sheet", { name: box }), icon: "box" as const, run: () => go(`/server/containers?c=${encodeURIComponent(box)}`) }] : []),
      { label: t("eng.log.lay"), icon: "relic", run: () => onKeep(e.id) },
      { label: t("eng.log.kind"), icon: "search", run: () => onOnly(e.type) },
      { label: t("eng.log.copy"), icon: "note", run: () => void copyText(`${dayClock(e.at)} ${e.title}`, t("eng.log.copied")) },
    ],
    e.title,
  );
  const words = <span className={e.level === "error" ? "font-semibold text-crimson-400" : e.level === "warn" ? "font-medium text-ember-400" : "text-ivory-100"}>{e.title}</span>;
  return (
    <li className="e-entry" data-bad={e.level === "error" || undefined} {...menu}>
      <span className="num text-sm text-ivory-400">{clock(e.at)}</span>
      <Stamp type={e.type} tone={e.level} />
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 text-[15px]">
        {box ? (
          <button className="tap text-left underline-offset-4 hover:underline" onClick={() => go(`/server/containers?c=${encodeURIComponent(box)}`)}>
            {words}
          </button>
        ) : (
          words
        )}
        {mins !== undefined && !/\d+ min/.test(e.title) && <span className="text-[13px] text-ivory-400">{t("eng.log.lasted", { t: mins < 90 ? `${Math.max(1, mins)} min` : `${Math.round(mins / 60)} h` })}</span>}
        {children}
      </span>
    </li>
  );
}
