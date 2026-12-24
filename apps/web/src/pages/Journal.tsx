import type { ForgeJournal, ForgeJournalEntry, ForgeJournalSettings, ForgeJournalWeek } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { Link } from "wouter";
import { Icon } from "../components/Icon";
import { fk, sayError, spent, useCount, useTab } from "../components/forge/common";
import { Book, locale, monthName, useAsText, Work, type Act } from "../components/forge/Book";
import { JournalWrite } from "../components/forge/JournalWrite";
import { AdminBar } from "../components/server/admin";
import { Dialog, Empty, Field, LoadError, PageHeader, PhaseDisc, Segmented, Skeleton, SwitchRow } from "../components/ui";
import { renderMarkdown } from "../components/Viewer";
import { useT } from "../i18n";
import { api, ApiError } from "../lib/api";
import { fmtDayMonth, fmtWeekday, todayLocal } from "../lib/date";
import { copyText, toast } from "../lib/menu";
import { moonPhase } from "../lib/moon";

const VIEWS = ["days", "weeks", "month"] as const;
const noon = (day: string) => new Date(`${day}T12:00:00`);
const plus = (day: string, n: number) => {
  const d = noon(day);
  d.setDate(d.getDate() + n);
  return todayLocal(d);
};
const monday = (day: string) => plus(day, -((noon(day).getDay() + 6) % 7));
/** ISO week: the year is the one of its Thursday. */
const weekOf = (day: string) => {
  const thursday = plus(monday(day), 3);
  const n = Math.round((Date.parse(`${thursday}T00:00:00Z`) - Date.parse(`${thursday.slice(0, 4)}-01-01T00:00:00Z`)) / 86_400_000);
  return `${thursday.slice(0, 4)}-W${String(Math.floor(n / 7) + 1).padStart(2, "0")}`;
};
export function JournalPage() {
  const t = useT();
  const q = useQuery({ queryKey: fk.journal, queryFn: () => api<ForgeJournal>("/api/forge/journal"), retry: false, refetchInterval: (x) => (x.state.data?.writing ? 3000 : false) });
  const [settings, setSettings] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const [view, setView] = useTab(VIEWS, "days");
  const [words, setWords] = useState("");
  const asked = useDeferredValue(words.trim());
  const found = useQuery({ queryKey: ["forge", "journal", "search", asked], queryFn: () => api<ForgeJournalEntry[]>(`/api/forge/journal/entries?q=${encodeURIComponent(asked)}`), enabled: asked.length > 1, placeholderData: (p) => p });
  const d = q.data;
  const act = { onRead: setReading, onWrite: setWriting };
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
              <button className="pill-red" disabled={!d.agent} onClick={() => setWriting(todayLocal())}>
                {t(d.writing ? "forge.journal.writing" : "forge.journal.write")}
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
          <p className="-mt-4 mb-6 text-sm text-ivory-400" role="status">
            {d.lastError ? (
              <span className="text-crimson-300">{t("forge.journal.error", { error: d.lastError })}</span>
            ) : (
              [d.agent ? t(d.settings.enabled ? "forge.journal.next" : "forge.journal.off", { time: d.settings.time }) : t("srv.noAgent"), !d.chat && t("forge.journal.noChat")].filter(Boolean).join(" ")
            )}
          </p>
          <div className="mb-10 flex flex-wrap items-center gap-3">
            <Segmented label={t("forge.journal.view")} value={view} onChange={setView} options={VIEWS.map((v) => [v, t(`forge.journal.${v}`)] as const)} />
            <input className="field min-w-0 flex-1 basis-56 sm:max-w-sm" type="search" maxLength={100} aria-label={t("forge.journal.search")} placeholder={t("forge.journal.search")} value={words} onChange={(e) => setWords(e.target.value)} />
          </div>
          {asked.length > 1 ? (
            !found.data ? (
              <Skeleton className="h-32" />
            ) : found.data.length ? (
              <ol>
                {found.data.map((e) => (
                  <Night key={e.date} entry={e} dated {...act} />
                ))}
              </ol>
            ) : (
              <Empty compact>{t("forge.journal.notFound", { q: asked })}</Empty>
            )
          ) : view === "month" ? (
            <Month {...act} />
          ) : view === "weeks" && d.entries.length ? (
            <Weeks journal={d} {...act} />
          ) : (
            <Book journal={d} {...act} />
          )}
        </>
      )}
      {settings && d && <Settings journal={d} onClose={() => setSettings(false)} />}
      {reading && <Note date={reading} onClose={() => setReading(null)} />}
      {writing && d && <JournalWrite initial={writing} chat={d.chat} writing={d.writing} onClose={() => setWriting(null)} />}
    </>
  );
}

