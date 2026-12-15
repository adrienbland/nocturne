import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { fmtAgo } from "../lib/date";
import { toast } from "../lib/menu";
import { useGrades, type GradeItem, type GradeUnit } from "../lib/school";

/** A–D as the school writes them; C, D and "Cna" are not passed yet. */
export function GradeBadge({ grade, note }: { grade: string | null; note?: number | null }) {
  if (!grade && (note === null || note === undefined)) return <span className="num w-9 shrink-0 text-center text-xs text-ivory-600">—</span>;
  const failed = !!grade && /^(C|D|Cna)$/i.test(grade);
  return (
    <span
      className={`num inline-flex h-6 min-w-9 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-xs font-semibold ${failed ? "bg-crimson-500/20 text-crimson-200" : "bg-ivory-100/10 text-ivory-100"}`}
    >
      {grade}
      {note !== null && note !== undefined && <span className="font-normal text-ivory-400">{note}</span>}
    </span>
  );
}

/** "Génie logiciel - Programmation système (CCTL)" under the unit "Génie logiciel": the repeated prefix goes. */
function shortTitle(it: GradeItem, unit: GradeUnit) {
  const prefixes = new Set(unit.items.map((i) => /^(.+?) - /.exec(i.title)?.[1]).filter(Boolean));
  let t = it.title;
  if (prefixes.size === 1) t = t.replace(/^.+? - /, "");
  return it.kind ? t.replace(new RegExp(`\\s*\\(${it.kind.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)$`), "") : t;
}

export function GradesSection() {
  const t = useT();
  const qc = useQueryClient();
  const { data } = useGrades();
  const [busy, setBusy] = useState(false);
  if (!data?.available || (!data.units.length && !data.lastError && !data.lastRun)) return null;
  const semesters = [...new Set(data.units.map((u) => u.semester))].sort((a, b) => b - a);
  return (
    <section className="mt-14" aria-labelledby="h-grades">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="h-grades" className="title text-[17px] text-ivory-300">
          {t("grades.title")}
        </h2>
        <span className="text-xs text-ivory-500">
          {data.lastError ? (
            <span className="text-crimson-300">{t("tt.error")}</span>
          ) : data.lastRun ? (
            t("tt.updated", { ago: fmtAgo(data.lastRun) })
          ) : (
            t("tt.never")
          )}
        </span>
        <button
          className="ml-auto text-xs text-ivory-400 underline-offset-4 hover:text-ivory-100 hover:underline disabled:opacity-50"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void api("/api/grades/sync", { method: "POST" })
              .then(
                () => toast(t("grades.synced")),
                () => toast(t("common.error"), { tone: "err" }),
              )
              .finally(() => (setBusy(false), void qc.invalidateQueries({ queryKey: ["grades"] }), void qc.invalidateQueries({ queryKey: ["activity"] })));
          }}
        >
          {busy ? t("moodle.syncing") : t("tt.sync")}
        </button>
      </div>
      {semesters.map((s) => {
        const units = data.units.filter((u) => u.semester === s);
        const items = units.flatMap((u) => u.items);
        const graded = items.filter((i) => i.grade || i.note !== null).length;
        const ects = units.reduce((n, u) => n + (u.grade && !/^(C|D|Cna)$/i.test(u.grade) ? (u.ects ?? 0) : 0), 0);
        return (
          <div key={s} className="mb-8">
            <p className="mb-3 text-sm text-ivory-400">
              {t("grades.semester", { n: s })} · {t("grades.progress", { graded, total: items.length })}
              {ects > 0 && ` · ${t("grades.ects", { n: ects })}`}
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              {units.map((u) => (
                <article key={u.code} className="rounded-xl border border-ink-700 bg-ink-900/60 p-4">
                  <header className="mb-2 flex items-start gap-3">
                    <h3 className="min-w-0 flex-1 text-sm font-medium leading-snug text-ivory-100">
                      <span className="num mr-1.5 text-ivory-500">UE {u.code}</span>
                      {u.title}
                    </h3>
                    {u.ects !== null && <span className="num shrink-0 pt-0.5 text-[11px] text-ivory-500">{t("grades.ects", { n: u.ects })}</span>}
                    <GradeBadge grade={u.grade} />
                  </header>
                  <ul className="divide-y divide-ink-800">
                    {u.items.map((it, i) => (
                      <li key={i} className="flex items-center gap-3 py-1.5 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className={it.grade || it.note !== null ? "text-ivory-200" : "text-ivory-400"}>{shortTitle(it, u)}</span>
                          {(it.kind || it.coeff !== null) && (
                            <span className="block text-[11px] text-ivory-600">
                              {[it.kind, it.coeff !== null ? t("grades.coeff", { n: it.coeff }) : null].filter(Boolean).join(" · ")}
                            </span>
                          )}
                        </span>
                        <GradeBadge grade={it.grade} note={it.note} />
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
