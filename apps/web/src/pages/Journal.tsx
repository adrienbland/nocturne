import type { ForgeJournal, ForgeJournalEntry, ForgeJournalSettings } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { fk, sayError, useCount } from "../components/forge/common";
import { AdminBar } from "../components/server/admin";
import { Dialog, Empty, Field, LoadError, PageHeader, PhaseDisc, Skeleton, SwitchRow } from "../components/ui";
import { renderMarkdown } from "../components/Viewer";
import { useT } from "../i18n";
import { api, ApiError } from "../lib/api";
import { fmtWeekday, todayLocal } from "../lib/date";
import { toast } from "../lib/menu";
import { moonPhase } from "../lib/moon";
import { getPrefs } from "../lib/prefs";

export function JournalPage() {
  const t = useT();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: fk.journal, queryFn: () => api<ForgeJournal>("/api/forge/journal"), retry: false, refetchInterval: (x) => (x.state.data?.writing ? 3000 : false) });
  const [settings, setSettings] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const write = useMutation({
    mutationFn: () => api<{ entry?: ForgeJournalEntry | null; pending?: true }>("/api/forge/journal/write", { body: {} }),
    onSuccess: (r) => (r.pending || toast(t(r.entry ? "forge.journal.written" : "forge.journal.nothing"), { tone: r.entry ? "ok" : "info" }), void qc.invalidateQueries({ queryKey: fk.all })),
    onError: sayError,
  });
  const d = q.data;
  const months = new Map<string, ForgeJournalEntry[]>();
  for (const e of d?.entries ?? []) months.set(e.date.slice(0, 7), [...(months.get(e.date.slice(0, 7)) ?? []), e]);
  return (
    <>
      <PageHeader
        title={t("nav.journal")}
        lead={t("forge.journal.lead")}
        action={
          d && (
            <>
              <button className="pill-line" onClick={() => setSettings(true)}>
                {t("forge.journal.settings")}
              </button>
              <button className="pill-red" disabled={write.isPending || Boolean(d.writing) || !d.agent} onClick={() => write.mutate()}>
                {t(write.isPending || d.writing ? "forge.journal.writing" : "forge.journal.write")}
              </button>
            </>
          )
        }
      />
      {q.isError ? (
        q.error instanceof ApiError && q.error.status === 503 ? (
          <Empty>{q.error.message}</Empty>
        ) : (
          <LoadError onRetry={() => void q.refetch()} />
        )
      ) : !d ? (
        <div className="space-y-4">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : (
        <>
          <p className="-mt-4 mb-10 text-sm text-ivory-400" role="status">
            {d.lastError ? (
              <span className="text-crimson-300">{t("forge.journal.error", { error: d.lastError })}</span>
            ) : (
              [d.agent ? t(d.settings.enabled ? "forge.journal.next" : "forge.journal.off", { time: d.settings.time }) : t("srv.noAgent"), !d.chat && t("forge.journal.noChat")].filter(Boolean).join(" ")
            )}
          </p>
          {!d.entries.length && <Empty title={t("forge.journal.empty")}>{t("forge.journal.emptyLead")}</Empty>}
          {[...months].map(([month, entries]) => (
            <section key={month} className="mb-14" aria-labelledby={`m-${month}`}>
              <h2 id={`m-${month}`} className="voice mb-2 text-xl text-ivory-400 first-letter:uppercase">
                {new Date(`${month}-15T12:00:00`).toLocaleDateString(getPrefs().lang === "fr" ? "fr-FR" : "en-GB", { month: "long", year: "numeric" })}
              </h2>
              <ol>
                {entries.map((e) => (
                  <Night key={e.date} entry={e} onRead={() => setReading(e.date)} />
                ))}
              </ol>
            </section>
          ))}
        </>
      )}
      {settings && d && <Settings journal={d} onClose={() => setSettings(false)} />}
      {reading && <Note date={reading} onClose={() => setReading(null)} />}
    </>
  );
}

