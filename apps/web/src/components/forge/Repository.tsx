import type { ForgeBranch, ForgeProjectDetail } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo } from "../../lib/date";
import { Logo } from "../Logo";
import { bytes } from "../server/admin";
import { SectionTitle, Skeleton } from "../ui";
import { CiMark } from "./common";
import { OnForgejo } from "./Forgejo";
import { hubLink } from "./github/shared";
import { Releases, Story } from "./Story";
import { Year } from "./Year";

/** What the repository holds: branches, languages, and the places it is pushed to. */
export function Repository({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  const p = d.project;
  return (
    <div className="space-y-14">
      <Story repo={p.name} />
      <div className="grid gap-x-14 gap-y-14 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-12">
          {d.branches.length > 0 && <Branches list={d.branches} total={d.branchCount} main={p.repo?.main ?? null} repo={p.name} />}
          <Made detail={d} />
        </div>
        <div className="min-w-0 space-y-12">
          {p.repo?.slug && <GitHub slug={p.repo.slug} />}
          <Releases repo={p.name} />
          <OnForgejo detail={d} />
        </div>
      </div>
      <Year only={p.name} title={<SectionTitle>{t("story.year")}</SectionTitle>} />
    </div>
  );
}

/** One bar cut by language, the biggest first; the rest is hatched. */
const INK = ["bg-ivory-100", "bg-crimson-500", "bg-ivory-400", "bg-ember-400", "bg-sage-500"];
function Made({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  const i = d.insight;
  if (!i) return null;
  const total = i.languages.reduce((n, l) => n + l.bytes, 0);
  const top = i.languages.slice(0, INK.length).filter((l) => l.bytes / total >= 0.01);
  const pct = (n: number) => `${Math.max(1, Math.round((n / total) * 100))} %`;
  return (
    <section aria-labelledby="forge-made">
      <SectionTitle
        action={
          <Link className="link" href={`/code?repo=${d.project.name}`}>
            {t("forge.files.open")}
          </Link>
        }
      >
        <span id="forge-made">{t("forge.made")}</span>
      </SectionTitle>
      {total > 0 && (
        <>
          <div className="smith-billet hatch text-ink-600" aria-hidden="true">
            {top.map((l, n) => (
              <span key={l.name} className={INK[n]} style={{ width: `${(l.bytes / total) * 100}%` }} />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
            {top.map((l, n) => (
              <li key={l.name} className="flex items-center gap-2 text-ivory-200">
                <span className={`h-3 w-1.5 rounded-[1px] ${INK[n]}`} aria-hidden="true" />
                <Logo kind="app" name={l.name} size={18} />
                {l.name} <span className="num text-[13px] text-ivory-500">{pct(l.bytes)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-sm text-ivory-400">{t("forge.made.size", { n: i.files, size: bytes(i.size) })}</p>
      {i.remotes.length > 0 && (
        <ul className="mt-4">
          {i.remotes.map((r) => (
            <li key={r.name} className="row flex flex-wrap items-baseline gap-x-3 py-2 text-sm">
              <span className="font-medium text-ivory-100">{r.name}</span>
              <span className="min-w-0 break-all font-mono text-xs text-ivory-500">{r.url}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ── Branches: behind to the left, ahead to the right of the main branch ── */

function Branches({ list, total, main, repo }: { list: ForgeBranch[]; total: number; main: string | null; repo: string }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const shown = all ? list : list.slice(0, 6);
  const top = Math.max(1, ...list.map((b) => Math.max(b.ahead, b.behind)));
  // Nothing late anywhere: the whole width goes to what is ahead.
  const late = list.some((b) => b.behind > 0);
  const width = (n: number) => `${n ? Math.max(4, Math.sqrt(n / top) * 100) : 0}%`;
  return (
    <section aria-labelledby="forge-branches">
      <SectionTitle
        action={
          <Link className="link" href={`/git?repo=${repo}`}>
            {t("forge.inGit")}
          </Link>
        }
      >
        <span id="forge-branches">{t("forge.branches")}</span>
      </SectionTitle>
      <ul className="space-y-2">
        {shown.map((b) => (
          <li key={b.branch} className="smith-line arrive py-3 pl-5 pr-4" data-tone={b.main ? "failed" : b.unpushed ? "running" : undefined}>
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
    ...(pulls.data ?? []).filter((x) => x.state === "OPEN").map((x) => ({ ...x, tab: "pulls" as const, kind: t("forge.github.pr") })),
    ...(issues.data ?? []).filter((x) => x.state === "OPEN").map((x) => ({ ...x, tab: "issues" as const, kind: t("forge.github.issue") })),
  ];
  return (
    <section aria-labelledby="forge-github">
      <SectionTitle
        action={
          <Link className="link" href={hubLink(slug)}>
            {t("forge.gh.manage")}
          </Link>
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
                  <Link href={hubLink(slug, x.tab, x.number)} className="flex min-h-11 items-baseline gap-3 py-2.5 text-[15px] text-ivory-200 hover:text-white">
                    <span className="num shrink-0 text-[13px] text-ivory-500">
                      {x.kind} {x.number}
                    </span>
                    <span className="min-w-0 flex-1 break-words">{x.title}</span>
                  </Link>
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
                    <Link href={hubLink(slug, "actions", r.databaseId)} className="flex min-h-10 items-center gap-3 py-2 text-sm text-ivory-300 hover:text-white">
                      <CiMark run={r} label={false} />
                      <span className="min-w-0 flex-1 truncate">{r.displayTitle}</span>
                      <time className="shrink-0 text-[13px] text-ivory-500">{fmtAgo(r.createdAt)}</time>
                    </Link>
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
