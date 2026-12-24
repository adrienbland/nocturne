import type { LabClassReport, LabForecastReport, LabGuessReport, LabOddReport, LabReport, LabSearchReport, LabSmallScore } from "@nocturne/shared";
import { useState, type ReactNode } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { fmtDateTime, fmtDayMonth, relativeDays } from "../../../lib/date";
import { SectionTitle, Segmented } from "../../ui";
import { fr, percent } from "./api";
import { Bars, Chart, Dots, INK, Lines, Matrix } from "./charts";
import { Weights } from "./Small";

/** The exam of each kind of small model, drawn. */
export function Report({ r }: { r: LabReport }) {
  if (r.kind === "forecast") return <Forecast r={r} />;
  if (r.kind === "class") return <Sorting r={r} />;
  if (r.kind === "odd") return <Odd r={r} />;
  if (r.kind === "search") return <Search r={r} />;
  return <Guess r={r} />;
}

export function Part({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <SectionTitle>{title}</SectionTitle>
      {lead && <p className="-mt-1 mb-5 max-w-[66ch] text-[14.5px] leading-relaxed text-ivory-400">{lead}</p>}
      {children}
    </section>
  );
}
const who = (s: { who: string }) => `md.r.${s.who}` as MessageKey;
const day = (s: number) => fmtDayMonth(new Date(s * 1000));
const moment = (s: number) => fmtDateTime(new Date(s * 1000).toISOString());

/** Errors, the smallest first: here a short bar is a good bar. */
function Errors({ scores, unit, chosen }: { scores: LabSmallScore[]; unit: string; chosen?: string }) {
  const t = useT();
  return (
    <Part title={t("md.s.exam")} lead={t("md.fc.exam")}>
      <Bars text={(v) => `${fr(v, v < 10 ? 2 : 0)} ${unit}`} rows={[...scores].sort((a, b) => a.value - b.value).map((s) => ({ key: s.who, label: t(who(s)), value: s.value, color: s.who === (chosen ?? "model") ? INK.main : INK.plain }))} wide="12rem" />
    </Part>
  );
}

function Forecast({ r }: { r: LabForecastReport }) {
  const t = useT();
  const long = r.step >= 86_400;
  const last = r.points.at(-1)!;
  // The past is only there to give the measure of what follows.
  const past = r.points.slice(-Math.max(60, r.ahead.length * 3));
  const text = (x: number) => (long ? day(x) : moment(x));
  const flat = Math.abs(r.slope) < Math.max(0.005, Math.abs(last[1]) * 0.002);
  const amount = `${fr(Math.abs(r.slope), Math.abs(r.slope) < 1 ? 2 : 1)} ${r.unit}`;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-14">
      <Part title={t("md.fc.title")} lead={t("md.fc.lead")}>
        <Chart
          head={[t("md.ch.when"), t("md.fc.ahead"), t("md.s.between", { a: "", b: "" }).trim()]}
          rows={() => r.ahead.map((a) => [text(a[0]), `${fr(a[1], 1)} ${r.unit}`, `${fr(a[2], 1)} – ${fr(a[3], 1)}`])}
        >
          <Lines
            height={320}
            label={t("md.fc.title")}
            unit={r.unit}
            xText={text}
            band={[[last[0], last[1], last[1]], ...r.ahead.map((a) => [a[0], a[2], a[3]] as [number, number, number])]}
            mark={r.limit !== null ? { y: r.limit, text: `${t("md.fc.limit")} ${fr(r.limit, 0)} ${r.unit}` } : null}
            series={[
              { key: "real", label: t("md.fc.measured"), color: INK.plain, points: past },
              { key: "said", label: t("md.fc.said"), color: INK.test, points: r.said.filter((p) => p[0] >= past[0]![0]) },
              { key: "ahead", label: t("md.fc.ahead"), color: INK.main, dash: "6 4", points: [last, ...r.ahead.map((a) => [a[0], a[1]] as [number, number])] },
            ]}
          />
        </Chart>
        <p className="mt-3 max-w-[66ch] border-l-2 border-crimson-500 pl-4 text-[15.5px] leading-relaxed text-ivory-100">
          {flat ? t("md.fc.flat") : t(r.slope > 0 ? "md.fc.up" : "md.fc.down", { n: amount })} {r.limit !== null && (r.reach ? t("md.fc.reach", { d: `${relativeDays(Math.round((r.reach * 1000 - Date.now()) / 86_400_000))} (${day(r.reach)})` }) : t("md.fc.never"))} {t("md.fc.inside", { p: percent(r.inside) })}
        </p>
      </Part>
      {r.hours && (
        <Part title={t("md.fc.hours")} lead={t("md.fc.hoursLead")}>
          <Hours hours={r.hours} unit={r.unit} />
        </Part>
      )}
      <Errors scores={r.scores} unit={r.unit} chosen={r.chosen} />
    </div>
  );
}
/** Twenty-four bars around noon, the busiest hour said aloud. */
function Hours({ hours, unit }: { hours: number[]; unit: string }) {
  const [on, setOn] = useState<number | null>(null);
  const [lo, hi] = [Math.min(...hours), Math.max(...hours)];
  const top = hours.indexOf(hi);
  const h = on ?? top;
  return (
    <div>
      <p className="num mb-3 text-[15px] text-ivory-200">
        <span className="figure text-[1.8rem] text-ivory-50">{`${fr(hours[h]!, 1)} ${unit}`}</span> <span className="text-ivory-400">{`${h} h`}</span>
      </p>
      <div className="flex h-36 items-end gap-[2px]" onPointerLeave={() => setOn(null)}>
        {hours.map((v, i) => (
          <span key={i} className="flex h-full flex-1 items-end" onPointerEnter={() => setOn(i)} title={`${i} h : ${fr(v, 1)} ${unit}`}>
            <span className="block w-full rounded-t-[3px]" style={{ height: `${18 + ((v - lo) / (hi - lo || 1)) * 82}%`, background: i === h ? INK.main : "#6B6760" }} />
          </span>
        ))}
      </div>
      <div className="num mt-1.5 flex justify-between text-[12.5px] text-ivory-400">
        {["0 h", "6 h", "12 h", "18 h", "23 h"].map((x) => (
          <span key={x}>{x}</span>
        ))}
      </div>
    </div>
  );
}

