import type { BossFight, RpgEvent, RpgStat } from "@nocturne/shared";
import { lazy, Suspense, useState, type CSSProperties } from "react";
import { Link } from "wouter";
import { BossCard } from "../components/Bosses";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Overlay";
import { Radar } from "../components/Radar";
import { StatGlyph } from "../components/StatGlyph";
import { Empty, Field, LoadError, Meter, PageHeader, PhaseDisc, PlusIcon, SectionTitle, Skeleton, StatPicker, STATS } from "../components/ui";
import { Bestiary } from "../components/realm/creatures/Bestiary";
import { useT } from "../i18n";
import { fmtShortDate, todayLocal } from "../lib/date";
import { SPACES } from "../components/nav";
import { Dot } from "../components/Dot";
import { useBadges } from "../lib/badges";
import { actions, useAction, useBosses, useEvents, useRpg } from "../lib/queries";

export function ListSkeleton() {
  return (
    <div className="space-y-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-12" />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Bosses */
function NewBoss({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [steps, setSteps] = useState("");
  const [stat, setStat] = useState<RpgStat>("arcana");
  const [due, setDue] = useState("");
  const create = useAction(actions.createBoss);
  const lines = steps
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    <Sheet title={t("bosses.add")} onClose={onClose} wide>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(
            { title: title.trim(), stat, ...(due ? { dueAt: new Date(due).toISOString() } : {}), subtasks: lines.map((l) => ({ title: l })) },
            { onSuccess: onClose },
          );
        }}
      >
        <Field label={t("bosses.name")}>
          <input
            className="field"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t("bosses.namePlaceholder")}
            required
            maxLength={200}
            autoFocus
          />
        </Field>
        <StatPicker value={stat} onChange={setStat} />
        <Field label={t("deadlines.due")} hint={t("common.optional")}>
          <input type="datetime-local" className="field num" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label={t("bosses.steps")}>
          <textarea
            className="field h-32 resize-y py-2 leading-relaxed"
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
            placeholder={t("bosses.stepsPlaceholder")}
          />
        </Field>
        <button className="pill-red w-full" disabled={!title.trim() || create.isPending}>
          {t("bosses.add")}
        </button>
      </form>
    </Sheet>
  );
}

export function BossesPage() {
  const t = useT();
  const q = useBosses();
  const [adding, setAdding] = useState(false);
  // The one to fight now comes first: alive, and the closest date still ahead.
  const rank = (b: BossFight) => (b.defeated ? 2e15 : b.dueAt ? (Date.parse(b.dueAt) < Date.now() ? 1e15 : 0) + Date.parse(b.dueAt) : 9e14);
  const [first, ...others] = [...(q.data ?? [])].sort((a, b) => rank(a) - rank(b));
  return (
    <>
      <PageHeader
        title={t("bosses.title")}
        lead={t("bosses.lead")}
        action={
          <button className="pill-red" onClick={() => setAdding(true)}>
            <PlusIcon />
            {t("bosses.add")}
          </button>
        }
      />
      {q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : q.isLoading ? (
        <ListSkeleton />
      ) : !q.data?.length ? (
        <Empty
          action={
            <button className="pill-line" onClick={() => setAdding(true)}>
              {t("bosses.add")}
            </button>
          }
        >
          {t("bosses.empty")}
        </Empty>
      ) : (
        <div className="space-y-5">
          <BossCard key={first!.id} boss={first!} lead />
          {/* columns of their own height: a short boss does not wait for its neighbour */}
          <div className="gap-5 lg:columns-2 [&>*]:mb-5 [&>*]:break-inside-avoid">
            {others.map((b) => (
              <BossCard key={b.id} boss={b} />
            ))}
          </div>
        </div>
      )}
      {adding && <NewBoss onClose={() => setAdding(false)} />}
    </>
  );
}

/* ------------------------------------------------------------------ Grimoire */
interface EventGroup {
  key: string;
  stat: RpgStat;
  label: string;
  count: number;
  total: number;
}

/** Group by local day, then merge repeats of the same action (same source + label) within the day. */
function groupEvents(events: RpgEvent[], t: ReturnType<typeof useT>): Array<[string, EventGroup[]]> {
  const days = new Map<string, Map<string, EventGroup>>();
  for (const e of events) {
    const day = days.get(e.localDate) ?? new Map<string, EventGroup>();
    days.set(e.localDate, day);
    const key = `${e.source}|${e.label}|${e.stat}|${e.source === "focus" ? e.deltaXp : ""}`;
    const g = day.get(key) ?? { key, stat: e.stat, label: eventLabel(e, t), count: 0, total: 0 };
    g.count += 1;
    g.total += e.deltaXp;
    day.set(key, g);
  }
  return [...days.entries()].map(([d, m]) => [d, [...m.values()]]);
}

