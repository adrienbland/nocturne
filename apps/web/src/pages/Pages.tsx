import type { BossFight, RpgStat } from "@nocturne/shared";
import { useState } from "react";
import { Link } from "wouter";
import { BossCard } from "../components/Bosses";
import { Icon } from "../components/Icon";
import { Sheet } from "../components/Overlay";
import { Radar } from "../components/Radar";
import { Empty, Field, LoadError, PageHeader, PlusIcon, Skeleton, StatPicker } from "../components/ui";
import { useT } from "../i18n";
import { SPACES } from "../components/nav";
import { Dot } from "../components/Dot";
import { useBadges } from "../lib/badges";
import { actions, useAction, useBosses, useRpg } from "../lib/queries";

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
