import type { ForgeCi, ForgeProject } from "@nocturne/shared";
import type { CSSProperties } from "react";
import { useT, type MessageKey } from "../../i18n";
import { ApiError } from "../../lib/api";
import { fmtShortDate, todayLocal } from "../../lib/date";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";

export const fk = {
  all: ["forge"] as const,
  projects: ["forge", "projects"] as const,
  project: (name: string) => ["forge", "project", name] as const,
  ci: ["forge", "ci"] as const,
  previews: ["forge", "previews"] as const,
  workspace: (name: string) => ["forge", "workspace", name] as const,
  journal: ["forge", "journal"] as const,
};
export const sayError = (e: unknown) => void toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });

type Counted = "forge.dirty" | "forge.ahead" | "forge.tasks" | "forge.containers" | "forge.previews" | "forge.journal.commits";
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
