import type { LabSuggestion } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { fmtAgo } from "../../lib/date";
import { toast } from "../../lib/menu";
import { emitXp } from "../../lib/xp";
import { MenuButton } from "../ContextMenu";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { useTab } from "../forge/common";
import { useJobs } from "../lab/models/api";
import { NewPull } from "../forge/github/Threads";
import { hubLink } from "../forge/github/shared";
import { Aside, BranchList, CommitView, gitUrl, Halted, Hunks, useGitState } from "../forge/GitMore";
import { tell } from "../realm/moments";
import { LoadError, Skeleton, SwitchRow, Tabs } from "../ui";
import { useAdmin } from "./admin";
import { Confirm } from "./kit";

/** Git: every repository of the dev folder, and one at a time in detail. */

interface Repo {
  name: string;
  branch: string | null;
  dirty: number;
  ahead: number;
  behind: number;
  remote: string | null;
  last: { hash: string; subject: string; author: string; date: string } | null;
}
interface FileState {
  path: string;
  staged: boolean;
  unstaged: boolean;
  code: string;
}
export interface Commit {
  hash: string;
  parents: string[];
  refs: string[];
  subject: string;
  author: string;
  date: string;
}

/** "/git?repo=…&file=…": straight to a repository, with the changes of one file. */
export function GitView() {
  const t = useT();
  const [, go] = useLocation();
  const asked = new URLSearchParams(useSearch());
  const repos = useQuery({ queryKey: ["git", "repos"], queryFn: () => api<Repo[]>("/api/git/repos"), refetchInterval: 30_000, retry: false });
  if (repos.isError) return repos.error instanceof ApiError && repos.error.status < 500 ? <LoadError onRetry={() => void repos.refetch()} /> : <p className="text-ivory-400">{t("srv.noAgent")}</p>;
  if (!repos.data) return <Skeleton className="h-48" />;
  const repo = repos.data.find((r) => r.name === asked.get("repo"));
  if (repo) return <RepoView key={repo.name} repo={repo} file={asked.get("file")} onBack={() => go("/git")} />;
  // What waits for something first, then the most recent.
  const waits = (r: Repo) => Number(r.dirty > 0 || r.ahead > 0 || r.behind > 0);
  const list = [...repos.data].sort((a, b) => waits(b) - waits(a) || (Date.parse(b.last?.date ?? "") || 0) - (Date.parse(a.last?.date ?? "") || 0));
  return (
    <>
      <Heatmap />
      <ul className="mt-8">
        {list.map((r) => (
          <li key={r.name} className="row">
            <Link href={`/git?repo=${encodeURIComponent(r.name)}`} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-1 py-3.5 text-left sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.3fr)]">
              <Logo kind="project" name={r.name} size={32} />
              <span className="min-w-0">
                <span className="title block break-words text-lg text-ivory-50">{r.name}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-ivory-400">
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <Icon name="branch" className="size-3.5 shrink-0 text-ivory-500" />
                    <span className="truncate">{r.branch ?? "?"}</span>
                  </span>
                  {r.dirty ? <span className="text-ember-400">{t("git.dirty", { n: r.dirty })}</span> : <span>{t("git.clean")}</span>}
                  {r.ahead > 0 && <span className="text-ember-400">{t("forge.git.ahead", { n: r.ahead })}</span>}
                  {r.behind > 0 && <span className="text-ember-400">{t("forge.behind", { n: r.behind })}</span>}
                  {!r.remote && <span>{t("git.noRemote")}</span>}
                </span>
              </span>
              {r.last && (
                <span className="flex min-w-0 items-baseline gap-3 text-sm text-ivory-300 max-sm:col-start-2">
                  <span className="min-w-0 flex-1 truncate">{r.last.subject}</span>
                  <span className="shrink-0 text-[13px] text-ivory-500">{fmtAgo(r.last.date)}</span>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** A year of commits, all repositories. */
function Heatmap() {
  const t = useT();
  const q = useQuery({ queryKey: ["git", "heatmap"], queryFn: () => api<Record<string, number>>("/api/git/heatmap"), staleTime: 300_000, retry: false });
  const days = useMemo(() => {
    const out: { date: string; n: number }[] = [];
    const now = new Date();
    for (let i = 364; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      out.push({ date: key, n: q.data?.[key] ?? 0 });
    }
    return out;
  }, [q.data]);
  const total = days.reduce((n, d) => n + d.n, 0);
  const pad = (new Date(`${days[0]!.date}T12:00:00`).getDay() + 6) % 7;
  const cells = [...Array<null>(pad).fill(null), ...days];
  const weeks: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const level = (n: number) => (n === 0 ? "bg-ink-800" : n < 2 ? "bg-crimson-950" : n < 5 ? "bg-crimson-900" : n < 10 ? "bg-crimson-700" : "bg-crimson-500");
  return (
    <section aria-label={t("git.heatmap")}>
      <p className="mb-2 text-sm text-ivory-400">{t("git.yearTotal", { n: total })}</p>
      {/* On a narrow screen, the oldest weeks go out of sight: no sideways scroll. */}
      <div className="flex justify-end overflow-hidden lg:justify-start">
        <div className="flex w-max shrink-0 gap-[3px]">
          {weeks.map((w, i) => (
            <div key={i} className="flex flex-col gap-[3px]">
              {w.map((d, j) =>
                d ? (
                  <span key={j} className={`size-[11px] rounded-[2px] ${level(d.n)}`} title={`${d.date} : ${d.n}`} />
                ) : (
                  <span key={j} className="size-[11px]" />
                ),
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** What the first Git routes do; the rest goes to the fuller ones. */
const PLAIN = new Set(["stage", "unstage", "discard", "commit", "checkout", "fetch"]);
type Shown = { kind: "file"; path: string; staged: boolean } | { kind: "text"; title: string; text: string } | { kind: "commit"; hash: string } | null;

function RepoView({ repo, file, onBack }: { repo: Repo; file: string | null; onBack: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const admin = useAdmin();
  const [, go] = useLocation();
  const [tab, setTab] = useTab(["work", "branches", "aside"] as const, "work");
  const status = useQuery({ queryKey: ["git", repo.name, "status"], queryFn: () => api<Repo & { files: FileState[] }>(`/api/git/${repo.name}/status`), refetchInterval: 15_000 });
  const log = useQuery({ queryKey: ["git", repo.name, "log"], queryFn: () => api<Commit[]>(`/api/git/${repo.name}/log?n=150`) });
  const state = useGitState(repo.name);
  const [shown, setShown] = useState<Shown>(null);
  const [message, setMessage] = useState("");
  const [amend, setAmend] = useState(false);
  // The trained model writes a first message; what is committed in the end teaches it.
  const writer = useJobs().data?.some((j) => j.job === "commit" && j.line?.model);
  const idea = useRef<string | null>(null);
  const write = useMutation({
    mutationFn: async () => {
      const { text } = await api<{ text: string }>(`/api/git/${repo.name}/diff?staged=1`);
      return (await api<{ suggestion: LabSuggestion | null }>("/api/lab/jobs/commit/suggest", { body: { diff: text.slice(0, 400_000) } })).suggestion;
    },
    onSuccess: (s) => (s ? ((idea.current = s.id), setMessage(s.text)) : toast(t("git.noIdea"), { tone: "info" })),
    onError: (e) => toast(e instanceof ApiError ? e.message : t("common.error"), { tone: "err" }),
  });
  const [asking, setAsking] = useState<{ title: string; lead: string; run: () => void } | null>(null);
  const [pulling, setPulling] = useState<string | null>(null);
  const detail = useRef<HTMLDivElement>(null);
  const [output, setOutput] = useState<{ text: string; bad: boolean } | null>(null);
  const run = useMutation({
    mutationFn: (b: { action: string } & Record<string, unknown>) =>
      api<{ output: string; rpg?: Parameters<typeof emitXp>[0] }>(PLAIN.has(b.action) ? `/api/git/${repo.name}` : gitUrl(repo.name), { body: b }),
    onSuccess: (r, b) => {
      if (b.action === "commit" && idea.current) (void api(`/api/lab/suggestions/${idea.current}`, { body: { verdict: "kept", final: String(b.message) } }).catch(() => undefined), (idea.current = null));
      setOutput(r.output.trim() ? { text: r.output.trim(), bad: false } : null);
      if (r.rpg) emitXp(r.rpg);
      if (b.action === "push") tell({ kind: "machine", what: "push", good: true });
      if (b.action === "commit" || b.action === "amend") (setMessage(""), setAmend(false), setShown(null));
    },
    onError: (e) => (tell({ kind: "machine", what: "git", good: false }), setOutput({ text: e instanceof ApiError ? e.message : String(e), bad: true })),
    onSettled: () => qc.invalidateQueries({ queryKey: ["git"] }),
  });
  // One command at a time: Git locks the repository. A chain stops at its first failure.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const act = (...list: ({ action: string } & Record<string, unknown>)[]) => {
    queue.current = queue.current.then(async () => {
      for (const b of list) await run.mutateAsync(b);
    }).catch(() => undefined);
  };
  const show = async (s: Shown | { kind: "diff"; title: string; query: string }) => {
    if (!admin.open && s && s.kind !== "commit") return void toast(t("git.readOnly"), { tone: "info" });
    if (s?.kind === "diff") {
      try {
        setShown({ kind: "text", title: s.title, text: (await api<{ text: string }>(`/api/git/${repo.name}/diff?${s.query}`)).text });
      } catch (e) {
        return void toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });
      }
    } else setShown(s);
    // On a phone the detail is under the lists.
    if (s && !matchMedia("(min-width: 1024px)").matches) setTimeout(() => detail.current?.scrollIntoView({ block: "start" }), 50);
  };
  const conflicts = new Set(state.data?.conflicts ?? []);
  const files = status.data?.files ?? [];
  const staged = files.filter((f) => f.staged);
  const unstaged = files.filter((f) => f.unstaged && !conflicts.has(f.path));
  const can = admin.open;
  const isNew = (f: FileState) => f.code === "??";
  const open = (f: FileState, inIndex: boolean) => void show(isNew(f) || conflicts.has(f.path) ? { kind: "diff", title: f.path, query: `path=${encodeURIComponent(f.path)}` } : { kind: "file", path: f.path, staged: inIndex });
  const wanted = file && files.find((f) => f.path === file);
  const shownFor = useRef<string | null>(null);
  useEffect(() => {
    if (!wanted || !can || shownFor.current === wanted.path) return;
    shownFor.current = wanted.path;
    open(wanted, !wanted.unstaged);
  });
  const g = state.data;
  const local = (g?.branches ?? []).filter((b) => !b.remote);
  const last = g?.last;
  const slug = /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(status.data?.remote ?? "")?.[1];
  const ahead = status.data?.ahead ?? 0;
  const behind = status.data?.behind ?? 0;
  const here = local.find((b) => b.current);
  const canPush = can && !run.isPending && Boolean(g?.remotes.length);
  const discard = (f: string) =>
    setAsking(
      files.some((x) => x.path === f && isNew(x))
        ? { title: t("forge.git.removeNew"), lead: t("forge.git.removeNewLead", { file: f }), run: () => act({ action: "remove", path: f }) }
        : { title: t("git.discard"), lead: t("git.discardConfirm", { file: f }), run: () => act({ action: "discard", files: [f] }) },
    );
  const commit = (push: boolean) => act(amend ? { action: "amend", message } : { action: "commit", message }, ...(push ? [{ action: "push" }] : []));

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button className="pill-ghost size-10 px-0" aria-label={t("git.all")} title={t("git.all")} onClick={onBack}>
          <Icon name="back" className="size-[18px]" />
        </button>
        <h2 className="title flex min-w-0 items-center gap-3 break-words text-2xl text-ivory-50">
          <Logo kind="project" name={repo.name} size={32} pick />
          {repo.name}
        </h2>
        <select className="field h-10 w-auto min-w-0 max-w-full py-0 text-sm" value={status.data?.branch ?? ""} disabled={!can || run.isPending} onChange={(e) => act({ action: "checkout", ref: e.target.value })} aria-label={t("git.branch")}>
          {!here && <option value={status.data?.branch ?? ""}>{t("forge.detached")}</option>}
          {local.map((b) => (
            <option key={b.name} value={b.name}>
              {b.name}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap items-center gap-1.5 lg:ml-auto">
          <button className={behind ? "pill-red" : "pill-line"} disabled={!canPush || !here?.upstream} onClick={() => act({ action: "pull", how: "ff" })}>
            {`${t("git.pull")}${behind ? ` (${behind})` : ""}`}
          </button>
          <button className={ahead && !behind ? "pill-red" : "pill-line"} disabled={!canPush || !here} onClick={() => act({ action: "push" })}>
            {`${t("git.push")}${ahead ? ` (${ahead})` : ""}`}
          </button>
          <Link className="pill-line max-sm:hidden" href={`/projects/${repo.name}`}>
            {t("forge.git.project")}
          </Link>
          <Link className="pill-line max-sm:hidden" href={`/code?repo=${repo.name}`}>
            {t("forge.openFiles")}
          </Link>
          <MenuButton
            label={t("forge.taskMenu", { name: repo.name })}
            build={() => [
              ...(matchMedia("(min-width: 640px)").matches
                ? []
                : [
                    { label: t("forge.git.project"), icon: "code" as const, run: () => go(`/projects/${repo.name}`) },
                    { label: t("forge.openFiles"), icon: "file" as const, run: () => go(`/code?repo=${repo.name}`) },
                    "sep" as const,
                  ]),
              { label: t("git.fetch"), icon: "refresh", disabled: !can, run: () => act({ action: "fetch" }) },
              { label: t("forge.git.pullRebase"), disabled: !canPush, run: () => act({ action: "pull", how: "rebase" }) },
              { label: t("forge.git.pullMerge"), disabled: !canPush, run: () => act({ action: "pull", how: "merge" }) },
              { label: t("forge.git.force"), danger: true, disabled: !canPush, run: () => setAsking({ title: t("forge.git.force"), lead: t("forge.git.forceLead", { branch: here?.name ?? "" }), run: () => act({ action: "push", force: true }) }) },
              "sep",
              last && !last.pushed && { label: t("forge.git.undo"), disabled: !can, run: () => setAsking({ title: t("forge.git.undo"), lead: t("forge.git.undoLead", { name: last.message.split("\n")[0]! }), run: () => act({ action: "undo" }) }) },
              slug && { label: t("forge.gh.newPull"), disabled: !can, run: () => setPulling(here?.name ?? "") },
              slug && { label: t("forge.github"), icon: "external", run: () => go(hubLink(slug)) },
            ]}
          />
        </div>
      </div>
      {!can && <p className="mb-4 text-sm text-ivory-500">{t("git.readOnly")}</p>}
      {run.isPending && !output && <p className="mb-4 text-sm text-ivory-400">{t("forge.git.working")}</p>}
      {output && !(output.bad && g?.conflicts.length) && (
        <div className={`mb-5 flex items-start gap-3 border-l-2 pl-3 ${output.bad ? "border-crimson-500" : "border-ink-600"}`} role={output.bad ? "alert" : "status"}>
          <div className="min-w-0 flex-1 text-sm">
            {output.bad && <p className="text-[15px] text-ivory-100">{output.text.split("\n")[0]}</p>}
            {(!output.bad || output.text.includes("\n")) && <pre className="num mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-xs text-ivory-400">{output.bad ? output.text.split("\n").slice(1).join("\n") : output.text}</pre>}
          </div>
          <button className="link min-h-10 shrink-0 text-sm" onClick={() => setOutput(null)}>
            {t("common.close")}
          </button>
        </div>
      )}
      {g && <Halted state={g} act={act} busy={run.isPending} onDiff={(p) => void show({ kind: "diff", title: p, query: `path=${encodeURIComponent(p)}` })} />}

      <Tabs
        label={repo.name}
        value={tab}
        onChange={setTab}
        options={[
          ["work", t("forge.git.tab.work")],
          ["branches", `${t("forge.branches")}${local.length ? ` (${local.length})` : ""}`],
          ["aside", `${t("forge.git.tab.aside")}${g?.stashes.length ? ` (${g.stashes.length})` : ""}`],
        ]}
      />
      {tab !== "work" && !g && (state.isError ? <p className="text-sm text-ivory-300">{state.error.message}</p> : <Skeleton className="h-48" />)}
      {tab === "branches" && g && <BranchList state={g} act={act} onPull={slug ? setPulling : null} />}
      {tab === "aside" && g && <Aside repo={repo.name} state={g} act={act} dirty={files.length > 0} />}
      {tab === "work" && (
        <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <div className="min-w-0 space-y-6">
            <FileList
              title={t("git.changes", { n: unstaged.length })}
              files={unstaged}
              can={can}
              actions={[
                ["+", t("git.stage"), (p) => act({ action: "stage", files: [p] })],
                ["↺", t("git.discard"), discard],
              ]}
              onOpen={(f) => open(f, false)}
              all={unstaged.length ? [t("git.stageAll"), () => act({ action: "stage" })] : null}
              empty={status.data && !files.length ? t("forge.clean") : null}
            />
            {staged.length > 0 && (
              <FileList title={t("git.staged", { n: staged.length })} files={staged} can={can} actions={[["−", t("git.unstage"), (p) => act({ action: "unstage", files: [p] })]]} onOpen={(f) => open(f, true)} all={[t("git.unstageAll"), () => act({ action: "unstage" })]} />
            )}
            {(files.length > 0 || amend || (last && !last.pushed)) && (
              <form onSubmit={(e) => (e.preventDefault(), commit(false))}>
                <label htmlFor="commit-msg" className="sr-only">
                  {t("git.message")}
                </label>
                <textarea
                  id="commit-msg"
                  className="field h-auto min-h-20 resize-y py-2.5"
                  placeholder={t("git.messageHint")}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.currentTarget.form?.requestSubmit()}
                  disabled={!can}
                />
                {last && !last.pushed && !g?.operation && (
                  <SwitchRow label={t("forge.git.amend")} hint={last.message.split("\n")[0]} checked={amend} disabled={!can} onChange={(v) => (setAmend(v), setMessage(v ? last.message : ""))} />
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className="pill-red" disabled={!can || !message.trim() || run.isPending || (!amend && !staged.length)}>
                    {amend ? t("forge.git.amendDo") : t("git.commit", { n: staged.length })}
                  </button>
                  <button type="button" className="pill-line" disabled={!canPush || !message.trim() || !here || (!amend && !staged.length)} onClick={() => commit(true)}>
                    {t("forge.git.andPush")}
                  </button>
                  {writer && !amend && staged.length > 0 && (
                    <button type="button" className="pill-ghost" disabled={!can || write.isPending} onClick={() => write.mutate()}>
                      {t(write.isPending ? "git.writing" : "git.write")}
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>

          <div ref={detail} className="min-w-0 scroll-mt-20">
            {shown?.kind === "commit" ? (
              <CommitView key={shown.hash} repo={repo.name} hash={shown.hash} act={act} onClose={() => setShown(null)} />
            ) : shown?.kind === "file" ? (
              <Hunks key={`${shown.path}${shown.staged}`} repo={repo.name} path={shown.path} staged={shown.staged} act={act} busy={run.isPending} onClose={() => setShown(null)} />
            ) : shown ? (
              <DiffView title={shown.title} text={shown.text} onClose={() => setShown(null)} />
            ) : (
              <Graph commits={log.data ?? []} onOpen={(c) => void show({ kind: "commit", hash: c.hash })} />
            )}
          </div>
        </div>
      )}
      {asking && (
        <Confirm title={asking.title} action={asking.title} onYes={asking.run} onClose={() => setAsking(null)}>
          <p className="break-words">{asking.lead}</p>
        </Confirm>
      )}
      {pulling !== null && slug && <NewPull slug={slug} head={pulling} onClose={() => setPulling(null)} />}
    </>
  );
}

function FileList({
  title,
  files,
  can,
  actions,
  onOpen,
  all,
  empty,
}: {
  title: string;
  files: FileState[];
  can: boolean;
  actions: [string, string, (path: string) => void][];
  onOpen: (f: FileState) => void;
  all: [string, () => void] | null;
  empty?: string | null;
}) {
  return (
    <section>
      <header className="flex items-center justify-between border-b border-ink-700/80 pb-2 text-sm">
        <span className="font-semibold text-ivory-100">{title}</span>
        {all && can && (
          <button className="link -my-2 min-h-10" onClick={all[1]}>
            {all[0]}
          </button>
        )}
      </header>
      {empty && <p className="py-3 text-sm text-ivory-400">{empty}</p>}
      <ul className="max-h-72 overflow-y-auto">
        {files.map((f) => (
          <li key={f.path} className="group flex items-center gap-1 text-sm hover:bg-ink-800/50">
            <span
              className={`num w-6 shrink-0 text-xs ${f.code.includes("?") ? "text-sage-400" : f.code.includes("D") ? "text-crimson-400" : "text-ember-400"}`}
            >
              {f.code === "??" ? "N" : f.code.replace(/\./g, "").slice(0, 1)}
            </span>
            <button className="min-h-10 min-w-0 flex-1 truncate text-left text-ivory-200 lg:min-h-8" onClick={() => onOpen(f)} title={f.path}>
              {f.path}
            </button>
            {can &&
              actions.map(([sym, label, run]) => (
                <button
                  key={label}
                  className="grid size-10 place-items-center text-base text-ivory-400 opacity-0 hover:text-ivory-50 focus:opacity-100 group-hover:opacity-100 lg:size-8 [@media(hover:none)]:opacity-100"
                  onClick={() => run(f.path)}
                  aria-label={`${label} ${f.path}`}
                  title={label}
                >
                  {sym}
                </button>
              ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A unified diff, coloured line by line. */
export function DiffView({ title, text, onClose }: { title?: string; text: string; onClose?: () => void }) {
  const t = useT();
  return (
    <section className="overflow-hidden rounded-xl border border-ink-700 bg-ink-950">
      {title && (
      <header className="flex items-center gap-2 border-b border-ink-800 px-3 py-2 text-sm">
        <span className="truncate text-ivory-200">{title}</span>
        {onClose && (
          <button className="link -my-2 ml-auto min-h-10 shrink-0" onClick={onClose}>
            {t("git.backToGraph")}
          </button>
        )}
      </header>
      )}
      <pre className="num max-h-[65vh] overflow-auto text-[12.5px] leading-[1.55]">
        {text ? (
          text.split("\n").map((l, i) => (
            <div
              key={i}
              className={`whitespace-pre px-3 ${
                l.startsWith("+") && !l.startsWith("+++")
                  ? "bg-sage-500/10 text-sage-400"
                  : l.startsWith("-") && !l.startsWith("---")
                    ? "bg-crimson-500/10 text-crimson-300"
                    : l.startsWith("@@")
                      ? "text-ivory-500"
                      : /^(diff|index|\+\+\+|---|commit)/.test(l)
                        ? "text-ivory-400"
                        : "text-ivory-300"
              }`}
            >
              {l || " "}
            </div>
          ))
        ) : (
          <div className="p-3 text-ivory-500">{t("git.noDiff")}</div>
        )}
      </pre>
    </section>
  );
}

/** The commit graph: one lane per open line of history, merges drawn between lanes. */
export function Graph({ commits, onOpen }: { commits: Commit[]; onOpen: (c: Commit) => void }) {
  const t = useT();
  const rows = useMemo(() => {
    const lanes: (string | null)[] = [];
    return commits.map((c) => {
      let lane = lanes.indexOf(c.hash);
      if (lane < 0) {
        lane = lanes.indexOf(null);
        if (lane < 0) lane = lanes.length;
      }
      const before = [...lanes];
      // Other lanes waiting for this same commit join it here.
      const joins = before.map((h, i) => (h === c.hash && i !== lane ? i : -1)).filter((i) => i >= 0);
      for (const j of joins) lanes[j] = null;
      lanes[lane] = c.parents[0] ?? null;
      const forks: number[] = [];
      for (const p of c.parents.slice(1)) {
        let k = lanes.indexOf(p);
        if (k < 0) {
          k = lanes.indexOf(null);
          if (k < 0) k = lanes.length;
          lanes[k] = p;
        }
        forks.push(k);
      }
      while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop();
      return { c, lane, before, after: [...lanes], joins, forks };
    });
  }, [commits]);
  const W = 14;
  // A finger needs more room than a mouse.
  const H = useMemo(() => (matchMedia("(pointer: coarse)").matches ? 42 : 30), []);
  const colors = ["#D7263D", "#7CCBA8", "#EE8A3A", "#B5B0A8", "#F0707F", "#4FA884"];
  const width = Math.max(1, ...rows.map((r) => Math.max(r.before.length, r.after.length, r.lane + 1))) * W + 8;
  return (
    <section className="overflow-hidden rounded-xl border border-ink-700 bg-ink-900/40" aria-label={t("git.graph")}>
      <ul className="max-h-[70vh] overflow-y-auto">
        {rows.map(({ c, lane, before, after, joins, forks }) => (
          <li key={c.hash} className="flex items-center hover:bg-ink-800/50">
            <svg width={width} height={H} className="shrink-0" aria-hidden>
              {before.map(
                (h, i) =>
                  h && (
                    <line key={`b${i}`} x1={8 + i * W} y1={0} x2={8 + (joins.includes(i) ? lane : i) * W} y2={H / 2} stroke={colors[i % 6]} strokeWidth="1.6" />
                  ),
              )}
              {after.map(
                (h, i) =>
                  h && (
                    <line
                      key={`a${i}`}
                      x1={8 + (forks.includes(i) || i === lane ? lane : i) * W}
                      y1={H / 2}
                      x2={8 + i * W}
                      y2={H}
                      stroke={colors[i % 6]}
                      strokeWidth="1.6"
                    />
                  ),
              )}
              <circle cx={8 + lane * W} cy={H / 2} r={c.parents.length > 1 ? 4.5 : 3.5} fill={colors[lane % 6]} stroke="#0E0E10" strokeWidth="1.5" />
            </svg>
            <button style={{ height: H }} className="flex min-w-0 flex-1 items-center gap-2 pr-3 text-left text-sm" onClick={() => onOpen(c)}>
              {c.refs
                .filter((r) => !r.startsWith("origin/HEAD"))
                .map((r) => (
                  <span
                    key={r}
                    className={`num shrink-0 rounded px-1.5 text-[11px] ${r.startsWith("HEAD") ? "bg-crimson-900 text-crimson-200" : r.startsWith("tag:") ? "bg-ember-500/20 text-ember-400" : "bg-ink-800 text-ivory-300"}`}
                  >
                    {r.replace("HEAD -> ", "")}
                  </span>
                ))}
              <span className="truncate text-ivory-200">{c.subject}</span>
              <span className="ml-auto shrink-0 text-xs text-ivory-500">{fmtAgo(c.date)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