/** One day: its number, the moon of that night, and what was done on each project. */
function Night({ entry: e, onRead }: { entry: ForgeJournalEntry; onRead: () => void }) {
  const t = useT();
  const count = useCount();
  const day = new Date(`${e.date}T21:00:00`);
  const today = e.date === todayLocal();
  return (
    <li className="row grid gap-x-10 gap-y-5 py-8 md:grid-cols-[11rem_minmax(0,1fr)]">
      <div className="flex items-end gap-4 md:sticky md:top-20 md:items-start md:self-start">
        <h3 className="flex items-end gap-3 md:block">
          <time dateTime={e.date} className={`figure block text-[4.6rem] md:text-[6rem] ${today ? "text-crimson-500" : "text-ivory-50"}`}>
            {day.getDate()}
          </time>
          <span className="block pb-1 text-sm text-ivory-400 md:pt-3">{fmtWeekday(day)}</span>
        </h3>
        <PhaseDisc phase={moonPhase(day)} className="ml-auto size-7 text-ivory-200 md:ml-0 md:mt-1.5" />
      </div>
      <div className="min-w-0 space-y-6">
        {e.projects.map((p) => (
          <article key={p.name}>
            <h4 className="flex flex-wrap items-baseline gap-x-3">
              <Link href={`/projects/${p.name}`} className="title text-lg text-ivory-50 hover:text-white">
                {p.title}
              </Link>
              <span className="text-[13px] text-ivory-500">{count("forge.journal.commits", p.commits.length)}</span>
            </h4>
            {p.summary && <p className="mt-1.5 max-w-[68ch] text-[15.5px] leading-relaxed text-ivory-200">{p.summary}</p>}
            <CommitLines commits={p.commits} folded={Boolean(p.summary)} />
          </article>
        ))}
        <button className="link min-h-10" onClick={onRead}>
          {t("forge.journal.read")}
        </button>
      </div>
    </li>
  );
}

function CommitLines({ commits, folded }: { commits: ForgeJournalEntry["projects"][number]["commits"]; folded: boolean }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const shown = all ? commits : commits.slice(0, folded ? 3 : 6);
  return (
    <>
      <ul className="mt-2.5 space-y-1.5 text-sm text-ivory-400">
        {shown.map((c) => (
          <li key={c.hash} className="flex gap-3">
            <time className="num w-10 shrink-0 text-ivory-500">{new Date(c.date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</time>
            <span className="min-w-0 break-words">{c.subject}</span>
          </li>
        ))}
      </ul>
      {commits.length > shown.length && (
        <button className="link mt-1 min-h-10" onClick={() => setAll(true)}>
          {t("forge.journal.more", { n: commits.length - shown.length })}
        </button>
      )}
    </>
  );
}

function Note({ date, onClose }: { date: string; onClose: () => void }) {
  const t = useT();
  const q = useQuery({ queryKey: ["forge", "note", date], queryFn: () => api<{ text: string }>(`/api/forge/journal/${date}/note`), retry: false, staleTime: 0 });
  return (
    <Dialog title={`${date}_Journal.md`} onClose={onClose} wide>
      {q.isError ? (
        <p className="text-sm text-ivory-400">{t("forge.journal.gone")}</p>
      ) : !q.data ? (
        <Skeleton className="h-60" />
      ) : (
        <div className="prose-nocturne" dangerouslySetInnerHTML={{ __html: renderMarkdown(q.data.text) }} />
      )}
    </Dialog>
  );
}

function Settings({ journal, onClose }: { journal: ForgeJournal; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const [s, setS] = useState<ForgeJournalSettings>(journal.settings);
  const moved = s.root !== journal.settings.root || s.folder !== journal.settings.folder;
  const save = useMutation({
    mutationFn: () => api("/api/forge/journal/settings", { method: "PUT", body: s }),
    onSuccess: () => (toast(t("forge.saved")), void qc.invalidateQueries({ queryKey: fk.journal }), onClose()),
    onError: sayError,
  });
  const roots = [...new Set([s.root, ...journal.roots])];
  return (
    <Dialog
      title={t("forge.journal.settings")}
      onClose={onClose}
      footer={
        <button form="forge-journal" className="pill-red" disabled={save.isPending}>
          {t("common.save")}
        </button>
      }
    >
      <form id="forge-journal" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
        <SwitchRow label={t("forge.journal.auto")} hint={t("forge.journal.autoHint")} checked={s.enabled} onChange={(enabled) => setS({ ...s, enabled })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("forge.journal.time")}>
            <input className="field num" type="time" required value={s.time} onChange={(e) => setS({ ...s, time: e.target.value })} />
          </Field>
          <Field label={t("forge.journal.root")}>
            <select className="field" value={s.root} onChange={(e) => setS({ ...s, root: e.target.value })}>
              {roots.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={t("forge.journal.folder")} hint={t("forge.journal.folderHint")}>
          <input className="field" value={s.folder} maxLength={300} onChange={(e) => setS({ ...s, folder: e.target.value })} />
        </Field>
        {moved && <AdminBar />}
        <div>
          <h3 className="text-sm font-medium text-ivory-200">{t("forge.journal.repos")}</h3>
          {journal.repos.map((r) => (
            <SwitchRow key={r} label={r} checked={!s.excluded.includes(r)} onChange={(on) => setS({ ...s, excluded: on ? s.excluded.filter((x) => x !== r) : [...s.excluded, r] })} />
          ))}
        </div>
        <p className="text-[13px] leading-relaxed text-ivory-400">{t("forge.journal.keep")}</p>
      </form>
    </Dialog>
  );
}