function Sorting({ r }: { r: LabClassReport }) {
  const t = useT();
  const [label, setLabel] = useState(r.words[0]?.label ?? "");
  const words = r.words.find((w) => w.label === label) ?? r.words[0];
  const [a, b] = [r.curve.at(-2), r.curve.at(-1)];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-14">
      <Part title={t("md.s.exam")} lead={t("md.s.points", { n: r.total })}>
        <Bars max={1} text={percent} wide="12rem" rows={[...r.scores].sort((x, y) => y.value - x.value).map((s) => ({ key: s.who, label: t(who(s)), value: s.value, color: s.who === "model" ? INK.main : INK.plain }))} />
      </Part>
      <Part title={t("md.c.matrix")} lead={t("md.c.matrixLead")}>
        <Chart head={[t("md.c.right"), t("md.c.said"), "n"]} rows={() => r.matrix.flatMap((row, i) => row.flatMap((n, j) => (n ? [[r.labels[i]!, r.labels[j]!, n]] : []))).sort((x, y) => Number(y[2]) - Number(x[2]))}>
          <Matrix labels={r.labels} matrix={r.matrix} right={t("md.c.right")} said={t("md.c.said")} say={(x, y, n) => t(x === y ? "md.c.cellOk" : "md.c.cell", { a: x, b: y, n })} />
        </Chart>
      </Part>
      <div className="grid gap-x-12 gap-y-14 xl:grid-cols-2">
        <Part title={t("md.c.calib")} lead={t("md.c.calibLead")}>
          <Dots height={280} label={t("md.c.calib")} diagonal axes={{ x: `${t("md.c.calibX")} (%)`, y: `${t("md.c.calibY")} (%)`, max: 100 }} dots={r.bins.map((x) => ({ x: x.sure * 100, y: x.right * 100, color: INK.main, r: 5 + Math.min(10, Math.sqrt(x.n) / 1.6), title: `${t("md.c.calibX")} ${percent(x.sure)}, ${t("md.c.calibY")} ${percent(x.right)} (${x.n})` }))} />
        </Part>
        {r.curve.length > 1 && (
          <Part title={t("md.c.curve")} lead={t(b!.score - a!.score > 0.015 ? "md.c.curveMore" : "md.c.curveFlat")}>
            <Lines height={280} label={t("md.c.curve")} unit="%" digits={0} min={0} max={100} xText={(x) => t("md.s.points", { n: Math.round(x) })} xTicks={[r.curve[0]!.rows, b!.rows]} series={[{ key: "s", label: "", color: INK.main, points: r.curve.map((c) => [c.rows, c.score * 100]) }]} />
          </Part>
        )}
      </div>
      {words && (
        <Part title={t("md.c.words")}>
          <select className="field mb-5 w-full max-w-xs" aria-label={t("md.c.right")} value={words.label} onChange={(e) => setLabel(e.target.value)}>
            {r.words.map((w) => (
              <option key={w.label}>{w.label}</option>
            ))}
          </select>
          <Weights list={words.words} title={words.label} />
        </Part>
      )}
      {r.wrong.length > 0 && (
        <Part title={t("md.c.wrong")} lead={t("md.c.wrongLead")}>
          <ul>
            {r.wrong.slice(0, 8).map((w, i) => (
              <li key={i} className="row grid gap-x-8 gap-y-1 py-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                <span className="line-clamp-2 break-words text-[14.5px] text-ivory-100">{w.prompt}</span>
                <span className="num text-[14px] text-ivory-300">
                  <span className="block text-crimson-300">{t("md.c.wrongLine", { a: w.said, p: percent(w.sure) })}</span>
                  {t("md.c.shouldBe", { a: w.expected })}
                </span>
              </li>
            ))}
          </ul>
        </Part>
      )}
    </div>
  );
}

