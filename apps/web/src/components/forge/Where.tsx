import type { ForgeCommit, ForgeProjectDetail } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo, fmtDayMonth, fmtWeekday, relativeDays, todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { Empty, SectionTitle } from "../ui";
import { fk, sayError } from "./common";

/* ── "Où j'en suis" ── */

const dayName = (key: string) => {
  const d = new Date(`${key}T12:00:00`);
  const ago = Math.round((Date.parse(`${todayLocal()}T12:00:00`) - d.getTime()) / 86_400_000);
  return { main: ago < 2 ? relativeDays(-ago) : fmtWeekday(d), sub: fmtDayMonth(d) };
};

export function Where({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  const qc = useQueryClient();
  const [days, setDays] = useState(() => (matchMedia("(min-width: 1024px)").matches ? 5 : 2));
  const sum = useMutation({
    mutationFn: () => api<{ text: string; at: string } | { pending: true }>(`/api/forge/projects/${d.project.name}/summary`, { method: "POST" }),
    onSuccess: (summary) =>
      "pending" in summary
        ? void toast(t("forge.summaryPending"), { tone: "info" })
        : void qc.setQueryData<ForgeProjectDetail>(fk.project(d.project.name), (x) => x && { ...x, summary }),
    onError: sayError,
  });
  const groups = useMemo(() => {
    const by = new Map<string, ForgeCommit[]>();
    for (const c of d.commits) {
      const key = todayLocal(new Date(c.date));
      by.set(key, [...(by.get(key) ?? []), c]);
    }
    return [...by].sort((a, b) => b[0].localeCompare(a[0]));
  }, [d.commits]);
  return (
    <section aria-labelledby="forge-where">
      <SectionTitle
        action={
          d.canSummarize && (
            <button className="pill-line" disabled={sum.isPending} onClick={() => sum.mutate()}>
              {t(sum.isPending ? "forge.summarizing" : d.summary ? "forge.summarizeAgain" : "forge.summarize")}
            </button>
          )
        }
      >
        <span id="forge-where">{t("forge.where")}</span>
      </SectionTitle>
      {d.summary ? (
        <div className="mb-9">
          <p className="voice max-w-[52ch] text-[clamp(1.1rem,1.7vw,1.3rem)] text-ivory-100">{d.summary.text}</p>
          <p className="mt-3 text-[13px] text-ivory-500">{t("forge.summaryAt", { ago: fmtAgo(d.summary.at) })}</p>
        </div>
      ) : (
        d.canSummarize && <p className="mb-7 max-w-[56ch] text-sm text-ivory-400">{t("forge.summaryNone")}</p>
      )}
      {!groups.length && <Empty compact>{t("forge.noCommit")}</Empty>}
      <ol className="smith-seals">
        {groups.slice(0, days).map(([key, list]) => {
          const day = dayName(key);
          return (
            <li key={key} className="arrive relative pb-9 pl-16 sm:pl-24">
              <span className="smith-seal smith-day" data-first={key === todayLocal() || undefined} aria-hidden="true">
                {Number(key.slice(8))}
              </span>
              <h3 className="mb-3 flex min-h-12 flex-wrap items-center gap-x-3 sm:min-h-[4.4rem] sm:content-center">
                <span className="title text-[17px] text-ivory-50 first-letter:uppercase">{day.main}</span>
                <span className="text-[13px] text-ivory-500">{day.sub}</span>
                <span className="text-[13px] text-ivory-500">{t(list.length === 1 ? "smith.commit" : "smith.commits", { n: list.length })}</span>
              </h3>
              <Commits list={list} />
            </li>
          );
        })}
      </ol>
      {groups.length > days && (
        <button className="pill-line mt-5" onClick={() => setDays(days + 10)}>
          {t("forge.earlier")}
        </button>
      )}
    </section>
  );
}

function Commits({ list }: { list: ForgeCommit[] }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 7);
  return (
    <div className="min-w-0">
      <ul className="space-y-2">
        {shown.map((c, i) => (
          <li key={c.hash} className="flex items-baseline gap-3 text-[15px] leading-snug">
            <span className="min-w-0 flex-1 break-words text-ivory-200">
              {c.subject}
              {/* The branch is named once, where it changes. */}
              {c.branch !== shown[i - 1]?.branch && <span className="ml-2 inline-block max-w-full truncate align-bottom text-[13px] text-ivory-500">{c.branch}</span>}
            </span>
            <time className="num shrink-0 text-[13px] text-ivory-500" dateTime={c.date}>
              {new Date(c.date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
            </time>
          </li>
        ))}
      </ul>
      {list.length > shown.length && (
        <button className="link mt-2 min-h-10" onClick={() => setAll(true)}>
          {t("forge.journal.more", { n: list.length - shown.length })}
        </button>
      )}
    </div>
  );
}
