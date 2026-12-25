import { useQuery } from "@tanstack/react-query";
import type { Container, ContainerLinks } from "@nocturne/shared";
import { useRef, type ReactNode } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { useOverlay } from "../../Overlay";

/** What the pages about containers and services share. */

export const GAME = /^[0-9a-f]{8}-/;
/** Stopping one of these cuts something the whole house uses. */
export const VITAL = /proxy|adguard|vaultwarden|nextcloud$|portainer|sslh/;

export const tone = (c: Pick<Container, "state" | "health" | "exitCode" | "name">) =>
  // Put to sleep (calm mode): what its health said before is of another time.
  c.state === "paused" ? "off" : c.state === "restarting" || c.health === "unhealthy" || (c.state === "exited" && c.exitCode !== 0 && !GAME.test(c.name)) ? "bad" : c.state === "running" ? (c.health === "starting" ? "wait" : "on") : "off";
export const useContainers = () => useQuery({ queryKey: ["containers"], queryFn: () => api<Container[]>("/api/server/containers"), refetchInterval: 15_000, retry: false });
const linksQuery = { queryKey: ["container-links"], queryFn: () => api<ContainerLinks>("/api/server/docker/links"), staleTime: 60_000, retry: false };
export const useLinks = () => useQuery(linksQuery).data;

export const OWNER: Record<Container["owner"], MessageKey> = {
  portainer: "server.c.by.portainer",
  compose: "server.c.by.compose",
  git: "server.c.by.git",
  game: "server.c.by.game",
  nocturne: "server.c.by.nocturne",
  manual: "server.c.by.manual",
};

/** A large panel for work that needs room: centred on a computer, the whole screen on a phone. */
export function Panel({ title, lead, tabs, onClose, children, footer }: { title: ReactNode; lead?: ReactNode; tabs?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  useOverlay(box, onClose);
  return (
    <div className="veil fixed inset-0 z-40 flex items-end justify-center sm:items-center sm:p-5" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        className="panel flex h-[100dvh] w-full animate-sheet-up flex-col rounded-none shadow-lift outline-none sm:h-[88dvh] sm:max-w-5xl sm:animate-sheet-in sm:rounded-xl"
      >
        <div className="shrink-0 px-5 pt-[calc(.75rem+env(safe-area-inset-top))] sm:px-8 sm:pt-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 pt-1">
              <h2 className="title break-words text-[22px] leading-tight text-ivory-50">{title}</h2>
              {lead && <div className="mt-1.5 text-[13.5px] text-ivory-400">{lead}</div>}
            </div>
            <button type="button" className="pill-ghost -mr-2 size-10 shrink-0 px-0 text-ivory-400" onClick={onClose} aria-label={t("common.close")}>
              <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>
          {tabs && <div className="mt-3 [&>div]:mb-0">{tabs}</div>}
        </div>
        <div className="scrollbar-thin flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5 pb-6 pt-5 sm:px-8">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-ink-700 px-5 pb-[calc(.9rem+env(safe-area-inset-bottom))] pt-3.5 sm:px-8 sm:pb-4">{footer}</div>}
      </div>
    </div>
  );
}

/** Name on the left, value on the right; stacked when the value is long. */
export function Line({ k, children }: { k: ReactNode; children: ReactNode }) {
  return (
    <div className="row flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2.5">
      <dt className="shrink-0 text-[15px] text-ivory-400">{k}</dt>
      <dd className="min-w-0 break-words text-right text-[15px] text-ivory-100 max-sm:text-left">{children}</dd>
    </div>
  );
}

/** A unified diff: what goes is crimson, what comes is sage; the signs say it too. */
export function Diff({ text, empty }: { text: string; empty: string }) {
  if (!text.trim()) return <p className="text-[15px] text-ivory-400">{empty}</p>;
  const lines = text.replace(/\n$/, "").split("\n");
  return (
    <pre className="panel-quiet scrollbar-thin max-h-[46vh] overflow-auto py-3 font-mono text-xs leading-relaxed" tabIndex={0}>
      {lines
        .filter((l) => !/^(index |new file|deleted file|--- |\+\+\+ |\\ No newline)/.test(l))
        .map((l, i) => {
          const [bg, color] = l.startsWith("+") ? ["bg-sage-500/[.12]", "text-sage-400"] : l.startsWith("-") ? ["bg-crimson-500/[.12]", "text-crimson-400"] : l.startsWith("@@") || l.startsWith("diff ") ? ["", "text-ivory-600"] : ["", "text-ivory-300"];
          return (
            <span key={i} className={`block whitespace-pre-wrap break-words px-4 ${bg} ${color}`}>
              {l.startsWith("diff ") ? l.replace(/^diff --git a\/(\S+).*/, "$1") : l.startsWith("@@") ? "⋯" : l || " "}
            </span>
          );
        })}
    </pre>
  );
}

/** Before a stop: which running containers go down with these, and which lose something they use. */
export function Impact({ names, restart = false }: { names: string[]; restart?: boolean }) {
  const t = useT();
  const asked = useQuery(linksQuery);
  const links = asked.data;
  const all = useContainers().data;
  // Never silent: a stop agreed to before the answer must not look like a stop without effect on others.
  if (!links || !all) return <p className="text-[13.5px] text-ivory-400">{t(asked.isError ? "dk.impact.unknown" : "dk.impact.wait")}</p>;
  const up = new Set(all.filter((c) => c.state === "running" && !names.includes(c.name)).map((c) => c.name));
  const hit = (tied: boolean) =>
    Object.entries(links)
      .filter(([n, l]) => up.has(n) && l.some((x) => names.includes(x.name) && (x.how === "tied") === tied))
      .map(([n]) => n)
      .sort();
  const cut = hit(true);
  const lose = hit(false).filter((n) => !cut.includes(n));
  if (!cut.length && !lose.length) return <p className="text-[13.5px] text-ivory-400">{t("dk.impact.none")}</p>;
  return (
    <div className="panel-quiet space-y-3 px-4 py-3 text-[14.5px]">
      {cut.length > 0 && (
        <p>
          <span className="block text-[13px] text-ivory-400">{t("dk.impact.cut")}</span>
          <span className="break-words font-medium text-crimson-400">{cut.join(", ")}</span>
        </p>
      )}
      {lose.length > 0 && (
        <p>
          <span className="block text-[13px] text-ivory-400">{t(restart ? "dk.impact.loseRestart" : "dk.impact.lose")}</span>
          <span className="break-words font-medium text-ivory-50">{lose.join(", ")}</span>
        </p>
      )}
    </div>
  );
}

/** A round tick box, as the app draws them. */
export function Tick({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className={`relative grid size-10 shrink-0 cursor-pointer place-items-center ${disabled ? "opacity-30" : ""}`}>
      <input type="checkbox" className="peer absolute inset-0 cursor-pointer opacity-0" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span className={`grid size-[22px] place-items-center rounded-full transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ivory-100 ${checked ? "bg-crimson-500 text-ivory-50" : "shadow-[inset_0_0_0_1.5px_#6b6760]"}`}>
        {checked && (
          <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3.5 8.5l3 3 6-7" />
          </svg>
        )}
      </span>
    </label>
  );
}
