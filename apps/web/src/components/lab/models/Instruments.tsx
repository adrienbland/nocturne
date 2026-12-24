import type { LabLine, LabRun, LabTrack } from "@nocturne/shared";
import { useState, type CSSProperties } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { copyText } from "../../../lib/menu";
import { bytes } from "../../server/admin";
import { fr, percent, useAct, usePaper } from "./api";
import { INK, Lines, useWidth } from "./charts";
import { Part } from "./Reports";

type Dial = "lr" | "grad" | "speed" | "temp" | "power" | "memory";
const DIALS: { id: Dial; unit: string; digits: number; of: (t: LabTrack) => number | null }[] = [
  { id: "lr", unit: "×10⁻⁴", digits: 2, of: (t) => t.lr * 1e4 },
  { id: "grad", unit: "", digits: 2, of: (t) => t.grad },
  { id: "speed", unit: "/s", digits: 0, of: (t) => t.speed },
  { id: "temp", unit: "°C", digits: 0, of: (t) => t.temp },
  { id: "power", unit: "W", digits: 0, of: (t) => t.power },
  { id: "memory", unit: "Go", digits: 1, of: (t) => (t.memory === null ? null : t.memory / 1e9) },
];

/** Six dials on the same steps: one hand reads them all. */
export function Instruments({ run }: { run: LabRun }) {
  const t = useT();
  const [step, setStep] = useState<number | null>(null);
  const track = run.track ?? [];
  if (track.length < 3) return null;
  const watts = track.flatMap((x) => (x.power === null ? [] : [x.power]));
  const hours = (run.pace?.seconds ?? 0) / 3600;
  const wh = watts.length && hours ? (watts.reduce((a, b) => a + b, 0) / watts.length) * hours : null;
  const [first, last] = [track[0]!.step, track.at(-1)!.step];
  return (
    <Part title={t("md.t.title")} lead={t("md.t.lead")} wide>
      <div className="grid gap-x-10 gap-y-9 sm:grid-cols-2 xl:grid-cols-3">
        {DIALS.map((d) => {
          const points = track.flatMap((x) => ((v) => (v === null ? [] : [[x.step, v] as [number, number]]))(d.of(x)));
          if (points.length < 3) return null;
          const now = step === null ? points.at(-1)! : points.reduce((a, p) => (Math.abs(p[0] - step) < Math.abs(a[0] - step) ? p : a));
          return (
            <div key={d.id} className="min-w-0">
              <p className="flex items-baseline justify-between gap-3">
                <span className="text-[14.5px] font-semibold text-ivory-50">{t(`md.t.${d.id}` as MessageKey)}</span>
                <span className="num whitespace-nowrap text-[14px] text-ivory-200">
                  <b className="text-[16px] font-semibold text-ivory-50">{fr(now[1], d.digits)}</b> {d.unit}
                </span>
              </p>
              <p className="mb-1 mt-0.5 min-h-[2.8em] text-[13px] leading-snug text-ivory-400">{t(`md.t.${d.id}.what` as MessageKey)}</p>
              <Lines
                bare
                height={128}
                label={t(`md.t.${d.id}` as MessageKey)}
                unit={d.unit}
                digits={d.digits}
                min={d.id === "temp" ? Math.min(30, ...points.map((p) => p[1])) : 0}
                mark={d.id === "temp" ? { y: 84, text: "84 °C" } : null}
                xText={(x) => `${t("md.ch.step")} ${Math.round(x)}`}
                xTicks={[first, last]}
                hover={step}
                onHover={setStep}
                series={[{ key: d.id, label: "", color: d.id === "temp" || d.id === "power" ? INK.warm : INK.plain, points }]}
              />
            </div>
          );
        })}
      </div>
      {wh !== null && <p className="num mt-5 text-[14px] text-ivory-300">{t("md.t.energy", { n: fr(wh, wh < 10 ? 1 : 0) })}</p>}
    </Part>
  );
}

/** The rows it learned worst, which are often the ones written wrong. */
export function Hardest({ run, onData }: { run: LabRun; onData: () => void }) {
  const t = useT();
  const list = run.hard ?? [];
  if (!list.length) return null;
  const top = Math.max(...list.map((h) => h.loss), 1e-6);
  return (
    <Part title={t("md.t.hard")} lead={t("md.t.hardLead")} wide>
      <ul>
        {list.slice(0, 6).map((h, i) => (
          <li key={i} className="row grid items-start gap-x-6 gap-y-1.5 py-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_7rem]">
            <span className="line-clamp-2 whitespace-pre-line break-words text-[14.5px] text-ivory-100">{h.prompt}</span>
            <span className="line-clamp-2 whitespace-pre-line break-words text-[14.5px] text-ivory-300">{h.answer}</span>
            <span className="num flex items-center gap-2 text-[13px] text-ivory-400">
              <span className="mdl-bar-rule flex-1">
                <span style={{ width: `${(h.loss / top) * 100}%`, "--ink": INK.warm } as CSSProperties} />
              </span>
              {fr(h.loss, 2)}
            </span>
          </li>
        ))}
      </ul>
      <button className="pill-line mt-4" onClick={onData}>
        {t("md.t.hardFix")}
      </button>
    </Part>
  );
}