export function dayHeading(day: string, t: ReturnType<typeof useT>): string {
  const today = todayLocal();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (day === today) return t("home.today");
  if (day === todayLocal(y)) return t("home.yesterday");
  return fmtShortDate(`${day}T12:00:00`);
}

function eventLabel(e: RpgEvent, t: ReturnType<typeof useT>): string {
  switch (e.source) {
    case "contract":
    case "habit":
    case "deadline":
    case "boss_hit":
    case "boss_defeated":
    case "card":
      return t(`event.${e.source}`, { label: e.label });
    case "focus":
      return e.label ? t("event.focusOn", { n: e.deltaXp, label: e.label }) : t("event.focus", { n: e.deltaXp });
    default:
      return e.label;
  }
}

const RANKS = [
  { rank: "Neophyte", at: 1 },
  { rank: "Watcher", at: 5 },
  { rank: "Archivist", at: 12 },
  { rank: "Nightblade", at: 25 },
  { rank: "Sovereign", at: 50 },
] as const;

/** The five ranks as the moon grows: new for the first, full for the last. */
function Ranks({ level, rank }: { level: number; rank: string }) {
  const t = useT();
  return (
    <ol className="relative grid gap-y-1 sm:grid-cols-5 sm:gap-y-0">
      <span className="absolute left-[10%] right-[10%] top-7 hidden h-px bg-ink-600 sm:block" aria-hidden="true" />
      {RANKS.map((r, i) => {
        const reached = level >= r.at;
        const current = rank === r.rank;
        return (
          <li key={r.rank} aria-current={current ? "step" : undefined} className="relative flex items-center gap-4 py-1.5 sm:flex-col sm:gap-3 sm:py-0 sm:text-center">
            <span className={`grid size-14 shrink-0 place-items-center rounded-full bg-ink-950 ${current ? "shadow-[0_0_0_2px_#D7263D]" : ""}`}>
              <PhaseDisc phase={0.09 + i * 0.1025} className={`size-11 ${reached ? "text-ivory-100" : "text-ink-600"}`} />
            </span>
            <span>
              <span className={`title block text-[17px] ${current ? "text-ivory-50" : reached ? "text-ivory-200" : "text-ivory-500"}`}>{t(`rank.${r.rank}`)}</span>
              <span className="mt-0.5 block text-[13px] text-ivory-400">{t("grimoire.rankAt", { n: r.at })}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const WornRelics = lazy(() => import("../components/realm/secrets/WornRelics").then((m) => ({ default: m.WornRelics })));

export function GrimoirePage() {
  const t = useT();
  const rpg = useRpg();
  const events = useEvents();
  const p = rpg.data;
  const progress = p ? p.essence / p.nextLevelEssence : 0;
  return (
    <>
      <PageHeader title={t("grimoire.title")} lead={t("grimoire.lead")} />
      {rpg.isError ? (
        <LoadError onRetry={() => void rpg.refetch()} />
      ) : !p ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="space-y-16 md:space-y-20">
          <section className="grid items-center gap-x-12 gap-y-8 lg:grid-cols-12">
            <div className="min-w-0 [container-type:inline-size] lg:col-span-6">
              <p className="voice text-xl text-ivory-300">{t("home.level", { n: p.level })}</p>
              {/* the rank's name fills up on the way to the next level */}
              <p className="wounded display mt-2 !leading-none" style={{ "--hp": `${Math.round(progress * 100)}%`, fontSize: `min(5.4rem, ${(132 / t(`rank.${p.rank}`).length).toFixed(1)}cqi)` } as CSSProperties}>
                {t(`rank.${p.rank}`)}
              </p>
              <Meter className="mt-6 h-2.5 max-w-md" value={progress} label={t("home.toNext", { n: p.nextLevelEssence - p.essence, level: p.level + 1 })} />
              <p className="mt-3 text-[15px] text-ivory-300">{t("home.toNext", { n: p.nextLevelEssence - p.essence, level: p.level + 1 })}</p>
              <Suspense fallback={null}>
                <WornRelics className="mt-6" />
              </Suspense>
              <dl className="mt-8 grid max-w-md grid-cols-2 gap-x-8 gap-y-5">
                {STATS.map((s) => (
                  <div key={s} className="flex gap-3">
                    <StatGlyph stat={s} className="mt-0.5 size-4 shrink-0 text-ivory-300" />
                    <div className="min-w-0">
                      <dt className="text-[15px] font-semibold text-ivory-100">{t(`stat.${s}`)}</dt>
                      <dd className="mt-0.5 text-[13px] leading-snug text-ivory-400">{t(`stat.${s}.hint`)}</dd>
                    </div>
                  </div>
                ))}
              </dl>
            </div>
            <Radar stats={p.stats} className="mx-auto w-full max-w-[34rem] lg:col-span-6" />
          </section>
          <section>
            <h2 className="title text-[clamp(1.5rem,2.6vw,2.1rem)] text-ivory-50">{t("beast.title")}</h2>
            <p className="voice mb-7 mt-2 max-w-[52ch] text-[17px] text-ivory-300">{t("beast.lead")}</p>
            <Bestiary stats={p.stats} />
          </section>
          <section>
            <SectionTitle>{t("grimoire.ranks")}</SectionTitle>
            <div className="mt-6">
              <Ranks level={p.level} rank={p.rank} />
            </div>
          </section>
          <section>
            <SectionTitle>{t("grimoire.events")}</SectionTitle>
            {!events.data?.length ? (
              <Empty>{t("grimoire.eventsEmpty")}</Empty>
            ) : (
              <div>
                {groupEvents(events.data, t).map(([day, rows]) => (
                  <section key={day} className="grid gap-x-10 border-t border-ink-700/80 py-5 first:border-t-0 first:pt-0 md:grid-cols-[9rem_minmax(0,1fr)]">
                    <h3 className="title pb-2 pt-2.5 text-[16px] text-ivory-200">{dayHeading(day, t)}</h3>
                    <ol>
                      {rows.map((g) => (
                        <li key={g.key} className="flex items-center gap-3 py-2">
                          <StatGlyph stat={g.stat} className="size-4 shrink-0 text-ivory-500" />
                          <span className="min-w-0 flex-1 text-[15px] leading-snug text-ivory-200 [overflow-wrap:anywhere]">
                            {g.label}
                            {g.count > 1 && <span className="num ml-2 text-[13px] text-ivory-400">×{g.count}</span>}
                          </span>
                          <span className={`figure shrink-0 text-xl ${g.total > 0 ? "text-crimson-400" : "text-ivory-500"}`}>
                            {g.total > 0 ? "+" : ""}
                            {g.total}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </section>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ More (mobile) */
export function MorePage() {
  const t = useT();
  const rpg = useRpg();
  const { nav } = useBadges(t as never);
  const p = rpg.data;
  return (
    <>
      <PageHeader title={t("nav.more")} />
      <div className="space-y-10">
        {SPACES.filter((g) => !["today", "school", "money", "server"].includes(g.id)).map((g) => (
          <section key={g.id}>
            <h2 className="title mb-2 flex items-center gap-3 text-[1.6rem]">
              <Icon name={g.icon} className="size-6 text-crimson-400" />
              {t(g.label)}
            </h2>
            <ul>
              {g.items.map((n) => (
                <li key={n.path} className="row">
                  <Link href={n.path} className="flex min-h-[3.75rem] items-center gap-4 py-2 transition-colors active:bg-ivory-100/[.05]">
                    <span className="grid w-9 shrink-0 place-items-center text-ivory-300">
                      {n.path === "/grimoire" && p ? <Radar stats={p.stats} labels={false} className="size-9" /> : <Icon name={n.icon} className="size-[22px]" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px] text-ivory-50">{t(n.label)}</span>
                      {n.path === "/grimoire" && p && (
                        <span className="block text-[13px] text-ivory-400">
                          {t("home.level", { n: p.level })}, {t(`rank.${p.rank}`)}
                        </span>
                      )}
                    </span>
                    <Dot badge={nav[n.path]} />
                    <Icon name="next" className="size-4 text-ivory-600" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <Link href="/settings" className="panel flex min-h-16 items-center gap-4 px-4 text-[17px] text-ivory-50">
          <Icon name="settings" className="size-[22px] text-ivory-300" />
          <span className="flex-1">{t("nav.settings")}</span>
          <Icon name="next" className="size-4 text-ivory-600" />
        </Link>
      </div>
    </>
  );
}
