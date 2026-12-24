import type { ForgeCi, ForgeProject, ForgeProjects, ForgeStatus } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo } from "../../lib/date";
import { toast } from "../../lib/menu";
import { calmMotion } from "../../lib/transition";
import { useMinWidth } from "../../lib/ui";
import { MenuButton } from "../ContextMenu";
import { Empty, FlipList, LoadError, PageHeader, PlusIcon, Segmented, Skeleton, Tabs } from "../ui";
import { Facts, fk, useForge, useTab, warmth } from "./common";
import { ForgejoPanel } from "./Forgejo";
import { NewProject } from "./NewProject";
import { AllPreviews } from "./Previews";
import { hubLink } from "./github/shared";
import { Blade, strokes } from "./smith/blade";
import { Fire, heatOf } from "./smith/fire";
import "./smith/smith.css";

type Filter = "all" | ForgeStatus | "hidden";
const TABS = ["projects", "previews", "forgejo"] as const;
const SORTS = ["recent", "waits", "name"] as const;
const PIN = "nocturne.forge.bench";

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
  const [words, setWords] = useState("");
  const [sort, setSort] = useState<(typeof SORTS)[number]>("recent");
  // One can keep a project on the anvil; else it is the last one that moved.
  const [pin, setPin] = useState(() => localStorage.getItem(PIN));
  const put = (name: string | null) => {
    if (name) localStorage.setItem(PIN, name);
    else localStorage.removeItem(PIN);
    setPin(name);
    window.scrollTo({ top: 0, behavior: calmMotion() ? "auto" : "smooth" });
  };
  const alive = all.filter((p) => p.repo && !p.hidden);
  const bench = alive.find((p) => p.name === pin) ?? alive.find((p) => p.status === "active") ?? alive[0];
  const waits = (p: ForgeProject) => (p.repo?.dirty ?? 0) + (p.repo?.ahead ?? 0) * 3 + (p.repo?.behind ?? 0) + (ci.data?.[p.name]?.conclusion === "failure" ? 100 : 0);
  const shown = of(filter)
    .filter((p) => p !== bench && words.toLowerCase().split(/\s+/).every((w) => `${p.title} ${p.name} ${p.goal}`.toLowerCase().includes(w)))
    .sort((a, b) => (sort === "name" ? a.title.localeCompare(b.title) : sort === "waits" ? waits(b) - waits(a) : 0));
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
          <Bench key={bench?.name} project={bench} ci={bench && ci.data?.[bench.name]} pinned={Boolean(pin && bench?.name === pin)} onFree={() => put(null)} />
          <div className={`mb-4 mt-12 flex flex-wrap items-center gap-x-4 gap-y-3 ${all.length ? "" : "hidden"}`}>
            <h2 className="title mr-auto text-[19px] text-ivory-50">{t("smith.rack")}</h2>
            {all.length > 7 && <input className="field w-auto max-sm:w-full" type="search" aria-label={t("smith.find")} placeholder={t("smith.find")} value={words} onChange={(e) => setWords(e.target.value)} />}
            <Segmented label={t("smith.sort")} value={sort} onChange={setSort} options={SORTS.map((x) => [x, t(`smith.sort.${x}`)] as const)} />
            {filters.length > 2 && (
              <div className="scrollbar-none -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
                <Segmented
                  className="[&>button]:flex-auto"
                  label={t("forge.filter")}
                  value={filter}
                  onChange={setFilter}
                  options={filters.map((f) => [f, t(f === "all" || f === "hidden" ? `forge.filter.${f}` : `forge.status.${f}`)] as const)}
                />
              </div>
            )}
          </div>
          {shown.length ? (
            <FlipList className="grid gap-x-5 gap-y-5 xl:grid-cols-2">
              {shown.map((p) => (
                <Hung key={p.name} project={p} ci={ci.data?.[p.name]} onBench={() => put(p.name)} />
              ))}
            </FlipList>
          ) : (
            all.length ? (
              <Empty compact>{t("forge.noneFilter")}</Empty>
            ) : (
              <section className="smith-bench night px-6 pb-[4.4rem] pt-8 sm:px-10 sm:pt-12">
                <h2 className="title text-[clamp(1.8rem,4vw,3rem)] text-ivory-50">{t("smith.cold")}</h2>
                <p className="voice mt-3 max-w-[44ch] text-lg text-ivory-300">{t("smith.coldLead")}</p>
                <div className="mt-6 flex flex-wrap gap-2 max-md:mb-24">
                  <button className="pill-red" disabled={!q.data.agent} onClick={() => setAdding(true)}>
                    {t("forge.new")}
                  </button>
                  <Link className="pill-line" href="/github">
                    {t("smith.cold.clone")}
                  </Link>
                </div>
                <span className="smith-hearth" aria-hidden="true" />
                <Fire heat={0} className="smith-fire h-40 max-md:h-24" />
              </section>
            )
          )}
        </>
      )}
    </>
  );
}

