import { useEffect, useRef, useState } from "react";
import { SectionTitle } from "../ui";
import { Answer } from "./charts";
import type { EngineOptions, ParamDef, PlaceId } from "./sim/core";
import type { BenchResult, FromHelper, ToHelper } from "./sim/protocol";
import { useW } from "./words";
import { num } from "./worlds";

/** What can be measured at the end of a try. */
export interface Measure {
  id: string;
  label: string;
  digits: number;
  read: (r: BenchResult) => number;
}
export interface Trial {
  param: string;
  measure: string;
  /** Bounds other than those of the slider. */
  from?: number;
  to?: number;
}

const values = (p: ParamDef, a: number, b: number) => {
  const n = p.choice ?? Math.min(6, Math.floor((b - a) / p.step + 1e-6) + 1);
  return [...new Set(Array.from({ length: n }, (_, i) => +(p.min + Math.round((a + ((b - a) * i) / Math.max(1, n - 1) - p.min) / p.step) * p.step).toFixed(4)))];
};

/** "What happens if…": the same place is played many times without a picture, one setting changing, and the answer is a curve. */
export function Sweep({ place, options, params, names, measures, until, seconds, trial, choices }: { place: PlaceId; options: () => EngineOptions; params: ParamDef[]; names: (id: string) => string; measures: Measure[]; until: number; seconds: number; trial: (Trial & { n: number }) | null; choices?: (param: string, value: number) => string }) {
  const { w } = useW();
  const [param, setParam] = useState(params[0]!.id);
  const [measure, setMeasure] = useState(measures[0]!.id);
  const [guess, setGuess] = useState<"" | "up" | "down" | "flat">("");
  const [points, setPoints] = useState<{ x: number; ys: number[] }[]>([]);
  const [asked, setAsked] = useState<{ param: string; measure: string; total: number; guess: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const pool = useRef<Worker[]>([]);
  const box = useRef<HTMLElement>(null);
  const stop = () => {
    pool.current.forEach((k) => k.terminate());
    pool.current = [];
    setBusy(false);
  };
  useEffect(() => stop, []);
  const def = params.find((p) => p.id === param) ?? params[0]!;
  const m = measures.find((k) => k.id === measure) ?? measures[0]!;

  const run = (p: ParamDef, how: Measure, a = p.min, b = p.max) => {
    stop();
    const xs = values(p, a, b);
    const base = options();
    // Three different chances for each value: one lucky try proves nothing.
    const jobs = [0, 1, 2].flatMap((s) => xs.map((x, i) => ({ i, x, seed: 101 + s * 37 })));
    setPoints(xs.map((x) => ({ x, ys: [] })));
    setAsked({ param: p.id, measure: how.id, total: jobs.length, guess });
    setBusy(true);
    let next = 0;
    let left = jobs.length;
    const hands = Math.max(1, Math.min(3, Math.floor((navigator.hardwareConcurrency || 2) / 2) - 1));
    pool.current = Array.from({ length: hands }, () => {
      const k = new Worker(new URL("./sim/helper.ts", import.meta.url), { type: "module" });
      const give = () => {
        const key = next++;
        const j = jobs[key];
        if (!j) return k.terminate();
        k.postMessage({ t: "bench", key, world: place, options: { ...base, seed: j.seed, params: { ...base.params, [p.id]: j.x } }, until, seconds } satisfies ToHelper);
      };
      k.onmessage = (e: MessageEvent<FromHelper>) => {
        const r = e.data;
        if (r.t === "bench") {
          const y = how.read(r);
          const { i } = jobs[r.key]!;
          if (Number.isFinite(y)) setPoints((l) => l.map((q, n) => (n === i ? { ...q, ys: [...q.ys, y] } : q)));
        }
        if (!--left) setBusy(false);
        give();
      };
      give();
      return k;
    });
  };
  // An experiment of the panel above fills in the question and starts.
  useEffect(() => {
    if (!trial) return;
    const p = params.find((k) => k.id === trial.param);
    const how = measures.find((k) => k.id === trial.measure);
    if (!p || !how) return;
    setParam(p.id);
    setMeasure(how.id);
    run(p, how, trial.from, trial.to);
    box.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trial]);

  const done = points.reduce((s, p) => s + p.ys.length, 0);
  const full = points.filter((p) => p.ys.length);
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const verdict = () => {
    if (!asked || busy || full.length < 2) return "";
    const ys = full.map((p) => mean(p.ys));
    const first = ys[0]!;
    const last = ys.at(-1)!;
    const span = Math.max(...ys) - Math.min(...ys);
    // The luck of the draw, seen between tries of the same value.
    const luck = mean(full.map((p) => Math.max(...p.ys) - Math.min(...p.ys)));
    const how = measures.find((k) => k.id === asked.measure)!;
    const name = { m: how.label.toLowerCase(), p: names(asked.param).toLowerCase() };
    const top = ys.indexOf(Math.max(...ys));
    const low = ys.indexOf(Math.min(...ys));
    const v = (i: number) => choices?.(asked.param, full[i]!.x) || num(full[i]!.x, Number.isInteger(full[i]!.x) ? 0 : 2);
    if (span < luck * 0.8 || span < Math.abs(mean(ys)) * 0.03) return w("sweep.flat", name);
    const inside = (i: number) => i > 0 && i < ys.length - 1;
    const text = inside(top) && ys[top]! - Math.max(first, last) > span * 0.2 ? w("sweep.peak", { ...name, x: v(top) }) : inside(low) && Math.min(first, last) - ys[low]! > span * 0.2 ? w("sweep.dip", { ...name, x: v(low) }) : w(last > first ? "sweep.up" : "sweep.down", { ...name, a: num(first, how.digits), b: num(last, how.digits) });
    if (!asked.guess) return text;
    const truth = last > first + luck / 2 ? "up" : last < first - luck / 2 ? "down" : "flat";
    return `${w(truth === asked.guess ? "sweep.right" : "sweep.wrong")} ${text}`;
  };
  const field = "field mt-1.5 block h-11 w-full text-[15px]";
  return (
    <section ref={box}>
      <SectionTitle>{w("sweep")}</SectionTitle>
      <p className="-mt-2 mb-5 max-w-[70ch] text-[13.5px] leading-relaxed text-ivory-400">{w("sweep.lead")}</p>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-4">
        <label className="min-w-0 basis-56 text-[13px] text-ivory-400 max-sm:basis-full">
          {w("sweep.param")}
          <select className={field} value={def.id} onChange={(e) => setParam(e.target.value)}>
            {params.map((p) => (
              <option key={p.id} value={p.id}>
                {names(p.id)}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 basis-56 text-[13px] text-ivory-400 max-sm:basis-full">
          {w("sweep.measure")}
          <select className={field} value={m.id} onChange={(e) => setMeasure(e.target.value)}>
            {measures.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-0 basis-52 text-[13px] text-ivory-400 max-sm:basis-full">
          {w("sweep.guess")}
          <select className={field} value={guess} onChange={(e) => setGuess(e.target.value as typeof guess)}>
            {(["", "up", "down", "flat"] as const).map((g) => (
              <option key={g} value={g}>
                {w(g ? `sweep.guess.${g}` : "sweep.guess.none")}
              </option>
            ))}
          </select>
        </label>
        <button className={busy ? "pill-line" : "pill-ivory"} onClick={() => (busy ? stop() : run(def, m))}>
          {w(busy ? "sweep.stop" : "sweep.go")}
        </button>
      </div>
      {asked && (
        <div className="mt-6 max-w-3xl">
          {full.length > 0 && <Answer points={points} label={w("sweep")} xName={names(asked.param)} yName={measures.find((k) => k.id === asked.measure)!.label} digits={measures.find((k) => k.id === asked.measure)!.digits} xDigits={points.every((p) => Number.isInteger(p.x)) ? 0 : 2} option={(v) => choices?.(asked.param, v) ?? ""} />}
          <p className={busy ? "num mt-2 text-[13px] text-ivory-400" : "voice mt-3 max-w-[56ch] text-[clamp(1.05rem,1.6vw,1.25rem)] text-ivory-50"} role="status">
            {busy ? w("sweep.busy", { n: done, m: asked.total }) : verdict()}
          </p>
        </div>
      )}
    </section>
  );
}
