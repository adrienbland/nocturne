import { useLocation } from "wouter";
import type { LibraryRoot, PreviewMode } from "@nocturne/shared";
import DOMPurify from "dompurify";
import "katex/dist/katex.min.css";
import { Marked } from "marked";
import markedKatex from "marked-katex-extension";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../i18n";
import { fileUrl } from "../lib/queries";
import { Icon } from "./Icon";

export interface ViewerTarget {
  root: LibraryRoot;
  path: string;
  name: string;
  preview: PreviewMode;
  kind?: import("@nocturne/shared").LibraryFileKind;
}

/* ── helpers ───────────────────────────────────────────── */

function useFetched<T>(url: string | null, parse: (r: Response) => Promise<T>) {
  const [state, set] = useState<{ data?: T; error?: number; loading: boolean }>({ loading: Boolean(url) });
  useEffect(() => {
    if (!url) return;
    const ctl = new AbortController();
    set({ loading: true });
    fetch(url, { credentials: "same-origin", signal: ctl.signal })
      .then(async (r) => (r.ok ? set({ data: await parse(r), loading: false }) : set({ error: r.status, loading: false })))
      .catch((e: unknown) => {
        if ((e as Error).name !== "AbortError") set({ error: 0, loading: false });
      });
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  return state;
}

const md = new Marked({ gfm: true }).use(markedKatex({ throwOnError: false, nonStandard: true }));

// Links: external ones open in a new tab; relative ones (other notes, local files) are not navigable here.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName !== "A") return;
  const href = node.getAttribute("href") ?? "";
  if (/^(https?:|mailto:)/i.test(href)) {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  } else if (!href.startsWith("#")) {
    node.removeAttribute("href");
    node.setAttribute("class", "wikilink");
  }
});

/** Strips frontmatter, turns [[wikilinks]] into quiet spans, renders maths, sanitises. */
export function renderMarkdown(src: string): string {
  const body = src.replace(/^---\n[\s\S]*?\n---\n?/, "");
  const linked = body.replace(
    /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g,
    (_m, target: string, alias?: string) => `<span class="wikilink">${(alias ?? target).trim().replace(/&/g, "&amp;").replace(/</g, "&lt;")}</span>`,
  );
  return DOMPurify.sanitize(md.parse(linked, { async: false }) as string);
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="grid h-full min-h-[40vh] place-items-center p-8 text-center text-sm leading-relaxed text-ivory-400">{children}</div>;
}

/* ── PDF (pdf.js, lazy pages, same rendering on desktop and phone) ── */

function PdfView({ url }: { url: string }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState(0);
  const [error, setError] = useState<number | null>(null);
  const docRef = useRef<import("pdfjs-dist").PDFDocumentProxy | null>(null);
  const taskRef = useRef<import("pdfjs-dist").PDFDocumentLoadingTask | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPages(0);
    setError(null);
    (async () => {
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) throw Object.assign(new Error("http"), { status: res.status });
      const data = new Uint8Array(await res.arrayBuffer());
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      const task = pdfjs.getDocument({ data });
      taskRef.current = task;
      const doc = await task.promise;
      if (cancelled) return void task.destroy();
      docRef.current = doc;
      setPages(doc.numPages);
    })().catch((e: { status?: number }) => !cancelled && setError(e.status ?? 0));
    return () => {
      cancelled = true;
      void taskRef.current?.destroy();
      taskRef.current = null;
      docRef.current = null;
    };
  }, [url]);

  // Render pages as they come near the viewport.
  useEffect(() => {
    const doc = docRef.current;
    const root = box.current;
    if (!doc || !root || !pages) return;
    const done = new Set<number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const canvas = e.target as HTMLCanvasElement;
          const n = Number(canvas.dataset.page);
          if (done.has(n)) continue;
          done.add(n);
          void doc.getPage(n).then((page) => {
            // The page may have been closed in the meantime.
            const width = canvas.isConnected ? canvas.parentElement?.clientWidth : 0;
            if (!width) return;
            const base = page.getViewport({ scale: 1 });
            const ratio = Math.min(window.devicePixelRatio || 1, 2);
            const viewport = page.getViewport({ scale: (width / base.width) * ratio });
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            canvas.style.aspectRatio = `${base.width} / ${base.height}`;
            return page.render({ canvas, viewport }).promise;
          }).catch(() => done.delete(n));
        }
      },
      { root: null, rootMargin: "800px 0px" },
    );
    root.querySelectorAll("canvas").forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, [pages]);

  if (error !== null)
    return <Centered>{error === 502 || error === 501 ? t("courses.convertFailed") : error === 413 ? t("courses.tooBig") : t("common.error")}</Centered>;
  if (!pages)
    return (
      <Centered>
        <span className="inline-flex items-center gap-3">
          <span className="size-2 animate-pulse rounded-full bg-crimson-500" />
          {url.includes("/preview?") ? t("courses.converting") : t("common.loading")}
        </span>
      </Centered>
    );
  return (
    <div ref={box} className="space-y-3 p-3 sm:p-5">
      <p className="num text-right text-xs text-ivory-500">{t("courses.pages", { n: pages })}</p>
      {Array.from({ length: pages }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-sm bg-white shadow-[0_1px_0_rgba(0,0,0,.4)]">
          <canvas data-page={i + 1} className="block w-full" style={{ aspectRatio: "1 / 1.414" }} />
        </div>
      ))}
    </div>
  );
}