/** A task typed where one thought of it. */
function QuickTask({ project: p, small = false }: { project: ForgeProject; small?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const add = useForge(
    (text: string) => api(`/api/forge/projects/${p.name}/tasks`, { body: { title: text } }),
    () => toast(t("smith.task.added", { name: p.title })),
  );
  if (!open)
    return (
      <button className={`${small ? "pill-ghost size-10 px-0" : "pill-line"} relative z-[2]`} aria-label={t("smith.task.for", { name: p.title })} title={t("smith.task")} onClick={() => setOpen(true)}>
        <PlusIcon className="size-3.5" /> {!small && t("smith.task")}
      </button>
    );
  return (
    <form className="relative z-[2] flex min-w-0 flex-1 gap-2" onSubmit={(e) => (e.preventDefault(), title.trim() && (add.mutate(title.trim()), setTitle(""), setOpen(false)))}>
      <input autoFocus className="field min-w-0" maxLength={200} aria-label={t("smith.task.for", { name: p.title })} placeholder={t("smith.task.for", { name: p.title })} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)} onBlur={() => !title.trim() && setOpen(false)} />
      <button className="pill-ivory h-10" disabled={!title.trim()}>
        {t("common.add")}
      </button>
    </form>
  );
}

const weekOf = (p: ForgeProject) => strokes(p.repo?.activity ?? {}, 7).reduce((n, d) => n + d.n, 0);

