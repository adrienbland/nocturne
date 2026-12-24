import { useEffect, useRef, useState, type PointerEvent } from "react";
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
  // The run laid out as a rule: from its first generation to now, a light where something happened.
  const first = Math.min(minds[0] ?? 0, events[0]?.x ?? 0);
  const end = Math.max(first + 1, d.rows.at(-1)?.x ?? 0, events.at(-1)?.x ?? 0, minds.at(-1) ?? 0);
  const spot = (x: number) => ((x - first) / (end - first)) * 100;
  const [held, setHeld] = useState<number | null>(null);
  const near = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const k = ((e.clientX - r.left) / r.width) * 100;
    let best: number | null = null;
    events.forEach((v, i) => Math.abs(spot(v.x) - k) < 4 && (best === null || Math.abs(spot(v.x) - k) < Math.abs(spot(events[best]!.x) - k)) && (best = i));
    setHeld(best);
  };
  const told = held === null ? undefined : events[held];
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
      {events.length > 0 && (
        <div className="rail night" onPointerMove={near} onPointerDown={near} onPointerLeave={() => setHeld(null)}>
          <span className="rail-line" />
          {events.map((e, i) => (
            <span key={`${e.id}${e.x}${i}`} className="rail-star" data-on={i === held || undefined} data-new={i === events.length - 1 || undefined} style={{ left: `${spot(e.x)}%` }} aria-hidden="true" />
          ))}
          <span className="rail-here" style={{ left: `${spot(past ?? end)}%` }} aria-hidden="true" />
          <span className="rail-foot num" aria-hidden="true">
            <span>{lap(first)}</span>
            <span>{lap(end)}</span>
          </span>
          {told && (
            <span className="chart-said" style={spot(told.x) > 60 ? { right: `calc(${100 - spot(told.x)}% + 14px)`, top: 6 } : { left: `calc(${spot(told.x)}% + 14px)`, top: 6 }} aria-hidden="true">
              <span className="num block text-ivory-400">{lap(told.x)}</span>
              <span className="block max-w-[15rem] text-[13.5px] text-ivory-50">{told.text}</span>
            </span>
          )}
        </div>
      )}
      {minds.length > 2 && (
        <div className="mb-6">
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4">
            <span className="text-[15px] text-ivory-100">{past === null && slide === null ? w("replay.today") : w("replay.at", { g: lap(minds[slide ?? at] ?? 0) })}</span>
            {past !== null && (
              <button className="pill-line" onClick={() => onPast(null)}>
                {w("replay.back")}
              </button>
            )}
          </div>
          <Slider min={0} max={minds.length - 1} step={1} value={slide ?? at} label={w("replay.label")} text={lap(minds[slide ?? at] ?? 0)} onChange={go} />
          <p className="text-[13px] leading-relaxed text-ivory-400">{w("replay.lead")}</p>
        </div>
      )}
      {events.length ? (
        <ol className="grid gap-x-10 lg:grid-cols-2">
          {[...shown].reverse().map((e, i) => (
            <li key={`${e.id}${e.x}${i}`} className="tale" onPointerEnter={() => setHeld(events.indexOf(e))} onPointerLeave={() => setHeld(null)}>
              <span className="min-w-0 flex-1 text-[15px] leading-relaxed text-ivory-100">
                <span className="num mb-0.5 block text-[13px] text-ivory-400">{lap(e.x)}</span>
                {e.text}
              </span>
              {minds.length > 0 && minds[0]! <= e.x && (
                <button className="link inline-flex min-h-10 shrink-0 items-center text-sm" onClick={() => onPast(e.x)} aria-label={w("story.see", { g: lap(e.x) })}>
                  {w("story.again")}
                </button>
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
