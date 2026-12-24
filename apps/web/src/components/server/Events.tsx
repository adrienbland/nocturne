import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { Bars } from "../charts";
import { Empty, LoadError, Skeleton } from "../ui";
import { clock } from "./kit";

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
const TONE = { info: "text-ivory-200", success: "text-sage-400", warn: "text-ember-400", error: "text-crimson-400" };

export function EventsView() {
  const t = useT();
  const [type, setType] = useState("");
  const [words, setWords] = useState("");
  const find = useDeferredValue(words.trim());
  const [only, setOnly] = useState<string | null>(null);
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
    const d = new Date(e.at).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
    days.set(d, [...(days.get(d) ?? []), e]);
  }
  const dayWord = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(undefined, { day: "numeric", month: "long" });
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
          <button key={id} aria-pressed={type === id} className={type === id ? "pill-ivory" : "pill-line"} onClick={() => setType(id)}>
            {t(label)}
          </button>
        ))}
      </div>
      {!q.data && <Skeleton className="h-72" />}
      {q.data && !list.length && (find || only || type ? <p className="voice py-6 text-lg text-ivory-300">{t("tower.log.none")}</p> : <Empty title={t("server.e.none")}>{t("server.e.noneLead")}</Empty>)}
      {[...days].map(([day, events]) => (
        <section key={day} className="mb-8 grid gap-x-8 md:grid-cols-[11rem_1fr]">
          <h3 className="title mb-1 pt-2 text-ivory-50 first-letter:uppercase">{day}</h3>
          <ul>
            {runs(events).map((run) => (
              <Run key={run[0]!.id} run={run} />
            ))}
          </ul>
        </section>
      ))}
      {q.hasNextPage && (
        <button className="pill-line" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          {t("server.e.more")}
        </button>
      )}
    </>
  );
}

/** The same thing said many times in a few minutes is one line, that opens. */
function runs(list: HubEvent[]): HubEvent[][] {
  const all: HubEvent[][] = [];
  for (const e of list) {
    const last = all.at(-1);
    if (last && last[0]!.type === e.type && last[0]!.level === e.level && Date.parse(last[0]!.at) - Date.parse(e.at) < 5 * 60_000) last.push(e);
    else all.push([e]);
  }
  return all.flatMap((r) => (r.length > 3 ? [r] : r.map((e) => [e])));
}
function Run({ run }: { run: HubEvent[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      {(open ? run : run.slice(0, 1)).map((e, i) => (
        <li key={e.id} className="row flex items-baseline gap-4 py-2.5">
          <span className="num w-12 shrink-0 text-sm text-ivory-500">{clock(e.at)}</span>
          <span className={`min-w-0 flex-1 text-[15px] ${TONE[e.level]}`}>
            {e.title}{" "}
            {run.length > 1 && i === 0 && (
              <button className="link text-[13px]" aria-expanded={open} onClick={() => setOpen(!open)}>
                {t(open ? "tower.log.less" : "tower.log.same", { n: run.length - 1 })}
              </button>
            )}
          </span>
          <span className="hidden shrink-0 font-mono text-xs text-ivory-600 sm:block">{e.type}</span>
        </li>
      ))}
    </>
  );
}
