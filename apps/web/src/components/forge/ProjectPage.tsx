import type { ForgeCi, ForgeProjectDetail } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { useAdmin } from "../server/admin";
import { Empty, LoadError, Skeleton, Tabs } from "../ui";
import { Board } from "./Board";
import { Facts, fk, Strand, useTab, warmth } from "./common";
import { EditProject } from "./EditProject";
import { Notes } from "./Notes";
import { Overview } from "./Overview";
import { Repository } from "./Repository";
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
  const back = (
    <Link href="/projects" className="link mb-6 inline-flex min-h-10 items-center gap-2">
      <Icon name="back" className="size-4" /> {t("nav.projects")}
    </Link>
  );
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
  return (
    <>
      {back}
      <header className="mb-8">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <div className={`flex min-w-0 items-center ${first ? "gap-4 sm:gap-6" : "gap-4"}`}>
          <Logo kind="project" name={p.name} size={first ? 72 : 48} pick className="max-sm:scale-75 max-sm:-mx-2" />
          <h1 className={`min-w-0 break-words text-ivory-50 ${first ? "text-[clamp(2.7rem,9vw,7rem)]" : "text-[clamp(2.1rem,5vw,3.4rem)]"}`} style={warmth(p.repo?.last?.date)}>
            {p.title}
          </h1>
          </div>
          <div className="flex flex-wrap gap-1.5 pb-1">
            {p.links.map((l) => (
              <a key={l.url} className="pill-line" href={l.url} target="_blank" rel="noreferrer">
                {l.label} <Icon name="external" className="size-3.5" />
              </a>
            ))}
            <button className="pill-line" onClick={() => setEditing(true)}>
              {t("common.edit")}
            </button>
          </div>
        </div>
        {first &&
          (p.goal ? (
            <p className="voice mt-4 max-w-[46ch] text-[clamp(1.1rem,1.9vw,1.4rem)] text-ivory-300">{p.goal}</p>
          ) : (
            <button className="link mt-3 min-h-10" onClick={() => setEditing(true)}>
              {t("forge.noGoal")}
            </button>
          ))}
        {!d.agent && (
          <p role="status" className="mt-5 text-sm text-ember-400">
            {t("forge.agentOff")}
          </p>
        )}
        {first && p.repo && <Strand activity={p.repo.activity} className="mt-7 h-16 w-full" />}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Facts project={p} ci={ci.data?.[p.name]} tasks={false} />
          {p.status !== "active" && <span className="chip">{t(`forge.status.${p.status}`)}</span>}
        </div>
      </header>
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