/* ── Notebook (.ipynb) ── */

interface NbCell {
  cell_type: "markdown" | "code" | "raw";
  source: string | string[];
  outputs?: { output_type: string; text?: string | string[]; data?: Record<string, string | string[]> }[];
}
const joinSrc = (s: string | string[] | undefined) => (Array.isArray(s) ? s.join("") : (s ?? ""));

function NotebookView({ url }: { url: string }) {
  const t = useT();
  const { data, error, loading } = useFetched(url, (r) => r.json() as Promise<{ cells?: NbCell[] }>);
  if (loading) return <Centered>{t("common.loading")}</Centered>;
  if (error !== undefined || !data) return <Centered>{t("common.error")}</Centered>;
  return (
    <div className="prose-nocturne space-y-4 p-4 sm:p-6">
      {(data.cells ?? []).map((c, i) =>
        c.cell_type === "markdown" ? (
          <div key={i} dangerouslySetInnerHTML={{ __html: renderMarkdown(joinSrc(c.source)) }} />
        ) : c.cell_type === "code" ? (
          <div key={i} className="space-y-2">
            <pre className="code-block">{joinSrc(c.source)}</pre>
            {(c.outputs ?? []).map((o, j) => {
              const png = o.data?.["image/png"];
              if (png) return <img key={j} alt="" className="max-w-full rounded bg-white" src={`data:image/png;base64,${joinSrc(png).trim()}`} />;
              const text = o.text ?? o.data?.["text/plain"];
              return text ? (
                <pre key={j} className="code-output">
                  {joinSrc(text).slice(0, 20_000)}
                </pre>
              ) : null;
            })}
          </div>
        ) : null,
      )}
    </div>
  );
}

/* ── Markdown note / text / CSV ── */

function MarkdownView({ url }: { url: string }) {
  const t = useT();
  const { data, error, loading } = useFetched(url, (r) => r.text());
  const html = useMemo(() => (data ? renderMarkdown(data) : ""), [data]);
  if (loading) return <Centered>{t("common.loading")}</Centered>;
  if (error !== undefined) return <Centered>{t("common.error")}</Centered>;
  return <article className="prose-nocturne mx-auto max-w-[72ch] p-5 sm:p-8" dangerouslySetInnerHTML={{ __html: html }} />;
}

function parseCsv(text: string, max = 200): string[][] {
  const lines = text
    .split(/\r?\n/)
    .filter(Boolean)
    .slice(0, max + 1);
  const sep = (lines[0]?.split(";").length ?? 0) > (lines[0]?.split(",").length ?? 0) ? ";" : ",";
  return lines.map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, "")));
}

