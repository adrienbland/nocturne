import type { ForgeCi, ForgeProject } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, type CSSProperties } from "react";
import { useLocation, useSearch } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { fmtShortDate, todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Dialog } from "../ui";

export const fk = {
  all: ["forge"] as const,
  projects: ["forge", "projects"] as const,
  project: (name: string) => ["forge", "project", name] as const,
  ci: ["forge", "ci"] as const,
  previews: ["forge", "previews"] as const,
  workspace: (name: string) => ["forge", "workspace", name] as const,
  journal: ["forge", "journal"] as const,
  runs: (name: string) => ["forge", "runs", name] as const,
  notes: (name: string) => ["forge", "notes", name] as const,
  forgejo: ["forge", "forgejo"] as const,
  forgejoRepos: ["forge", "forgejo", "repos"] as const,
};
export const sayError = (e: unknown) => void toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });

type Counted = "forge.files" | "forge.dirty" | "forge.ahead" | "forge.tasks" | "forge.containers" | "forge.previews" | "forge.journal.commits";
/** "1 fichier", "3 fichiers". */
export function useCount() {
  const t = useT();
  return (key: Counted, n: number) => t(`${key}.${n === 1 ? "one" : "many"}` as MessageKey, { n });
}

/**
 * How a project's name is drawn: heavy and wide the day it moved, thinner and narrower as it
 * cools, at its thinnest after two months.
 */
export function warmth(iso: string | null | undefined): CSSProperties {
  const days = iso ? Math.max(0, (Date.now() - Date.parse(iso)) / 86_400_000) : 90;
  const cold = Math.min(1, Math.log1p(days) / Math.log1p(60));
  const mix = (a: number, b: number) => Math.round(a + (b - a) * cold);
  return {
    fontFamily: 'Archivo, "Arial Black", sans-serif',
    fontWeight: mix(880, 300),
    fontStretch: `${mix(125, 72)}%`,
    letterSpacing: `${(-0.035 + 0.035 * cold).toFixed(3)}em`,
    lineHeight: 1,
  };
}

const DAYS = 56;
/** Eight weeks of commits, one stroke a day; a day without any leaves only its mark. Today is crimson. */
export function Strand({ activity, className = "h-12 w-full" }: { activity: Record<string, number>; className?: string }) {
  const t = useT();
  const now = new Date();
  const days = Array.from({ length: DAYS }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (DAYS - 1 - i), 12);
    const key = todayLocal(d);
    return { key, n: activity[key] ?? 0, monday: d.getDay() === 1 };
  });
  const total = days.reduce((n, d) => n + d.n, 0);
  return (
    <svg viewBox={`0 0 ${DAYS * 5} 48`} preserveAspectRatio="none" className={`block ${className}`} role="img" aria-label={t("forge.strand", { n: total })}>
      {days.map((d, i) => {
        // The square root keeps a day of 3 commits visible next to a day of 60.
        const h = d.n ? Math.min(45, 7 + Math.sqrt(d.n) * 5.2) : 0;
        const x = i * 5 + 1;
        return (
          <g key={d.key}>
            <rect x={x} y={47} width={3} height={1} fill={d.monday ? "#858078" : "#3F3F46"} />
            {d.n > 0 && <rect x={x} y={46 - h} width={3} height={h} fill={i === DAYS - 1 ? "#D7263D" : "#E6DFD1"} fillOpacity={i === DAYS - 1 ? 1 : 0.42 + (0.58 * i) / DAYS} />}
            <rect x={i * 5} y={0} width={5} height={48} fill="transparent">
              <title>{t("forge.strandDay", { date: fmtShortDate(`${d.key}T12:00:00`), n: d.n })}</title>
            </rect>
          </g>
        );
      })}
    </svg>
  );
}

export type CiTone = "ok" | "failed" | "running" | "other";
export const ciTone = (r: { status: string; conclusion: string | null }): CiTone =>
  r.status !== "completed" ? "running" : r.conclusion === "success" ? "ok" : r.conclusion === "failure" || r.conclusion === "timed_out" || r.conclusion === "startup_failure" ? "failed" : "other";
const CI_LOOK = { ok: "text-sage-400", failed: "text-crimson-400", running: "text-ember-400", other: "text-ivory-500" };
export function CiMark({ run, label = true }: { run: Pick<ForgeCi, "status" | "conclusion">; label?: boolean }) {
  const t = useT();
  const tone = ciTone(run);
  return (
    <span className={`inline-flex items-center gap-1.5 ${CI_LOOK[tone]}`}>
      <Icon name={tone === "ok" ? "check" : tone === "running" ? "refresh" : "stop"} className="size-3.5" />
      <span className={label ? "" : "sr-only"}>{t(`forge.ci.${tone}`)}</span>
    </span>
  );
}

