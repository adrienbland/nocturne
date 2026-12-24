import type { ConvocationParse, ExamItem, ExamKind, LibraryOverview, LibraryUnitSummary, MailItem } from "@nocturne/shared";
import { MailPanel } from "../components/MailBox";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CardDeck, MasteryChip, QuizMaker, useMasteries, type CustomQuiz, type Mastery } from "../components/Revision";
import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Overlay";
import { FileView, ViewerActions, type ViewerTarget } from "../components/Viewer";
import { WaxSeal } from "../components/WaxSeal";
import { Etching, Field, LoadError, Meter, PageHeader, PlusIcon, Skeleton, Tabs } from "../components/ui";
import { GradeBadge, GradesSection } from "../components/Grades";
import { cctlGrades, useGrades } from "../lib/school";
import { useT, type MessageKey } from "../i18n";
import { api } from "../lib/api";
import { getPrefs } from "../lib/prefs";
import { daysUntil, fmtDateTime } from "../lib/date";
import { actions, useAction, useBosses, useContracts, useExams, useLibrary } from "../lib/queries";
import { MenuButton, useMenu } from "../components/ContextMenu";
import { useRun } from "../components/ItemMenus";
import { copyText, toast, type MenuEntry } from "../lib/menu";
import { readiness } from "../components/Study";
import { unitsOf } from "../components/school/library";
import { planOf, type PlanDay } from "../components/school/plan";
import "../components/school/lectern.css";
import { downloadIcs } from "../lib/ics";