/** Several services slow in the same minutes are one event, told once. */
function together(odd: LabOddReport["odd"]): LabOddReport["odd"][] {
  const groups: LabOddReport["odd"][] = [];
  for (const o of odd) {
    const g = groups.find((x) => Math.abs(x[0]!.at - o.at) < 300 && o.why.startsWith("delay") && !x.some((y) => y.title === o.title));
    if (g) g.push(o);
    else groups.push([o]);
  }
  return groups.flatMap((g) => (g.length > 2 ? [g] : g.map((o) => [o])));
}
function Odd({ r }: { r: LabOddReport }) {
  const t = useT();
  const why = (s: string) => {
    const [k = "new", a = "", b = ""] = s.split("|");
    return t(`md.w.${k}` as MessageKey, { a, b });
  };
  const x0 = r.points[0]?.[0] ?? 0;
  const span = (r.points.at(-1)?.[0] ?? 0) - x0;
  const legend = [
    { label: t("md.o.usual"), color: "#858078" },
    { label: t("md.o.odd"), color: INK.main },
  ];
  const dot = (p: [number, number, 0 | 1], title: string) => ({ x: p[0], y: p[1], color: p[2] ? INK.main : "#858078", r: p[2] ? 5 : 3, title });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-14">
      <Part title={t("md.o.time")} lead={t("md.o.timeLead")}>
        <Chart head={[t("md.ch.when"), t("md.o.odd")]} rows={() => r.points.filter((p) => p[2]).map((p) => [moment(p[0]), percent(p[1])])}>
          <Timeline points={r.points} line={r.line} lineText={t("md.o.line")} label={t("md.o.time")} text={span > 4 * 86_400 ? day : moment} />
        </Chart>
        <p className="num mt-1 text-[13.5px] text-ivory-400">{t("md.o.total", { n: r.total.toLocaleString("fr-FR"), g: r.groups })}</p>
      </Part>
      <Part title={t("md.o.list")}>
        {r.odd.length ? (
          <ul>
            {together(r.odd).map((g, i) => {
              const o = g[0]!;
              const many = g.length > 2;
              return (
                <li key={i} className="row grid gap-x-6 gap-y-0.5 py-3 sm:grid-cols-[9rem_minmax(0,1fr)_3.5rem]">
                  <span className="num text-[13.5px] text-ivory-400">{moment(o.at)}</span>
                  <span className="min-w-0 text-[14.5px] text-ivory-100">
                    {o.title && <span className="block break-words font-medium">{g.map((x) => x.title).join(", ")}</span>}
                    <span className={o.title ? "text-[13.5px] text-ivory-400" : ""}>{many && o.title ? t("md.o.together", { n: g.length }) : why(o.why)}</span>
                  </span>
                  <span className="num text-[14px] text-ivory-50 sm:text-right">{percent(o.score)}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-[15px] text-ivory-300">{t("md.o.none")}</p>
        )}
      </Part>
      <div className="grid gap-x-12 gap-y-14 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Part title={t("md.o.map")} lead={t(r.unit ? "md.o.mapGroups" : "md.o.mapLead")}>
          <Dots height={320} label={t("md.o.map")} legend={legend} dots={[...r.map].sort((a, b) => a[2] - b[2]).map((p) => dot(p, t(p[2] ? "md.o.odd" : "md.o.usual")))} />
        </Part>
        <Part title={t("md.s.exam")} lead={t("md.o.exam")}>
          {(["found", "alarms"] as const).map((k) => (
            <div key={k} className="mb-6">
              <p className="mb-2 text-[14px] font-medium text-ivory-200">{t(`md.o.${k}` as MessageKey)}</p>
              <Bars max={1} text={percent} rows={r.exam.map((e) => ({ key: e.who, label: t(who(e)), value: e[k], color: e.who === "model" ? INK.main : INK.plain }))} />
            </div>
          ))}
        </Part>
      </div>
    </div>
  );
}
/** One stem per moment: the tall ones are what matters. */
function Timeline({ points, line, lineText, label, text }: { points: [number, number, 0 | 1][]; line: number; lineText: string; label: string; text: (s: number) => string }) {
  const x0 = points[0]?.[0] ?? 0;
  const x1 = points.at(-1)?.[0] ?? 1;
  const [on, setOn] = useState<number | null>(null);
  const p = on !== null ? points[on] : null;
  const X = (v: number) => ((v - x0) / (x1 - x0 || 1)) * 1000;
  return (
    <div>
      <div className="relative h-52 border-b border-ivory-100/25">
        <svg viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute inset-0 size-full touch-pan-y" role="img" aria-label={label} onPointerLeave={() => setOn(null)} onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = x0 + ((e.clientX - r.left) / r.width) * (x1 - x0);
          setOn(points.reduce((a, q, i) => (Math.abs(q[0] - x) < Math.abs(points[a]![0] - x) ? i : a), 0));
        }}>
          {points.map((q, i) => (
            <line key={i} x1={X(q[0])} x2={X(q[0])} y1={200} y2={198 - q[1] * 190} stroke={q[2] ? INK.main : i === on ? "#F2EDE3" : "#6B6760"} strokeWidth={q[2] ? 2.5 : 1.5} vectorEffect="non-scaling-stroke" />
          ))}
          <line x1="0" x2="1000" y1={198 - line * 190} y2={198 - line * 190} stroke={INK.warm} strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="pointer-events-none absolute left-0 rounded bg-ink-950/85 pr-1.5 text-[12.5px] font-medium text-ivory-200" style={{ bottom: `calc(${(line * 95).toFixed(1)}% + 4px)` }}>
          {lineText}
        </span>
      </div>
      <p className="num mt-1.5 flex justify-between gap-3 text-[12.5px] text-ivory-400">
        <span>{text(x0)}</span>
        <span className="text-ivory-100">{p && `${moment(p[0])}, ${percent(p[1])}`}</span>
        <span>{text(x1)}</span>
      </p>
    </div>
  );
}

/* Four folders at most keep their own colour, always the same one; the others stay grey. */
const GROUP = [INK.main, INK.test, INK.warm, INK.plain];
function Search({ r }: { r: LabSearchReport }) {
  const t = useT();
  const [k, setK] = useState<"five" | "first">("five");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-14">
      <Part title={t("md.q.map")} lead={t("md.q.mapLead", { n: r.notes, w: r.words.toLocaleString("fr-FR") })}>
        <Dots
          height={460}
          label={t("md.q.map")}
          legend={[...r.groups.slice(0, 4).map((g, i) => ({ label: g, color: GROUP[i]! })), ...(r.map.some((m) => m.group < 0 || m.group > 3) ? [{ label: t("md.ch.others"), color: "#6B6760" }] : [])]}
          dots={r.map.map((m) => ({ x: m.x, y: m.y, title: m.title, color: GROUP[m.group] ?? "#6B6760", r: 4.5 }))}
        />
      </Part>
      <Part title={t("md.s.exam")} lead={t("md.q.exam")}>
        <Segmented
          className="mb-5"
          label={t("md.s.exam")}
          value={k}
          options={[
            ["five", t("md.q.five")],
            ["first", t("md.q.first")],
          ]}
          onChange={setK}
        />
        <Bars max={1} text={percent} wide="12rem" rows={[...r.exam].sort((a, b) => b[k] - a[k]).map((e) => ({ key: e.who, label: t(e.who === "model" ? "md.r.sense" : who(e)), value: e[k], color: e.who === "mix" ? INK.main : INK.plain }))} />
      </Part>
    </div>
  );
}

function Guess({ r }: { r: LabGuessReport }) {
  const t = useT();
  const max = Math.max(...r.points.flat(), 1);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-14">
      <Errors scores={r.scores} unit={r.unit} />
      <Part title={t("md.g.points")} lead={t("md.g.pointsLead")}>
        <Dots height={340} label={t("md.g.points")} diagonal axes={{ x: `${t("md.g.real")} (${r.unit})`, y: `${t("md.g.guessed")} (${r.unit})`, max }} dots={r.points.map(([x, y]) => ({ x, y, color: INK.main, r: 4.5, title: `${fr(x, 0)} → ${fr(y, 0)} ${r.unit}` }))} />
      </Part>
      <Part title={t("md.g.words")}>
        <Weights list={r.words} title="" />
      </Part>
    </div>
  );
}
