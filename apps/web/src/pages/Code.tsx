import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { RepoEditor } from "../components/code/RepoEditor";
import { RunHistory, runsKey } from "../components/code/RunHistory";
import { TEMPLATES, type Template } from "../components/code/templates";
import { MenuButton } from "../components/ContextMenu";
import { Icon } from "../components/Icon";
import { Confirm } from "../components/server/kit";
import { Head } from "../components/forge/smith/Head";
import "../components/forge/smith/smith.css";
import { Empty, PageHeader, Skeleton } from "../components/ui";
import { useT } from "../i18n";
import { api, ApiError } from "../lib/api";
import { fmtAgo } from "../lib/date";
import { askText, toast } from "../lib/menu";

const CodeEditor = lazy(() => import("../components/code/Editor").then((m) => ({ default: m.CodeEditor })));

/** The in-app editor: code projects (imported from a course or started empty), run in a sandbox. */

type Lang = "python" | "node" | "bash" | "powershell";
interface Project {
  id: string;
  name: string;
  lang: Lang;
  entry: string;
  source: string | null;
  updatedAt: string;
}
interface ProjectList {
  projects: Project[];
  canRun: boolean;
  runner: boolean;
  twoFactor: boolean;
}
interface RunResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  truncated?: boolean;
  ms: number;
}

const LANGS: [Lang, string][] = [
  ["python", "Python 3.12"],
  ["node", "Node.js 22"],
  ["bash", "Bash"],
  ["powershell", "PowerShell 7"],
];
const langLabel = (l: Lang) => LANGS.find(([k]) => k === l)?.[1] ?? l;
const runnable = (l: Lang, p: string) => ({ python: /\.py$/i, node: /\.(m|c)?js$/i, bash: /\.(sh|bash)$/i, powershell: /\.ps1$/i })[l].test(p);

const useProjects = () => useQuery({ queryKey: ["code"], queryFn: () => api<ProjectList>("/api/code/projects") });

/** Opens a course file (or zip) in the editor: makes a project from it and goes there. */
export async function openInEditor(root: "courses" | "vault", path: string, name: string, go: (to: string) => void) {
  try {
    const r = await api<{ project: Project; skipped: number }>("/api/code/projects", { body: { name: name.replace(/\.[^.]+$/, ""), from: { root, path } } });
    go(`/code/${r.project.id}`);
  } catch (e) {
    toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });
  }
}

/** "/code": the playground. "/code?repo=…&file=…": the files of a project on the server. */
export function CodePage() {
  const q = new URLSearchParams(useSearch());
  const repo = q.get("repo");
  return repo && /^[\w.-]+$/.test(repo) ? <RepoEditor key={repo} repo={repo} file={q.get("file")} /> : <Playground />;
}

/** "app:src/main.py": copied from a project of the server. */
const fromRepo = (source: string | null) => /^([\w.-]+):(.+)$/.exec(source ?? "");

