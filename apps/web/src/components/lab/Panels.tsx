import { startTransition, useEffect, useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { Meter, SectionTitle } from "../ui";
import { Curve, type Line } from "./Curve";
import { Lineages } from "./Lineages";
import type { Story, WorldId } from "./sim/core";
import { noDiary } from "./sim/journal";
import { GENES, type LifeFrame } from "./sim/life";
import { useAwake } from "./Seen";
import type { Curves, WorkerSource } from "./source";
import { num } from "./worlds";

/** Validated on ink (contrast, colour-blind separation): crimson, sage, ochre, blue. */
const COLOR = { crimson: "#D7263D", sage: "#4FA884", ochre: "#C98B2E", ivory: "#CFC9BE", blue: "#6C8FD6" };

/** The figures of the current picture, five times a second, while they can be seen. */
export function useHud(source: WorkerSource | null) {
  const [h, setH] = useState<Record<string, number> | null>(null);
  const on = useAwake();
  useEffect(() => {
    if (!source || !on) return;
    const read = () => source.cur && !document.hidden && setH(source.cur.hud);
    read();
    const i = setInterval(read, 200);
    return () => clearInterval(i);
  }, [source, on]);
  return h;
}
/** Something the source tells about, read again when it changes, twice every three seconds at most. */
export function useTold<T>(source: WorkerSource | null, read: (s: WorkerSource) => T, none: T): T {
  const [v, setV] = useState<T>(none);
  const on = useAwake();
  useEffect(() => {
    if (!source || !on) return;
    let last = 0;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const take = () => {
      wait = undefined;
      last = performance.now();
      startTransition(() => setV(read(source)));
    };
    const told = () => void (wait ??= setTimeout(take, Math.max(0, 650 - (performance.now() - last))));
    take();
    const off = source.watchCurves(told);
    return () => (clearTimeout(wait), off());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, on]);
  return v;
}
const NONE: Curves = { x: [], y: {}, lineages: [], tree: [] };
export const useCurves = (source: WorkerSource | null) => useTold(source, (s) => s.curves, NONE);
const BLANK = noDiary();
export const useDiary = (source: WorkerSource | null) => useTold(source, (s) => s.diary, BLANK);

const smooth = (v: number[], n: number) => {
  let s = v[0] ?? 0;
  return v.map((x) => (s += (x - s) / n));
};

/** `story`: the curves a brain that replays brought with it, null when it has none; left out while it learns. */
export function Learning({ world, source, story }: { world: WorldId; source: WorkerSource | null; story?: Story | null }) {
  const t = useT();
  const live = useCurves(source);
  const replay = story !== undefined && world !== "ecosysteme";
  const { x, y } = replay ? (story ?? { x: [], y: {} }) : live;
  const lineages = replay ? [] : live.lineages;
  const line = (key: string, color: string, area = false, values = y[key] ?? []): Line => ({ key, label: t(`lab.l.${key}` as MessageKey), color, values, area });
  const xLabel = t(({ labyrinthe: "lab.x.episode", equilibre: "lab.x.update", ecosysteme: "lab.x.year", village: "lab.x.day" } as Record<string, MessageKey>)[world] ?? "lab.x.generation");
  const has = x.length > 1;
  const lines: Line[] = !has
    ? []
    : {
        circuit: () => [line("median", COLOR.ivory), line("best", COLOR.crimson, true)],
        marcheurs: () => [line("median", COLOR.ivory), line("best", COLOR.crimson, true)],
        labyrinthe: () => [line("total", "#54545C"), line("average", COLOR.crimson, true)],
        chasse: () => [line("prey", COLOR.sage, false, smooth(y.prey ?? [], 4)), line("hunters", COLOR.crimson, false, smooth(y.hunters ?? [], 4))],
        equilibre: () => [line("longest", COLOR.ivory), line("score", COLOR.crimson, true)],
        ecosysteme: () => [line("grazers", COLOR.ochre), line("hunters", COLOR.crimson, true)],
        cachecache: () => [line("hiders", COLOR.sage, false, smooth(y.hiders ?? [], 4)), line("seekers", COLOR.crimson, false, smooth(y.seekers ?? [], 4))],
        village: () => [line("wellbeing", COLOR.crimson, true, smooth(y.wellbeing ?? [], 3))],
        football: () => [line("taken", COLOR.ivory, false, smooth(y.taken ?? [], 4)), line("goals", COLOR.crimson, true, smooth(y.goals ?? [], 4))],
      }[world]();
  const main = lines.at(-1);
  const summary = main ? t("lab.curveSum", { name: main.label, a: main.values[0]?.toFixed(1) ?? "", b: main.values.at(-1)?.toFixed(1) ?? "" }) : t("lab.curveEmpty");
  return (
    <section>
      <SectionTitle>{t(world === "ecosysteme" ? "lab.curveLife" : replay ? "lab.curveStory" : "lab.curve")}</SectionTitle>
      <p className="-mt-2 mb-3 max-w-[64ch] text-[13.5px] leading-relaxed text-ivory-400">{t(`lab.c.${world}` as MessageKey)}</p>
      <Curve
        x={x}
        lines={lines}
        height={260}
        xLabel={xLabel}
        digits={["chasse", "ecosysteme", "cachecache", "village"].includes(world) ? 0 : world === "circuit" || world === "labyrinthe" ? 2 : 1}
        max={["chasse", "cachecache", "village"].includes(world) ? 100 : world === "equilibre" ? 10 : undefined}
        summary={summary}
        empty={t(replay ? "lab.replayCurve" : "lab.curveEmpty")}
      />
      {has && world === "ecosysteme" && (
        <div className="mt-5">
          <Curve x={x} lines={[line("plants", COLOR.sage, true)]} height={120} xLabel={xLabel} digits={0} summary={t("lab.l.plants")} empty="" />
          <p className="mt-1 text-[13px] text-ivory-400">{t("lab.l.plants")}</p>
        </div>
      )}
      {has && world === "village" && (
        <div className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          <div>
            <h3 className="mb-1.5 text-[15px] font-semibold text-ivory-100">{t("lab.prices")}</h3>
            <Curve compact x={x} lines={[line("berryPrice", COLOR.ochre), line("fishPrice", COLOR.blue)]} height={120} xLabel={xLabel} digits={1} summary={t("lab.prices")} empty="" />
          </div>
          <div>
            <h3 className="mb-1.5 text-[15px] font-semibold text-ivory-100">{t("lab.l.faints")}</h3>
            <Curve compact x={x} lines={[line("faints", COLOR.ivory, true, smooth(y.faints ?? [], 3))]} height={120} xLabel={xLabel} digits={0} summary={t("lab.l.faints")} empty="" />
          </div>
        </div>
      )}
      {lineages.length > 1 && (
        <div className="mt-6">
          <h3 className="text-[15px] font-semibold text-ivory-100">{t("lab.families")}</h3>
          <p className="mb-2.5 mt-1 max-w-[64ch] text-[13px] leading-relaxed text-ivory-400">{t("lab.familiesLead")}</p>
          <Lineages rows={lineages} label={t("lab.families")} />
        </div>
      )}
    </section>
  );
}

/** What the traveller believes about the square it stands on. */
export function Compass({ source }: { source: WorkerSource | null }) {
  const t = useT();
  const h = useHud(source);
  const dirs = ["up", "right", "down", "left"] as const;
  const v = dirs.map((d) => h?.[d] ?? 0);
  const best = v.indexOf(Math.max(...v));
  const top = Math.max(0.05, ...v.map(Math.abs));
  return (
    <section>
      <SectionTitle>{t("lab.compass")}</SectionTitle>
      <p className="-mt-2 mb-5 text-[13.5px] leading-relaxed text-ivory-400">{t("lab.compassLead")}</p>
      <svg viewBox="0 0 320 230" className="mx-auto block w-full max-w-[340px]" role="img" aria-label={dirs.map((d, i) => `${t(`lab.dir.${d}` as MessageKey)} ${v[i]!.toFixed(2)}`).join(", ")}>
        <circle cx="160" cy="115" r="13" fill="#F2EDE3" />
        {dirs.map((d, i) => {
          const dx = [0, 1, 0, -1][i]!;
          const dy = [-1, 0, 1, 0][i]!;
          const len = 20 + 44 * (Math.abs(v[i]!) / top);
          const on = i === best && v[i] !== 0;
          return (
            <g key={d}>
              <line x1={160 + dx * 24} y1={115 + dy * 24} x2={160 + dx * 74} y2={115 + dy * 74} stroke="#2C2C31" strokeWidth="10" strokeLinecap="round" />
              <line
                x1={160 + dx * 24}
                y1={115 + dy * 24}
                x2={160 + dx * (10 + len)}
                y2={115 + dy * (10 + len)}
                stroke={v[i]! < 0 ? "#6C8FD6" : on ? "#EE8A3A" : "#858078"}
                strokeWidth="10"
                strokeLinecap="round"
                style={{ transition: "all .15s" }}
              />
              <text x={160 + dx * 118} y={115 + dy * 96 + (dy ? 4 : -4)} textAnchor="middle" fontSize="13" fill={on ? "#F7F3EC" : "#9A958D"} fontWeight={on ? 700 : 400}>
                {t(`lab.dir.${d}` as MessageKey)}
                <tspan x={160 + dx * 118} dy={dy < 0 ? -15 : 15} fill={on ? "#F7F3EC" : "#B5B0A8"}>
                  {num(v[i]!, 2)}
                </tspan>
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}

/** The animal being followed, by its genes. */
export function WhoIsIt({ source }: { source: WorkerSource | null }) {
  const t = useT();
  const h = useHud(source);
  const f = source?.cur as unknown as LifeFrame | null;
  const genes = f?.genes;
  return (
    <section>
      <SectionTitle>{t("lab.who")}</SectionTitle>
      {!genes || !h || h.family === undefined ? (
        <p className="voice max-w-[30ch] text-[17px] text-ivory-300">{t("lab.whoNone")}</p>
      ) : (
        <>
          <p className="voice mb-5 text-[17px] text-ivory-100">{t(h.meat ? "lab.whoHunter" : "lab.whoGrazer", { n: h.family, a: Math.round(h.age ?? 0) })}</p>
          <dl className="grid gap-y-3.5">
            {[...GENES.map((g, i) => [`lab.gene.${g}`, genes[i]!, "ivory"] as const), ["lab.whoEnergy", h.energy ?? 0, "sage"] as const].map(([k, v, tone]) => (
              <div key={k} className="grid grid-cols-[8.5rem_minmax(0,1fr)_3rem] items-center gap-3">
                <dt className="text-sm text-ivory-300">{t(k as MessageKey)}</dt>
                <dd className="contents">
                  <Meter value={v} label={t(k as MessageKey)} tone={tone} />
                  <span className="num text-right text-sm text-ivory-100">{Math.round(v * 100)}</span>
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </section>
  );
}

export function Genes({ source }: { source: WorkerSource | null }) {
  const t = useT();
  const { x, y } = useCurves(source);
  return (
    <section>
      <SectionTitle>{t("lab.genes")}</SectionTitle>
      <p className="-mt-2 mb-5 max-w-[70ch] text-[13.5px] leading-relaxed text-ivory-400">{t("lab.genesLead")}</p>
      <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:gap-x-10 lg:grid-cols-3">
        {GENES.map((g) => (
          <div key={g}>
            <h3 className="mb-1.5 text-[15px] font-semibold text-ivory-100">{t(`lab.gene.${g}` as MessageKey)}</h3>
            <Curve
              compact
              x={x}
              max={1}
              height={110}
              digits={2}
              xLabel={t("lab.x.year")}
              lines={[
                { key: "g", label: t("lab.l.grazers"), color: COLOR.ochre, values: y[`g_${g}`] ?? [] },
                { key: "h", label: t("lab.l.hunters"), color: COLOR.crimson, values: y[`h_${g}`] ?? [] },
              ]}
              summary={t(`lab.gene.${g}` as MessageKey)}
              empty="…"
            />
          </div>
        ))}
      </div>
    </section>
  );
}
