import type { ForgeBranch, ForgeCi, ForgeCommit, ForgeProjectDetail } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { fmtAgo, fmtDayMonth, fmtWeekday, relativeDays, todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Empty, LoadError, SectionTitle, Skeleton } from "../ui";
import { CiMark, Facts, fk, sayError, Strand, useCount, warmth } from "./common";
import { EditProject } from "./EditProject";
import { Tasks } from "./Tasks";
import { Workshop } from "./Workshop";

export function ProjectPage({ name }: { name: string }) {
  const t = useT();
  const q = useQuery({ queryKey: fk.project(name), queryFn: () => api<ForgeProjectDetail>(`/api/forge/projects/${encodeURIComponent(name)}`), refetchInterval: 30_000 });
  const ci = useQuery({ queryKey: fk.ci, queryFn: () => api<Record<string, ForgeCi | null>>("/api/forge/ci"), staleTime: 60_000 });
  const [editing, setEditing] = useState(false);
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
  return (
    <>
      {back}
      <header className="mb-12">
        <h1 className="break-words text-[clamp(2.7rem,9vw,7rem)] text-ivory-50" style={warmth(p.repo?.last?.date)}>
          {p.title}
        </h1>
        <div className="mt-5 flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
          {p.goal ? (
            <p className="voice max-w-[46ch] text-[clamp(1.1rem,1.9vw,1.4rem)] text-ivory-300">{p.goal}</p>
          ) : (
            <button className="link min-h-10" onClick={() => setEditing(true)}>
              {t("forge.noGoal")}
            </button>
          )}
          <div className="flex flex-wrap gap-1.5">
            {p.links.map((l) => (
              <a key={l.url} className="pill-line" href={l.url} target="_blank" rel="noreferrer">
                {l.label} <Icon name="external" className="size-3.5" />
              </a>
            ))}
            <Link className="pill-line" href="/git">
              {t("forge.openGit")}
            </Link>
            <Link className="pill-line" href="/code">
              {t("forge.openCode")}
            </Link>
            <button className="pill-line" onClick={() => setEditing(true)}>
              {t("common.edit")}
            </button>
          </div>
        </div>
        {!d.agent && (
          <p role="status" className="mt-5 text-sm text-ember-400">
            {t("forge.agentOff")}
          </p>
        )}
        {p.repo && <Strand activity={p.repo.activity} className="mt-8 h-20 w-full" />}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Facts project={p} ci={ci.data?.[p.name]} tasks={false} />
          {p.status !== "active" && <span className="chip">{t(`forge.status.${p.status}`)}</span>}
        </div>
      </header>

      <div className="grid gap-x-14 gap-y-14 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="min-w-0 max-lg:order-2">
          <Where detail={d} />
        </div>
        <div className="min-w-0 space-y-12 max-lg:contents">
          <div className="max-lg:order-1">
            <Tasks name={p.name} tasks={d.tasks} />
          </div>
          <div className="min-w-0 space-y-12 max-lg:order-3">
            {d.branches.length > 0 && <Branches list={d.branches} total={d.branchCount} main={p.repo?.main ?? null} />}
            {p.repo?.slug && <GitHub slug={p.repo.slug} />}
            {p.containers.length > 0 && <Containers detail={d} />}
            {d.journal.length > 0 && <InJournal detail={d} />}
          </div>
        </div>
      </div>
      {p.repo && (
        <div className="mt-16">
          <Workshop project={p} branches={d.branches} config={d.preview} dockerfiles={d.dockerfiles} />
        </div>
      )}
      {editing && <EditProject project={p} onClose={() => setEditing(false)} />}
    </>
  );
}

/* ── "Où j'en suis" ── */

const dayName = (key: string) => {
  const d = new Date(`${key}T12:00:00`);
  const ago = Math.round((Date.parse(`${todayLocal()}T12:00:00`) - d.getTime()) / 86_400_000);
  return { main: ago < 2 ? relativeDays(-ago) : fmtWeekday(d), sub: fmtDayMonth(d) };
};