/** Was it sure when it was right, and did it hesitate when it was wrong? */
export function Confidence({ run, exam }: { run: LabRun; exam: string | undefined }) {
  const t = useT();
  const paper = usePaper(exam, run.status);
  const [box, W] = useWidth();
  const [on, setOn] = useState<number | null>(null);
  const sure = run.sure ?? [];
  const lora = paper.data?.scores.find((s) => s.who === "lora");
  // Without a paper kept by the hub, the answers of the run itself say what was right.
  const rows = sure
    .map((p, i) => {
      const a = run.answers[i];
      const kept = paper.data?.rows[i]?.said.lora;
      const right = kept ? kept.score >= 0.99 : a?.after != null && a.after.trim().toLowerCase() === a.expected.trim().toLowerCase();
      return { p, right, prompt: a?.prompt ?? "", said: a?.after ?? "" };
    })
    .sort((a, b) => a.p - b.p);
  if (rows.length < 4 || (lora && lora.metric !== "exact")) return null;
  const mean = (l: typeof rows) => l.reduce((s, r) => s + r.p, 0) / l.length;
  const [good, bad] = [rows.filter((r) => r.right), rows.filter((r) => !r.right)];
  const w = W / rows.length;
  const cur = on !== null ? rows[on] : null;
  return (
    <Part title={t("md.t.sure")} lead={t("md.t.sureLead")} wide>
      <div ref={box}>
        <svg width={W} height={150} className="block touch-pan-y" role="img" aria-label={t("md.t.sure")} onPointerLeave={() => setOn(null)} onPointerMove={(e) => setOn(Math.max(0, Math.min(rows.length - 1, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / w))))}>
          {rows.map((r, i) => (
            <rect key={i} x={i * w + 1} width={Math.max(2, w - 2)} y={148 - r.p * 140} height={r.p * 140} rx={Math.min(3, w / 4)} fill={r.right ? INK.plain : INK.main} opacity={on === null || on === i ? 1 : 0.55} />
          ))}
          <line x1="0" x2={W} y1="149" y2="149" stroke={INK.axis} />
        </svg>
      </div>
      <p className="num mt-2 line-clamp-2 min-h-[1.5em] break-words text-[13.5px] text-ivory-300" aria-live="polite">
        {cur ? `${percent(cur.p)}, ${t(cur.right ? "md.t.sureRight" : "md.t.sureWrong")} : ${cur.prompt} → ${cur.said}` : ""}
      </p>
      {good.length > 0 && <p className="mt-1 max-w-[64ch] text-[15px] leading-relaxed text-ivory-200">{bad.length ? t("md.t.sureNote", { a: percent(mean(good)), b: percent(mean(bad)) }) : t("md.t.sureGood", { a: percent(mean(good)) })}</p>}
    </Part>
  );
}

/** Every version on the same paper. */
export function Progress({ line }: { line: LabLine }) {
  const t = useT();
  const done = [...line.versions].filter((v) => v.scores.some((s) => s.who === "lora")).sort((a, b) => a.n - b.n);
  if (done.length < 2) return null;
  const of = (who: string[]) => done.flatMap((v) => ((s) => (s.length ? [[v.n, Math.max(...s.map((x) => x.score)) * 100] as [number, number]] : []))(v.scores.filter((s) => who.includes(s.who) && s.done)));
  const by = new Map(done.map((v) => [v.n, v]));
  return (
    <Part title={t("md.t.versions")} lead={t("md.t.versionsLead")} wide>
      <Lines
        height={240}
        label={t("md.t.versions")}
        unit="%"
        digits={0}
        min={0}
        max={100}
        xTicks={done.length > 6 ? [done[0]!.n, done.at(-1)!.n] : done.map((v) => v.n)}
        xText={(x) => `v${Math.round(x)}, ${by.get(Math.round(x))?.rows ?? ""} ${t("md.t.vRows")}`}
        series={[
          { key: "lora", label: t("md.t.vAfter"), color: INK.main, points: of(["lora"]) },
          { key: "base", label: t("md.t.vBase"), color: INK.plain, dash: "2 4", points: of(["base"]) },
          { key: "simple", label: t("md.t.vSimple"), color: INK.test, dash: "6 4", points: of(["nearest", "frequent", "small", "rule"]) },
        ]}
      />
    </Part>
  );
}

/** The whole model in one file, for another machine: made on demand, then where it is and how to use it. */
export function Takeaway({ run, admin, busy }: { run: LabRun; admin: boolean; busy: boolean }) {
  const t = useT();
  const go = useAct((_: void) => api(`/api/lab/runs/${run.id}`, { body: { action: "export" } }));
  if (run.status !== "done") return null;
  const file = run.exported?.file ?? "";
  const dir = file.slice(0, file.lastIndexOf("/"));
  const line = `cd ${dir} && ollama create ${run.name} -f Modelfile`;
  return (
    <Part title={t(run.exported ? "md.a.exported" : "md.a.file")} lead={t(run.exported ? "md.a.exportedLead" : "md.a.fileLead")} wide>
      {run.exported ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <code className="min-w-0 flex-1 basis-60 break-all font-mono text-[13px] leading-relaxed text-ivory-100">{line}</code>
            <button className="pill-line" onClick={() => void copyText(line, t("md.a.copied"))}>
              {t("md.a.copy")}
            </button>
          </div>
          <p className="num mt-2 break-all text-[13px] text-ivory-400">
            {file}, {bytes(run.exported.size)}
          </p>
        </>
      ) : (
        <button className="pill-line" disabled={!admin || busy || go.isPending} onClick={() => go.mutate()}>
          {t(go.isPending ? "md.a.exporting" : "md.a.export")}
        </button>
      )}
      {run.size > 1e6 && <p className="num mt-3 text-[13px] text-ivory-400">{t("lab.m.size", { s: bytes(run.size) })}</p>}
      {run.exportError && <p className="mt-3 text-sm text-crimson-300">{t("md.a.exportFailed", { why: run.exportError })}</p>}
    </Part>
  );
}
