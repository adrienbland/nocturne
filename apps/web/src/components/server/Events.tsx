import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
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
  const q = useInfiniteQuery({
    queryKey: ["hub-events", type],
    queryFn: ({ pageParam }) => api<HubEvent[]>(`/api/server/events?type=${encodeURIComponent(type)}${pageParam ? `&before=${pageParam}` : ""}`),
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
  return (
    <>
      <div className="scrollbar-none mb-8 flex gap-2 overflow-x-auto max-md:pr-6" role="group" aria-label={t("server.e.filter")}>
        {FAMILIES.map(([id, label]) => (
          <button key={id} aria-pressed={type === id} className={type === id ? "pill-ivory" : "pill-line"} onClick={() => setType(id)}>
            {t(label)}
          </button>
        ))}
      </div>
      {!q.data && <Skeleton className="h-72" />}
      {q.data && !list.length && <Empty title={t("server.e.none")}>{t("server.e.noneLead")}</Empty>}
      {[...days].map(([day, events]) => (
        <section key={day} className="mb-8 grid gap-x-8 md:grid-cols-[11rem_1fr]">
          <h3 className="title mb-1 pt-2 text-ivory-50 first-letter:uppercase">{day}</h3>
          <ul>
            {events.map((e) => (
              <li key={e.id} className="row flex items-baseline gap-4 py-2.5">
                <span className="num w-12 shrink-0 text-sm text-ivory-500">{clock(e.at)}</span>
                <span className={`min-w-0 flex-1 text-[15px] ${TONE[e.level]}`}>{e.title}</span>
                <span className="hidden shrink-0 font-mono text-xs text-ivory-600 sm:block">{e.type}</span>
              </li>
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
