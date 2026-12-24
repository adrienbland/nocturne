import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { SectionTitle } from "../ui";
import { lapse } from "./Brains";
import { useDiary } from "./Panels";
import type { Happening } from "./sim/journal";
import type { WorldId } from "./sim/core";
import { Slider } from "./Slider";
import type { WorkerSource } from "./source";
import { useW } from "./words";
import { num } from "./worlds";

/** What an event says, in words; the figures come from the run. */
export function useTale() {
  const { any } = useW();
  return (world: string, e: Happening): string => {
    const v = Object.fromEntries(Object.entries(e.v).map(([k, n]) => [k, num(n, Number.isInteger(n) ? 0 : Math.abs(n) < 10 ? 1 : 0)]));
    const [kind, name, way] = e.id.split(":");
    if (kind === "ecosysteme.gene") return any(`ev.gene.${way}`, { ...v, who: any(`ev.gene.${name![0]}`), gene: any(`ev.gene.${name!.slice(2)}`) });
    return any(`ev.${world}.${kind}`, v) || any(`ev.${kind}`, v);
  };
}

/** The line of time: what happened, and the way back to any past generation. */
export function Story({ world, source, past, onPast }: { world: WorldId; source: WorkerSource | null; past: number | null; onPast: (x: number | null) => void }) {
  const t = useT();
  const { w } = useW();
  const d = useDiary(source);
  const tale = useTale();
  const [all, setAll] = useState(false);
  const events = d.events.map((e) => ({ ...e, text: tale(world, e) })).filter((e) => e.text);
  const shown = all ? events : events.slice(-7);
  const minds = d.minds;
  const at = past === null ? minds.length - 1 : Math.max(0, minds.filter((m) => m <= past).length - 1);
  const [slide, setSlide] = useState<number | null>(null);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);
  const go = (i: number) => {
    setSlide(i);
    clearTimeout(wait.current);
    wait.current = setTimeout(() => (setSlide(null), onPast(i >= minds.length - 1 ? null : minds[i]!)), 180);
  };
  const lap = (x: number) => t(lapse(world), { n: num(x, Number.isInteger(x) ? 0 : 1) });
  return (
    <section>
      <SectionTitle
        action={
          events.length > 7 && (
            <button className="link inline-flex min-h-10 items-center text-sm" onClick={() => setAll(!all)}>
              {w(all ? "story.less" : "story.all", { n: events.length })}
            </button>
          )
        }
      >
        {w("story")}
      </SectionTitle>
      {minds.length > 2 && (
        <div className="mb-6 max-w-2xl">
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4">
            <span className="text-[15px] text-ivory-100">{past === null && slide === null ? w("replay.today") : w("replay.at", { g: lap(minds[slide ?? at] ?? 0) })}</span>
            {past !== null && (
              <button className="link inline-flex min-h-10 items-center text-sm" onClick={() => onPast(null)}>
                {w("replay.back")}
              </button>
            )}
          </div>
          <Slider min={0} max={minds.length - 1} step={1} value={slide ?? at} label={w("replay.label")} onChange={go} />
          <p className="text-[13px] leading-relaxed text-ivory-400">{w("replay.lead")}</p>
        </div>
      )}
      {events.length ? (
        <ol className="max-w-3xl">
          {[...shown].reverse().map((e, i) => (
            <li key={`${e.id}${e.x}${i}`} className="row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2 sm:grid-cols-[8.5rem_minmax(0,1fr)_auto]">
              <span className="num text-[13px] text-ivory-400 max-sm:col-span-2">{lap(e.x)}</span>
              <span className="min-w-0 text-[15px] leading-relaxed text-ivory-100">{e.text}</span>
              {minds.length > 0 && minds[0]! <= e.x ? (
                <button className="link inline-flex min-h-10 items-center text-sm" onClick={() => onPast(e.x)} aria-label={w("story.see", { g: lap(e.x) })}>
                  {w("story.again")}
                </button>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[15px] text-ivory-400">{w("story.none")}</p>
      )}
    </section>
  );
}