/** The piece one is working on, over the fire of its own week. */
function Bench({ project: p, ci, pinned, onFree }: { project?: ForgeProject; ci?: ForgeCi | null; pinned: boolean; onFree: () => void }) {
  const t = useT();
  const wide = useMinWidth(768);
  if (!p?.repo) return null;
  const last = p.repo.last;
  const heat = heatOf(weekOf(p));
  return (
    <section className="smith-bench smith-host night arrive px-5 pb-[4.2rem] pt-6 sm:px-8 sm:pt-7" aria-labelledby="smith-bench">
      <div className="flex flex-wrap items-start gap-x-10 gap-y-4">
        <div className="min-w-0 flex-1 basis-96">
          <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-ivory-400">
            {t("smith.bench")}
            {pinned && (
              <button className="link relative z-[2] min-h-8" onClick={onFree}>
                {t("smith.bench.auto")}
              </button>
            )}
          </p>
          <h2 id="smith-bench" className="mt-1 break-words text-[clamp(2.6rem,7vw,5.4rem)]" style={warmth(last?.date)}>
            <Link href={`/projects/${p.name}`} className="text-ivory-50 after:absolute after:inset-0 after:z-[1] after:content-['']" data-carry>
              {p.title}
            </Link>
          </h2>
          {p.goal && <p className="voice mt-3 max-w-[52ch] text-[clamp(1.05rem,1.7vw,1.25rem)] text-ivory-300">{p.goal}</p>}
          {last && (
            <p className="mt-3 max-w-[66ch] text-[15px] leading-snug text-ivory-200">
              <span className="line-clamp-2 [text-wrap:pretty]">
                {last.subject} <time className="whitespace-nowrap text-[13px] text-ivory-400" dateTime={last.date}>{fmtAgo(last.date)}</time>
              </span>
            </p>
          )}
        </div>
        {p.nextTasks.length > 0 && (
          <div className="min-w-0 basis-72 max-md:hidden">
            <h3 className="text-[13px] text-ivory-400">{t("smith.next")}</h3>
            <ul className="mt-2 space-y-1.5 text-[15px] text-ivory-100">
              {p.nextTasks.map((task) => (
                <li key={task.id} className="flex items-baseline gap-2.5">
                  <span className={`h-3 w-1 shrink-0 translate-y-0.5 rounded-[1px] ${task.priority === 1 ? "bg-crimson-500" : "bg-ivory-400"}`} aria-hidden="true" />
                  <span className="min-w-0 truncate">{task.title}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <Blade name={p.name} activity={p.repo.activity} last={last?.date} height={wide ? 118 : 74} className="mt-7 max-sm:-mx-1" />
      <span className="smith-hearth" aria-hidden="true" />
      <Fire heat={heat} className="smith-fire h-56 max-md:h-32" />
      <div className="relative mt-6 md:max-w-[42%] max-md:mb-20">
        <Facts project={p} ci={ci} className="text-[14px] text-ivory-200" />
        <span className="mt-4 flex flex-wrap gap-1.5">
          <QuickTask project={p} />
          <Link className="pill-line relative z-[2]" href={`/git?repo=${p.name}`}>
            {t("forge.openGit")}
          </Link>
          <Link className="pill-line relative z-[2]" href={`/code?repo=${p.name}`}>
            {t("forge.openFiles")}
          </Link>
        </span>
      </div>
    </section>
  );
}

/** One project, hung on its two pegs. */
function Hung({ project: p, ci, onBench }: { project: ForgeProject; ci?: ForgeCi | null; onBench: () => void }) {
  const t = useT();
  const [, go] = useLocation();
  const last = p.repo?.last;
  return (
    <li className="smith-rack smith-host night lit arrive flex min-w-0 flex-col px-5 pb-4 pt-4">
      <div className="flex items-start gap-3">
        <h3 className="min-w-0 flex-1 break-words text-[clamp(1.7rem,2.7vw,2.35rem)]" style={warmth(last?.date)}>
          <Link href={`/projects/${p.name}`} className={`after:absolute after:inset-0 after:content-[''] ${p.status === "active" ? "text-ivory-50" : "text-ivory-400"}`} data-carry>
            {p.title}
          </Link>
        </h3>
        {p.status !== "active" && <span className="chip mt-1">{t(`forge.status.${p.status}`)}</span>}
        <span className="relative z-[2] -mr-2 -mt-1">
          <MenuButton
            label={t("forge.taskMenu", { name: p.title })}
            build={() => [
              { label: t("smith.bench.put"), icon: "bolt", disabled: !p.repo, run: onBench },
              "sep",
              { label: t("forge.openGit"), icon: "branch", disabled: !p.repo, run: () => go(`/git?repo=${p.name}`) },
              { label: t("forge.openFiles"), icon: "file", disabled: !p.repo, run: () => go(`/code?repo=${p.name}`) },
              Boolean(p.repo?.slug) && { label: "GitHub", icon: "external", run: () => go(hubLink(p.repo!.slug!)) },
            ]}
          />
        </span>
      </div>
      {p.goal && <p className="voice mt-1 line-clamp-1 text-[15px] text-ivory-300">{p.goal}</p>}
      <div className="relative mt-3">
        <span className="smith-peg left-[21%]" aria-hidden="true" />
        <span className="smith-peg right-[20%]" aria-hidden="true" />
        <Blade name={p.name} activity={p.repo?.activity ?? {}} last={last?.date} height={66} />
      </div>
      <p className="mt-3 flex items-baseline gap-3 text-sm text-ivory-300">
        {last ? (
          <>
            <span className="min-w-0 flex-1 truncate">{last.subject}</span>
            <time className="shrink-0 text-[13px] text-ivory-400" dateTime={last.date}>
              {fmtAgo(last.date)}
            </time>
          </>
        ) : (
          t(p.repo ? "forge.noCommit" : "forge.gone")
        )}
      </p>
      <div className="mt-2 flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {p.repo ? <Facts project={p} ci={ci} /> : <span />}
        <QuickTask project={p} small />
      </div>
    </li>
  );
}
