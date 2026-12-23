import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { askText, toast } from "../../lib/menu";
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
  const [, go] = useLocation();
  const open = new URLSearchParams(useSearch()).get("repo");
  const setOpen = (slug: string) => go(`/github?repo=${encodeURIComponent(slug)}`);
  const act = useMutation({
    mutationFn: (b: Record<string, unknown>) => api<{ cloned?: string; url?: string }>("/api/github", { body: b }),
    onSuccess: (r) => (toast(r.cloned ? t("gh.cloned", { name: r.cloned }) : t("gh.done")), void qc.invalidateQueries({ queryKey: ["git"] })),
    onError: (e) => toast(e instanceof ApiError ? e.message : String(e), { tone: "err" }),
  });
  if (user.isError) return <p className="text-ivory-400">{t("gh.notConnected")}</p>;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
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
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <ul className="divide-y divide-ink-800 overflow-hidden rounded-xl border border-ink-700 bg-ink-900/40">
          {(repos.data ?? []).map((r) => (
            <li key={r.nameWithOwner}>
              <button
                onClick={() => setOpen(r.nameWithOwner)}
                className={`w-full px-4 py-3 text-left hover:bg-ink-800/60 ${open === r.nameWithOwner ? "bg-ink-800" : ""}`}
              >
                <span className="flex items-center gap-2">
                  <span className="truncate text-ivory-50">{r.name}</span>
                  {r.isPrivate && <span className="rounded border border-ink-600 px-1 text-[10px] text-ivory-400">{t("gh.private")}</span>}
                  {r.isFork && <span className="rounded border border-ink-600 px-1 text-[10px] text-ivory-400">fork</span>}
                  <span className="ml-auto shrink-0 text-xs text-ivory-500">{r.primaryLanguage?.name}</span>
                </span>
                {r.description && <span className="mt-0.5 block truncate text-xs text-ivory-500">{r.description}</span>}
              </button>
            </li>
          ))}
          {!repos.data && <li className="h-40 animate-pulse" />}
        </ul>
        {open ? <RepoPanel repo={open} /> : <p className="p-6 text-sm text-ivory-500">{t("gh.pick")}</p>}
      </div>
    </>
  );
}

function RepoPanel({ repo }: { repo: string }) {
  const t = useT();
  const [tab, setTab] = useState<"graph" | "pulls" | "issues" | "runs" | "releases">("graph");
  const q = useQuery({
    queryKey: ["gh", repo, tab],
    queryFn: () => api<Record<string, unknown>[]>(`/api/github/${tab}?repo=${encodeURIComponent(repo)}${tab === "graph" ? "&n=400" : ""}`),
    retry: false,
  });
  const tabs = [
    ["graph", t("gh.graph")],
    ["runs", "Actions"],
    ["pulls", t("gh.pulls")],
    ["issues", "Issues"],
    ["releases", "Releases"],
  ] as const;
  return (
    <section className="min-w-0 rounded-xl border border-ink-700 bg-ink-900/40">
      <header className="flex flex-wrap items-center gap-1 border-b border-ink-800 px-2 py-2">
        <a href={`https://github.com/${repo}`} target="_blank" rel="noopener" className="mr-2 px-2 text-sm text-ivory-100 hover:underline">
          {repo}
        </a>
        {tabs.map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            aria-pressed={tab === k}
            className={`min-h-10 rounded-md px-2.5 text-sm lg:min-h-8 ${tab === k ? "bg-ivory-100 text-ink-950" : "text-ivory-300 hover:text-ivory-100"}`}
          >
            {label}
          </button>
        ))}
      </header>
      {q.isError && <p className="p-4 text-sm text-crimson-300">{(q.error as Error).message}</p>}
      {tab === "graph" ? (
        q.data ? (
          <div className="p-2">
            <Graph commits={q.data as unknown as Commit[]} onOpen={(c) => window.open(`https://github.com/${repo}/commit/${c.hash}`, "_blank", "noopener")} />
          </div>
        ) : (
          !q.isError && <p className="p-4 text-sm text-ivory-500">{t("gh.graphLoading")}</p>
        )
      ) : (
        <ul className="max-h-[60vh] divide-y divide-ink-800 overflow-y-auto">
          {(q.data ?? []).map((it, i) => {
            const r = it as {
              number?: number;
              title?: string;
              displayTitle?: string;
              name?: string;
              tagName?: string;
              state?: string;
              status?: string;
              conclusion?: string;
              url?: string;
              updatedAt?: string;
              createdAt?: string;
              publishedAt?: string;
              workflowName?: string;
              headBranch?: string;
            };
            const state = r.conclusion || r.status || r.state || "";
            const good = /success|merged|closed|completed/i.test(state);
            const bad = /failure|cancel/i.test(state);
            return (
              <li key={i}>
                <a
                  href={r.url ?? `https://github.com/${repo}/releases`}
                  target="_blank"
                  rel="noopener"
                  className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-ink-800/50"
                >
                  <span
                    className={`size-2 shrink-0 rounded-full ${bad ? "bg-crimson-500" : good ? "bg-sage-500" : /progress|queued|open/i.test(state) ? "bg-ember-400" : "bg-ink-600"}`}
                  />
                  {r.number && <span className="num shrink-0 text-ivory-500">#{r.number}</span>}
                  <span className="min-w-0 flex-1 truncate text-ivory-200">{r.title ?? r.displayTitle ?? r.name ?? r.tagName}</span>
                  {r.workflowName && <span className="hidden shrink-0 text-xs text-ivory-500 sm:inline">{r.workflowName}</span>}
                  <span className="shrink-0 text-xs text-ivory-500">{state.toLowerCase()}</span>
                </a>
              </li>
            );
          })}
          {q.data && !q.data.length && <li className="p-4 text-sm text-ivory-500">{t("gh.empty")}</li>}
        </ul>
      )}
    </section>
  );
}
