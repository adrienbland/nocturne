import type { ConvocationParse, ExamItem, ExamKind, LibraryUnitSummary, MailItem } from "@nocturne/shared";
import { MailPanel } from "../components/MailBox";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CardDeck, MasteryChip, QuizMaker, useMasteries, type CustomQuiz, type Mastery } from "../components/Revision";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Overlay";
import { FileView, ViewerActions, type ViewerTarget } from "../components/Viewer";
import { WaxSeal } from "../components/WaxSeal";
import { Empty, Field, LoadError, PageHeader, PlusIcon, Skeleton } from "../components/ui";
import { GradeBadge, GradesSection } from "../components/Grades";
import { cctlGrades, useGrades } from "../lib/school";
import { useT, type MessageKey } from "../i18n";
import { api } from "../lib/api";
import { getPrefs } from "../lib/prefs";
import { fmtDateTime } from "../lib/date";
import { actions, useAction, useBosses, useExams, useLibrary } from "../lib/queries";
import { useMenu } from "../components/ContextMenu";
import { useRun } from "../components/ItemMenus";
import { copyText, type MenuEntry } from "../lib/menu";
import { downloadIcs } from "../lib/ics";

const KINDS: ExamKind[] = ["exam", "cctl", "oral", "project", "other"];
const DAY = 86_400_000;
const locale = () => (getPrefs().lang === "fr" ? "fr-FR" : "en-GB");
const pad = (n: number) => String(n).padStart(2, "0");
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const daysUntil = (iso: string) => {
  const a = new Date(iso);
  a.setHours(0, 0, 0, 0);
  const b = new Date();
  b.setHours(0, 0, 0, 0);
  return Math.round((a.getTime() - b.getTime()) / DAY);
};

