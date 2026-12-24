import type { ForgeCi, ForgeProjectDetail } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { useMinWidth } from "../../lib/ui";
import { Icon } from "../Icon";
import { useAdmin } from "../server/admin";
import { Empty, LoadError, Skeleton, Tabs } from "../ui";
import { Board } from "./Board";
import { Facts, fk, useTab } from "./common";
import { EditProject } from "./EditProject";
import { Notes } from "./Notes";
import { Overview } from "./Overview";
import { Repository } from "./Repository";
import { Blade, strokes } from "./smith/blade";
import { Fire, heatOf } from "./smith/fire";
import { Head } from "./smith/Head";
import "./smith/smith.css";
import { Workshop } from "./Workshop";

const TABS = ["overview", "tasks", "repo", "workshop", "notes"] as const;

export function ProjectPage({ name }: { name: string }) {
  const t = useT();
  const q = useQuery({ queryKey: fk.project(name), queryFn: () => api<ForgeProjectDetail>(`/api/forge/projects/${encodeURIComponent(name)}`), refetchInterval: 30_000 });
  const admin = useAdmin();
  // The variables of the previews come with the admin mode only.
  const { refetch } = q;
  const locked = q.data?.preview?.locked;
  useEffect(() => {
    if (admin.open && locked) void refetch();
  }, [admin.open, locked, refetch]);
  const ci = useQuery({ queryKey: fk.ci, queryFn: () => api<Record<string, ForgeCi | null>>("/api/forge/ci"), staleTime: 60_000 });
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useTab(TABS, "overview");
  const [, go] = useLocation();
  const wide = useMinWidth(768);
  const back = <Head name={name} title={q.data?.project.title} back={t("nav.projects")} onBack={() => go("/projects")} />;
  if (q.isError)
    return (
      <>
        {back}
        {q.error instanceof ApiError && q.error.status === 404 ? <Empty>{q.error.message}</Empty> : <LoadError onRetry={() => void q.refetch()} />}
      </>
    );
  if (!q.data)
    return (
      <>
        {back}
        <Skeleton className="h-40" />
        <Skeleton className="mt-8 h-72" />
      </>
    );
  const d = q.data;
  const p = d.project;
  const first = tab === "overview";
  const open = d.tasks.filter((x) => !x.done).length;
  // Without its folder, only what Nocturne keeps itself has something to show.
  const tabs = TABS.filter((x) => p.repo || (x !== "repo" && x !== "workshop"));
  const week = strokes(p.repo?.activity ?? {}, 7).reduce((n, x) => n + x.n, 0);
  const facts = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Facts project={p} ci={ci.data?.[p.name]} tasks={false} className="text-[14px] text-ivory-200" />
      {p.status !== "active" && <span className="chip">{t(`forge.status.${p.status}`)}</span>}
    </div>
  );
  const links = (
    <div className="flex flex-wrap gap-1.5">
      {p.links.map((l) => (
        <a key={l.url} className="pill-line" href={l.url} target="_blank" rel="noreferrer">
          {l.label} <Icon name="external" className="size-3.5" />
        </a>
      ))}
      <button className="pill-line" onClick={() => setEditing(true)}>
        {t("common.edit")}
      </button>
    </div>
  );
  return (
    <>
      {back}
      {!d.agent && (
        <p role="status" className="mb-5 text-sm text-ember-400">
          {t("forge.agentOff")}
        </p>
      )}
      {first ? (
        <section className={`smith-host night arrive mb-8 px-5 sm:px-8 ${p.repo ? "smith-bench pb-[4.2rem] pt-6" : "panel py-6"}`} aria-label={p.title}>
          <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-3">
            {p.goal ? (
              <p className="voice max-w-[46ch] text-[clamp(1.15rem,1.9vw,1.5rem)] leading-snug text-ivory-100">{p.goal}</p>
            ) : (
              <button className="link min-h-10" onClick={() => setEditing(true)}>
                {t("forge.noGoal")}
              </button>
            )}
            {links}
          </div>
          {p.repo && (
            <>
              <Blade name={p.name} activity={p.repo.activity} last={p.repo.last?.date} height={wide ? 124 : 74} className="mt-6 max-sm:-mx-1" />
              <span className="smith-hearth" aria-hidden="true" />
              <Fire heat={heatOf(week)} className="smith-fire h-56 max-md:h-32" />
            </>
          )}
          <div className={`relative mt-6 ${p.repo ? "max-md:mb-16 md:max-w-[44%]" : ""}`}>{facts}</div>
        </section>
      ) : (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
          {facts}
          {links}
        </div>
      )}
      <Tabs
        label={p.title}
        value={tab}
        onChange={setTab}
        options={tabs.map((x) => [x, x === "tasks" && open ? `${t("forge.part.tasks")} (${open})` : t(`forge.part.${x}`)] as const)}
      />
      {tab === "tasks" ? <Board detail={d} /> : tab === "repo" && p.repo ? <Repository detail={d} /> : tab === "workshop" && p.repo ? <Workshop detail={d} /> : tab === "notes" ? <Notes detail={d} /> : <Overview detail={d} ci={ci.data?.[p.name]} onTab={setTab} />}
      {editing && <EditProject project={p} onClose={() => setEditing(false)} />}
    </>
  );
}