function Playground() {
  const t = useT();
  const q = useProjects();
  const [, go] = useLocation();
  const create = useMutation({
    mutationFn: (b: { name: string; lang: Lang }) => api<{ project: Project }>("/api/code/projects", { body: b }),
    onSuccess: (r) => go(`/code/${r.project.id}`),
  });
  const newProject = async (lang: Lang) => {
    const name = await askText({ title: t("code.newTitle", { lang: langLabel(lang) }), value: t("code.untitled") });
    if (name?.trim()) create.mutate({ name: name.trim(), lang });
  };
  const fromTemplate = useMutation({
    mutationFn: async (x: Template) => {
      const { project } = await api<{ project: Project }>("/api/code/projects", { body: { name: t(x.id), lang: x.lang } });
      for (const [path, content] of Object.entries(x.files)) await api(`/api/code/projects/${project.id}/file`, { method: "PUT", body: { path, content } });
      await api(`/api/code/projects/${project.id}`, { method: "PATCH", body: { entry: x.entry } });
      if (x.stdin) sessionStorage.setItem(`code.stdin.${project.id}`, x.stdin);
      return project.id;
    },
    onSuccess: (id) => go(`/code/${id}`),
    onError: (e) => toast(e instanceof ApiError ? e.message : String(e), { tone: "err" }),
  });
  const d = q.data;
  const [words, setWords] = useState("");
  const asked = words.trim().toLowerCase();
  const shown = (d?.projects ?? []).filter((p) => `${p.name} ${p.source ?? ""}`.toLowerCase().includes(asked)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <>
      <PageHeader title={t("code.title")} lead={t("code.lead")} />
      {d && !d.canRun && <RunGate twoFactor={d.twoFactor} runner={d.runner} />}

      {d && d.projects.length > 0 && (
        <section className="mb-12" aria-labelledby="code-bench">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h2 id="code-bench" className="title mr-auto text-[19px] text-ivory-50">
              {t("code.projects")}
            </h2>
            {d.projects.length > 8 && <input className="field w-auto max-sm:w-full" type="search" aria-label={t("smith.code.find")} placeholder={t("smith.code.find")} value={words} onChange={(e) => setWords(e.target.value)} />}
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {shown.map((p, i) => (
              <li key={p.id} className={`smith-hook night arrive ${i === 0 && !words ? "md:col-span-2 md:min-h-[6.5rem]" : ""}`}>
                <Link href={`/code/${p.id}`} className="flex min-w-0 flex-1 items-center gap-4 py-2 pr-4 after:absolute after:inset-0 after:content-['']">
                  <span className={`smith-die ${i === 0 && !words ? "text-xl md:!h-[4.6rem] md:!w-[4.6rem]" : ""}`}>{EXT[p.lang]}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`title block truncate text-ivory-50 ${i === 0 && !words ? "text-[clamp(1.3rem,3vw,2rem)]" : "text-[17px]"}`} data-carry>
                      {p.name}
                    </span>
                    <span className="block truncate text-[13px] text-ivory-300">{p.source?.replace(":", " : ") ?? t("code.fromScratch")}</span>
                  </span>
                  <span className="shrink-0 text-[13px] text-ivory-300">{fmtAgo(p.updatedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
          {!shown.length && <p className="py-4 text-sm text-ivory-400">{t("smith.code.nothing")}</p>}
        </section>
      )}
      {!d && <Skeleton className="mb-12 h-32" />}

      <section aria-labelledby="code-new">
        <h2 id="code-new" className="title mb-4 text-[19px] text-ivory-50">
          {t("code.start")}
        </h2>
        {d && !d.projects.length && <p className="voice mb-5 max-w-[48ch] text-[17px] text-ivory-300">{t("smith.code.empty")}</p>}
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {LANGS.map(([l, label]) => (
            <li key={l}>
              <button className="smith-block night arrive" data-lang={l} disabled={create.isPending} onClick={() => void newProject(l)}>
                <span className="smith-block-ext">{EXT[l]}</span>
                <span className="text-[15px] font-semibold">{label}</span>
              </button>
            </li>
          ))}
        </ul>
        <h3 className="title mb-4 mt-10 text-[17px] text-ivory-50">{t("forge.tpl")}</h3>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TEMPLATES.map((x) => (
            <li key={x.id}>
              <button className="smith-mould night arrive" disabled={fromTemplate.isPending} onClick={() => fromTemplate.mutate(x)}>
                <span className="smith-cavity" aria-hidden="true">
                  {Object.keys(x.files)
                    .slice(0, 4)
                    .map((f, i) => (
                      <i key={f} style={{ width: `${88 - i * 17}%` }} />
                    ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold leading-snug text-ivory-50">{t(x.id)}</span>
                  <span className="mt-0.5 block text-[13px] text-ivory-300">
                    {langLabel(x.lang)}, {t(Object.keys(x.files).length === 1 ? "forge.files.one" : "forge.files.many", { n: Object.keys(x.files).length })}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-7 max-w-[70ch] text-sm leading-relaxed text-ivory-400">
          {t("forge.tpl.repo")} {t("code.importHint")}
        </p>
      </section>
    </>
  );
}

const EXT: Record<Lang, string> = { python: ".py", node: ".js", bash: ".sh", powershell: ".ps1" };

function RunGate({ twoFactor, runner }: { twoFactor: boolean; runner: boolean }) {
  const t = useT();
  return (
    <div className="smith-line mb-8 flex flex-wrap items-center gap-4 py-3.5 pl-6 pr-4" data-tone="running">
      <p className="min-w-0 flex-1 text-sm text-ivory-200">{!runner ? t("code.noRunner") : t("code.need2fa")}</p>
      {runner && !twoFactor && (
        <Link href="/settings#tfa" className="pill-line">
          {t("code.go2fa")}
        </Link>
      )}
    </div>
  );
}

/* ── The workspace ───────────────────────────────────── */

export function CodeWorkspace({ id }: { id: string }) {
  const t = useT();
  const qc = useQueryClient();
  const list = useProjects();
  const [, go] = useLocation();
  const q = useQuery({ queryKey: ["code", id], queryFn: () => api<{ project: Project; files: Record<string, string> }>(`/api/code/projects/${id}`) });
  const [files, setFiles] = useState<Record<string, string> | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [open, setOpen] = useState<string[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [stdin, setStdin] = useState(() => sessionStorage.getItem(`code.stdin.${id}`) ?? "");
  const [showStdin, setShowStdin] = useState(Boolean(stdin));
  useEffect(() => sessionStorage.setItem(`code.stdin.${id}`, stdin), [id, stdin]);
  const [result, setResult] = useState<RunResult | { error: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [panel, setPanel] = useState<"console" | "history" | "grade" | "oral">("console");
  const [asking, setAsking] = useState<{ project: true } | { file: string } | null>(null);
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const timers = useRef(new Map<string, number>());
  /** Another set of files was put back: the editors are made anew. */
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (q.data && files === null) {
      setFiles(q.data.files);
      setProject(q.data.project);
      const first = q.data.files[q.data.project.entry] !== undefined ? q.data.project.entry : Object.keys(q.data.files)[0];
      if (first) (setOpen([first]), setActive(first));
    }
  }, [q.data, files]);

  const waiting = useRef(new Map<string, string>());
  const send = useCallback(
    async (path: string) => {
      const content = waiting.current.get(path);
      window.clearTimeout(timers.current.get(path));
      if (content === undefined) return;
      waiting.current.delete(path);
      try {
        await api(`/api/code/projects/${id}/file`, { method: "PUT", body: { path, content } });
        if (!waiting.current.has(path)) setDirty((d) => ((d = new Set(d)), d.delete(path), d));
      } catch (e) {
        if (!waiting.current.has(path)) waiting.current.set(path, content);
        toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });
      }
    },
    [id],
  );
  const flush = useCallback(() => Promise.all([...waiting.current.keys()].map(send)), [send]);
  const save = useCallback(
    (path: string, content: string) => {
      window.clearTimeout(timers.current.get(path));
      setDirty((d) => new Set(d).add(path));
      waiting.current.set(path, content);
      timers.current.set(path, window.setTimeout(() => void send(path), 700));
    },
    [send],
  );
  // Leaving the page in the middle of a word loses nothing.
  useEffect(() => () => void flush(), [flush]);

  const patch = (b: Partial<Pick<Project, "name" | "lang" | "entry">>) => {
    setProject((p) => (p ? { ...p, ...b } : p));
    void api(`/api/code/projects/${id}`, { method: "PATCH", body: b }).then(() => qc.invalidateQueries({ queryKey: ["code"] }));
  };

  const openFile = (p: string) => {
    setOpen((o) => (o.includes(p) ? o : [...o, p]));
    setActive(p);
  };
  const closeFile = (p: string) => {
    setOpen((o) => {
      const next = o.filter((x) => x !== p);
      if (active === p) setActive(next[next.length - 1] ?? null);
      return next;
    });
  };

  const run = useCallback(async () => {
    if (!files || !project || running) return;
    setRunning(true);
    setResult(null);
    try {
      const r = await api<RunResult>("/api/code/run", { body: { lang: project.lang, entry: project.entry, files, stdin } });
      setResult(r);
      // The history keeps the files the server has: what is being typed goes first.
      await flush();
      void api(`/api/forge/code/${id}/runs`, {
        body: { lang: project.lang, entry: project.entry, stdin, exitCode: r.exitCode, ms: Math.round(r.ms), output: (r.stdout + (r.stderr ? `\n${r.stderr}` : "")).slice(0, 200_000) },
      }).then(() => qc.invalidateQueries({ queryKey: runsKey(id) }), () => undefined);
    } catch (e) {
      setResult({ error: e instanceof ApiError ? e.message : String(e) });
    } finally {
      setRunning(false);
    }
  }, [files, project, running, stdin, id, qc, flush]);

  const newFile = async () => {
    const name = await askText({
      title: t("code.newFile"),
      value: active?.includes("/") ? active.slice(0, active.lastIndexOf("/") + 1) : "",
      label: t("code.pathLabel"),
    });
    const p = name?.trim().replace(/^\/+/, "");
    if (!p || !files) return;
    if (files[p] !== undefined) return openFile(p);
    setFiles({ ...files, [p]: "" });
    save(p, "");
    openFile(p);
  };
  const deleteFile = async (p: string) => {
    if (!files) return;
    window.clearTimeout(timers.current.get(p));
    waiting.current.delete(p);
    const { [p]: _, ...rest } = files;
    setFiles(rest);
    closeFile(p);
    await api(`/api/code/projects/${id}/file?path=${encodeURIComponent(p)}`, { method: "DELETE" }).catch(() => undefined);
  };
  const renameFile = async (p: string) => {
    const to = (await askText({ title: t("forge.rename"), value: p, label: t("code.pathLabel") }))?.trim().replace(/^\/+/, "");
    if (!to || to === p || !files) return;
    if (files[to] !== undefined) return void toast(t("forge.files.taken"), { tone: "err" });
    const { [p]: content = "", ...rest } = files;
    try {
      await api(`/api/code/projects/${id}/file`, { method: "PUT", body: { path: to, content } });
    } catch (e) {
      return void toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });
    }
    setFiles({ ...rest, [to]: content });
    setOpen((o) => o.map((x) => (x === p ? to : x)));
    setActive(to);
    if (project?.entry === p) patch({ entry: to });
    window.clearTimeout(timers.current.get(p));
    waiting.current.delete(p);
    setDirty((d) => ((d = new Set(d)), d.delete(p), d));
    await api(`/api/code/projects/${id}/file?path=${encodeURIComponent(p)}`, { method: "DELETE" }).catch(() => undefined);
  };
  const restore = async (old: Record<string, string>, run: { entry: string; stdin: string }) => {
    if (!files) return;
    for (const [p, c] of Object.entries(old)) if (files[p] !== c) save(p, c);
    for (const p of Object.keys(files)) if (old[p] === undefined) await deleteFile(p);
    setFiles(old);
    setStdin(run.stdin);
    patch({ entry: run.entry });
    setVersion((v) => v + 1);
    const first = old[run.entry] !== undefined ? run.entry : Object.keys(old)[0];
    if (first) (setOpen([first]), setActive(first));
    setPanel("console");
    toast(t("forge.runs.restored"));
  };
  const publish = async () => {
    if (!project || !files) return;
    const name = await askText({
      title: t("code.publishTitle"),
      value: project.name
        .toLowerCase()
        .replace(/[^\w.-]+/g, "-")
        .replace(/^-+|-+$/g, ""),
      label: t("code.publishLabel"),
    });
    if (!name?.trim()) return;
    try {
      const r = await api<{ url: string }>("/api/github", { body: { action: "publish", name: name.trim(), files, message: `${project.name} (depuis Nocturne)`, private: true } });
      toast(t("code.published", { url: r.url }));
    } catch (e) {
      toast(e instanceof ApiError ? ((e.body as { needsAdmin?: boolean })?.needsAdmin ? t("admin.gateTitle") : e.message) : String(e), { tone: "err" });
    }
  };
  const deleteProject = async () => {
    try {
      await api(`/api/code/projects/${id}`, { method: "DELETE" });
      await api(`/api/forge/code/${id}/runs`, { method: "DELETE" }).catch(() => undefined);
    } catch (e) {
      return void toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });
    }
    waiting.current.clear();
    await qc.invalidateQueries({ queryKey: ["code"] });
    go("/code");
  };

  const again = async () => {
    if (!project || !files) return;
    try {
      const r = await api<{ project: Project }>("/api/code/projects", { body: { name: t("smith.code.copyName", { name: project.name }).slice(0, 80), lang: project.lang } });
      for (const [path, content] of Object.entries(files)) await api(`/api/code/projects/${r.project.id}/file`, { method: "PUT", body: { path, content } });
      await api(`/api/code/projects/${r.project.id}`, { method: "PATCH", body: { entry: project.entry } });
      if (stdin) sessionStorage.setItem(`code.stdin.${r.project.id}`, stdin);
      await qc.invalidateQueries({ queryKey: ["code"] });
      toast(t("smith.code.copied"));
      go(`/code/${r.project.id}`);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });
    }
  };

  const back = <Head name={project?.name ?? t("code.title")} back={t("code.title")} onBack={() => go("/code")} mark={<span className="smith-die">{EXT[project?.lang ?? "python"]}</span>} onRename={project ? { label: t("code.rename"), run: () => void askText({ title: t("code.rename"), value: project.name }).then((n) => n?.trim() && patch({ name: n.trim() })) } : undefined} />;
  if (q.isError)
    return (
      <>
        {back}
        <Empty>{t("code.notFound")}</Empty>
      </>
    );
  if (!files || !project)
    return (
      <>
        {back}
        <Skeleton className="h-[70vh]" />
      </>
    );
  const paths = Object.keys(files).sort();
  const canRun = list.data?.canRun ?? false;
  const entries = paths.filter((p) => runnable(project.lang, p));
  const origin = fromRepo(project.source);

  return (
    <div className="flex min-h-[560px] flex-col lg:h-[calc(100dvh-7rem)]">
      {back}
      {/* Top bar */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="code-lang">
          {t("code.lang")}
        </label>
        <select id="code-lang" className="field h-9 w-auto py-0 text-sm" value={project.lang} onChange={(e) => patch({ lang: e.target.value as Lang })}>
          {LANGS.map(([l, label]) => (
            <option key={l} value={l}>
              {label}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="code-entry">
          {t("code.entry")}
        </label>
        <select
          id="code-entry"
          className="field h-9 w-auto max-w-[14rem] py-0 text-sm"
          value={project.entry}
          onChange={(e) => patch({ entry: e.target.value })}
        >
          {!entries.includes(project.entry) && <option value={project.entry}>{project.entry}</option>}
          {entries.map((p) => (
            <option key={p} value={p}>
              {t("code.runs", { file: p })}
            </option>
          ))}
        </select>
        {origin && (
          <Link className="link" href={`/code?repo=${origin[1]}&file=${encodeURIComponent(origin[2]!)}`}>
            {t("forge.files.origin", { repo: origin[1]! })}
          </Link>
        )}
        <span className="ml-auto text-[13px] text-ivory-500" aria-live="polite">
          {dirty.size ? t("code.saving") : t("code.saved")}
        </span>
        <button
          className="pill-red h-9 px-4"
          onClick={() => void run()}
          disabled={!canRun || running || !runnable(project.lang, project.entry)}
          title={t(canRun ? "code.runKey" : list.data?.runner === false ? "code.noRunner" : "code.need2fa")}
        >
          <Icon name="play" className="size-4" />
          {running ? t("code.running") : t("code.run")}
        </button>
        <MenuButton
          label={t("forge.taskMenu", { name: project.name })}
          build={() => [
            { label: t("code.newFile"), icon: "file", run: () => void newFile() },
            active && { label: t("forge.files.rename", { file: active.split("/").pop()! }), icon: "note", run: () => void renameFile(active) },
            active && paths.length > 1 && { label: t("code.deleteFile", { file: active.split("/").pop()! }), icon: "trash", run: () => setAsking({ file: active }) },
            "sep",
            { label: t("smith.code.copy"), icon: "file", run: () => void again() },
            { label: t("code.publish"), icon: "branch", run: () => void publish() },
            { label: t("code.deleteProject"), icon: "trash", danger: true, run: () => setAsking({ project: true }) },
          ]}
        />
      </div>
      {asking && (
        <Confirm
          title={"file" in asking ? t("code.deleteFile", { file: asking.file }) : t("code.deleteConfirm")}
          action={t("common.delete")}
          onClose={() => setAsking(null)}
          onYes={() => ("file" in asking ? void deleteFile(asking.file) : void deleteProject())}
        >
          <p>{t("file" in asking ? "forge.files.deleteLead" : "forge.files.deleteAll", { name: project.name })}</p>
        </Confirm>
      )}
      {list.data && !canRun && <RunGate twoFactor={list.data.twoFactor} runner={list.data.runner} />}

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[220px_minmax(0,1fr)_minmax(0,0.8fr)]">
        {/* Files */}
        <nav className="hidden min-h-0 flex-col overflow-hidden smith-frame night lg:flex" aria-label={t("code.files")}>
          <div className="flex items-center justify-between border-b border-ink-800 px-3 py-2">
            <span className="text-xs text-ivory-400">{t("code.files")}</span>
            <button className="pill-ghost h-7 px-2 text-xs" onClick={() => void newFile()}>
              + {t("code.file")}
            </button>
          </div>
          <Tree paths={paths} active={active} entry={project.entry} onOpen={openFile} onDelete={(p) => setAsking({ file: p })} />
        </nav>

        {/* Editor */}
        <div className="flex smith-frame night min-h-[320px] min-w-0 flex-col overflow-hidden max-lg:h-[58dvh]">
          <div className="flex items-center gap-1 overflow-x-auto border-b border-ink-800 px-1">
            <select
              className="field my-1 h-8 w-auto py-0 text-xs lg:hidden"
              value={active ?? ""}
              onChange={(e) => (e.target.value === "+" ? void newFile() : openFile(e.target.value))}
              aria-label={t("code.files")}
            >
              {paths.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
              <option value="+">+ {t("code.file")}</option>
            </select>
            {open.map((p) => (
              <span
                key={p}
                className={`group flex shrink-0 items-center gap-1 px-3 py-2 text-sm ${p === active ? "bg-ink-800 text-ivory-50 shadow-[inset_0_2px_0_#f0853a]" : "text-ivory-400 hover:text-ivory-200"}`}
              >
                <button onClick={() => setActive(p)} className="max-w-[18ch] truncate">
                  {p.split("/").pop()}
                  {dirty.has(p) && <span className="ml-1 text-crimson-400">•</span>}
                </button>
                <button
                  onClick={() => closeFile(p)}
                  className="text-ivory-500 opacity-60 hover:text-ivory-100 group-hover:opacity-100"
                  aria-label={t("common.close")}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="min-h-0 flex-1">
            {active && files[active] !== undefined ? (
              <Suspense fallback={null}>
                <CodeEditor
                  key={`${id}:${version}:${active}`}
                  path={active}
                  value={files[active]}
                  onRun={() => void run()}
                  onChange={(v) => {
                    setFiles((f) => (f ? { ...f, [active]: v } : f));
                    save(active, v);
                  }}
                />
              </Suspense>
            ) : (
              <p className="p-6 text-sm text-ivory-500">{t("code.pick")}</p>
            )}
          </div>
        </div>

        {/* Console */}
        <section className="flex min-h-[220px] min-w-0 flex-col overflow-hidden smith-frame night" aria-label={t("code.console")}>
          <div className="flex flex-wrap items-center gap-x-4 border-b border-ink-800 px-3 text-[13px]">
            {(
              [
                ["console", t("code.console")],
                ["history", t("forge.runs")],
                ["grade", t("forge.grade")],
                ["oral", t("forge.oral")],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setPanel(k)}
                aria-pressed={panel === k}
                className={`min-h-10 ${panel === k ? "text-ivory-50" : "text-ivory-500 hover:text-ivory-200"}`}
              >
                {label}
              </button>
            ))}
            {panel === "console" && result && "exitCode" in result && (
              <span className={`num ${result.exitCode === 0 ? "text-sage-400" : "text-crimson-400"}`}>
                {result.timedOut ? t("code.timeout") : t("code.exit", { code: result.exitCode ?? "?" })}, {(result.ms / 1000).toFixed(1)} s
              </span>
            )}
            {panel === "console" && (
              <button className="ml-auto min-h-10 text-ivory-500 hover:text-ivory-200" onClick={() => setShowStdin((v) => !v)} aria-expanded={showStdin}>
                {t("code.stdin")}
              </button>
            )}
          </div>
          {panel === "history" ? (
            <RunHistory id={id} onRestore={(f, r) => void restore(f, r)} />
          ) : panel !== "console" ? (
            <Forge
              key={panel}
              mode={panel}
              lang={project.lang}
              files={files}
              output={result && "stdout" in result ? result.stdout + result.stderr : undefined}
            />
          ) : (
            <>
              {showStdin && (
                <textarea
                  className="num h-24 shrink-0 resize-y border-b border-ink-800 bg-transparent p-3 text-[13px] text-ivory-100 outline-none placeholder:text-ivory-600"
                  placeholder={t("code.stdinHint")}
                  value={stdin}
                  onChange={(e) => setStdin(e.target.value)}
                  aria-label={t("code.stdin")}
                />
              )}
              <pre className="num min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words p-3 text-[13px] leading-relaxed" aria-live="polite">
                {running ? (
                  <span className="text-ivory-500">{t("code.running")}</span>
                ) : !result ? (
                  <span className="text-ivory-600">{t(canRun ? "code.consoleEmpty" : list.data?.runner === false ? "code.noRunner" : "code.need2fa")}</span>
                ) : "error" in result ? (
                  <span className="text-crimson-300">{result.error}</span>
                ) : (
                  <>
                    <span className="text-ivory-100">{result.stdout}</span>
                    <span className="text-crimson-300">{result.stderr}</span>
                    {result.truncated && <span className="block text-ivory-500">{t("code.truncated")}</span>}
                    {!result.stdout && !result.stderr && <span className="text-ivory-600">{t("code.noOutput")}</span>}
                  </>
                )}
              </pre>
              <p className="border-t border-ink-800 px-3 py-2 text-xs text-ivory-500">{t("code.sandbox")}</p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/** Folders first, collapsible; the file that runs is marked. */
function Tree({
  paths,
  active,
  entry,
  onOpen,
  onDelete,
}: {
  paths: string[];
  active: string | null;
  entry: string;
  onOpen: (p: string) => void;
  onDelete: (p: string) => void;
}) {
  const t = useT();
  const tree = useMemo(() => {
    interface Node {
      dirs: Map<string, Node>;
      files: string[];
    }
    const root: Node = { dirs: new Map(), files: [] };
    for (const p of paths) {
      const parts = p.split("/");
      let n = root;
      for (const d of parts.slice(0, -1)) {
        if (!n.dirs.has(d)) n.dirs.set(d, { dirs: new Map(), files: [] });
        n = n.dirs.get(d)!;
      }
      n.files.push(p);
    }
    return root;
  }, [paths]);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const render = (n: { dirs: Map<string, typeof n>; files: string[] }, prefix: string, depth: number): React.ReactNode => (
    <>
      {[...n.dirs.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, child]) => {
          const key = prefix + name + "/";
          const isClosed = closed.has(key);
          return (
            <li key={key}>
              <button
                className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-sm text-ivory-300 hover:bg-ink-800"
                style={{ paddingLeft: 8 + depth * 12 }}
                onClick={() => setClosed((c) => ((c = new Set(c)), c.has(key) ? c.delete(key) : c.add(key), c))}
                aria-expanded={!isClosed}
              >
                <Icon name="folder" className="size-3.5 shrink-0 text-ivory-500" />
                <span className="truncate">{name}</span>
              </button>
              {!isClosed && <ul>{render(child, key, depth + 1)}</ul>}
            </li>
          );
        })}
      {n.files.map((p) => (
        <li key={p} className="group flex items-center">
          <button
            onClick={() => onOpen(p)}
            className={`flex min-w-0 flex-1 items-center gap-1.5 rounded px-2 py-1 text-left text-sm ${p === active ? "bg-ink-800 text-ivory-50" : "text-ivory-300 hover:bg-ink-800/60"}`}
            style={{ paddingLeft: 8 + depth * 12 }}
            aria-current={p === active ? "true" : undefined}
          >
            <span className="truncate">{p.split("/").pop()}</span>
            {p === entry && <Icon name="play" className="size-3 shrink-0 text-crimson-400" aria-label={t("code.entry")} />}
          </button>
          <button
            className="min-h-8 px-2 text-ivory-500 opacity-0 hover:text-crimson-300 focus:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
            onClick={() => onDelete(p)}
            aria-label={t("code.deleteFile", { file: p })}
          >
            ×
          </button>
        </li>
      ))}
    </>
  );
  return <ul className="min-h-0 flex-1 overflow-y-auto py-1">{render(tree, "", 0)}</ul>;
}

/** Code Forge: the AI's mark out of 100, or an oral defence on this very code. */
function Forge({ mode, lang, files, output }: { mode: "grade" | "oral"; lang: Lang; files: Record<string, string>; output?: string }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [grade, setGrade] = useState<{
    score: number;
    summary: string;
    criteria: { name: string; score: number; comment: string }[];
    fixes: { file: string; line: number | null; what: string }[];
  } | null>(null);
  const [questions, setQuestions] = useState<string[] | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const [verdict, setVerdict] = useState<{ score: number; answers: { score: number; comment: string }[]; advice: string } | null>(null);
  const ask = async (body: object, done: (r: never) => void) => {
    setBusy(true);
    setError(null);
    try {
      done(await api<never>("/api/code/review", { body: { lang, files, ...body } }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4 text-sm">
      {error && <p className="mb-3 text-crimson-300">{error}</p>}
      {mode === "grade" ? (
        grade ? (
          <>
            <p className="display text-5xl text-ivory-50">
              {grade.score}
              <span className="text-xl text-ivory-500">/100</span>
            </p>
            <p className="mt-2 text-ivory-300">{grade.summary}</p>
            <ul className="mt-4 space-y-2">
              {grade.criteria.map((c) => (
                <li key={c.name}>
                  <p className="flex justify-between text-ivory-200">
                    <span>{c.name}</span>
                    <span className="num">{c.score}/20</span>
                  </p>
                  <p className="text-xs text-ivory-500">{c.comment}</p>
                </li>
              ))}
            </ul>
            {grade.fixes.length > 0 && (
              <>
                <p className="mt-4 text-ivory-300">{t("forge.fixes")}</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-ivory-400">
                  {grade.fixes.map((f, i) => (
                    <li key={i}>
                      <span className="num text-ivory-300">
                        {f.file}
                        {f.line ? `:${f.line}` : ""}
                      </span>{" "}
                      {f.what}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <button className="pill-line mt-4 h-8 px-3 text-xs" onClick={() => setGrade(null)}>
              {t("forge.again")}
            </button>
          </>
        ) : (
          <>
            <p className="text-ivory-300">{t("forge.gradeLead")}</p>
            <button className="pill-red mt-3 h-9 px-4" disabled={busy} onClick={() => void ask({ mode: "grade", output }, setGrade as never)}>
              {busy ? t("forge.thinking") : t("forge.gradeBtn")}
            </button>
          </>
        )
      ) : !questions ? (
        <>
          <p className="text-ivory-300">{t("forge.oralLead")}</p>
          <button
            className="pill-red mt-3 h-9 px-4"
            disabled={busy}
            onClick={() =>
              void ask({ mode: "oral" }, ((r: { questions: string[] }) => (setQuestions(r.questions), setAnswers(r.questions.map(() => "")))) as never)
            }
          >
            {busy ? t("forge.thinking") : t("forge.oralBtn")}
          </button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask({ mode: "answers", qa: questions.map((q, i) => ({ q, a: answers[i] || "(pas de réponse)" })) }, setVerdict as never);
          }}
        >
          {verdict && (
            <div className="mb-4 rounded-lg border border-ink-700 p-3">
              <p className="display text-4xl text-ivory-50">
                {verdict.score}
                <span className="text-lg text-ivory-500">/20</span>
              </p>
              <p className="mt-1 text-ivory-300">{verdict.advice}</p>
            </div>
          )}
          <ol className="space-y-4">
            {questions.map((q, i) => (
              <li key={i}>
                <p className="text-ivory-100">
                  {i + 1}. {q}
                </p>
                <textarea
                  className="field mt-1.5 min-h-16 w-full text-sm"
                  value={answers[i] ?? ""}
                  onChange={(e) => setAnswers((a) => a.map((x, j) => (j === i ? e.target.value : x)))}
                  aria-label={t("forge.answerN", { n: i + 1 })}
                />
                {verdict?.answers[i] && (
                  <p className="mt-1 text-xs text-ivory-400">
                    <span className="num mr-1.5 text-ivory-200">{verdict.answers[i]!.score}/4</span> {verdict.answers[i]!.comment}
                  </p>
                )}
              </li>
            ))}
          </ol>
          <button className="pill-red mt-4 h-9 px-4" disabled={busy}>
            {busy ? t("forge.thinking") : t("forge.submit")}
          </button>
        </form>
      )}
    </div>
  );
}
