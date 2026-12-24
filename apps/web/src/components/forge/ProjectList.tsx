import type { ForgeCi, ForgeProject, ForgeProjects, ForgeStatus } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo } from "../../lib/date";
import { Logo } from "../Logo";
import { Empty, LoadError, PageHeader, Segmented, Skeleton, Tabs } from "../ui";
import { Facts, fk, Strand, useTab, warmth } from "./common";
import { ForgejoPanel } from "./Forgejo";
import { NewProject } from "./NewProject";
import { AllPreviews } from "./Previews";

type Filter = "all" | ForgeStatus | "hidden";
const TABS = ["projects", "previews", "forgejo"] as const;

export function ProjectList() {
  const t = useT();
  const q = useQuery({ queryKey: fk.projects, queryFn: () => api<ForgeProjects>("/api/forge/projects"), refetchInterval: 30_000 });
  const ci = useQuery({ queryKey: fk.ci, queryFn: () => api<Record<string, ForgeCi | null>>("/api/forge/ci"), refetchInterval: 5 * 60_000, staleTime: 60_000 });
  const [filter, setFilter] = useState<Filter>("all");
  const [tab, setTab] = useTab(TABS, "projects");
  const [adding, setAdding] = useState(false);
  const all = q.data?.projects ?? [];
  const of = (f: Filter) => all.filter((p) => (f === "hidden" ? p.hidden : !p.hidden && (f === "all" || p.status === f)));
  const filters = (["all", "active", "paused", "done", "hidden"] as const).filter((f) => f === "all" || f === filter || of(f).length > 0);
  const shown = of(filter);
  return (
    <>
      <PageHeader
        title={t("nav.projects")}
        lead={t("forge.lead")}
        action={
          <button className="pill-red" disabled={!q.data?.agent} onClick={() => setAdding(true)}>
            {t("forge.new")}
          </button>
        }
      />
      <Tabs label={t("nav.projects")} value={tab} onChange={setTab} options={TABS.map((x) => [x, t(`forge.tab.${x}`)] as const)} />
      {adding && <NewProject onClose={() => setAdding(false)} />}
      {tab === "previews" ? (
        <AllPreviews titles={new Map(all.map((p) => [p.name, p.title]))} />
      ) : tab === "forgejo" ? (
        <ForgejoPanel projects={all} />
      ) : q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <div className="space-y-4">
          <Skeleton className="h-52" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : (
        <>
          {!q.data.agent && (
            <p role="status" className="mb-6 text-sm text-ember-400">
              {t("forge.agentOff")}
            </p>
          )}
          {filters.length > 2 && (
            <div className="scrollbar-none -mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
              <Segmented
                className="[&>button]:flex-auto"
                label={t("forge.filter")}
                value={filter}
                onChange={setFilter}
                options={filters.map((f) => [f, t(f === "all" || f === "hidden" ? `forge.filter.${f}` : `forge.status.${f}`)] as const)}
              />
            </div>
          )}
          {shown.length ? (
            <ul>
              {shown.map((p, i) => (
                <Line key={p.name} project={p} ci={ci.data?.[p.name]} first={i === 0 && Boolean(p.repo)} />
              ))}
            </ul>
          ) : (
            <Empty>{t(all.length ? "forge.noneFilter" : "forge.none")}</Empty>
          )}
        </>
      )}
    </>
  );
}

/** One project. The first, the one on the bench, has more room: its next tasks and a taller strand. */
function Line({ project: p, ci, first }: { project: ForgeProject; ci?: ForgeCi | null; first: boolean }) {
  const t = useT();
  const last = p.repo?.last;
  return (
    <li className={`row group grid gap-x-10 gap-y-4 ${first ? "pb-10 pt-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" : "py-7 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"}`}>
      <div className="min-w-0">
        <h2 className={`break-words ${first ? "text-[clamp(2.5rem,7.2vw,5.6rem)]" : "text-[clamp(1.9rem,3.6vw,2.9rem)]"}`} style={warmth(last?.date)}>
          <Logo kind="project" name={p.name} size={first ? 60 : 36} className={first ? "mb-3 mr-4 max-sm:!size-11" : "mr-3.5"} />
          <Link
            href={`/projects/${p.name}`}
            className={`transition-colors after:absolute after:inset-0 after:content-[''] group-hover:text-white ${p.status === "active" ? "text-ivory-50" : "text-ivory-400"}`}
          >
            {p.title}
          </Link>
        </h2>
        {p.goal && <p className={`voice mt-3 max-w-[52ch] text-ivory-300 ${first ? "text-[clamp(1.05rem,1.7vw,1.3rem)]" : "text-base"}`}>{p.goal}</p>}
        <p className="mt-3 flex max-w-[72ch] items-baseline gap-3 text-sm text-ivory-400">
          {last ? (
            <>
              <span className={`min-w-0 text-ivory-200 ${first ? "line-clamp-2" : "line-clamp-1"}`}>{last.subject}</span>
              <time className="shrink-0" dateTime={last.date}>
                {fmtAgo(last.date)}
              </time>
            </>
          ) : (
            t(p.repo ? "forge.noCommit" : "forge.gone")
          )}
        </p>
      </div>
      <div className="flex min-w-0 flex-col justify-end gap-4">
        {p.repo && <Strand activity={p.repo.activity} className={first ? "h-24 w-full" : "h-10 w-full"} />}
        {first && p.nextTasks.length > 0 && (
          <ul className="space-y-1.5 text-sm text-ivory-200">
            {p.nextTasks.map((task) => (
              <li key={task.id} className="flex items-baseline gap-2.5">
                <span className={`size-2 shrink-0 translate-y-[-1px] rounded-full ring-1 ${task.priority === 1 ? "ring-crimson-500" : "ring-ivory-500"}`} aria-hidden="true" />
                <span className="min-w-0 truncate">{task.title}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Facts project={p} ci={ci} />
          {p.status !== "active" && <span className="chip">{t(`forge.status.${p.status}`)}</span>}
        </div>
      </div>
    </li>
  );
}
