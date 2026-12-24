import { useMemo } from "react";
import { useT } from "../../i18n";
import { copyText } from "../../lib/menu";
import { Sheet } from "../Overlay";
import { give } from "./exports";
import type { ParamDef, Story } from "./sim/core";
import { useW } from "./words";
import { num } from "./worlds";

const cell = (s: string) => s.replaceAll("|", "\\|");
const table = (head: string[], rows: string[][]) => [`| ${head.map(cell).join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`)].join("\n");
const nice = (v: number) => num(v, Number.isInteger(v) ? 0 : Math.abs(v) < 10 ? 2 : 1);

/** The account of an experiment, in Markdown: what was set, what came out, what happened. Ready for a course note. */
export function Report({
  place,
  seed,
  defs,
  shown,
  paramName,
  option,
  figures,
  curves,
  columns,
  diary,
  onClose,
}: {
  place: string;
  seed: number;
  defs: ParamDef[];
  shown: Record<string, number>;
  paramName: (id: string) => string;
  option: (id: string, v: number) => string;
  figures: string[][];
  curves: Story;
  /** Curves worth a column: id, name. */
  columns: string[][];
  diary: string[][];
  onClose: () => void;
}) {
  const t = useT();
  const { w, lang } = useW();
  // Written once: the run goes on behind the sheet, the account does not move under the eyes.
  const text = useMemo(() => {
    const value = (p: ParamDef, v: number) => (p.choice ? option(p.id, v) : nice(v));
    const c = lang === "fr" ? " : " : ": ";
    const cols = columns.filter(([id]) => curves.y[id!]?.length);
    const n = curves.x.length;
    const step = Math.max(1, Math.ceil((n - 1) / 9));
    const picks = n ? [...new Set([...Array.from({ length: Math.ceil(n / step) }, (_, i) => i * step), n - 1])] : [];
    const when = new Date().toLocaleString(lang === "fr" ? "fr-FR" : "en-GB", { dateStyle: "long", timeStyle: "short" });
    return [
      `# ${place}`,
      w("report.when", { d: when, s: seed }),
      `## ${w("report.settings")}`,
      table([w("report.setting"), w("report.value"), w("report.usual")], defs.map((p) => [paramName(p.id), value(p, shown[p.id] ?? p.value), value(p, p.value)])),
      `## ${w("report.figures")}`,
      figures.map(([k, v]) => `- ${k}${c}${v}`).join("\n"),
      ...(picks.length > 1 && cols.length ? [`## ${w("report.course")}`, table([w("report.step"), ...cols.map((k) => k[1]!)], picks.map((i) => [nice(curves.x[i]!), ...cols.map(([id]) => nice(curves.y[id!]![i] ?? 0))]))] : []),
      ...(diary.length ? [`## ${w("report.story")}`, diary.filter((d) => d[1]).slice(-20).map(([x, d]) => `- ${x}${c}${d}`).join("\n")] : []),
      `## ${w("report.notes")}`,
      w("report.yours"),
    ].join("\n\n");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Sheet
      wide
      title={w("report.title")}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap justify-end gap-3">
          <button className="pill-line" onClick={() => give(`nocturne-${place.toLowerCase().normalize("NFD").replace(/[^a-z]+/g, "-")}.md`, new Blob([text], { type: "text/markdown;charset=utf-8" }))}>
            {w("report.file")}
          </button>
          <button className="pill-red" onClick={() => void copyText(text, w("report.copied"))}>
            {w("report.copy")}
          </button>
        </div>
      }
    >
      <p className="mb-3 text-sm leading-relaxed text-ivory-400">{t("nav.simulations")}. {w("report.lead")}</p>
      <pre className="panel-quiet max-h-[52vh] overflow-auto whitespace-pre-wrap break-words px-4 py-3 text-[13px] leading-relaxed text-ivory-200">{text}</pre>
    </Sheet>
  );
}