/** What each project got in these days, the most worked first. */
function tally(entries: ForgeJournalEntry[]) {
  const by = new Map<string, { name: string; title: string; commits: number; tasks: number; focus: number }>();
  for (const p of entries.flatMap((e) => e.projects)) {
    const x = by.get(p.name) ?? { name: p.name, title: p.title, commits: 0, tasks: 0, focus: 0 };
    by.set(p.name, { ...x, commits: x.commits + p.commits.length, tasks: x.tasks + (p.tasks?.length ?? 0), focus: x.focus + (p.focus ?? 0) });
  }
  return [...by.values()].sort((a, b) => b.commits - a.commits || b.focus - a.focus);
}
function Tally({ entries }: { entries: ForgeJournalEntry[] }) {
  const count = useCount();
  const list = tally(entries);
  const top = Math.max(1, ...list.map((p) => p.commits));
  return (
    <ul>
      {list.map((p) => (
        <li key={p.name} className="row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 py-2.5 sm:grid-cols-[11rem_minmax(0,1fr)_auto]">
          <Link href={`/projects/${p.name}`} className="min-w-0 truncate text-[15px] text-ivory-100 hover:text-white">
            {p.title}
          </Link>
          <span className="max-sm:order-3 max-sm:col-span-2" aria-hidden="true">
            <span className="smith-forging" data-done="" style={{ width: `${Math.max(4, (p.commits / top) * 100)}%` }}>
              <span style={{ width: "100%" }} />
            </span>
          </span>
          <span className="text-right text-[13px] text-ivory-400">
            {[p.commits > 0 && count("forge.journal.commits", p.commits), p.tasks > 0 && count("forge.tasks", p.tasks), p.focus > 0 && spent(p.focus)].filter(Boolean).join(", ")}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Weeks({ journal: d, onRead, onWrite }: { journal: ForgeJournal } & Act) {
  const t = useT();
  const count = useCount();
  const text = useAsText();
  const weeks = new Map<string, ForgeJournalEntry[]>();
  for (const e of d.entries) weeks.set(weekOf(e.date), [...(weeks.get(weekOf(e.date)) ?? []), e]);
  const written = new Map<string, ForgeJournalWeek>(d.weeks.map((w) => [w.week, w]));
  return (
    <ol>
      {[...weeks].map(([week, list]) => {
        const from = monday(list[0]!.date);
        const w = written.get(week);
        return (
          <li key={week} className="panel arrive mb-4 grid gap-x-10 gap-y-5 p-5 sm:p-7 md:grid-cols-[11rem_minmax(0,1fr)]">
            <div>
              <h2 className={`figure text-[3.6rem] ${week === weekOf(todayLocal()) ? "text-crimson-500" : "text-ivory-50"}`} aria-label={t("forge.journal.week", { n: Number(week.slice(6)) })}>
                {Number(week.slice(6))}
              </h2>
              <p className="mt-2 text-sm text-ivory-400">{t("forge.journal.span", { from: fmtDayMonth(noon(from)), to: fmtDayMonth(noon(plus(from, 6))) })}</p>
              <ul className="mt-4 flex gap-1.5" aria-label={t("room.smithy.nails.n", { n: list.length })}>
                {Array.from({ length: 7 }, (_, i) => plus(from, i)).map((x) => {
                  const e = list.find((y) => y.date === x);
                  return <li key={x} className="smith-nail" data-in={e ? "" : undefined} title={`${fmtDayMonth(noon(x))}${e ? `, ${count("forge.journal.commits", e.commits)}` : ""}`} />;
                })}
              </ul>
            </div>
            <div className="min-w-0">
              {w?.summary ? <p className="mb-5 max-w-[68ch] text-[15.5px] leading-relaxed text-ivory-200">{w.summary}</p> : null}
              <Tally entries={list} />
              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                {w && (
                  <button className="pill-line" onClick={() => onRead(week)}>
                    {t("forge.journal.read")}
                  </button>
                )}
                <button className={w ? "pill-ghost" : "pill-line"} disabled={!d.agent} onClick={() => onWrite(week)}>
                  {t(w ? "forge.journal.again" : "forge.journal.writeWeek")}
                </button>
                <button className="pill-ghost" onClick={() => void copyText(text(list), t("smith.book.copied"))}>
                  {t("smith.book.copy")}
                </button>
                {w?.edited && <span className="chip">{t("forge.journal.edited")}</span>}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Month(act: Act) {
  const t = useT();
  const count = useCount();
  const today = todayLocal();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState<string | null>(today);
  const from = `${month}-01`;
  const last = plus(`${plus(from, 31).slice(0, 7)}-01`, -1);
  const q = useQuery({ queryKey: ["forge", "journal", "month", month], queryFn: () => api<ForgeJournalEntry[]>(`/api/forge/journal/entries?from=${from}&to=${last}`) });
  const by = new Map((q.data ?? []).map((e) => [e.date, e]));
  const top = Math.max(4, ...(q.data ?? []).map((e) => e.commits));
  const cells = Array.from({ length: Math.ceil((((noon(from).getDay() + 6) % 7) + Number(last.slice(8))) / 7) * 7 }, (_, i) => plus(monday(from), i));
  const go = (n: number) => {
    setMonth((n < 0 ? plus(from, -1) : plus(last, 1)).slice(0, 7));
    setDay(null);
  };
  const chosen = day ? by.get(day) : undefined;
  return (
    <>
      <div className="smith-plate night">
      <div className="mb-4 flex items-center gap-2">
        <h2 className="voice min-w-0 flex-1 text-xl text-ivory-300 first-letter:uppercase">{monthName(month)}</h2>
        <button className="pill-line size-10 px-0" aria-label={t("forge.journal.before")} onClick={() => go(-1)}>
          <Icon name="next" className="size-4 rotate-180" />
        </button>
        <button className="pill-line size-10 px-0" aria-label={t("forge.journal.after")} disabled={month >= today.slice(0, 7)} onClick={() => go(1)}>
          <Icon name="next" className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-px sm:gap-1" role="group" aria-label={monthName(month)}>
        {cells.slice(0, 7).map((c) => (
          <span key={c} className="pb-1 text-center text-[13px] text-ivory-500" aria-hidden="true">
            {noon(c).toLocaleDateString(locale(), { weekday: "narrow" })}
          </span>
        ))}
        {cells.map((c) => {
          const e = by.get(c);
          if (c.slice(0, 7) !== month) return <span key={c} />;
          return (
            <button
              key={c}
              disabled={!e && c !== today}
              aria-pressed={c === day}
              aria-label={`${fmtDayMonth(noon(c))}${e ? `, ${count("forge.journal.commits", e.commits)}` : ""}`}
              onClick={() => setDay(c)}
              className="smith-square"
            >
              <span className={`num text-sm ${c === today ? "font-semibold text-crimson-400" : e ? "text-ivory-50" : "text-ivory-600"}`}>{Number(c.slice(8))}</span>
              {e && <i style={{ scale: String(0.45 + Math.sqrt(e.commits / top) * 0.55) }} />}
            </button>
          );
        })}
      </div>
      </div>
      <div className="mt-8">
        {chosen ? (
          <ol>
            <Night key={chosen.date} entry={chosen} {...act} />
          </ol>
        ) : q.data?.length ? (
          <section aria-labelledby="month-sum">
            <h3 id="month-sum" className="title mb-2 text-[19px] text-ivory-50">
              {t("forge.journal.monthSum")}
            </h3>
            <Tally entries={q.data} />
          </section>
        ) : (
          q.data && <Empty compact>{t("forge.journal.monthEmpty")}</Empty>
        )}
      </div>
    </>
  );
}

/** One day: its number, the moon of that night, and what was done on each project. */
function Night({ entry: e, dated, onRead, onWrite }: { entry: ForgeJournalEntry; dated?: boolean } & Act) {
  const t = useT();
  const day = new Date(`${e.date}T21:00:00`);
  const today = e.date === todayLocal();
  return (
    <li className="panel arrive mb-4 grid gap-x-10 gap-y-5 p-5 sm:p-7 md:grid-cols-[11rem_minmax(0,1fr)]">
      <div className="flex items-end gap-4 md:sticky md:top-20 md:items-start md:self-start">
        <h3 className="flex items-end gap-3 md:block">
          <time dateTime={e.date} className={`figure block text-[4.6rem] md:text-[6rem] ${today ? "text-crimson-500" : "text-ivory-50"}`}>
            {day.getDate()}
          </time>
          <span className="block pb-1 text-sm text-ivory-400 md:pt-3">
            {fmtWeekday(day)}
            {dated && <span className="block text-ivory-500">{day.toLocaleDateString(locale(), { month: "long", year: "numeric" })}</span>}
          </span>
        </h3>
        <PhaseDisc phase={moonPhase(day)} className="ml-auto size-7 text-ivory-200 md:ml-0 md:mt-1.5" />
      </div>
      <div className="min-w-0 space-y-6">
        {e.projects.map((p) => (
          <Work key={p.name} project={p} />
        ))}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <button className="link min-h-10" onClick={() => onRead(e.date)}>
            {t("forge.journal.read")}
          </button>
          <button className="link min-h-10" onClick={() => onWrite(e.date)}>
            {t("forge.journal.again")}
          </button>
          {e.edited && (
            <span className="chip" title={t("forge.journal.editedHint")}>
              {t("forge.journal.edited")}
            </span>
          )}
        </div>
      </div>
    </li>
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
        <SwitchRow label={t("forge.journal.weekly")} hint={t("forge.journal.weeklyHint")} checked={s.weekly} onChange={(weekly) => setS({ ...s, weekly })} />
        <SwitchRow label={t("forge.journal.withTasks")} checked={s.tasks} onChange={(tasks) => setS({ ...s, tasks })} />
        <SwitchRow label={t("forge.journal.withFocus")} hint={t("forge.journal.withFocusHint")} checked={s.focus} onChange={(focus) => setS({ ...s, focus })} />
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
