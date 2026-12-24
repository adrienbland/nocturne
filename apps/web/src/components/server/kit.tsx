import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Job } from "@nocturne/shared";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { toast } from "../../lib/menu";
import { tell } from "../realm/moments";
import { Dialog } from "../ui";
import { lng } from "./engine/lng";

/** What the server pages share: dates, colours of state, mutations that say what went wrong, jobs. */

export const say = (e: unknown) => toast(e instanceof ApiError ? e.message : String(e), { tone: "err", ms: 7000 });

/** A POST/PUT/DELETE that refreshes the given queries and shows its error. */
export function useSend<V = void, R = unknown>(run: (v: V) => Promise<R>, keys: string[], done?: (r: R, v: V) => void, failed?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: (r, v) => {
      for (const k of keys) void qc.invalidateQueries({ queryKey: [k] });
      tell({ kind: "machine", what: keys[0] ?? "", good: true });
      done?.(r, v);
    },
    onError: (e) => (say(e), tell({ kind: "machine", what: keys[0] ?? "", good: false }), failed?.()),
  });
}

/** "12 s", "4 min", "3 h", "5 j": the biggest unit is enough. */
export function useAgo() {
  const t = useT();
  return (iso: string | null | undefined) => {
    if (!iso) return "";
    const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
    const [n, u] = s < 60 ? [s, "s"] : s < 3600 ? [s / 60, "min"] : s < 86_400 ? [s / 3600, "h"] : [s / 86_400, t("server.day")];
    return `${Math.floor(n as number)} ${u}`;
  };
}
export const clock = (iso: string) => new Date(iso).toLocaleTimeString(lng(), { hour: "2-digit", minute: "2-digit" });
export const dayClock = (iso: string) => new Date(iso).toLocaleString(lng(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Solid when it runs, a ring when it does not, crimson when it is broken. */
export function StateDot({ tone }: { tone: "on" | "off" | "bad" | "wait" }) {
  const c = { on: "bg-sage-500", off: "shadow-[inset_0_0_0_1.5px_#54545C]", bad: "bg-crimson-500", wait: "bg-ember-400 animate-pulse" }[tone];
  return <span className={`size-2.5 shrink-0 rounded-full ${c}`} aria-hidden="true" />;
}

/** Says what will happen before a serious action. */
export function Confirm({ title, children, action, onYes, onClose, typed }: { title: string; children: ReactNode; action: string; onYes: () => void; onClose: () => void; typed?: string }) {
  const t = useT();
  const [v, setV] = useState("");
  const ok = !typed || v.trim() === typed;
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button className="pill-ghost" onClick={onClose}>
            {t("server.cancel")}
          </button>
          <button className="pill-red" disabled={!ok} onClick={() => (onYes(), onClose())}>
            {action}
          </button>
        </div>
      }
    >
      <div className="space-y-4 text-[15px] leading-relaxed text-ivory-300">
        {children}
        {typed && (
          <label className="block">
            <span className="mb-2 block text-sm">{t("server.typeName", { name: typed })}</span>
            <input className="field" value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} />
          </label>
        )}
      </div>
    </Dialog>
  );
}

const JOB: Record<Job["state"], MessageKey> = { waiting: "server.job.waiting", running: "server.job.running", done: "server.job.done", failed: "server.job.failed" };

/** Long work on the server (images downloaded, services started): its progress, and the log on demand. */
export function Jobs({ onDone }: { onDone?: () => void }) {
  const t = useT();
  const ago = useAgo();
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["server-jobs"],
    queryFn: () => api<Job[]>("/api/server/jobs"),
    refetchInterval: (x) => (x.state.data?.some((j) => j.state === "running" || j.state === "waiting") ? 1500 : 15_000),
    retry: false,
  });
  const busy = q.data?.filter((j) => j.state === "running" || j.state === "waiting").length ?? 0;
  const was = useRef(0);
  useEffect(() => {
    if (was.current && !busy) onDone?.();
    was.current = busy;
  }, [busy, onDone]);
  const recent = (q.data ?? []).filter((j) => j.state === "running" || j.state === "waiting" || Date.now() - Date.parse(j.endedAt ?? j.startedAt) < 30 * 60_000).slice(0, 6);
  if (!recent.length) return null;
  return (
    <section className="panel mb-8 px-4 py-1" aria-label={t("server.jobs")}>
      <ul>
        {recent.map((j) => (
          <li key={j.id} className="row">
            <button className="flex min-h-12 w-full items-center gap-3 py-2 text-left" onClick={() => setOpen(j.id)}>
              <StateDot tone={j.state === "done" ? "on" : j.state === "failed" ? "bad" : j.state === "running" ? "wait" : "off"} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] text-ivory-100">{j.title}</span>
                {j.state === "running" && <span className="block truncate font-mono text-xs text-ivory-500">{j.log}</span>}
              </span>
              <span className={`shrink-0 text-sm ${j.state === "failed" ? "text-crimson-400" : "text-ivory-400"}`}>
                {t(JOB[j.state])}
                {j.endedAt && <span className="text-ivory-500">, {t("server.ago", { t: ago(j.endedAt) })}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open && <JobLog id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function JobLog({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useT();
  const q = useQuery({ queryKey: ["server-job", id], queryFn: () => api<Job>(`/api/server/jobs/${id}`), retry: false, refetchInterval: (x) => (x.state.data?.endedAt || x.state.error ? false : 1000) });
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => box.current?.scrollTo(0, box.current.scrollHeight), [q.data?.log]);
  return (
    <Dialog wide title={q.data?.title ?? "…"} onClose={onClose}>
      <pre ref={box} className="scrollbar-thin max-h-[55vh] overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-ivory-300">
        {q.isError ? t("server.needAdmin") : q.data?.log}
      </pre>
    </Dialog>
  );
}
