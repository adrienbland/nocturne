import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { askText, toast } from "../../lib/menu";
import { emitXp } from "../../lib/xp";
import { useAdmin } from "./admin";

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

const ago = (iso: string) => {
  const d = (Date.now() - Date.parse(iso)) / 1000;
  if (d < 3600) return `${Math.max(1, Math.round(d / 60))} min`;
  if (d < 86400) return `${Math.round(d / 3600)} h`;
  return `${Math.round(d / 86400)} j`;
};

export function GitView() {
  const t = useT();
  const repos = useQuery({ queryKey: ["git", "repos"], queryFn: () => api<Repo[]>("/api/git/repos"), refetchInterval: 30_000, retry: false });
  const [open, setOpen] = useState<string | null>(null);
  if (repos.isError) return <p className="text-ivory-400">{t("srv.noAgent")}</p>;
  if (!repos.data) return <div className="h-48 animate-pulse rounded-2xl bg-ink-900" />;
  const repo = repos.data.find((r) => r.name === open);
  if (repo) return <RepoView repo={repo} onBack={() => setOpen(null)} />;
  return (
    <>
      <Heatmap />
      <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {repos.data.map((r) => (
          <button
            key={r.name}
            onClick={() => setOpen(r.name)}
            className="rounded-xl border border-ink-700 bg-ink-900/60 p-4 text-left transition-colors hover:border-ivory-400"
          >
            <span className="flex items-baseline gap-2">
              <span className="title truncate text-lg text-ivory-50">{r.name}</span>
              <span className="num ml-auto shrink-0 rounded bg-ink-800 px-1.5 py-0.5 text-xs text-ivory-300">{r.branch ?? "?"}</span>
            </span>
            <span className="mt-2 flex flex-wrap gap-x-3 text-xs">
              {r.dirty ? <span className="text-ember-400">{t("git.dirty", { n: r.dirty })}</span> : <span className="text-sage-400">{t("git.clean")}</span>}
              {r.ahead > 0 && <span className="text-ivory-300">↑{r.ahead}</span>}
              {r.behind > 0 && <span className="text-ivory-300">↓{r.behind}</span>}
              {!r.remote && <span className="text-ivory-500">{t("git.noRemote")}</span>}
            </span>
            {r.last && (
              <span className="mt-3 block truncate text-sm text-ivory-400">
                {r.last.subject} <span className="text-ivory-600">· {ago(r.last.date)}</span>
              </span>
            )}
          </button>
        ))}
      </div>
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
      <div className="overflow-x-auto">
        <div className="flex w-max gap-[3px]">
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

function RepoView({ repo, onBack }: { repo: Repo; onBack: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const admin = useAdmin();
  const status = useQuery({ queryKey: ["git", repo.name, "status"], queryFn: () => api<Repo & { files: FileState[] }>(`/api/git/${repo.name}/status`) });
  const log = useQuery({ queryKey: ["git", repo.name, "log"], queryFn: () => api<Commit[]>(`/api/git/${repo.name}/log?n=150`) });
  const branches = useQuery({
    queryKey: ["git", repo.name, "branches"],
    queryFn: () => api<{ name: string; current: boolean; upstream: string | null }[]>(`/api/git/${repo.name}/branches`),
  });
  const [diff, setDiff] = useState<{ title: string; text: string } | null>(null);
  const [message, setMessage] = useState("");
  const [output, setOutput] = useState("");
  const act = useMutation({
    mutationFn: (b: { action: string; files?: string[]; message?: string; ref?: string; setUpstream?: boolean }) =>
      api<{ output: string; rpg?: Parameters<typeof emitXp>[0] }>(`/api/git/${repo.name}`, { body: b }),
    onSuccess: (r, b) => {
      setOutput(r.output.trim());
      if (r.rpg) emitXp(r.rpg);
      if (b.action === "commit") setMessage("");
      void qc.invalidateQueries({ queryKey: ["git"] });
    },
    onError: (e) => setOutput(e instanceof ApiError ? e.message : String(e)),
  });
  const showDiff = async (title: string, q: string) => {
    try {
      setDiff({ title, text: (await api<{ text: string }>(`/api/git/${repo.name}/diff?${q}`)).text });
    } catch (e) {
      toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });
    }
  };
  const files = status.data?.files ?? [];
  const staged = files.filter((f) => f.staged);
  const unstaged = files.filter((f) => f.unstaged);
  const can = admin.open;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button className="pill-ghost h-9 px-3 text-sm" onClick={onBack}>
          ← {t("git.all")}
        </button>
        <h3 className="title text-2xl text-ivory-50">{repo.name}</h3>
        <select
          className="field h-9 w-auto py-0 text-sm"
          value={status.data?.branch ?? ""}
          disabled={!can}
          onChange={(e) => act.mutate({ action: "checkout", ref: e.target.value })}
          aria-label={t("git.branch")}
        >
          {(branches.data ?? [])
            .filter((b) => !b.name.startsWith("origin/"))
            .map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
        </select>
        <div className="ml-auto flex flex-wrap gap-1.5">
          {(
            [
              ["fetch", t("git.fetch")],
              ["pull", t("git.pull")],
              ["push", `${t("git.push")}${status.data?.ahead ? ` ↑${status.data.ahead}` : ""}`],
              ["stash", t("git.stash")],
              ["stash-pop", t("git.stashPop")],
            ] as const
          ).map(([a, label]) => (
            <button
              key={a}
              className="pill-line h-9 px-3 text-sm"
              disabled={!can || act.isPending}
              onClick={() => act.mutate({ action: a, setUpstream: a === "push" && !branches.data?.find((b) => b.current)?.upstream })}
            >
              {label}
            </button>
          ))}
          <button
            className="pill-ghost h-9 px-3 text-sm"
            disabled={!can}
            onClick={async () => {
              const ref = await askText({ title: t("git.newBranch"), value: "" });
              if (ref?.trim()) act.mutate({ action: "branch", ref: ref.trim() });
            }}
          >
            + {t("git.branch")}
          </button>
          <button
            className="pill-ghost h-9 px-3 text-sm"
            disabled={!can}
            onClick={async () => {
              const ref = await askText({ title: t("git.mergeInto", { branch: status.data?.branch ?? "" }), value: "" });
              if (ref?.trim()) act.mutate({ action: "merge", ref: ref.trim() });
            }}
          >
            {t("git.merge")}
          </button>
        </div>
      </div>
      {!can && <p className="mb-4 text-sm text-ivory-500">{t("git.readOnly")}</p>}
      {output && (
        <pre className="num mb-4 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-ink-700 bg-ink-950 p-3 text-xs text-ivory-300">
          {output}
        </pre>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="space-y-4">
          <FileList
            title={t("git.staged", { n: staged.length })}
            files={staged}
            can={can}
            actions={[["−", t("git.unstage"), (p) => act.mutate({ action: "unstage", files: [p] })]]}
            onOpen={(f) => void showDiff(f.path, `staged=1&path=${encodeURIComponent(f.path)}`)}
            all={staged.length ? [t("git.unstageAll"), () => act.mutate({ action: "unstage" })] : null}
          />
          <FileList
            title={t("git.changes", { n: unstaged.length })}
            files={unstaged}
            can={can}
            actions={[
              ["+", t("git.stage"), (p) => act.mutate({ action: "stage", files: [p] })],
              ["↺", t("git.discard"), (p) => confirm(t("git.discardConfirm", { file: p })) && act.mutate({ action: "discard", files: [p] })],
            ]}
            onOpen={(f) => void showDiff(f.path, `path=${encodeURIComponent(f.path)}`)}
            all={unstaged.length ? [t("git.stageAll"), () => act.mutate({ action: "stage" })] : null}
          />
          <form
            className="rounded-xl border border-ink-700 bg-ink-900/50 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              act.mutate({ action: "commit", message });
            }}
          >
            <label htmlFor="commit-msg" className="sr-only">
              {t("git.message")}
            </label>
            <textarea
              id="commit-msg"
              className="field min-h-20 w-full resize-y text-sm"
              placeholder={t("git.messageHint")}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={!can}
            />
            <button className="pill-red mt-2 h-9 px-4 text-sm" disabled={!can || !staged.length || !message.trim() || act.isPending}>
              {t("git.commit", { n: staged.length })}
            </button>
          </form>
        </div>

        <div className="min-w-0">
          {diff ? (
            <DiffView title={diff.title} text={diff.text} onClose={() => setDiff(null)} />
          ) : (
            <Graph commits={log.data ?? []} onOpen={(c) => (can ? void showDiff(c.subject, `commit=${c.hash}`) : toast(t("git.readOnly")))} />
          )}
        </div>
      </div>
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
}: {
  title: string;
  files: FileState[];
  can: boolean;
  actions: [string, string, (path: string) => void][];
  onOpen: (f: FileState) => void;
  all: [string, () => void] | null;
}) {
  return (
    <section className="rounded-xl border border-ink-700 bg-ink-900/50">
      <header className="flex items-center justify-between border-b border-ink-800 px-3 py-2 text-sm">
        <span className="text-ivory-300">{title}</span>
        {all && can && (
          <button className="text-xs text-ivory-400 hover:text-ivory-100" onClick={all[1]}>
            {all[0]}
          </button>
        )}
      </header>
      <ul className="max-h-64 overflow-y-auto py-1">
        {files.map((f) => (
          <li key={f.path} className="group flex items-center gap-2 px-3 py-1 text-sm hover:bg-ink-800/50">
            <span
              className={`num w-6 shrink-0 text-xs ${f.code.includes("?") ? "text-sage-400" : f.code.includes("D") ? "text-crimson-400" : "text-ember-400"}`}
            >
              {f.code === "??" ? "N" : f.code.replace(/\./g, "").slice(0, 1)}
            </span>
            <button className="min-w-0 flex-1 truncate text-left text-ivory-200" onClick={() => onOpen(f)} title={f.path}>
              {f.path}
            </button>
            {can &&
              actions.map(([sym, label, run]) => (
                <button
                  key={label}
                  className="px-1 text-ivory-500 opacity-0 hover:text-ivory-100 focus:opacity-100 group-hover:opacity-100"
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
export function DiffView({ title, text, onClose }: { title: string; text: string; onClose?: () => void }) {
  const t = useT();
  return (
    <section className="overflow-hidden rounded-xl border border-ink-700 bg-ink-950">
      <header className="flex items-center gap-2 border-b border-ink-800 px-3 py-2 text-sm">
        <span className="truncate text-ivory-200">{title}</span>
        {onClose && (
          <button className="ml-auto text-ivory-500 hover:text-ivory-100" onClick={onClose}>
            {t("git.backToGraph")}
          </button>
        )}
      </header>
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
  const H = 30;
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
            <button className="flex min-w-0 flex-1 items-center gap-2 pr-3 text-left text-sm" onClick={() => onOpen(c)}>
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
              <span className="ml-auto shrink-0 text-xs text-ivory-600">{ago(c.date)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
