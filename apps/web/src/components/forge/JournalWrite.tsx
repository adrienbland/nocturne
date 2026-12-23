import type { ForgeJournalDraft } from "@nocturne/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { Dialog, Segmented, Skeleton } from "../ui";
import { renderMarkdown } from "../Viewer";
import { fk, sayError, spent, useCount, useForge } from "./common";

/** The note before it is written: choose the projects, have the summaries made, change the text, then send it. */
export function JournalWrite({ initial, chat, writing, onClose }: { initial: string; chat: boolean; writing: string | null; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const count = useCount();
  const [key, setKey] = useState(initial);
  const [without, setWithout] = useState<string[]>([]);
  /** null: the text proposed. */
  const [mine, setMine] = useState<string | null>(null);
  const [view, setView] = useState<"read" | "edit" | "current">("read");
  const [busy, setBusy] = useState(false);
  const week = key.includes("W");
  const id = ["forge", "draft", key, without.join()];
  // The projects of that day, known after the first answer.
  const names = useRef<string[]>([]);
  const only = without.length ? names.current.filter((n) => !without.includes(n)) : undefined;
  const q = useQuery({
    queryKey: id,
    queryFn: () => api<ForgeJournalDraft>(`/api/forge/journal/${key}/draft${only ? `?only=${only.join(",")}` : ""}`),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    placeholderData: (p) => (p?.key === key ? p : undefined),
  });
  const d = q.data;
  if (d) names.current = d.projects.map((p) => p.name);
  const kept = d?.projects.filter((p) => !without.includes(p.name)) ?? [];
  // A slow model went on without the page: the text is asked again once it is done.
  const was = useRef(writing);
  useEffect(() => {
    if (was.current && !writing) (setBusy(false), void q.refetch());
    was.current = writing;
  }, [writing, q]);

  const summaries = async (fresh: boolean) => {
    setBusy(true);
    try {
      const r = await api<ForgeJournalDraft | { pending: true }>(`/api/forge/journal/${key}/summaries`, { body: { fresh, ...(only ? { only } : {}) } });
      if ("pending" in r) {
        toast(t("forge.journal.slow"), { tone: "info" });
        void qc.invalidateQueries({ queryKey: fk.journal });
        return;
      }
      qc.setQueryData(id, r);
      setMine(null);
    } catch (e) {
      sayError(e);
    }
    setBusy(false);
  };
  const text = mine ?? d?.text ?? "";
  const save = useForge(() => api(`/api/forge/journal/${key}`, { method: "PUT", body: { text, sha: d!.sha, ...(only ? { only } : {}) } }), () => (toast(t("forge.journal.written")), onClose()));
  const pick = (k: string) => (setKey(k), setWithout([]), setMine(null), setView("read"));
  const nothing = d && !d.projects.length;
  const told = kept.filter((p) => p.commits > 0);
  const hasAll = told.length > 0 && told.every((p) => p.summary);

  return (
    <Dialog
      wide
      title={t(week ? "forge.journal.weekTitle" : "forge.journal.dayTitle")}
      onClose={onClose}
      footer={
        d && !nothing && d.state !== "foreign" ? (
          <>
            {chat && told.length > 0 && (
              <button className="pill-line mr-auto" disabled={busy || Boolean(writing) || mine !== null} onClick={() => void summaries(hasAll)}>
                {t(busy ? "forge.journal.thinking" : hasAll ? "forge.journal.redo" : "forge.journal.summaries")}
              </button>
            )}
            <button className="pill-red" disabled={save.isPending || busy || q.isPlaceholderData || (!kept.length && mine === null)} onClick={() => save.mutate()}>
              {t(d.state === "edited" ? "forge.journal.replace" : "forge.journal.send")}
            </button>
          </>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          {!week && <input className="field num w-auto" type="date" aria-label={t("forge.journal.day")} max={todayLocal()} value={key} onChange={(e) => e.target.value && pick(e.target.value)} />}
          {d && <span className="min-w-0 break-all text-[13px] text-ivory-500">{d.path}</span>}
        </div>
        {q.isError ? (
          <p role="alert" className="text-sm text-crimson-300">
            {(q.error as Error).message}
          </p>
        ) : !d ? (
          <Skeleton className="h-64" />
        ) : nothing ? (
          <p className="py-6 text-[15px] text-ivory-300">{t(week ? "forge.journal.nothingWeek" : "forge.journal.nothingDay")}</p>
        ) : d.state === "foreign" ? (
          <p className="py-6 text-[15px] leading-relaxed text-ivory-300">{t("forge.journal.foreign")}</p>
        ) : (
          <>
            {d.state === "edited" && (
              <div className="panel-quiet space-y-3 px-4 py-3 text-sm leading-relaxed text-ivory-200">
                <p>{t("forge.journal.editedLead")}</p>
                <button className="pill-line" onClick={() => (setMine(d.current), setView("edit"))}>
                  {t("forge.journal.fromMine")}
                </button>
              </div>
            )}
            <fieldset disabled={mine !== null}>
              <legend className="mb-1 text-sm font-medium text-ivory-200">{t("forge.journal.which")}</legend>
              <ul>
                {d.projects.map((p) => (
                  <li key={p.name} className="row">
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5">
                      <input
                        type="checkbox"
                        className="size-5 shrink-0 accent-crimson-500"
                        checked={!without.includes(p.name)}
                        onChange={(e) => setWithout(e.target.checked ? without.filter((x) => x !== p.name) : [...without, p.name])}
                      />
                      <span className="min-w-0 flex-1 break-words text-[15px] text-ivory-100">{p.title}</span>
                      <span className="shrink-0 text-right text-[13px] text-ivory-400">
                        {[p.commits > 0 && count("forge.journal.commits", p.commits), p.tasks > 0 && count("forge.tasks", p.tasks), p.focus > 0 && spent(p.focus)].filter(Boolean).join(", ")}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {mine !== null && (
                <p className="mt-2 text-[13px] text-ivory-400">
                  {t("forge.journal.locked")}{" "}
                  <button type="button" className="link" onClick={() => setMine(null)}>
                    {t("forge.journal.revert")}
                  </button>
                </p>
              )}
            </fieldset>
            <Segmented
              label={t("forge.journal.view")}
              value={view}
              onChange={setView}
              options={[["read", t("forge.journal.preview")], ["edit", t("forge.journal.text")], ...(d.current !== null ? ([["current", t("forge.journal.current")]] as const) : [])]}
            />
            {view === "edit" ? (
              <textarea className="field h-[45vh] min-h-64 resize-y py-3 font-mono text-[13px] leading-relaxed" aria-label={t("forge.journal.text")} spellCheck={false} value={text} onChange={(e) => setMine(e.target.value)} />
            ) : (
              <div className="prose-nocturne break-words" dangerouslySetInnerHTML={{ __html: renderMarkdown((view === "current" ? d.current : text) ?? "") }} />
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
