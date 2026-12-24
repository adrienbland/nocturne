import type { LabSuggestion } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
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
import { Aside, BranchList, gitUrl, Halted, Hunks, useGitState } from "../forge/GitMore";
import { Recent } from "../forge/tree/Recent";
import { Tree } from "../forge/tree/Tree";
import { useCalendar, Year } from "../forge/Year";
import type { Source } from "../forge/tree/api";
import { tell } from "../realm/moments";
import { InRoom } from "../rooms/Room";
import { Shield } from "../forge/smith/Shield";
import { strike } from "../forge/smith/strike";
import "../forge/smith/smith.css";
import { useMinWidth } from "../../lib/ui";
import { Empty, LoadError, PageHeader, Skeleton, SwitchRow, Tabs } from "../ui";
import { AdminBar, useAdmin } from "./admin";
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
/** "/git?repo=…&file=…": straight to a repository, with the changes of one file. */
export function GitView() {
  const t = useT();
  const [, go] = useLocation();
  const asked = new URLSearchParams(useSearch());
  const calendar = useCalendar();
  const repos = useQuery({ queryKey: ["git", "repos"], queryFn: () => api<Repo[]>("/api/git/repos"), refetchInterval: 30_000, retry: false });
  const head = <PageHeader title={t("nav.git")} lead={t("server.git.lead")} />;
  if (repos.isError) return repos.error instanceof ApiError && repos.error.status < 500 ? <>{head}<LoadError onRetry={() => void repos.refetch()} /></> : <>{head}<Empty>{t("srv.noAgent")}</Empty></>;
  if (!repos.data) return <>{head}<Skeleton className="h-80" /></>;
  const repo = repos.data.find((r) => r.name === asked.get("repo"));
  if (repo) return <RepoView key={repo.name} repo={repo} file={asked.get("file")} onBack={() => go("/git")} />;
  return <Wall repos={repos.data} activity={calendar.data} />;
}

