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
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { Skeleton, Tabs } from "../ui";
import { useAdmin } from "./admin";
import { Graph, type Commit } from "./Git";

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
  const asked = new URLSearchParams(useSearch()).get("repo");
  // The name alone is enough for one of yours.
  const open = asked && !asked.includes("/") ? (repos.data?.find((r) => r.name === asked)?.nameWithOwner ?? (repos.data ? asked : null)) : asked;
  const [words, setWords] = useState("");
  const shown = (repos.data ?? []).filter((r) => words.toLowerCase().split(/\s+/).every((w) => r.nameWithOwner.toLowerCase().includes(w)));
  const act = useMutation({
    mutationFn: (b: Record<string, unknown>) => api<{ cloned?: string; url?: string }>("/api/github", { body: b }),
    onSuccess: (r) => (toast(r.cloned ? t("gh.cloned", { name: r.cloned }) : t("gh.done")), void qc.invalidateQueries({ queryKey: ["git"] })),
    onError: (e) => toast(e instanceof ApiError ? e.message : String(e), { tone: "err" }),
  });
  if (user.isError) return <p className="text-ivory-400">{t("gh.notConnected")}</p>;
  return (
    <>
      <div className={`mb-6 flex flex-wrap items-center gap-3 ${open ? "max-lg:hidden" : ""}`}>
        {user.data && (
          <a href={user.data.html_url} target="_blank" rel="noopener" className="flex items-center gap-2 text-ivory-200 hover:text-ivory-50">
            <img src={user.data.avatar_url} alt="" className="size-8 rounded-full" />
            {user.data.login}
          </a>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <Link className="pill-ghost" href="/projects?t=forgejo">
            {t("forge.tab.forgejo")}
          </Link>
          {(["fork-clone", "clone"] as const).map((a) => (
            <button
              key={a}
              className="pill-line"
              disabled={!admin.open || act.isPending}
              onClick={async () => {
                const repo = await askText({ title: t(a === "clone" ? "gh.cloneTitle" : "gh.forkTitle"), value: "", label: "owner/repo" });
                const slug = repo
                  ?.trim()
                  .replace(/^https:\/\/github\.com\//, "")
                  .replace(/\.git$/, "");
                if (slug) act.mutate({ action: a, repo: slug });
              }}
            >
              {t(a === "clone" ? "gh.clone" : "gh.fork")}
            </button>
          ))}
        </div>
      </div>
      {act.isPending && <p className="mb-3 text-sm text-ivory-400">{t("gh.working")}</p>}
      {/* On a phone, one thing at a time: the list, then the repository. */}
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className={open ? "max-lg:hidden" : ""}>
          <input className="field mb-2" type="search" aria-label={t("forge.gh.find")} placeholder={t("forge.gh.find")} value={words} onChange={(e) => setWords(e.target.value)} />
          {!repos.data && !repos.isError && <Skeleton className="h-64" />}
          <ul className="lg:max-h-[75vh] lg:overflow-y-auto">
            {shown.map((r) => (
              <li key={r.nameWithOwner} className="row">
                <Link href={hubLink(r.nameWithOwner)} aria-current={open === r.nameWithOwner ? "true" : undefined} className={`flex items-center gap-3 py-2.5 hover:text-white ${open === r.nameWithOwner ? "text-crimson-400" : "text-ivory-100"}`}>
                  <Logo kind="project" name={r.name} size={28} />
                  <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-3">
                    <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{r.name}</span>
                    <span className="shrink-0 text-xs text-ivory-500">{fmtAgo(r.pushedAt)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-ivory-500">{[r.primaryLanguage?.name, r.isPrivate && t("gh.private"), r.isFork && "fork"].filter(Boolean).join(", ") || r.description}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        {open ? <RepoPanel key={open} repo={open} /> : <p className="py-6 text-sm text-ivory-400 max-lg:hidden">{t("gh.pick")}</p>}
      </div>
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
      <header className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <Link href="/github" className="pill-ghost size-10 px-0 lg:hidden" aria-label={t("git.all")}>
          <Icon name="back" className="size-[18px]" />
        </Link>
        <h2 className="title flex min-w-0 flex-1 items-center gap-3 break-words text-2xl text-ivory-50">
          <Logo kind="project" name={repo.split("/")[1]!} size={32} pick />
          {repo.split("/")[1]}
        </h2>
        <a href={`https://github.com/${repo}`} target="_blank" rel="noopener" className="link inline-flex min-h-10 items-center text-sm">
          {t("forge.gh.openThere")}
        </a>
      </header>
      <Tabs label={repo} value={tab} onChange={(x) => go(hubLink(repo, x))} options={HUB_TABS.map((x) => [x, t(TAB[x])] as const)} />
      {tab === "graph" && <Branches repo={repo} />}
      {tab === "actions" && <Actions slug={repo} id={id} />}
      {tab === "pulls" && <Threads slug={repo} kind="pulls" id={id} />}
      {tab === "issues" && <Threads slug={repo} kind="issues" id={id} />}
      {tab === "releases" && <Releases slug={repo} />}
    </section>
  );
}

function Branches({ repo }: { repo: string }) {
  const t = useT();
  const q = useQuery({ queryKey: ["gh", repo, "graph"], queryFn: () => api<Commit[]>(`/api/github/graph?repo=${encodeURIComponent(repo)}&n=400`), retry: false });
  if (q.isError) return <p className="text-sm text-ivory-300">{q.error.message}</p>;
  if (!q.data) return <p className="text-sm text-ivory-400">{t("gh.graphLoading")}</p>;
  return <Graph commits={q.data} onOpen={(c) => window.open(`https://github.com/${repo}/commit/${c.hash}`, "_blank", "noopener")} />;
}
