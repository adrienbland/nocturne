import type { ForgeCodeRun } from "@nocturne/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo } from "../../lib/date";
import { sayError } from "../forge/common";

export const runsKey = (id: string) => ["code", id, "runs"] as const;

/** The last runs of a playground project, each with its files as they were. */
export function RunHistory({ id, onRestore }: { id: string; onRestore: (files: Record<string, string>, run: ForgeCodeRun) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: runsKey(id), queryFn: () => api<ForgeCodeRun[]>(`/api/forge/code/${id}/runs`) });
  const [open, setOpen] = useState<string | null>(null);
  const restore = async (r: ForgeCodeRun) => {
    try {
      onRestore(await api<Record<string, string>>(`/api/forge/code-runs/${r.id}`), r);
    } catch (e) {
      sayError(e);
    }
  };
  if (!q.data) return <div className="min-h-0 flex-1" />;
  return (
    <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-3 pb-3 text-sm">
      {!q.data.length && <p className="py-4 leading-relaxed text-ivory-400">{t("forge.runs.none")}</p>}
      <ul>
        {q.data.map((r) => (
          <li key={r.id} className="row py-1">
            <button className="flex min-h-10 w-full items-center gap-3 text-left" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
              <span className={`num shrink-0 ${r.exitCode === 0 ? "text-sage-400" : "text-crimson-400"}`}>{t("code.exit", { code: r.exitCode ?? "?" })}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-ivory-300">{r.output.trim().split("\n").pop() || t("code.noOutput")}</span>
              <span className="shrink-0 text-[13px] text-ivory-500">{fmtAgo(r.at)}</span>
            </button>
            {open === r.id && (
              <div className="pb-2">
                <pre className="scrollbar-thin max-h-52 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-ivory-300">{r.output || t("code.noOutput")}</pre>
                <button className="pill-line mt-2" onClick={() => void restore(r)}>
                  {t("forge.runs.restore")}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {q.data.length > 0 && (
        <button className="link mt-2 min-h-10" onClick={() => void api(`/api/forge/code/${id}/runs`, { method: "DELETE" }).then(() => qc.invalidateQueries({ queryKey: runsKey(id) }), sayError)}>
          {t("forge.runs.clear")}
        </button>
      )}
    </div>
  );
}
