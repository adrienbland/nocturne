import { useEffect, useRef, useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { Meter, SectionTitle } from "../ui";
import { useNetName } from "./NetView";
import { useHud } from "./Panels";
import type { NetSnap } from "./sim/core";
import { Net } from "./sim/nn";
import { DEEDS, type VillageFrame } from "./sim/village";
import type { WorkerSource } from "./source";
import { num } from "./worlds";

/** The people of the village have names, so that one can follow somebody. */
const NAMES = ["Aude", "Bran", "Cléo", "Doran", "Elma", "Faro", "Gwen", "Hugo", "Ilda", "Joran", "Kaï", "Lise", "Milo", "Nora", "Oscar", "Perle"];

/** What one inhabitant feels, owns and expects from each deed. */
export function Mind({ source }: { source: WorkerSource | null }) {
  const t = useT();
  const h = useHud(source);
  const m = h ? (source?.cur as unknown as VillageFrame | null)?.mind : null;
  if (!m) return null;
  // Expected discomforts are all below zero: the bar shows where each deed stands between the worst and the best.
  const top = Math.max(...m.q);
  const low = Math.min(...m.q);
  const best = m.q.indexOf(top);
  return (
    <section>
      <SectionTitle>{t("lab.mind", { name: NAMES[m.who % NAMES.length]! })}</SectionTitle>
      <p className="voice -mt-1 mb-5 text-[17px] text-ivory-100" aria-live="off">
        {m.deed < 0 ? t("lab.mind.faint") : t(`lab.doing.${DEEDS[m.deed]!}` as MessageKey)}
        {m.deed >= 0 && m.tried ? ` ${t("lab.mind.tried")}` : ""}
      </p>
      <dl className="grid gap-y-3">
        {(
          [
            ["lab.mind.hunger", m.hunger, "ember"],
            ["lab.mind.tired", m.tired, "ivory"],
          ] as const
        ).map(([k, v, tone]) => (
          <div key={k} className="grid grid-cols-[6.5rem_minmax(0,1fr)_2.5rem] items-center gap-3">
            <dt className="text-sm text-ivory-300">{t(k)}</dt>
            <dd className="contents">
              <Meter value={v} label={t(k)} tone={tone} />
              <span className="num text-right text-sm text-ivory-100">{Math.round(v * 100)}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm text-ivory-300">{t(m.trade ? "lab.mind.fisher" : "lab.mind.picker", { c: num(m.coins, 1), b: m.berries, f: m.fish })}</p>
      <h3 className="mt-7 text-[15px] font-semibold text-ivory-100">{t("lab.mind.q")}</h3>
      <p className="mb-3 mt-1 text-[13px] leading-relaxed text-ivory-400">{t("lab.mind.qLead", { n: num(m.seen) })}</p>
      <ul className="grid gap-y-2.5">
        {DEEDS.map((d, i) => {
          const v = top - low > 1e-3 ? 0.06 + 0.94 * ((m.q[i]! - low) / (top - low)) : 0;
          const on = i === m.deed;
          return (
            <li key={d} className="grid grid-cols-[8.5rem_minmax(0,1fr)_3.2rem] items-center gap-3">
              <span className={`text-sm ${on ? "font-semibold text-ivory-50" : "text-ivory-300"}`}>{t(`lab.deed.${d}` as MessageKey)}</span>
              <Meter value={v} label={t(`lab.deed.${d}` as MessageKey)} tone={i === best && v ? "sage" : "ivory"} className="h-1.5" />
              <span className="num text-right text-sm text-ivory-200">{num(m.q[i]!, 1)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** How much the decision would change if one sense went blank: the plainest way to ask a network why. */
export function influence(net: NetSnap): number[] {
  const n = new Net(net.sizes, net.weights);
  const nIn = net.sizes[0]!;
  const nOut = net.sizes.at(-1)!;
  const inputs = net.acts.slice(0, nIn);
  const run = () => {
    const o = n.forward();
    return n.acts.slice(o, o + nOut);
  };
  n.acts.set(inputs);
  const base = run();
  return Array.from(inputs, (v, i) => {
    if (v === 0) return 0;
    n.acts.set(inputs);
    n.acts[i] = 0;
    const out = run();
    return base.reduce((s, b, k) => s + (net.outputs[k]!.startsWith("memory") ? 0 : Math.abs(b - out[k]!)), 0);
  });
}

/** The senses that weigh most in what it decides, over the last second. */
export function Why({ source }: { source: WorkerSource | null }) {
  const t = useT();
  const name = useNetName();
  const mean = useRef<number[]>([]);
  const sel = useRef(-1);
  const [top, setTop] = useState<{ id: string; v: number }[]>([]);
  useEffect(() => {
    if (!source) return;
    let beat = 0;
    const i = setInterval(() => {
      const f = source.cur;
      if (!f?.net || document.hidden) return;
      const now = influence(f.net);
      if (sel.current !== f.sel || mean.current.length !== now.length) ((mean.current = now), (sel.current = f.sel));
      else now.forEach((v, k) => (mean.current[k]! += (v - mean.current[k]!) * 0.2));
      if (beat++ % 3) return; // the list changes slowly enough to be read
      const { inputs } = f.net;
      setTop(mean.current.map((v, k) => ({ id: inputs[k]!, v })).sort((a, b) => b.v - a.v).slice(0, 4));
    }, 200);
    return () => clearInterval(i);
  }, [source]);
  const most = Math.max(0.05, top[0]?.v ?? 0);
  return (
    <div className="mt-6">
      <h3 className="text-[15px] font-semibold text-ivory-100">{t("lab.why")}</h3>
      <p className="mb-3 mt-1 text-[13px] leading-relaxed text-ivory-400">{t("lab.whyLead")}</p>
      <ul className="grid gap-y-2.5">
        {top.map((x) => (
          <li key={x.id} className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-center gap-3">
            <span className="truncate text-sm text-ivory-200">{name(x.id)}</span>
            <Meter value={x.v / most} label={name(x.id)} tone="ivory" className="h-1.5" />
          </li>
        ))}
      </ul>
    </div>
  );
}