/** What stands out about a project, in words: only what is true, the pressing things first. */
export function Facts({ project: p, ci, tasks = true, className = "" }: { project: ForgeProject; ci?: ForgeCi | null; tasks?: boolean; className?: string }) {
  const t = useT();
  const count = useCount();
  const r = p.repo;
  const up = p.containers.filter((c) => c.state === "running").length;
  return (
    <ul className={`flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-ivory-400 ${className}`}>
      {!r && <li>{t("forge.gone")}</li>}
      {r?.branch && (
        <li className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-ivory-200">
          <Icon name="branch" className="size-3.5 shrink-0 text-ivory-500" />
          <span className="truncate">{r.branch}</span>
        </li>
      )}
      {r && r.dirty > 0 && <li className="text-ember-400">{count("forge.dirty", r.dirty)}</li>}
      {r && r.ahead > 0 && <li className="text-ember-400">{count("forge.ahead", r.ahead)}</li>}
      {r && r.behind > 0 && <li>{t("forge.behind", { n: r.behind })}</li>}
      {r && !r.dirty && !r.ahead && <li>{t(r.hasRemote ? "forge.clean" : "forge.noRemote")}</li>}
      {ci && (
        <li className="flex">
          <CiMark run={ci} />
        </li>
      )}
      {tasks && p.openTasks > 0 && <li>{count("forge.tasks", p.openTasks)}</li>}
      {p.previews > 0 && <li className="text-ivory-100">{count("forge.previews", p.previews)}</li>}
      {p.workspace && <li className="text-ivory-100">{t("forge.workspaceOn")}</li>}
      {p.containers.length > 0 &&
        (up === p.containers.length ? <li>{count("forge.containers", up)}</li> : <li className="text-crimson-400">{t("forge.containers.part", { up, n: p.containers.length })}</li>)}
    </ul>
  );
}

/** The part of the page shown, kept in the address: back, reload and a shared link find it again. */
export function useTab<T extends string>(all: readonly T[], first: T): [T, (v: T) => void] {
  const [path, go] = useLocation();
  const params = new URLSearchParams(useSearch());
  const now = params.get("t") as T;
  const set = (v: T) => {
    const next = new URLSearchParams(location.search);
    if (v === first) next.delete("t");
    else next.set("t", v);
    const q = next.toString();
    go(q ? `${path}?${q}` : path, { replace: true });
  };
  return [all.includes(now) ? now : first, set];
}

/** "45 min", "3 h 05". */
export const spent = (min: number) => (min < 60 ? `${Math.round(min)} min` : `${Math.floor(min / 60)} h${Math.round(min % 60) ? ` ${String(Math.round(min % 60)).padStart(2, "0")}` : ""}`);

/** What a program wrote, followed while it writes; it stays put when the reader has scrolled up. */
export function LogDialog({ url, busy, title, onClose }: { url: string; busy: boolean; title: string; onClose: () => void }) {
  const t = useT();
  const q = useQuery({ queryKey: ["forge", "log", url, busy], queryFn: () => api<{ text: string }>(url), refetchInterval: busy ? 1000 : false, placeholderData: (p) => p, retry: false });
  const end = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    const box = end.current?.parentElement;
    if (!box || !q.data) return;
    if (first.current || box.scrollHeight - box.scrollTop - box.clientHeight < 160) box.scrollTop = box.scrollHeight;
    first.current = false;
  }, [q.data]);
  return (
    <Dialog title={title} onClose={onClose} wide>
      <pre className="min-h-40 whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-ivory-300" aria-live="off">
        {/* Colours and cursor moves written for a terminal. */}
        {q.isError ? (q.error as Error).message : q.data?.text.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "") || t("forge.previewLogEmpty")}
      </pre>
      <div ref={end} />
    </Dialog>
  );
}

/** A request that refreshes the Forge and says what went wrong. */
export function useForge<V = void, R = unknown>(run: (v: V) => Promise<R>, done?: (r: R, v: V) => void) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: run, onError: sayError, onSuccess: done, onSettled: () => qc.invalidateQueries({ queryKey: fk.all }) });
}

/** The address as a picture for the phone's camera. */
export function PhoneDialog({ url, note, onClose }: { url: string; note?: string; onClose: () => void }) {
  const t = useT();
  return (
    <Dialog title={t("forge.phone")} onClose={onClose}>
      <div className="grid justify-items-center gap-4 text-center">
        <img src={`/api/forge/qr?url=${encodeURIComponent(url)}`} alt={url} className="size-56 rounded-lg bg-white p-2" />
        <p className="num select-all break-all text-sm text-ivory-200">{url}</p>
        {note && <p className="select-all break-all font-mono text-sm text-ivory-50">{note}</p>}
        <p className="max-w-[36ch] text-[13px] text-ivory-400">{t("forge.phoneHint")}</p>
      </div>
    </Dialog>
  );
}