function TextView({ url, name }: { url: string; name: string }) {
  const t = useT();
  const { data, error, loading } = useFetched(url, (r) => r.text());
  if (loading) return <Centered>{t("common.loading")}</Centered>;
  if (error !== undefined || data === undefined) return <Centered>{t("common.error")}</Centered>;
  if (/\.(csv|tsv)$/i.test(name)) {
    const rows = parseCsv(data);
    return (
      <div className="p-3 sm:p-5">
        <div className="scrollbar-thin overflow-auto panel-quiet rounded-lg">
          <table className="num w-full border-collapse text-xs">
            <thead className="sticky top-0 bg-ink-850 text-ivory-200">
              <tr>
                {rows[0]?.map((h, i) => (
                  <th key={i} className="border-b border-ink-700 px-3 py-2 text-left font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-ivory-300">
              {rows.slice(1).map((r, i) => (
                <tr key={i} className="odd:bg-ink-900/60">
                  {r.map((c, j) => (
                    <td key={j} className="whitespace-nowrap px-3 py-1.5">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-ivory-500">{t("courses.rows", { n: Math.max(rows.length - 1, 0) })}</p>
      </div>
    );
  }
  return <pre className="code-block m-3 sm:m-5">{data}</pre>;
}

/* ── Entry point ── */

export function FileView({ target }: { target: ViewerTarget }) {
  const t = useT();
  const raw = fileUrl(target.root, target.path);
  switch (target.preview) {
    case "pdf":
      return <PdfView key={raw} url={raw} />;
    case "office":
      return <PdfView key={raw} url={fileUrl(target.root, target.path, { preview: true })} />;
    case "image":
      return (
        <div className="grid place-items-center p-4 sm:p-6">
          <img src={raw} alt={target.name} className="max-h-[80vh] max-w-full rounded" />
        </div>
      );
    case "notebook":
      return <NotebookView url={raw} />;
    case "markdown":
      return <MarkdownView url={raw} />;
    case "html":
      // The school's pages: shown as pages, never scripted (the server sandboxes them too).
      return <iframe key={raw} src={raw} title={target.name} sandbox="allow-same-origin" className="block h-[78vh] w-full rounded-b-xl bg-white" />;
    case "text":
      return <TextView url={raw} name={target.name} />;
    default:
      return (
        <Centered>
          <span className="block">{t("courses.noPreview")}</span>
          <a className="pill-line mt-4 inline-flex" href={fileUrl(target.root, target.path, { download: true })}>
            <Icon name="download" className="size-4" />
            {t("courses.download")}
          </a>
        </Centered>
      );
  }
}

export function ViewerActions({ target, obsidianVault }: { target: ViewerTarget; obsidianVault?: string | null }) {
  const t = useT();
  const obsidian =
    target.root === "vault" && obsidianVault
      ? `obsidian://open?vault=${encodeURIComponent(obsidianVault)}&file=${encodeURIComponent(target.path.replace(/\.md$/, ""))}`
      : null;
  const [, go] = useLocation();
  const codeLike = target.root !== "inbox" && /\.(py|js|mjs|sh|bash|ps1|psm1|zip|ipynb|sql|json|csv)$/i.test(target.name);
  const openUrl = target.preview === "office" ? fileUrl(target.root, target.path, { preview: true }) : fileUrl(target.root, target.path);
  return (
    <div className="flex shrink-0 items-center gap-1">
      {obsidian && (
        <a className="pill-ghost" href={obsidian} aria-label={t("courses.openObsidian")} title={t("courses.openObsidian")}>
          <Icon name="note" className="size-[18px] xl:hidden" />
          <span className="hidden xl:inline">{t("courses.openObsidian")}</span>
        </a>
      )}
      {codeLike && (
        <button
          className="pill-ghost"
          onClick={() => void import("../pages/Code").then((m) => m.openInEditor(target.root as "courses" | "vault", target.path, target.name, go))}
          title={t("code.openHint")}
          aria-label={t("code.open")}
        >
          <Icon name="code" className="size-[18px]" />
          <span className="hidden xl:inline">{t("code.open")}</span>
        </button>
      )}
      <a className="pill-ghost size-10 px-0" href={openUrl} target="_blank" rel="noopener" title={t("courses.open")} aria-label={t("courses.open")}>
        <Icon name="external" className="size-[18px]" />
      </a>
      <a
        className="pill-ghost size-10 px-0"
        href={fileUrl(target.root, target.path, { download: true })}
        title={t("courses.download")}
        aria-label={t("courses.download")}
      >
        <Icon name="download" className="size-[18px]" />
      </a>
    </div>
  );
}