/** Every repository on the wall, those that wait first; what can be done to all of them at once. */
function Wall({ repos, activity }: { repos: Repo[]; activity?: Record<string, Record<string, number>> }) {
  const t = useT();
  const qc = useQueryClient();
  const admin = useAdmin();
  const waits = (r: Repo) => Number(r.dirty > 0 || r.ahead > 0 || r.behind > 0);
  const [order] = useState(() => [...repos].sort((a, b) => waits(b) - waits(a) || (Date.parse(b.last?.date ?? "") || 0) - (Date.parse(a.last?.date ?? "") || 0)).map((r) => r.name));
  const list = [...repos].sort((a, b) => (order.indexOf(a.name) + 1 || 99) - (order.indexOf(b.name) + 1 || 99));
  const [busy, setBusy] = useState<Record<string, "wait" | "done" | "bad">>({});
  const running = Object.values(busy).includes("wait");
  const ready = repos.filter((r) => r.remote && r.ahead > 0 && !r.behind);
  const linked = repos.filter((r) => r.remote);
  const moving = repos.filter((r) => r.dirty > 0).length;
  /** One repository after the other; one that refuses does not stop the rest. */
  const all = async (over: Repo[], one: (r: Repo) => Promise<unknown>) => {
    setBusy(Object.fromEntries(over.map((r) => [r.name, "wait"])));
    const good: Repo[] = [];
    for (const r of over) {
      const ok = await one(r).then(
        () => true,
        (e: unknown) => (toast(`${r.name} : ${e instanceof ApiError ? e.message.split("\n")[0] : String(e)}`, { tone: "err" }), false),
      );
      if (ok) good.push(r);
      setBusy((b) => ({ ...b, [r.name]: ok ? "done" : "bad" }));
    }
    setTimeout(() => (setBusy({}), void qc.invalidateQueries({ queryKey: ["git"] }), void qc.invalidateQueries({ queryKey: ["forge"] })), 900);
    return good;
  };
  const fetchAll = async () => {
    const good = await all(linked, (r) => api(`/api/git/${r.name}`, { body: { action: "fetch" } }));
    if (good.length) toast(t("smith.git.fetched", { n: good.length }));
  };
  const pushAll = async () => {
    const good = await all(ready, (r) => api<{ rpg?: Parameters<typeof emitXp>[0] }>(gitUrl(r.name), { body: { action: "push" } }).then((x) => x.rpg && emitXp(x.rpg)));
    if (!good.length) return;
    tell({ kind: "machine", what: "push", good: true });
    const n = good.reduce((a, r) => a + r.ahead, 0);
    strike({ title: t(n === 1 ? "smith.commit" : "smith.commits", { n }), line: good.length === 1 ? t("smith.sent.repo", { name: good[0]!.name }) : t("smith.sent.repos", { n: good.length }) });
  };
  return (
    <>
      <PageHeader title={t("nav.git")} lead={t("server.git.lead")} />
      {!admin.open && <AdminBar />}
      <section className="smith-wall night px-4 pb-6 pt-16 sm:px-6" aria-labelledby="git-wall">
        <h2 id="git-wall" className="sr-only">
          {t("smith.git.wall")}
        </h2>
        <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          <p className="mr-auto text-[15px] text-ivory-200">
            {[moving > 0 && t(moving === 1 ? "smith.git.moving1" : "smith.git.moving", { n: moving }), ready.length > 0 && t(ready.length === 1 ? "smith.git.ready1" : "smith.git.ready", { n: ready.length })].filter(Boolean).join(", ") || t("smith.git.quiet")}
          </p>
          <button className="pill-line" disabled={!admin.open || running || !linked.length} onClick={() => void fetchAll()}>
            <Icon name="refresh" className="size-4" /> {t("smith.git.fetchAll")}
          </button>
          {ready.length > 0 && (
            <button className="pill-red" disabled={!admin.open || running} onClick={() => void pushAll()}>
              {t("smith.git.pushAll", { n: ready.reduce((a, r) => a + r.ahead, 0) })}
            </button>
          )}
        </div>
        <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))] sm:gap-x-6">
          {list.map((r) => (
            <li key={r.name} className="smith-hung arrive pt-14 text-center">
              <div className="mx-auto max-w-[12rem] px-1">
                <Shield name={r.name} activity={activity?.[r.name]} hot={r.dirty > 0} bolts={r.ahead} busy={busy[r.name]} />
              </div>
              <h3 className="mt-3 break-words text-[17px]">
                <Link href={`/git?repo=${encodeURIComponent(r.name)}`} className="title text-ivory-50 after:absolute after:inset-0 after:z-[2] after:content-['']">
                  {r.name}
                </Link>
              </h3>
              <p className="mt-0.5 flex items-center justify-center gap-1.5 text-[13px] text-ivory-300">
                <Icon name="branch" className="size-3.5 shrink-0 text-ivory-500" />
                <span className="min-w-0 truncate">{r.branch === "(detached)" ? t("forge.detached") : (r.branch ?? "?")}</span>
              </p>
              <p className="mt-1 text-[13px] leading-snug text-ivory-400">
                {r.dirty || r.ahead || r.behind ? (
                  <span className="text-ember-400">{[r.dirty > 0 && t("git.dirty", { n: r.dirty }), r.ahead > 0 && t("forge.git.ahead", { n: r.ahead }), r.behind > 0 && t("forge.behind", { n: r.behind })].filter(Boolean).join(", ")}</span>
                ) : (
                  t("git.clean")
                )}
                {!r.remote && <span className="block">{t("git.noRemote")}</span>}
              </p>
              {r.last && (
                <p className="mt-1.5 text-[13px] leading-snug text-ivory-400" title={r.last.subject}>
                  <span className="line-clamp-2 text-ivory-200">{r.last.subject}</span>
                  {fmtAgo(r.last.date)}
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>
      <div className="mt-12">
        <Year title={<h2 className="title mb-4 text-[19px] text-ivory-50">{t("smith.git.year")}</h2>} />
      </div>
      {admin.open && (
        <div className="mt-12">
          <AdminBar />
        </div>
      )}
    </>
  );
}

/** What the first Git routes do; the rest goes to the fuller ones. */
const PLAIN = new Set(["stage", "unstage", "discard", "commit", "checkout", "fetch"]);
type Shown = { kind: "file"; path: string; staged: boolean } | { kind: "text"; title: string; text: string } | null;

function RepoView({ repo, file, onBack }: { repo: Repo; file: string | null; onBack: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const admin = useAdmin();
  const [, go] = useLocation();
  const [tab, setTab] = useTab(["work", "tree", "branches", "aside"] as const, file ? "work" : "tree");
  const status = useQuery({ queryKey: ["git", repo.name, "status"], queryFn: () => api<Repo & { files: FileState[] }>(`/api/git/${repo.name}/status`), refetchInterval: 15_000 });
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
  // Git answers at the top of the page: far down in a tree, it is said where one is.
  const far = () => window.scrollY > 320;
  const run = useMutation({
    mutationFn: (b: { action: string } & Record<string, unknown>) =>
      api<{ output: string; rpg?: Parameters<typeof emitXp>[0] }>(PLAIN.has(b.action) ? `/api/git/${repo.name}` : gitUrl(repo.name), { body: b }),
    onSuccess: (r, b) => {
      if (b.action === "commit" && idea.current) (void api(`/api/lab/suggestions/${idea.current}`, { body: { verdict: "kept", final: String(b.message) } }).catch(() => undefined), (idea.current = null));
      setOutput(r.output.trim() ? { text: r.output.trim(), bad: false } : null);
      if (r.rpg) emitXp(r.rpg);
      if (b.action === "push") {
        tell({ kind: "machine", what: "push", good: true });
        const n = sending.current;
        if (n) strike({ title: t(n === 1 ? "smith.commit" : "smith.commits", { n }), line: t("smith.sent.branch", { branch: status.data?.branch ?? "" }) });
      }
      if (b.action === "commit" || b.action === "amend") (setMessage(""), setAmend(false), setShown(null));
      if (far()) toast(t("tree.done"));
    },
    onError: (e) => {
      const text = e instanceof ApiError ? e.message : String(e);
      tell({ kind: "machine", what: "git", good: false });
      setOutput({ text, bad: true });
      if (far()) toast(text.split("\n")[0]!, { tone: "err" });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["git"] }),
  });
  // How many leave with the next push: counted before, and with the commit just made.
  const sending = useRef(0);
  sending.current = (status.data?.ahead ?? 0) || (run.isPending ? sending.current : 0);
  // One command at a time: Git locks the repository. A chain stops at its first failure.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const act = (...list: ({ action: string } & Record<string, unknown>)[]) => {
    queue.current = queue.current.then(async () => {
      for (const b of list) await run.mutateAsync(b);
    }).catch(() => undefined);
  };
  const show = async (s: Shown | { kind: "diff"; title: string; query: string }) => {
    if (!admin.open && s) return void toast(t("git.readOnly"), { tone: "info" });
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
  const wide = useMinWidth(768);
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
  const source: Source = { kind: "local", name: repo.name, ...(slug ? { web: (h: string) => `https://github.com/${slug}/commit/${h}` } : {}) };
  const start = new URLSearchParams(useSearch()).get("commit");
  const openCommit = (h: string) => go(`/git?repo=${encodeURIComponent(repo.name)}&commit=${h}`);
  const commit = (push: boolean) => (push && (sending.current = (status.data?.ahead ?? 0) + (amend ? 0 : 1)), act(amend ? { action: "amend", message } : { action: "commit", message }, ...(push ? [{ action: "push" }] : [])));

  return (
    <>
      <InRoom>
        <header className="room-low-words flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <button className="pill-ghost size-10 shrink-0 px-0 max-sm:-ml-2" aria-label={t("git.all")} title={t("git.all")} onClick={onBack}>
              <Icon name="back" className="size-[18px]" />
            </button>
            <span className="shrink-0" data-act>
              <Logo kind="project" name={repo.name} size={wide ? 52 : 40} pick />
            </span>
            <h1 className={`display min-w-0 break-words ${repo.name.length > 14 ? "text-[clamp(1.5rem,3.4vw,2.6rem)]" : "text-[clamp(1.9rem,4.6vw,3.5rem)]"}`}>{repo.name}</h1>
          </div>
        </header>
      </InRoom>
      {!can && <AdminBar />}
      <div className="smith-bar mb-6 flex flex-wrap items-center gap-2">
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
          ["tree", t("tree.tab")],
          ["work", `${t("forge.git.tab.work")}${files.length ? ` (${files.length})` : ""}`],
          ["branches", `${t("forge.branches")}${local.length ? ` (${local.length})` : ""}`],
          ["aside", `${t("forge.git.tab.aside")}${g?.stashes.length ? ` (${g.stashes.length})` : ""}`],
        ]}
      />
      {tab === "tree" && <Tree key={start ?? ""} source={source} start={start} here={{ dirty: files.length, act, onWork: () => setTab("work"), onPull: slug ? setPulling : null }} />}
      {tab !== "work" && tab !== "tree" && !g && (state.isError ? <p className="text-sm text-ivory-300">{state.error.message}</p> : <Skeleton className="h-48" />)}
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
            {shown?.kind === "file" ? (
              <Hunks key={`${shown.path}${shown.staged}`} repo={repo.name} path={shown.path} staged={shown.staged} act={act} busy={run.isPending} onClose={() => setShown(null)} />
            ) : shown ? (
              <DiffView title={shown.title} text={shown.text} onClose={() => setShown(null)} />
            ) : (
              <Recent source={source} dirty={files.length} onOpen={openCommit} />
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
