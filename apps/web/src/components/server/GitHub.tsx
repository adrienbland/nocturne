import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { fmtAgo } from "../../lib/date";
import { askText, toast } from "../../lib/menu";
import { Actions } from "../forge/github/Actions";
import { Releases } from "../forge/github/Releases";
import { HUB_TABS, hubLink, type HubTab } from "../forge/github/shared";
import { Threads } from "../forge/github/Threads";
import { Tree } from "../forge/tree/Tree";
import { Logo } from "../Logo";
import { Head } from "../forge/smith/Head";
import { Sign } from "../forge/smith/Sign";
import "../forge/smith/smith.css";
import { Empty, LoadError, PageHeader, Skeleton, Tabs } from "../ui";
import { AdminBar, useAdmin } from "./admin";

/** GitHub, through the server's own gh login: repositories, PRs, issues, Actions, fork & clone. */

interface GhRepo {
  name: string;
  nameWithOwner: string;
  description: string | null;
  isPrivate: boolean;
  isFork: boolean;
  pushedAt: string;
  url: string;
  primaryLanguage: { name: string } | null;
}

export function GitHubView() {
  const t = useT();
  const qc = useQueryClient();
  const admin = useAdmin();
  const user = useQuery({
    queryKey: ["gh", "user"],
    queryFn: () => api<{ login: string; avatar_url: string; html_url: string }>("/api/github/user"),
    retry: false,
    staleTime: 600_000,
  });
  const repos = useQuery({ queryKey: ["gh", "repos"], queryFn: () => api<GhRepo[]>("/api/github/repos"), retry: false, staleTime: 120_000 });
  // "/github?repo=owner/name": straight to a repository.
  const params = new URLSearchParams(useSearch());
  const asked = params.get("repo");
  // The tree takes the whole width.
  const whole = Boolean(asked) && params.get("tab") === "graph";
  // The name alone is enough for one of yours.
  const open = asked && !asked.includes("/") ? (repos.data?.find((r) => r.name === asked)?.nameWithOwner ?? (repos.data ? asked : null)) : asked;
  const [words, setWords] = useState("");
  const shown = (repos.data ?? []).filter((r) => words.toLowerCase().split(/\s+/).every((w) => r.nameWithOwner.toLowerCase().includes(w)));
  const act = useMutation({
    mutationFn: (b: Record<string, unknown>) => api<{ cloned?: string; url?: string }>("/api/github", { body: b }),
    onSuccess: (r) => (toast(r.cloned ? t("gh.cloned", { name: r.cloned }) : t("gh.done")), void qc.invalidateQueries({ queryKey: ["git"] })),
    onError: (e) => toast(e instanceof ApiError ? e.message : String(e), { tone: "err" }),
  });
  const [language, setLanguage] = useState("");
  const [, go] = useLocation();
  const spoken = [...new Set((repos.data ?? []).flatMap((r) => r.primaryLanguage?.name ?? []))].sort();
  const signs = shown.filter((r) => !language || r.primaryLanguage?.name === language);
  if (user.isError)
    return (
      <>
        <PageHeader title={t("nav.github")} />
        <Empty title={t("smith.hub.closed")}>{t("gh.notConnected")}</Empty>
      </>
    );
  const bring = async (a: "clone" | "fork-clone") => {
    const repo = await askText({ title: t(a === "clone" ? "gh.cloneTitle" : "gh.forkTitle"), value: "", label: "owner/repo" });
    const slug = repo
      ?.trim()
      .replace(/^https:\/\/github\.com\//, "")
      .replace(/\.git$/, "");
    if (slug) act.mutate({ action: a, repo: slug });
  };
  if (open)
    return (
      <>
        <Head name={open.split("/")[1]!} back={t("git.all")} onBack={() => go("/github")} />
        {!admin.open && <AdminBar />}
        {/* On a phone, one thing at a time: the street, then the repository. */}
        <div className={`grid gap-x-10 gap-y-6 ${whole ? "" : "lg:grid-cols-[15rem_minmax(0,1fr)]"}`}>
          <nav className={`max-lg:hidden ${whole ? "hidden" : ""}`} aria-label={t("smith.hub.street")}>
            <input className="field mb-3" type="search" aria-label={t("forge.gh.find")} placeholder={t("forge.gh.find")} value={words} onChange={(e) => setWords(e.target.value)} />
            {!repos.data && !repos.isError && <Skeleton className="h-64" />}
            <ul className="scrollbar-thin -mx-1 space-y-1.5 px-1 pb-2 lg:max-h-[75vh] lg:overflow-y-auto">
              {shown.map((r) => (
                <li key={r.nameWithOwner} className="smith-line" data-tone={open === r.nameWithOwner ? "running" : undefined}>
                  <Link href={hubLink(r.nameWithOwner)} aria-current={open === r.nameWithOwner ? "true" : undefined} className={`flex min-h-12 items-center gap-2.5 py-1.5 pl-4 pr-2.5 ${open === r.nameWithOwner ? "text-ivory-50" : "text-ivory-300 hover:text-ivory-50"}`}>
                    <Logo kind="project" name={r.name} size={24} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">{r.name}</span>
                      <span className="block truncate text-xs text-ivory-400">{fmtAgo(r.pushedAt)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <RepoPanel key={open} repo={open} />
        </div>
      </>
    );
  return (
    <>
      <PageHeader
        title={t("nav.github")}
        action={
          user.data && (
            <a href={user.data.html_url} target="_blank" rel="noopener" className="flex min-h-10 items-center gap-2 text-ivory-200 hover:text-ivory-50">
              <img src={user.data.avatar_url} alt="" className="size-8 rounded-full" />
              {user.data.login}
            </a>
          )
        }
      />
      {!admin.open && <AdminBar />}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <input className="field min-w-0 flex-1 basis-44 sm:max-w-xs" type="search" aria-label={t("forge.gh.find")} placeholder={t("forge.gh.find")} value={words} onChange={(e) => setWords(e.target.value)} />
        {spoken.length > 1 && (
          <select className="field w-auto min-w-0" aria-label={t("smith.hub.language")} value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="">{t("smith.hub.languages")}</option>
            {spoken.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        )}
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Link className="pill-ghost" href="/projects?t=forgejo">
            {t("forge.tab.forgejo")}
          </Link>
          {(["fork-clone", "clone"] as const).map((a) => (
            <button key={a} className="pill-line" disabled={!admin.open || act.isPending} onClick={() => void bring(a)}>
              {t(a === "clone" ? "gh.clone" : "gh.fork")}
            </button>
          ))}
        </div>
      </div>
      {act.isPending && <p className="mb-3 text-sm text-ivory-400">{t("gh.working")}</p>}
      {repos.isError && <LoadError onRetry={() => void repos.refetch()} />}
      {!repos.data && !repos.isError && <Skeleton className="h-96" />}
      {repos.data && !repos.data.length && (
        <Empty title={t("smith.hub.none")} action={<button className="pill-red" disabled={!admin.open || act.isPending} onClick={() => void bring("clone")}>{t("gh.clone")}</button>}>
          {t("smith.hub.noneLead")}
        </Empty>
      )}
      {repos.data && repos.data.length > 0 && !signs.length && <Empty compact>{t("smith.hub.nothing")}</Empty>}
      {signs.length > 0 && (
        <ul className="smith-street night grid grid-cols-2 gap-x-5 gap-y-9 px-4 pb-9 pt-8 sm:gap-x-8 sm:px-8 lg:grid-cols-4" aria-label={t("smith.hub.street")}>
          {signs.map((r, i) => (
            <Sign key={r.nameWithOwner} name={r.name} href={hubLink(r.nameWithOwner)} at={r.pushedAt} big={i < 2} lock={r.isPrivate ? t("gh.private") : null} fork={r.isFork ? "fork" : null} language={r.primaryLanguage?.name ?? null}>
              {i < 2 && r.description && <p className="mt-1 line-clamp-2 text-[14px] leading-snug text-ivory-200">{r.description}</p>}
              <p className="text-[13px] text-ivory-300">{t("smith.hub.sent", { ago: fmtAgo(r.pushedAt) })}</p>
            </Sign>
          ))}
        </ul>
      )}
      {admin.open && (
        <div className="mt-12">
          <AdminBar />
        </div>
      )}
    </>
  );
}

const TAB: Record<HubTab, MessageKey> = { graph: "gh.graph", actions: "forge.gh.tab.actions", pulls: "gh.pulls", issues: "forge.gh.tab.issues", releases: "forge.gh.tab.releases" };

/** "/github?repo=owner/name&tab=actions&id=…": every part has its own address. */
function RepoPanel({ repo }: { repo: string }) {
  const t = useT();
  const [, go] = useLocation();
  const params = new URLSearchParams(useSearch());
  const tab = HUB_TABS.find((x) => x === params.get("tab")) ?? "actions";
  const id = Number(params.get("id")) || null;
  return (
    <section className="min-w-0" aria-label={repo}>
      <a href={`https://github.com/${repo}`} target="_blank" rel="noopener" className="link float-right inline-flex min-h-10 items-center text-sm max-sm:float-none max-sm:mb-2">
        {t("forge.gh.openThere")}
      </a>
      <Tabs label={repo} value={tab} onChange={(x) => go(hubLink(repo, x))} options={HUB_TABS.map((x) => [x, t(TAB[x])] as const)} />
      {tab === "graph" && <Tree source={{ kind: "github", name: repo, web: (h) => `https://github.com/${repo}/commit/${h}` }} />}
      {tab === "actions" && <Actions slug={repo} id={id} />}
      {tab === "pulls" && <Threads slug={repo} kind="pulls" id={id} />}
      {tab === "issues" && <Threads slug={repo} kind="issues" id={id} />}
      {tab === "releases" && <Releases slug={repo} />}
    </section>
  );
}