const KINDS: ExamKind[] = ["exam", "cctl", "oral", "project", "other"];
const locale = () => (getPrefs().lang === "fr" ? "fr-FR" : "en-GB");
const pad = (n: number) => String(n).padStart(2, "0");
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const hashId = () => location.hash.replace(/^#(exam-)?/, "");

export function ExamsPage() {
  const t = useT();
  const exams = useExams();
  const grades = useGrades();
  const [editing, setEditing] = useState<ExamItem | "new" | MailItem | null>(null);
  const [pick, setPick] = useState(hashId);

  // Deep link from the timeline and the notices: /exams#exam-<id>
  useEffect(() => {
    const read = () => setPick(hashId());
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const upcoming = (exams.data ?? []).filter((e) => daysUntil(e.startsAt) >= 0).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = (exams.data ?? []).filter((e) => daysUntil(e.startsAt) < 0).reverse();
  const gone = past.some((e) => e.id === pick);
  useEffect(() => {
    if (gone) document.getElementById(`exam-${pick}`)?.scrollIntoView({ block: "center" });
  }, [gone, pick]);
  const front = upcoming.find((e) => e.id === pick) ?? upcoming[0];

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
        <Skeleton className="h-[32rem]" />
      ) : !front ? (
        <div className="lectern night">
          <div className="lectern-bare">
            <h2 className="title text-2xl text-ivory-50">{t(past.length ? "desk.free" : "desk.empty")}</h2>
            <p className="mt-2 max-w-[44ch] text-[15px] leading-relaxed text-ivory-300">{t("exams.empty")}</p>
            <button className="pill-red mt-5" onClick={() => setEditing("new")}>
              {t("exams.add")}
            </button>
          </div>
          <span className="lectern-lip" aria-hidden="true" />
        </div>
      ) : (
        <ExamDesk
          key="desk"
          exam={front}
          others={upcoming.filter((e) => e !== front)}
          onPick={(id) => {
            history.replaceState(history.state, "", `#exam-${id}`);
            setPick(id);
          }}
          onEdit={() => setEditing(front)}
        />
      )}
      {past.length > 0 && (
        <section className="mt-16">
          <h2 className="title mb-3 text-[22px] text-ivory-50">{t("exams.past")}</h2>
          <ul>
            {past.map((e) => (
              <li key={e.id} id={`exam-${e.id}`} className={`row flex items-center gap-x-5 gap-y-1 py-3 text-[15px] max-sm:flex-wrap ${e.id === pick ? "bg-ivory-100/[.06]" : ""}`}>
                <span className="num w-24 shrink-0 text-sm text-ivory-400">
                  {new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "2-digit" }).format(new Date(e.startsAt))}
                </span>
                <span className="title min-w-0 flex-1 break-words text-[16px] text-ivory-50 max-sm:order-first max-sm:basis-full">{e.title}</span>
                {cctlGrades(grades.data?.units, e.group)
                  .filter((g) => g.grade || g.note !== null)
                  .map((g, k) => (
                    <span key={k} title={g.title}>
                      <GradeBadge grade={g.grade} note={g.note} />
                    </span>
                  ))}
                {e.boss && <span className="num text-[13px] text-ivory-400">{e.boss.defeated ? t("exams.bossDown") : `${e.boss.maxHp - e.boss.currentHp}/${e.boss.maxHp}`}</span>}
                <button className="pill-ghost" onClick={() => setEditing(e)}>
                  {t("common.edit")}
                </button>
              </li>
            ))}
          </ul>
        </section>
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

/** The desk: the exam in hand on its sheet, the next ones beside it, brought to the front by a press. */
function ExamDesk({ exam: e, others, onPick, onEdit }: { exam: ExamItem; others: ExamItem[]; onPick: (id: string) => void; onEdit: () => void }) {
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
  const masteries = useMasteries();
  const covers = units.length ? units : unitsFor(e, lib.data);
  const hp = boss ? Math.round(((boss.maxHp - boss.currentHp) / (boss.maxHp || 1)) * 100) : null;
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
      children: units.map((u) => ({ label: `${u.label}${u.title ? `, ${u.title}` : ""}`, run: () => go(`/courses/${u.id}`) })),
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

  const facts = [
    `${localTime(start)}${e.durationMin ? `–${localTime(new Date(start.getTime() + e.durationMin * 60_000))}` : ""}`,
    e.durationMin ? (e.durationMin < 60 ? `${e.durationMin} min` : `${Math.floor(e.durationMin / 60)} h${e.durationMin % 60 ? ` ${pad(e.durationMin % 60)}` : ""}`) : "",
    e.room ? `${t("exams.room").toLowerCase()} ${e.room}` : "",
  ].filter(Boolean);
  return (
    <>
      <div className="lectern night">
        <article {...menu} key={e.id} id={`exam-${e.id}`} className="paper lectern-sheet">
          <div className="lectern-pin" aria-hidden="true" />
          <div className="grid items-end gap-x-8 gap-y-3 sm:grid-cols-[auto_minmax(0,1fr)]">
            <div>
              <span className={`figure block text-[clamp(6.5rem,15vw,11.5rem)] !leading-[0.8] ${n <= 3 ? "text-crimson-500" : "text-ivory-50"}`}>{n}</span>
              <span className="mt-3 block text-[15px] text-ivory-300">{n === 0 ? t("timeline.d0") : n === 1 ? t("exams.day1") : t("timeline.daysLeft")}</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-3">
                <h2 className="display min-w-0 break-words text-[clamp(1.6rem,3.2vw,2.7rem)] !leading-[1.03] text-ivory-50">{e.title}</h2>
                <MenuButton build={build} label={t("menu.more")} className="-mr-3 -mt-2" />
              </div>
              <p className="voice mt-3 text-[19px] text-ivory-100">
                <span className="capitalize-first inline-block">{new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(start)}</span>
              </p>
              <p className="num mt-0.5 text-[15.5px] text-ivory-300">
                {[...facts, !e.title.toLowerCase().includes(kindLabel(t, e.kind).toLowerCase()) && kindLabel(t, e.kind).toLowerCase()].filter(Boolean).join(", ")}
              </p>
            </div>
          </div>
          {covers.length > 0 && (
            <ul className="exam-covers mt-8" data-guessed={!units.length || undefined} aria-label={t("exams.covers")}>
              {covers.map((u) => {
                const r = readiness(masteries.data?.units[u.id]);
                return (
                  <li key={u.id}>
                    <Link href={`/courses/${u.id}`} title={u.title}>
                      <span className="flex items-baseline gap-2">
                        <span className="num shrink-0 text-[13px] text-ivory-300">{u.label !== u.id ? u.label : `${lib.data?.unitWord ?? "Prosit"} ${/u(\d+)$/.exec(u.id)?.[1] ?? u.id}`}</span>
                        <span className="min-w-0 truncate text-[15px] font-medium text-ivory-50">{u.title}</span>
                      </span>
                      <span className="exam-known" role="img" aria-label={t("revp.readyShort", { p: Math.round((r ?? 0) * 100) })}>
                        <i style={{ width: `${(r ?? 0) * 100}%` }} />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {e.notes && <p className="mt-5 max-w-[60ch] whitespace-pre-line text-[15px] leading-relaxed text-ivory-300">{e.notes}</p>}
          {boss && (
            <div className="mt-7 border-t border-ivory-100/20 pt-5">
              <div className="mb-3 flex items-baseline justify-between gap-4">
                <h3 className="title text-[16px] text-ivory-50">{boss.defeated ? t("exams.bossDown") : t("exams.revision")}</h3>
                <span className="num text-sm text-ivory-300">{hp} %</span>
              </div>
              <Meter value={(hp ?? 0) / 100} label={t("exams.revision")} marks={boss.subtasks.length || undefined} className="h-2.5" />
              <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
                {boss.subtasks.map((s) => (
                  <li key={s.id} className="flex min-h-11 items-center gap-3">
                    <WaxSeal size="sm" checked={s.done} label={s.title} disabled={toggle.isPending} onToggle={() => toggle.mutate({ id: boss.id, sub: s.id })} />
                    <span className={`min-w-0 break-words text-[15px] ${s.done ? "text-ivory-400 line-through decoration-crimson-700" : "text-ivory-100"}`}>{s.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </article>
        <div className="lectern-side">
        {others.length > 0 && (
          <ul className="lectern-wait" aria-label={t("desk.others")}>
            {others.map((x, i) => {
              const left = daysUntil(x.startsAt);
              return (
                <li key={x.id} style={{ "--tilt": `${[-2.2, 1.4, -0.9, 2][i % 4]}deg` } as CSSProperties}>
                  <button type="button" className="wait-sheet" onClick={() => onPick(x.id)}>
                    <span className={`figure text-[2.9rem] !leading-[0.85] ${left <= 14 ? "is-near" : ""}`}>{left}</span>
                    <span className="min-w-0 flex-1">
                      <span className="title block break-words text-[15.5px] leading-snug">{x.title}</span>
                      <span className="num mt-0.5 block text-[13px]">{new Intl.DateTimeFormat(locale(), { weekday: "short", day: "numeric", month: "short" }).format(new Date(x.startsAt))}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <DeskMoon exam={e} />
        </div>
        <span className="lectern-lip" aria-hidden="true" />
      </div>
      <div key={e.id} className="mt-12 space-y-12">
        <ExamPlan exam={e} />
        <ExamParts exam={e} />
      </div>
    </>
  );
}

const unitsFor = (exam: ExamItem, lib?: LibraryOverview) =>
  unitsOf(lib).filter((u) => (exam.unitIds.length ? exam.unitIds.includes(u.id) : exam.group !== null && u.group === exam.group));

/** How much of it is known, as a moon on the desk; it opens the revision. */
function DeskMoon({ exam }: { exam: ExamItem }) {
  const t = useT();
  const lib = useLibrary();
  const masteries = useMasteries();
  const units = unitsFor(exam, lib.data);
  if (exam.group === null || !units.length) return null;
  const ready = units.reduce((n, u) => n + (readiness(masteries.data?.units[u.id]) ?? 0), 0) / units.length;
  return (
    <Link href={`/revision?exam=${exam.id}`} className="desk-moon">
      <Etching phase={ready * 0.5} lines={44} className="size-36" />
      <span className="mt-3 block text-[15px] text-ivory-200">{t("revp.readyShort", { p: Math.round(ready * 100) })}</span>
      <span className="pill-ivory mt-3">{t("exams.revise")}</span>
    </Link>
  );
}

/** Day after day until the exam: what counts most and is least known comes first, the past papers last. */
function ExamPlan({ exam }: { exam: ExamItem }) {
  const t = useT();
  const lib = useLibrary();
  const masteries = useMasteries();
  const contracts = useContracts();
  const scope = useQuery({ queryKey: ["exam-scope", exam.id], queryFn: () => api<ScopeData>(`/api/exams/${exam.id}/scope`), staleTime: 60_000, enabled: exam.group !== null });
  const add = useAction(actions.createContract);
  const left = daysUntil(exam.startsAt);
  const units = unitsFor(exam, lib.data);
  if (!lib.data || !masteries.data || (exam.group !== null && !scope.data) || !units.length || left < 1) return null;
  const plan = planOf(
    units.map((u) => {
      const rows = scope.data?.scope.filter((x) => x.unitId === u.id) ?? [];
      return { id: u.id, weight: rows.length ? Math.max(...rows.map((x) => x.weight)) : null, ready: readiness(masteries.data?.units[u.id]) };
    }),
    left,
  );
  const wait = left - plan.length;
  const day = (i: number) => {
    const d = new Date();
    d.setDate(d.getDate() + wait + i);
    return d;
  };
  const unit = (id: string) => units.find((u) => u.id === id)!;
  const said = (d: PlanDay) =>
    d.kind === "unit" ? t(`plan.do${d.step}` as MessageKey, { unit: [unit(d.id).label, unit(d.id).title].filter(Boolean).join(", ") }) : t(`plan.${d.kind}Do` as MessageKey, { exam: exam.title });
  const today = wait === 0 ? plan[0]! : null;
  const there = !!today && !!contracts.data?.some((c) => c.title === said(today));
  return (
    <section aria-labelledby="h-plan">
      <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 id="h-plan" className="title text-[22px] text-ivory-50">
            {t("plan.title")}
          </h2>
          <p className="mt-1 text-[15px] text-ivory-300">
            {today ? `${t("plan.today")} ${said(today)}` : t("plan.later", { d: new Intl.DateTimeFormat(locale(), { weekday: "long", day: "numeric", month: "long" }).format(day(0)) })}
          </p>
        </div>
        {today && today.kind !== "rest" && (
          <button className="pill-ivory" disabled={there || add.isPending} onClick={() => add.mutate({ title: said(today).slice(0, 200), stat: "arcana" }, { onSuccess: () => toast(t("plan.added")) })}>
            {there ? <Icon name="check" className="size-4" /> : <PlusIcon />}
            {t(there ? "plan.there" : "plan.add")}
          </button>
        )}
      </div>
      <ol className="plan scrollbar-thin" tabIndex={0}>
        {plan.map((d, i) => {
          const at = day(i);
          const words = (
            <>
              <span className="plan-day num">{i === 0 && wait === 0 ? t("timeline.d0") : at.toLocaleDateString(locale(), { weekday: "short", day: "numeric" })}</span>
              {d.kind === "unit" ? (
                <>
                  <span className="figure plan-n">{unit(d.id).number}</span>
                  <span className="plan-what">{t(`plan.step${d.step}` as MessageKey)}</span>
                </>
              ) : (
                <>
                  <span className="plan-n" aria-hidden="true">
                    {d.kind !== "rest" && <Icon name={d.kind === "papers" ? "exam" : "stars"} className="size-8" />}
                  </span>
                  <span className="plan-what">{t(`plan.${d.kind}` as MessageKey)}</span>
                </>
              )}
            </>
          );
          return (
            <li key={i} data-kind={d.kind} data-now={(i === 0 && wait === 0) || undefined} title={said(d)}>
              {d.kind === "unit" ? <Link href={`/courses/${d.id}`}>{words}</Link> : d.kind === "rest" ? <span>{words}</span> : <Link href={`/revision?exam=${exam.id}`}>{words}</Link>}
            </li>
          );
        })}
        <li data-kind="exam">
          <span>
            <span className="plan-day num">{new Date(exam.startsAt).toLocaleDateString(locale(), { weekday: "short", day: "numeric" })}</span>
            <span className="figure plan-n">{localTime(new Date(exam.startsAt)).replace(":", "h")}</span>
            <span className="plan-what">{t("road.exam")}</span>
          </span>
        </li>
      </ol>
      <p className="mt-2 text-[13px] text-ivory-400">{t("plan.hint")}</p>
    </section>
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
        <h4 className="title text-[15px] text-ivory-50">{t("scope.title")}</h4>
        {q.data.available && (
          <button className="pill-ghost ml-auto" disabled={estimate.isPending} onClick={() => estimate.mutate()}>
            <Icon name="refresh" className={`size-4 ${estimate.isPending ? "animate-spin" : ""}`} />
            {estimate.isPending ? t("scope.estimating") : t("scope.estimate")}
          </button>
        )}
      </div>
      {!rows.length && <p className="mb-2 text-sm text-ivory-400">{t("scope.none")}</p>}
      <ul>
        {sorted.map((u) => {
          const w = weight(u.id);
          const n = w?.weight ?? null;
          return (
            <li key={u.id} className={`row flex items-center gap-3 py-1 ${n === 0 ? "opacity-75" : ""}`}>
              <button
                className="-ml-2 flex h-10 items-center gap-1 rounded-md px-2 hover:bg-ivory-100/[.07]"
                title={`${n === null ? "?" : t(WEIGHT_KEY[n]!)}${w?.why ? `, ${w.why}` : ""}\n${t("scope.hint")}`}
                onClick={() => set.mutate({ unitId: u.id, weight: ((n ?? 0) + 1) % 4 })}
              >
                {[1, 2, 3].map((k) => (
                  <span key={k} className={`h-4 w-[5px] rounded-[1px] ${n !== null && n >= k ? "bg-crimson-500" : "bg-ink-700"}`} />
                ))}
              </button>
              <Link href={`/courses/${u.id}`} className="min-w-0 flex-1 truncate py-2.5 text-sm text-ivory-200 hover:text-ivory-50">
                {u.label} <span className="text-ivory-400">{u.title}</span>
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
    <div className="mt-6 flex flex-wrap items-center gap-2">
      <p className="mr-auto text-sm text-ivory-300">
        {t("exams.practice")}
        {m?.bestScore != null && (
          <span className="num ml-2 text-ivory-300">
            {t("rev.best")} {Math.round(m.bestScore * 100)} %
          </span>
        )}
      </p>
      <Link href={`/revision?exam=${exam.id}`} className="pill-line">
        <Icon name="note" className="size-4" />
        {t("exams.revise")}
      </Link>
      <button className="pill-line" onClick={() => setOpen("quiz")}>
        <Icon name="grimoire" className="size-4" />
        {t("exams.quiz")}
      </button>
      {total > 0 ? (
        <button className="pill-line" onClick={() => setOpen("cards")}>
          {t("exams.cards", { due: m?.cardsDue ?? 0, n: total })}
        </button>
      ) : (
        <button className="pill-ghost" disabled={cards.isPending || q.data.makingCards} onClick={() => cards.mutate()}>
          {cards.isPending || q.data.makingCards ? <span className="size-2.5 animate-pulse rounded-full bg-current" /> : null}
          {cards.isPending || q.data.makingCards ? t("exams.makingCards") : t("exams.makeCards")}
        </button>
      )}
      {open && (
        <Sheet title={`${exam.title}${open === "quiz" && partTitle ? `, ${partTitle}` : ""}`} onClose={() => setOpen(null)} wide>
          <div>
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
                    <button className="pill-ghost" disabled={cards.isPending} onClick={() => cards.mutate()}>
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
        <li key={f.path} className="max-w-full">
          <button
            className="pill-line max-w-full font-medium"
            onClick={() =>
              setOpen({ root: "courses", path: f.path, name: f.name, preview: f.preview as ViewerTarget["preview"], kind: f.kind as ViewerTarget["kind"] })
            }
          >
            <Icon name="file" className="size-4 shrink-0 text-ivory-400" />
            <span className="truncate">{f.name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
  if (!parts.length && !otherPapers.length)
    return exam.group !== null ? (
      <div>
        <ExamScope exam={exam} partId="" />
        <ExamPractice exam={exam} />
      </div>
    ) : null;
  return (
    <div>
      {parts.length > 0 && (
        <>
          <Tabs
            label={t("exams.parts", { n: parts.length })}
            value={part?.id ?? ""}
            onChange={(id) => setTab(parts.findIndex((p) => p.id === id))}
            options={parts.map((p) => [
              p.id,
              <span key={p.id} className="inline-flex items-center gap-2">
                {partLabel(p.title, titles)}
                {(p.grade || p.note !== null) && <GradeBadge grade={p.grade} note={p.note} />}
              </span>,
            ])}
          />
          {part && (
            <div role="tabpanel" className="mb-4">
              {part.papers.length ? (
                <>
                  <p className="mb-2 text-sm text-ivory-400">{t("exams.partPapers")}</p>
                  {list(part.papers)}
                </>
              ) : (
                <p className="text-sm text-ivory-400">{t("exams.noPapers")}</p>
              )}
              <ExamScope exam={exam} partId={part.id} />
            </div>
          )}
        </>
      )}
      {otherPapers.length > 0 && (
        <>
          <p className="mb-2 text-sm text-ivory-400">{parts.length ? t("exams.otherPapers") : t("exams.papers")}</p>
          {list(otherPapers)}
          {!parts.length && <ExamScope exam={exam} partId="" />}
        </>
      )}
      {exam.group !== null && <ExamPractice exam={exam} partId={part?.id} partTitle={part ? partLabel(part.title, titles) : undefined} />}
      {open && (
        <Sheet title={open.name} onClose={() => setOpen(null)} wide>
          <div>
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
      <form onSubmit={submit} className="space-y-5">
        {!exam && fromMail && (
          <div className="panel-quiet p-3.5 text-[13px] leading-relaxed text-ivory-400">
            <p className="mb-1 text-ivory-200">{fromMail.subject}</p>
            <p className="line-clamp-4">{fromMail.excerpt}</p>
          </div>
        )}
        {!exam && !fromMail && (
          <div className="panel-quiet p-3.5">
            <label className="text-sm font-medium text-ivory-200" htmlFor="paste">
              {t("exams.paste")}
            </label>
            <textarea id="paste" className="field mt-2 h-24 py-2" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={t("exams.pastePh")} />
            <div className="mt-2 flex items-center gap-3">
              <button type="button" className="pill-line" onClick={() => void read()} disabled={!paste.trim()}>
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
                  {g.title ? `, ${g.title}` : ""}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {groupUnits.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-ivory-200">{t("exams.covers")}</legend>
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
                    className={`min-h-10 rounded-key border px-3.5 text-sm md:min-h-9 ${on ? "border-ivory-100 bg-ivory-100 font-semibold text-ink-950" : "border-ink-600 text-ivory-300 hover:text-ivory-50"}`}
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
            <input type="checkbox" checked={boss} onChange={(e) => setBoss(e.target.checked)} className="mt-0.5 size-5" />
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