function Where({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  const qc = useQueryClient();
  const [days, setDays] = useState(() => (matchMedia("(min-width: 1024px)").matches ? 5 : 2));
  const sum = useMutation({
    mutationFn: () => api<{ text: string; at: string } | { pending: true }>(`/api/forge/projects/${d.project.name}/summary`, { method: "POST" }),
    onSuccess: (summary) =>
      "pending" in summary
        ? void toast(t("forge.summaryPending"), { tone: "info" })
        : void qc.setQueryData<ForgeProjectDetail>(fk.project(d.project.name), (x) => x && { ...x, summary }),
    onError: sayError,
  });
  const groups = useMemo(() => {
    const by = new Map<string, ForgeCommit[]>();
    for (const c of d.commits) {
      const key = todayLocal(new Date(c.date));
      by.set(key, [...(by.get(key) ?? []), c]);
    }
    return [...by].sort((a, b) => b[0].localeCompare(a[0]));
  }, [d.commits]);
  return (
    <section aria-labelledby="forge-where">
      <SectionTitle
        action={
          d.canSummarize && (
            <button className="pill-line" disabled={sum.isPending} onClick={() => sum.mutate()}>
              {t(sum.isPending ? "forge.summarizing" : d.summary ? "forge.summarizeAgain" : "forge.summarize")}
            </button>
          )
        }
      >
        <span id="forge-where">{t("forge.where")}</span>
      </SectionTitle>
      {d.summary ? (
        <div className="mb-9">
          <p className="voice max-w-[52ch] text-[clamp(1.1rem,1.7vw,1.3rem)] text-ivory-100">{d.summary.text}</p>
          <p className="mt-3 text-[13px] text-ivory-500">{t("forge.summaryAt", { ago: fmtAgo(d.summary.at) })}</p>
        </div>
      ) : (
        d.canSummarize && <p className="mb-7 max-w-[56ch] text-sm text-ivory-400">{t("forge.summaryNone")}</p>
      )}
      {!groups.length && <Empty compact>{t("forge.noCommit")}</Empty>}
      <ol>
        {groups.slice(0, days).map(([key, list]) => {
          const day = dayName(key);
          return (
            <li key={key} className="row grid gap-x-6 gap-y-2 py-5 sm:grid-cols-[7.5rem_minmax(0,1fr)]">
              <h3 className="flex items-baseline gap-2 sm:block">
                <span className="title block text-[15px] text-ivory-50 first-letter:uppercase">{day.main}</span>
                <span className="block text-[13px] text-ivory-500">{day.sub}</span>
              </h3>
              <Commits list={list} />
            </li>
          );
        })}
      </ol>
      {groups.length > days && (
        <button className="pill-line mt-5" onClick={() => setDays(days + 10)}>
          {t("forge.earlier")}
        </button>
      )}
    </section>
  );
}

function Commits({ list }: { list: ForgeCommit[] }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 7);
  return (
    <div className="min-w-0">
      <ul className="space-y-2">
        {shown.map((c, i) => (
          <li key={c.hash} className="flex items-baseline gap-3 text-[15px] leading-snug">
            <span className="min-w-0 flex-1 break-words text-ivory-200">
              {c.subject}
              {/* The branch is named once, where it changes. */}
              {c.branch !== shown[i - 1]?.branch && <span className="ml-2 inline-block max-w-full truncate align-bottom text-[13px] text-ivory-500">{c.branch}</span>}
            </span>
            <time className="num shrink-0 text-[13px] text-ivory-500" dateTime={c.date}>
              {new Date(c.date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
            </time>
          </li>
        ))}
      </ul>
      {list.length > shown.length && (
        <button className="link mt-2 min-h-10" onClick={() => setAll(true)}>
          {t("forge.journal.more", { n: list.length - shown.length })}
        </button>
      )}
    </div>
  );
}

/* ── Branches: behind to the left, ahead to the right of the main branch ── */

function Branches({ list, total, main }: { list: ForgeBranch[]; total: number; main: string | null }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 6);
  const top = Math.max(1, ...list.map((b) => Math.max(b.ahead, b.behind)));
  // Nothing late anywhere: the whole width goes to what is ahead.
  const late = list.some((b) => b.behind > 0);
  const width = (n: number) => `${n ? Math.max(4, Math.sqrt(n / top) * 100) : 0}%`;
  return (
    <section aria-labelledby="forge-branches">
      <SectionTitle>
        <span id="forge-branches">{t("forge.branches")}</span>
      </SectionTitle>
      <ul>
        {shown.map((b) => (
          <li key={b.branch} className="row py-3">
            <div className="flex items-baseline gap-3">
              <span className={`min-w-0 flex-1 truncate text-[15px] ${b.main ? "font-semibold text-ivory-50" : "text-ivory-200"}`} title={b.branch}>
                {b.branch}
              </span>
              {b.unpushed > 0 && <span className="shrink-0 text-[13px] text-ember-400">{t("forge.branchUnpushed", { n: b.unpushed })}</span>}
              <time className="shrink-0 text-[13px] text-ivory-500" dateTime={b.date}>
                {fmtAgo(b.date)}
              </time>
            </div>
            {b.main || !main ? (
              b.main && <p className="mt-1 text-[13px] text-ivory-500">{t("forge.branchMain")}</p>
            ) : (
              <div className={`mt-2 grid items-center gap-x-2 ${late ? "grid-cols-[2.2rem_1fr_1px_1fr_2.2rem]" : "grid-cols-[1px_1fr_2.2rem]"}`} role="img" aria-label={t("forge.branchVs", { ahead: b.ahead, behind: b.behind, main })} title={t("forge.branchVs", { ahead: b.ahead, behind: b.behind, main })}>
                {late && (
                  <>
                    <span className="num text-right text-xs text-ivory-500">{b.behind || ""}</span>
                    <span className="hatch ml-auto h-1.5 text-ivory-500" style={{ width: width(b.behind) }} />
                  </>
                )}
                <span className="h-3.5 bg-ivory-500" />
                <span className="h-1.5 rounded-r-[2px] bg-ivory-200" style={{ width: width(b.ahead) }} />
                <span className="num text-xs text-ivory-300">{b.ahead || ""}</span>
              </div>
            )}
          </li>
        ))}
      </ul>
      {list.length > shown.length && (
        <button className="link mt-2 min-h-10" onClick={() => setAll(true)}>
          {t("forge.branchMore", { n: Math.min(total, list.length) })}
        </button>
      )}
    </section>
  );
}

/* ── GitHub, loaded apart ── */

interface GhItem {
  number: number;
  title: string;
  state: string;
  url: string;
  updatedAt: string;
}
interface GhRun {
  databaseId: number;
  displayTitle: string;
  status: string;
  conclusion: string | null;
  headBranch: string;
  createdAt: string;
  url: string;
}
function GitHub({ slug }: { slug: string }) {
  const t = useT();
  const get = <T,>(what: string) => ({ queryKey: ["github", what, slug], queryFn: () => api<T[]>(`/api/github/${what}?repo=${slug}`), staleTime: 5 * 60_000, retry: false });
  const pulls = useQuery(get<GhItem>("pulls"));
  const issues = useQuery(get<GhItem>("issues"));
  const runs = useQuery(get<GhRun>("runs"));
  const open = [
    ...(pulls.data ?? []).filter((x) => x.state === "OPEN").map((x) => ({ ...x, kind: t("forge.github.pr") })),
    ...(issues.data ?? []).filter((x) => x.state === "OPEN").map((x) => ({ ...x, kind: t("forge.github.issue") })),
  ];
  return (
    <section aria-labelledby="forge-github">
      <SectionTitle
        action={
          <a className="link" href={`https://github.com/${slug}`} target="_blank" rel="noreferrer">
            {slug}
          </a>
        }
      >
        <span id="forge-github">{t("forge.github")}</span>
      </SectionTitle>
      {pulls.isPending || runs.isPending ? (
        <Skeleton className="h-24" />
      ) : pulls.isError && runs.isError ? (
        <p className="text-sm text-ivory-400">{t("forge.github.error")}</p>
      ) : (
        <>
          {open.length ? (
            <ul>
              {open.slice(0, 8).map((x) => (
                <li key={x.url} className="row">
                  <a href={x.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-baseline gap-3 py-2.5 text-[15px] text-ivory-200 hover:text-white">
                    <span className="num shrink-0 text-[13px] text-ivory-500">
                      {x.kind} {x.number}
                    </span>
                    <span className="min-w-0 flex-1 break-words">{x.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ivory-400">{t("forge.github.quiet")}</p>
          )}
          {Boolean(runs.data?.length) && (
            <>
              <h3 className="mb-1 mt-5 text-[13px] text-ivory-500">{t("forge.github.runs")}</h3>
              <ul>
                {runs.data!.slice(0, 5).map((r) => (
                  <li key={r.databaseId} className="row">
                    <a href={r.url} target="_blank" rel="noreferrer" className="flex min-h-10 items-center gap-3 py-2 text-sm text-ivory-300 hover:text-white">
                      <CiMark run={r} label={false} />
                      <span className="min-w-0 flex-1 truncate">{r.displayTitle}</span>
                      <time className="shrink-0 text-[13px] text-ivory-500">{fmtAgo(r.createdAt)}</time>
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}

function Containers({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  return (
    <section aria-labelledby="forge-containers">
      <SectionTitle>
        <span id="forge-containers">{t("forge.containerTitle")}</span>
      </SectionTitle>
      <ul>
        {d.project.containers.map((c) => (
          <li key={c.name} className="row flex items-baseline gap-3 py-2.5">
            <span className={`size-2 shrink-0 rounded-full ${c.state === "running" ? "bg-sage-500" : "ring-1 ring-crimson-400"}`} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-[15px] text-ivory-200">{c.name}</span>
            <span className="shrink-0 text-[13px] text-ivory-500">{c.status}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function InJournal({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  const count = useCount();
  return (
    <section aria-labelledby="forge-injournal">
      <SectionTitle
        action={
          <Link className="link" href="/journal">
            {t("common.seeAll")}
          </Link>
        }
      >
        <span id="forge-injournal">{t("forge.journalTitle")}</span>
      </SectionTitle>
      <ul>
        {d.journal.slice(0, 5).map((e) => {
          const mine = e.projects.find((p) => p.name === d.project.name)!;
          return (
            <li key={e.date} className="row py-3">
              <p className="text-[13px] text-ivory-500">
                {fmtDayMonth(new Date(`${e.date}T12:00:00`))}, {count("forge.journal.commits", mine.commits.length)}
              </p>
              <p className="mt-1 line-clamp-3 text-[15px] leading-snug text-ivory-200">{mine.summary ?? mine.commits.map((c) => c.subject).join(", ")}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
