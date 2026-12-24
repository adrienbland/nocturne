import type { ForgeFile, ForgeProjects } from "@nocturne/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { askText, toast } from "../../lib/menu";
import { fk, sayError } from "../forge/common";
import { Head } from "../forge/smith/Head";
import "../forge/smith/smith.css";
import { AdminBar, useAdmin } from "../server/admin";
import { Confirm } from "../server/kit";
import { Empty, Skeleton } from "../ui";

const CodeEditor = lazy(() => import("./Editor").then((m) => ({ default: m.CodeEditor })));
const RUNS = /\.(py|js|mjs|cjs|sh|bash|ps1)$/i;
const SHOWN = 400;

/** The files of a project on the server: read one, change it, save it in the working folder. */
export function RepoEditor({ repo, file }: { repo: string; file: string | null }) {
  const t = useT();
  const qc = useQueryClient();
  const admin = useAdmin();
  const [, go] = useLocation();
  const projects = useQuery({ queryKey: fk.projects, queryFn: () => api<ForgeProjects>("/api/forge/projects"), staleTime: 30_000 });
  const tree = useQuery({ queryKey: ["forge", "tree", repo], queryFn: () => api<{ files: string[]; total: number }>(`/api/forge/projects/${repo}/tree`), enabled: admin.open, retry: false });
  const [q, setQ] = useState("");
  const words = useDeferredValue(q.trim().toLowerCase());
  const [picking, setPicking] = useState(!file);
  const [text, setText] = useState<string | null>(null);
  const [sha, setSha] = useState<string | null>(null);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const dirty = text !== null && text !== saved;
  const content = useQuery({
    queryKey: ["forge", "file", repo, file],
    queryFn: async (): Promise<ForgeFile> => {
      try {
        return await api<ForgeFile>(`/api/forge/projects/${repo}/file?path=${encodeURIComponent(file!)}`);
      } catch (e) {
        // Not there yet: an empty page, saved as a new file.
        if (e instanceof ApiError && e.status === 404) return { path: file!, binary: false, text: "", sha: null };
        throw e;
      }
    },
    enabled: admin.open && Boolean(file),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  useEffect(() => {
    if (content.data) (setText(content.data.text), setSaved(content.data.text ?? ""), setSha(content.data.sha));
  }, [content.data]);
  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => window.removeEventListener("beforeunload", stay);
  }, [dirty]);

  // The last ones opened here, those one comes back to.
  const key = `nocturne.code.recent.${repo}`;
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (!file || !sha) return;
    setRecent((old) => {
      const next = [file, ...old.filter((f) => f !== file)].slice(0, 7);
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  }, [file, sha, key]);
  const again = words ? [] : recent.filter((f) => f !== file && tree.data?.files.includes(f)).slice(0, 6);
  const shown = useMemo(() => (tree.data?.files ?? []).filter((f) => words.split(/\s+/).every((w) => f.toLowerCase().includes(w))), [tree.data, words]);
  const open = (f: string) => {
    if (f === file) return setPicking(false);
    if (dirty) return setLeaving(f);
    setText(null);
    setPicking(false);
    go(`/code?repo=${repo}&file=${encodeURIComponent(f)}`);
  };
  const save = async () => {
    if (!file || text === null || !dirty || busy || !admin.open) return;
    setBusy(true);
    const sent = text;
    try {
      const r = await api<{ sha: string }>(`/api/forge/projects/${repo}/file`, { method: "PUT", body: { path: file, text: sent, sha } });
      setSha(r.sha);
      setSaved(sent);
      toast(t("forge.files.saved"));
      void qc.invalidateQueries({ queryKey: fk.all, predicate: (x) => x.queryKey[1] !== "file" });
      void qc.invalidateQueries({ queryKey: ["git"] });
    } catch (e) {
      sayError(e);
    }
    setBusy(false);
  };
  const tryIt = async () => {
    // The neighbours of the same kind come along: they are often imported.
    const dir = file!.slice(0, file!.lastIndexOf("/") + 1);
    const ext = file!.split(".").pop();
    const near = (tree.data?.files ?? []).filter((f) => f !== file && f.startsWith(dir) && !f.slice(dir.length).includes("/") && f.endsWith(`.${ext}`)).slice(0, 30);
    try {
      const r = await api<{ project: { id: string } }>(`/api/forge/projects/${repo}/playground`, { body: { paths: [file, ...near] } });
      go(`/code/${r.project.id}`);
    } catch (e) {
      sayError(e);
    }
  };
  const title = projects.data?.projects.find((p) => p.name === repo)?.title ?? repo;
  return (
    <>
      <Head name={repo} title={title} back={title} onBack={() => go(`/projects/${repo}`)} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5 lg:ml-auto">
          <button className="pill-line lg:hidden" onClick={() => setPicking(!picking)}>
            {t("code.files")}
          </button>
          <button
            className="pill-line"
            disabled={!admin.open}
            onClick={async () => {
              const p = (await askText({ title: t("code.newFile"), value: file?.includes("/") ? file.slice(0, file.lastIndexOf("/") + 1) : "", label: t("code.pathLabel") }))?.trim().replace(/^\/+/, "");
              if (p) open(p);
            }}
          >
            {t("code.newFile")}
          </button>
          {file && RUNS.test(file) && (
            <button className="pill-line" disabled={!admin.open || dirty || !sha} title={t("forge.files.tryHint")} onClick={() => void tryIt()}>
              {t("forge.files.try")}
            </button>
          )}
          <Link className="pill-line" href={`/git?repo=${repo}${file ? `&file=${encodeURIComponent(file)}` : ""}`}>
            {t("forge.openGit")}
          </Link>
          <button className="pill-red" disabled={!dirty || busy || !admin.open} onClick={() => void save()}>
            {t("common.save")}
          </button>
        </div>
      </div>
      <AdminBar />
      {!admin.open && text === null ? (
        <Empty title={t("admin.gateTitle")}>{t("forge.files.gate")}</Empty>
      ) : (
        <div className="grid gap-5 lg:h-[calc(100dvh-9rem)] lg:min-h-[480px] lg:grid-cols-[17rem_minmax(0,1fr)]">
          <nav className={`min-h-0 flex-col ${picking ? "flex max-lg:h-[60dvh]" : "hidden lg:flex"}`} aria-label={t("code.files")}>
            <input className="field shrink-0" type="search" aria-label={t("forge.files.search")} placeholder={t("forge.files.search")} value={q} onChange={(e) => setQ(e.target.value)} />
            {tree.isError ? (
              <p className="py-3 text-sm text-crimson-300">{(tree.error as Error).message}</p>
            ) : !tree.data ? (
              <Skeleton className="mt-3 h-60" />
            ) : (
              <ul className="scrollbar-thin mt-2 min-h-0 flex-1 overflow-y-auto">
                {again.length > 0 && <li className="px-2 pb-1 pt-2 text-xs text-ivory-400">{t("smith.code.recent")}</li>}
                {[...again, ...shown.slice(0, SHOWN)].map((f, i) => {
                  const at = f.lastIndexOf("/") + 1;
                  return (
                    <li key={`${i < again.length ? "again:" : ""}${f}`} className={again.length && i === again.length ? "mt-2 border-t border-ink-700 pt-2" : undefined}>
                      <button
                        className={`flex min-h-10 w-full min-w-0 flex-col justify-center rounded-md px-2 py-1 text-left lg:min-h-9 ${f === file ? "bg-ivory-100/[.1] text-ivory-50" : "text-ivory-200 hover:bg-ivory-100/[.05]"}`}
                        aria-current={f === file ? "true" : undefined}
                        onClick={() => open(f)}
                        title={f}
                      >
                        <span className="w-full truncate text-sm">{f.slice(at)}</span>
                        {at > 0 && <span className="w-full truncate text-xs text-ivory-500">{f.slice(0, at - 1)}</span>}
                      </button>
                    </li>
                  );
                })}
                {shown.length > SHOWN && <li className="px-2 py-2 text-[13px] text-ivory-500">{t("forge.files.more", { n: shown.length - SHOWN })}</li>}
                {!shown.length && <li className="px-2 py-2 text-sm text-ivory-400">{t("forge.files.none")}</li>}
              </ul>
            )}
          </nav>
          <section className="smith-frame night flex min-h-[60dvh] min-w-0 flex-col overflow-hidden lg:min-h-0" aria-label={file ?? t("code.files")}>
            {!file ? (
              <p className="p-6 text-sm text-ivory-400">{t("forge.files.pick")}</p>
            ) : (
              <>
                <p className="flex items-center gap-3 border-b border-ink-700 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-ivory-200">{file}</span>
                  <span className={`shrink-0 text-[13px] ${dirty ? "text-ember-400" : "text-ivory-500"}`} role="status">
                    {t(dirty ? "forge.files.dirty" : sha ? "code.saved" : "forge.files.fresh")}
                  </span>
                </p>
                <div className="min-h-0 flex-1">
                  {content.isError ? (
                    <p className="p-6 text-sm text-crimson-300">{(content.error as Error).message}</p>
                  ) : content.data?.binary ? (
                    <p className="p-6 text-sm text-ivory-400">{t("forge.files.binary")}</p>
                  ) : text !== null && content.data?.path === file ? (
                    <Suspense fallback={null}>
                      <CodeEditor key={file} path={file} value={text} onChange={setText} onRun={() => void save()} onSave={() => void save()} />
                    </Suspense>
                  ) : null}
                </div>
              </>
            )}
          </section>
        </div>
      )}
      {leaving && (
        <Confirm title={t("forge.files.leave")} action={t("forge.files.leaveDo")} onClose={() => setLeaving(null)} onYes={() => (setText(null), setPicking(false), go(`/code?repo=${repo}&file=${encodeURIComponent(leaving)}`))}>
          <p>{t("forge.files.leaveLead", { file: file ?? "" })}</p>
        </Confirm>
      )}
    </>
  );
}