export function ExamsPage() {
  const t = useT();
  const exams = useExams();
  const grades = useGrades();
  const [editing, setEditing] = useState<ExamItem | "new" | MailItem | null>(null);

  // Deep link from the timeline: /exams#<id>
  useEffect(() => {
    const id = location.hash.slice(1);
    if (id && exams.data) document.getElementById(`exam-${id}`)?.scrollIntoView({ block: "center" });
  }, [exams.data]);

  const upcoming = (exams.data ?? []).filter((e) => daysUntil(e.startsAt) >= 0);
  const past = (exams.data ?? []).filter((e) => daysUntil(e.startsAt) < 0).reverse();

  return (
    <>
      <PageHeader
        title={t("nav.exams")}
        lead={t("exams.lead")}
        action={
          <button className="pill-red" onClick={() => setEditing("new")}>
            <PlusIcon />
            {t("exams.add")}
          </button>
        }
      />
      <MailPanel onCreate={(m) => setEditing(m)} onEdit={(e) => setEditing(e)} />
      {exams.isError ? (
        <LoadError onRetry={() => void exams.refetch()} />
      ) : !exams.data ? (
        <Skeleton className="h-64" />
      ) : !exams.data.length ? (
        <Empty
          action={
            <button className="pill-red" onClick={() => setEditing("new")}>
              {t("exams.add")}
            </button>
          }
        >
          {t("exams.empty")}
        </Empty>
      ) : (
        <>
          <ol className="space-y-6">
            {upcoming.map((e, i) => (
              <ExamCard key={e.id} exam={e} lead={i === 0} onEdit={() => setEditing(e)} />
            ))}
          </ol>
          {past.length > 0 && (
            <section className="mt-14">
              <h2 className="title mb-3 text-[17px] text-ivory-300">{t("exams.past")}</h2>
              <ul className="divide-y divide-ink-800 border-y border-ink-800">
                {past.map((e) => (
                  <li key={e.id} id={`exam-${e.id}`} className="flex items-center gap-4 py-3 text-sm">
                    <span className="num w-24 shrink-0 text-ivory-500">
                      {new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "2-digit" }).format(new Date(e.startsAt))}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-ivory-300">{e.title}</span>
                    {cctlGrades(grades.data?.units, e.group)
                      .filter((g) => g.grade || g.note !== null)
                      .map((g, k) => (
                        <span key={k} title={g.title}>
                          <GradeBadge grade={g.grade} note={g.note} />
                        </span>
                      ))}
                    {e.boss && (
                      <span className="num text-xs text-ivory-500">
                        {e.boss.defeated ? t("exams.bossDown") : `${e.boss.maxHp - e.boss.currentHp}/${e.boss.maxHp}`}
                      </span>
                    )}
                    <button className="pill-ghost h-8 px-3 text-xs" onClick={() => setEditing(e)}>
                      {t("common.edit")}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <GradesSection />
      {editing && (
        <ExamSheet
          exam={editing === "new" || "subject" in editing ? null : editing}
          fromMail={editing !== "new" && "subject" in editing ? editing : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function kindLabel(t: ReturnType<typeof useT>, k: ExamKind) {
  return t(`exams.kind.${k}` as MessageKey);
}

function ExamCard({ exam: e, lead, onEdit }: { exam: ExamItem; lead: boolean; onEdit: () => void }) {
  const t = useT();
  const lib = useLibrary();
  const bosses = useBosses();
  const boss = bosses.data?.find((b) => b.id === e.bossId);
  const toggle = useAction(({ id, sub }: { id: string; sub: string }) => actions.toggleSubtask(id, sub));
  const n = daysUntil(e.startsAt);
  const start = new Date(e.startsAt);
  const units = useMemo(() => {
    const all = lib.data?.groups.flatMap((g) => g.units) ?? [];
    return e.unitIds.map((id) => all.find((u) => u.id === id) ?? ({ id, label: id, title: "" } as LibraryUnitSummary));
  }, [lib.data, e.unitIds]);
  const hp = boss ? Math.round(((boss.maxHp - boss.currentHp) / boss.maxHp) * 100) : null;
  const run = useRun();
  const [, go] = useLocation();
  const summary = () => [e.title, fmtDateTime(e.startsAt), e.room ? `${t("exams.room")} ${e.room}` : "", e.notes ?? ""].filter(Boolean).join("\n");
  const build = (): MenuEntry[] => [
    { label: t("common.edit"), icon: "note", run: onEdit },
    {
      label: t("menu.addCalendar"),
      icon: "calendar",
      run: () => downloadIcs({ title: e.title, start: e.startsAt, durationMin: e.durationMin, location: e.room, description: e.notes }),
    },
    units.length > 0 && {
      label: t("menu.openUnit"),
      icon: "courses",
      children: units.map((u) => ({ label: `${u.label}${u.title ? ` — ${u.title}` : ""}`, run: () => go(`/courses/${u.id}`) })),
    },
    { label: t("menu.onTimeline"), icon: "timeline", run: () => go("/timeline") },
    { label: t("menu.copyDetails"), run: () => void copyText(summary(), t("ops.copied")) },
    "sep",
    {
      label: t("common.delete"),
      icon: "trash",
      danger: true,
      run: () => void run(() => api(`/api/exams/${e.id}`, { method: "DELETE" }), t("menu.deleted", { title: e.title })),
    },
  ];
  const menu = useMenu(build, e.title);

  return (
    <li {...menu} id={`exam-${e.id}`} className={`panel overflow-hidden ${lead ? "border-crimson-700/70" : ""}`}>
      <div className="grid gap-5 p-5 sm:grid-cols-[7.5rem_1fr] sm:p-6">
        {/* Countdown */}
        <div className="flex items-baseline gap-3 sm:block sm:text-center">
          <span className={`display block text-[56px] leading-[.9] ${n <= 3 ? "text-crimson-500" : "text-ivory-50"}`}>{n}</span>
          <span className="text-sm text-ivory-400">{n === 0 ? t("timeline.d0") : n === 1 ? t("exams.day1") : t("timeline.daysLeft")}</span>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-ivory-500">{kindLabel(t, e.kind)}</p>
              <h2 className="title mt-1 text-2xl text-ivory-50">{e.title}</h2>
            </div>
            <button className="pill-ghost h-8 px-3 text-xs" onClick={onEdit}>
              {t("common.edit")}
            </button>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            <Meta
              label={t("exams.date")}
              value={
                <span className="capitalize-first">{new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(start)}</span>
              }
            />
            <Meta
              label={t("exams.time")}
              value={`${localTime(start)}${e.durationMin ? `–${localTime(new Date(start.getTime() + e.durationMin * 60_000))}` : ""}`}
            />
            <Meta
              label={t("exams.duration")}
              value={
                e.durationMin
                  ? e.durationMin < 60
                    ? `${e.durationMin} min`
                    : `${Math.floor(e.durationMin / 60)} h${e.durationMin % 60 ? pad(e.durationMin % 60) : ""}`
                  : "—"
              }
            />
            <Meta label={t("exams.room")} value={e.room ?? "—"} />
          </dl>

          {units.length > 0 && (
            <div className="mt-5">
              <p className="mb-2 text-xs text-ivory-500">{t("exams.covers")}</p>
              <div className="flex flex-wrap gap-2">
                {units.map((u) => (
                  <Link
                    key={u.id}
                    href={`/courses/${u.id}`}
                    className="rounded-full border border-ink-600 px-3 py-1 text-[13px] text-ivory-200 hover:border-ivory-400 hover:text-white"
                    title={u.title}
                  >
                    {u.label}
                    {u.title && <span className="hidden text-ivory-500 md:inline"> · {u.title.length > 28 ? `${u.title.slice(0, 27)}…` : u.title}</span>}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {e.notes && <p className="mt-4 whitespace-pre-line text-sm text-ivory-300">{e.notes}</p>}
        </div>
      </div>

      {boss && (
        <div className="border-t border-ink-700 bg-ink-950/50 px-5 py-4 sm:px-6">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="text-ivory-400">{boss.defeated ? t("exams.bossDown") : t("exams.revision")}</span>
            <span className="num text-ivory-500">{hp}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-ink-800" role="progressbar" aria-valuenow={hp ?? 0} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-crimson-500 transition-[width] duration-500" style={{ width: `${hp}%` }} />
          </div>
          <ul className="mt-3 grid gap-1 sm:grid-cols-2">
            {boss.subtasks.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-1">
                <WaxSeal size="sm" checked={s.done} label={s.title} onToggle={() => toggle.mutate({ id: boss.id, sub: s.id })} />
                <span className={`text-sm ${s.done ? "text-ivory-500 line-through decoration-ink-600" : "text-ivory-200"}`}>{s.title}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ExamParts exam={e} />
    </li>
  );
}

function Meta({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ivory-500">{label}</dt>
      <dd className="mt-0.5 truncate text-ivory-100">{value}</dd>
    </div>
  );
}

type Paper = { name: string; path: string; preview: string; kind: string };
interface PartsData {
  parts: { id: string; title: string; grade: string | null; note: number | null; papers: Paper[] }[];
  otherPapers: Paper[];
}

/** "Administration du S.I. - Sécurité du S.I. (CCTL)" among its siblings → "Sécurité du S.I.". */
function partLabel(title: string, all: string[]) {
  const prefix = /^(.+?) - /.exec(title)?.[1];
  const t = prefix && all.every((x) => x.startsWith(`${prefix} - `)) ? title.slice(prefix.length + 3) : title;
  return t.replace(/\s*\((CCTL|Etude de cas|Étude de cas)\)$/i, "");
}

interface ScopeData {
  available: boolean;
  scope: { partId: string; unitId: string; weight: number; why: string | null; byUser: boolean }[];
  estimatedAt: string | null;
}
const WEIGHT_KEY = ["scope.w0", "scope.w1", "scope.w2", "scope.w3"] as const;

/** Which prosits a paper covers (0–3), estimated from past papers; a click changes a weight. */
function ExamScope({ exam, partId }: { exam: ExamItem; partId: string }) {
  const t = useT();
  const qc = useQueryClient();
  const lib = useLibrary();
  const mastery = useMasteries();
  const q = useQuery({ queryKey: ["exam-scope", exam.id], queryFn: () => api<ScopeData>(`/api/exams/${exam.id}/scope`), staleTime: 60_000 });
  const done = () => void qc.invalidateQueries({ queryKey: ["exam-scope", exam.id] });
  const estimate = useMutation({ mutationFn: () => api(`/api/exams/${exam.id}/scope/estimate`, { method: "POST" }), onSuccess: done });
  const set = useMutation({
    mutationFn: (b: { unitId: string; weight: number }) => api(`/api/exams/${exam.id}/scope`, { method: "PUT", body: { partId, ...b } }),
    onSuccess: done,
  });
  const units = (lib.data?.groups.flatMap((g) => g.units) ?? [])
    .filter((u) => u.group === exam.group && u.number !== null)
    .sort((a, b) => a.number! - b.number!);
  if (!q.data || !units.length) return null;
  const rows = q.data.scope.filter((s) => s.partId === partId);
  const weight = (id: string) => rows.find((r) => r.unitId === id);
  const sorted = rows.length ? [...units].sort((a, b) => (weight(b.id)?.weight ?? -1) - (weight(a.id)?.weight ?? -1)) : units;
  return (
    <div className="mt-5">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <p className="text-xs text-ivory-500">{t("scope.title")}</p>
        {q.data.available && (
          <button className="pill-ghost ml-auto h-7 px-3 text-xs" disabled={estimate.isPending} onClick={() => estimate.mutate()}>
            <Icon name="refresh" className={`size-3.5 ${estimate.isPending ? "animate-spin" : ""}`} />
            {estimate.isPending ? t("scope.estimating") : t("scope.estimate")}
          </button>
        )}
      </div>
      {!rows.length && <p className="mb-2 text-sm text-ivory-500">{t("scope.none")}</p>}
      <ul className="divide-y divide-ink-800">
        {sorted.map((u) => {
          const w = weight(u.id);
          const n = w?.weight ?? null;
          return (
            <li key={u.id} className={`flex items-center gap-3 py-2 ${n === 0 ? "opacity-45" : ""}`}>
              <button
                className="flex gap-1 rounded p-1 hover:bg-ink-800"
                title={`${n === null ? "—" : t(WEIGHT_KEY[n]!)}${w?.why ? ` — ${w.why}` : ""}\n${t("scope.hint")}`}
                onClick={() => set.mutate({ unitId: u.id, weight: ((n ?? 0) + 1) % 4 })}
              >
                {[1, 2, 3].map((k) => (
                  <span key={k} className={`size-2 rounded-full ${n !== null && n >= k ? "bg-crimson-500" : "bg-ink-600"}`} />
                ))}
              </button>
              <Link href={`/courses/${u.id}`} className="min-w-0 flex-1 truncate text-sm text-ivory-200 hover:text-ivory-50">
                <span className="text-ivory-500">{u.label}</span> {u.title}
              </Link>
              {w?.byUser && <Icon name="note" className="size-3 text-ivory-500" />}
              <MasteryChip m={mastery.data?.units[u.id]} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Practice for the whole exam (or the part shown): a quiz made of past questions, the exam's own deck. */
function ExamPractice({ exam, partId, partTitle }: { exam: ExamItem; partId?: string; partTitle?: string }) {
  const t = useT();
  const qc = useQueryClient();
  const [open, setOpen] = useState<null | "quiz" | "cards">(null);
  const key = ["exam-revision", exam.id];
  const q = useQuery({
    queryKey: key,
    queryFn: () => api<{ available: boolean; customQuiz: CustomQuiz | null; mastery: Mastery | null; makingCards: boolean }>(`/api/exams/${exam.id}/revision`),
    staleTime: 30_000,
  });
  const cards = useMutation({
    mutationFn: () => api<{ added: number }>(`/api/exams/${exam.id}/cards`, { method: "POST" }),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: key }), void qc.invalidateQueries({ queryKey: ["cards-due"] })),
  });
  if (!q.data?.available) return null;
  const m = q.data.mastery;
  const total = m?.cardsTotal ?? 0;
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-ink-800 pt-4">
      <p className="mr-auto text-xs text-ivory-500">
        {t("exams.practice")}
        {m?.bestScore != null && (
          <span className="num ml-2 text-ivory-300">
            {t("rev.best")} {Math.round(m.bestScore * 100)} %
          </span>
        )}
      </p>
      <Link href={`/revision?exam=${exam.id}`} className="pill-red h-8 px-3 text-xs">
        <Icon name="note" className="size-3.5" />
        {t("exams.revise")}
      </Link>
      <button className="pill-line h-8 px-3 text-xs" onClick={() => setOpen("quiz")}>
        <Icon name="grimoire" className="size-3.5" />
        {t("exams.quiz")}
      </button>
      {total > 0 ? (
        <button className="pill-line h-8 px-3 text-xs" onClick={() => setOpen("cards")}>
          {t("exams.cards", { due: m?.cardsDue ?? 0, n: total })}
        </button>
      ) : (
        <button className="pill-ghost h-8 px-3 text-xs" disabled={cards.isPending || q.data.makingCards} onClick={() => cards.mutate()}>
          {cards.isPending || q.data.makingCards ? <span className="size-2.5 animate-pulse rounded-full bg-current" /> : null}
          {cards.isPending || q.data.makingCards ? t("exams.makingCards") : t("exams.makeCards")}
        </button>
      )}
      {open && (
        <Sheet title={`${exam.title}${open === "quiz" && partTitle ? ` — ${partTitle}` : ""}`} onClose={() => setOpen(null)} wide>
          <div className="max-h-[75vh] overflow-auto">
            {open === "quiz" ? (
              <QuizMaker
                scoreKey={`exam:${exam.id}`}
                base={[]}
                custom={q.data.customQuiz}
                endpoint={`/api/exams/${exam.id}/quiz/new`}
                queryKey={key}
                partId={partId}
              />
            ) : (
              <>
                <CardDeck unitId={`exam:${exam.id}`} />
                {total < 25 && (
                  <p className="mt-4 text-center">
                    <button className="pill-ghost h-7 px-3 text-xs" disabled={cards.isPending} onClick={() => cards.mutate()}>
                      {cards.isPending ? t("exams.makingCards") : t("exams.moreCards")}
                    </button>
                  </p>
                )}
              </>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** The exam's papers ("épreuves"), one tab each with its grade and its past papers. */
function ExamParts({ exam }: { exam: ExamItem }) {
  const t = useT();
  const q = useQuery({ queryKey: ["exam-parts", exam.id], queryFn: () => api<PartsData>(`/api/exams/${exam.id}/parts`), staleTime: 60_000 });
  const [tab, setTab] = useState(0);
  const [open, setOpen] = useState<ViewerTarget | null>(null);
  if (!q.data) return null;
  const { parts, otherPapers } = q.data;
  const part = parts[Math.min(tab, parts.length - 1)];
  const titles = parts.map((p) => p.title);
  const list = (papers: Paper[]) => (
    <ul className="flex flex-wrap gap-2">
      {papers.map((f) => (
        <li key={f.path}>
          <button
            className="inline-flex max-w-full items-center gap-2 rounded-lg border border-ink-700 px-3 py-1.5 text-left text-[13px] text-ivory-200 hover:border-ivory-400"
            onClick={() =>
              setOpen({ root: "courses", path: f.path, name: f.name, preview: f.preview as ViewerTarget["preview"], kind: f.kind as ViewerTarget["kind"] })
            }
          >
            <Icon name="file" className="size-3.5 shrink-0 text-ivory-500" />
            <span className="truncate">{f.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
  if (!parts.length && !otherPapers.length)
    return exam.group !== null ? (
      <div className="border-t border-ink-700 px-5 py-4 sm:px-6">
        <ExamScope exam={exam} partId="" />
        <ExamPractice exam={exam} />
      </div>
    ) : null;
  return (
    <div className="border-t border-ink-700 px-5 py-4 sm:px-6">
      {parts.length > 0 && (
        <>
          <p className="mb-2 text-xs text-ivory-500">{t("exams.parts", { n: parts.length })}</p>
          <div role="tablist" className="mb-3 flex flex-wrap gap-2">
            {parts.map((p, i) => (
              <button
                key={p.id}
                role="tab"
                aria-selected={p === part}
                onClick={() => setTab(i)}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${p === part ? "border-ivory-300 bg-ivory-100/10 text-ivory-50" : "border-ink-700 text-ivory-300 hover:border-ink-600"}`}
              >
                {partLabel(p.title, titles)}
                {(p.grade || p.note !== null) && <GradeBadge grade={p.grade} note={p.note} />}
              </button>
            ))}
          </div>
          {part && (
            <div role="tabpanel" className="mb-4">
              {part.papers.length ? (
                <>
                  <p className="mb-2 text-xs text-ivory-500">{t("exams.partPapers")}</p>
                  {list(part.papers)}
                </>
              ) : (
                <p className="text-sm text-ivory-500">{t("exams.noPapers")}</p>
              )}
              <ExamScope exam={exam} partId={part.id} />
            </div>
          )}
        </>
      )}
      {otherPapers.length > 0 && (
        <>
          <p className="mb-2 text-xs text-ivory-500">{parts.length ? t("exams.otherPapers") : t("exams.papers")}</p>
          {list(otherPapers)}
          {!parts.length && <ExamScope exam={exam} partId="" />}
        </>
      )}
      {exam.group !== null && <ExamPractice exam={exam} partId={part?.id} partTitle={part ? partLabel(part.title, titles) : undefined} />}
      {open && (
        <Sheet title={open.name} onClose={() => setOpen(null)} wide>
          <div className="max-h-[75vh] overflow-auto">
            <FileView target={open} />
            <div className="mt-3">
              <ViewerActions target={open} />
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}

/* ── create / edit ───────────────────────────────────────── */

function ExamSheet({ exam, fromMail, onClose }: { exam: ExamItem | null; fromMail?: MailItem; onClose: () => void }) {
  const t = useT();
  const lib = useLibrary();
  const draft = fromMail?.parsed;
  const start = exam ? new Date(exam.startsAt) : draft?.startsAt ? new Date(draft.startsAt) : null;
  const [paste, setPaste] = useState("");
  const [parsed, setParsed] = useState<ConvocationParse | null>(null);
  const [title, setTitle] = useState(exam?.title ?? draft?.title ?? "");
  const [kind, setKind] = useState<ExamKind>(exam?.kind ?? draft?.kind ?? "exam");
  const [date, setDate] = useState(start ? localDate(start) : "");
  const [time, setTime] = useState(start && (exam || draft?.found.includes("time")) ? localTime(start) : "09:00");
  const [duration, setDuration] = useState(exam?.durationMin ? String(exam.durationMin) : draft?.durationMin ? String(draft.durationMin) : "");
  const [room, setRoom] = useState(exam?.room ?? draft?.room ?? "");
  const [notes, setNotes] = useState(exam?.notes ?? (fromMail ? `Mail : « ${fromMail.subject} »` : ""));
  const [group, setGroup] = useState<number | null>(exam?.group ?? draft?.group ?? null);
  const [unitIds, setUnitIds] = useState<string[]>(exam?.unitIds ?? []);
  const [boss, setBoss] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const groups = lib.data?.groups.filter((g) => g.units.some((u) => u.number !== null)) ?? [];
  const groupUnits = groups.find((g) => g.number === group)?.units.filter((u) => u.number !== null) ?? [];
  const finished = (g: number) =>
    groups
      .find((x) => x.number === g)
      ?.units.filter((u) => u.number !== null && (u.hasReturn || /termin|done|fini/i.test(u.status ?? "")))
      .map((u) => u.id) ?? [];
  // From a mail: preselect the block's finished units once the library is loaded.
  useEffect(() => {
    if (fromMail && group !== null && !unitIds.length && groups.length) setUnitIds(finished(group));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups.length]);

  const read = async () => {
    if (!paste.trim()) return;
    const p = await api<ConvocationParse>("/api/exams/parse", { body: { text: paste } });
    setParsed(p);
    if (p.title) setTitle(p.title);
    setKind(p.kind);
    if (p.startsAt) {
      const d = new Date(p.startsAt);
      setDate(localDate(d));
      setTime(localTime(d));
    }
    if (p.durationMin) setDuration(String(p.durationMin));
    if (p.room) setRoom(p.room);
    if (p.group !== null && groups.some((g) => g.number === p.group)) {
      setGroup(p.group);
      if (!unitIds.length) setUnitIds(finished(p.group));
    }
  };

  const save = useAction(async () => {
    const startsAt = new Date(`${date}T${time || "09:00"}`).toISOString();
    const base = {
      title: title.trim(),
      kind,
      startsAt,
      durationMin: duration ? Number(duration) : null,
      room: room.trim() || null,
      notes: notes.trim() || null,
      group,
      unitIds,
    };
    if (exam) return api<ExamItem>(`/api/exams/${exam.id}`, { method: "PATCH", body: base });
    const label = (id: string) => groupUnits.find((u) => u.id === id)?.label ?? id;
    const bossSteps = boss ? [...unitIds.map((id) => `${t("exams.step.revise")} ${label(id)}`), t("exams.step.paper"), t("exams.step.sheet")] : undefined;
    const created = await api<ExamItem>("/api/exams", { body: { ...base, bossSteps } });
    if (fromMail) await api(`/api/mail/items/${fromMail.id}/link`, { body: { examId: created.id } });
    return created;
  });
  const remove = useAction(() => api(`/api/exams/${exam!.id}`, { method: "DELETE" }));

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!title.trim() || !date) return setError(t("exams.missing"));
    setError(null);
    save.mutate(undefined, { onSuccess: onClose, onError: (e) => setError(String((e as Error).message)) });
  };

  return (
    <Sheet title={exam ? t("exams.edit") : t("exams.add")} onClose={onClose} wide>
      <form onSubmit={submit} className="max-h-[72vh] space-y-4 overflow-y-auto pr-1">
        {!exam && fromMail && (
          <div className="rounded-lg border border-ink-700 bg-ink-950/60 p-3 text-xs leading-relaxed text-ivory-400">
            <p className="mb-1 text-ivory-200">{fromMail.subject}</p>
            <p className="line-clamp-4">{fromMail.excerpt}</p>
          </div>
        )}
        {!exam && !fromMail && (
          <div className="rounded-lg border border-dashed border-ink-600 p-3">
            <label className="text-xs text-ivory-400" htmlFor="paste">
              {t("exams.paste")}
            </label>
            <textarea id="paste" className="field mt-2 h-24 py-2" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={t("exams.pastePh")} />
            <div className="mt-2 flex items-center gap-3">
              <button type="button" className="pill-line h-8 text-xs" onClick={() => void read()} disabled={!paste.trim()}>
                {t("exams.read")}
              </button>
              {parsed && (
                <span className="text-xs text-ivory-500">{parsed.found.length ? t("exams.foundN", { n: parsed.found.length }) : t("exams.foundNone")}</span>
              )}
            </div>
          </div>
        )}

        <Field label={t("exams.title")}>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} required />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label={t("exams.kindL")}>
            <select className="field" value={kind} onChange={(e) => setKind(e.target.value as ExamKind)}>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {kindLabel(t, k)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("exams.date")}>
            <input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} required />
          </Field>
          <Field label={t("exams.time")}>
            <input type="time" className="field num" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <Field label={t("exams.durationMin")}>
            <input type="number" min={1} max={1440} className="field num" value={duration} onChange={(e) => setDuration(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("exams.room")}>
            <input className="field" value={room} onChange={(e) => setRoom(e.target.value)} maxLength={60} />
          </Field>
          <Field label={t("import.group")}>
            <select
              className="field"
              value={group ?? ""}
              onChange={(e) => {
                setGroup(e.target.value === "" ? null : Number(e.target.value));
                setUnitIds([]);
              }}
            >
              <option value="">—</option>
              {groups.map((g) => (
                <option key={g.label} value={g.number ?? ""}>
                  {g.label}
                  {g.title ? ` · ${g.title}` : ""}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {groupUnits.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-xs text-ivory-400">{t("exams.covers")}</legend>
            <div className="flex flex-wrap gap-2">
              {groupUnits.map((u) => {
                const on = unitIds.includes(u.id);
                return (
                  <button
                    type="button"
                    key={u.id}
                    aria-pressed={on}
                    title={u.title}
                    onClick={() => setUnitIds((ids) => (on ? ids.filter((x) => x !== u.id) : [...ids, u.id]))}
                    className={`rounded-full border px-3 py-1 text-[13px] ${on ? "border-crimson-500 bg-crimson-950/60 text-white" : "border-ink-600 text-ivory-400 hover:text-ivory-100"}`}
                  >
                    {u.label}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <Field label={t("exams.notes")}>
          <textarea className="field h-20 py-2" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} />
        </Field>

        {!exam && (
          <label className="flex items-start gap-3 text-sm text-ivory-200">
            <input type="checkbox" checked={boss} onChange={(e) => setBoss(e.target.checked)} className="mt-0.5 size-4 accent-crimson-500" />
            <span>
              {t("exams.makeBoss")}
              <span className="block text-xs text-ivory-500">{t("exams.makeBossHint")}</span>
            </span>
          </label>
        )}

        {error && (
          <p className="text-sm text-crimson-300" role="alert">
            {error}
          </p>
        )}
        <div className="flex items-center justify-between gap-3 pt-2">
          {exam ? (
            <button
              type="button"
              className="pill-ghost text-crimson-300"
              onClick={() => confirm(t("exams.confirmDelete")) && remove.mutate(undefined, { onSuccess: onClose })}
            >
              <Icon name="trash" className="size-4" />
              {t("common.delete")}
            </button>
          ) : (
            <span />
          )}
          <button type="submit" className="pill-red" disabled={save.isPending}>
            {exam ? t("common.save") : t("exams.add")}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
