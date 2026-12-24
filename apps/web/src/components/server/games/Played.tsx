import type { GameHistory, GameServer } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { usePrefs } from "../../../lib/prefs";
import { Columns } from "../../learn/charts";
import { Empty, LoadError, SectionTitle, Skeleton, Stat } from "../../ui";
import { dayNames } from "./Hours";
import { url } from "./shared";

export const useHistory = (id: string, hours: number, every: number | false = 60_000) =>
  useQuery({ queryKey: ["game-history", id, hours], queryFn: () => api<GameHistory>(url(id, `/history?hours=${hours}`)), refetchInterval: every, placeholderData: (d) => d });
/** "3 h 20", "45 min". */
export const span = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${String(Math.round(m % 60)).padStart(2, "0")}` : ""}` : `${Math.round(m)} min`);

/** Hours played: by day, by hour of the week, by player. */
export function Played({ s }: { s: GameServer }) {
  const t = useT();
  const { lang } = usePrefs();
  const q = useHistory(s.id, 24, false);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-72" />;
  const h = q.data;
  const total = h.days.reduce((n, d) => n + d.minutes, 0);
  if (!total && !h.people.length) return <Empty title={t("gm.p.none")}>{t("gm.p.noneLead")}</Empty>;
  const last = h.days.slice(-7).reduce((n, d) => n + d.minutes, 0);
  const day = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(lang, { day: "numeric", month: "short" });
  const top = Math.max(1, ...h.people.map((p) => p.minutes));
  return (
    <div className="space-y-12">
      <div className="grid grid-cols-2 gap-x-10 gap-y-7 sm:grid-cols-4">
        <Stat value={span(last)} label={t("gm.p.week")} size="sm" />
        <Stat value={span(total)} label={t("gm.p.month")} size="sm" />
        <Stat value={h.days.filter((d) => d.minutes).length} label={t("gm.p.days")} size="sm" />
        <Stat value={h.record?.players ?? "–"} label={h.record ? t("gm.p.record", { d: day(h.record.at.slice(0, 10)) }) : t("gm.p.recordNone")} size="sm" />
      </div>
      <section>
        <SectionTitle>{t("gm.p.byDay")}</SectionTitle>
        <Columns label={t("gm.p.byDay")} unit="min" points={h.days.map((d) => ({ label: day(d.day), value: d.minutes }))} />
      </section>
      <div className="grid gap-x-14 gap-y-12 lg:grid-cols-2">
        <section>
          <SectionTitle>{t("gm.p.when")}</SectionTitle>
          <Week week={h.week} lang={lang} />
        </section>
        {h.people.length > 0 && (
          <section>
            <SectionTitle>{t("gm.p.who")}</SectionTitle>
            <ol>
              {h.people.map((p) => (
                <li key={p.name} className="row py-2.5">
                  <p className="flex items-baseline justify-between gap-4 text-[15px]">
                    <span className="min-w-0 truncate text-ivory-100">{p.name}</span>
                    <span className="num shrink-0 text-sm text-ivory-300">{span(p.minutes)}</span>
                  </p>
                  <span className="mt-1.5 block h-1 rounded-full bg-ivory-100/10">
                    <span className="block h-full rounded-full bg-ivory-200" style={{ width: `${Math.max(1, (100 * p.minutes) / top)}%` }} />
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}

/** The hours of the week: the fuller, the more people. */
function Week({ week, lang }: { week: number[][]; lang: string }) {
  const t = useT();
  const top = Math.max(0.01, ...week.flat());
  const names = dayNames(lang);
  const long = dayNames(lang, true);
  const [at, setAt] = useState<[number, number] | null>(null);
  const best = week.flatMap((d, i) => d.map((v, h) => [v, i, h] as const)).sort((a, b) => b[0] - a[0])[0]!;
  const [d, h] = at ?? [best[1], best[2]];
  return (
    <figure>
      <div className="grid grid-cols-[2.2rem_repeat(24,minmax(0,1fr))] gap-[2px]" onPointerLeave={() => setAt(null)} role="img" aria-label={t("gm.p.best", { d: long[best[1]]!, h: best[2] })}>
        {week.map((row, i) => [
          <span key={i} className="self-center text-xs text-ivory-400">
            {names[i]}
          </span>,
          ...row.map((v, j) => <span key={`${i}.${j}`} onPointerEnter={() => setAt([i, j])} className={`h-6 rounded-[2px] ${d === i && h === j ? "shadow-[0_0_0_1.5px_#D7263D]" : ""}`} style={{ background: `rgb(230 223 209 / ${v ? 0.12 + 0.88 * (v / top) : 0.05})` }} />),
        ])}
        <span />
        {Array.from({ length: 24 }, (_, i) => (
          <span key={i} className="num text-[11px] text-ivory-500">
            {i % 6 ? "" : i}
          </span>
        ))}
      </div>
      <figcaption className="num mt-2 text-[13px] text-ivory-300">{t(at ? "gm.p.cell" : "gm.p.best", { d: long[d]!, h, n: week[d]![h]!.toLocaleString(lang, { maximumFractionDigits: 1 }) })}</figcaption>
    </figure>
  );
}
