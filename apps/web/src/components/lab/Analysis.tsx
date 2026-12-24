import { useState, type RefObject } from "react";
import { SectionTitle, Segmented } from "../ui";
import { useT, type MessageKey } from "../../i18n";
import { Crowd, Fan, Ground, Stacked, Weights } from "./charts";
import { Curve } from "./Curve";
import { Lineages } from "./Lineages";
import { useDiary, useHud } from "./Panels";
import type { WorldId } from "./sim/core";
import type { CanvasHandle } from "./SimCanvas";
import type { WorkerSource } from "./source";
import { useW } from "./words";
import { ASPECT, DIGITS } from "./worlds";

type View = "fan" | "crowd" | "time" | "places" | "families" | "variety" | "weights";
export const xName = (world: string): MessageKey => ({ labyrinthe: "lab.x.episode", equilibre: "lab.x.update", ecosysteme: "lab.x.year", village: "lab.x.day" } as Record<string, MessageKey>)[world] ?? "lab.x.generation";

/** What is in the head of the one being watched, all the weights at once. */
function Head({ source, label }: { source: WorkerSource | null; label: string }) {
  useHud(source);
  const net = source?.cur?.net;
  return net ? <Weights sizes={net.sizes} weights={net.weights} label={label} /> : null;
}

/** Everything the journal of the run holds, one view at a time. */
export function Analysis({ world, source, handle }: { world: WorldId; source: WorkerSource | null; handle: RefObject<CanvasHandle | null> }) {
  const t = useT();
  const { w, any } = useW();
  const d = useDiary(source);
  const [view, setView] = useState<View>("time");
  const [lately, setLately] = useState(true);
  const [what, setWhat] = useState<"seen" | "fall">("seen");
  const [under, setUnder] = useState<HTMLCanvasElement | null>(null);
  const { rows } = d;
  const last = rows.at(-1);
  const ranked = last?.v.best !== undefined && last.v.q1 !== undefined;
  const has: Record<View, boolean> = {
    fan: ranked,
    crowd: rows.some((r) => r.hist),
    time: d.acts.length > 0,
    places: !!d.heat,
    families: rows.some((r) => r.river),
    variety: last?.v.spread !== undefined,
    weights: !!source?.cur?.net,
  };
  const views = (Object.keys(has) as View[]).filter((v) => has[v]);
  const now = has[view] ? view : (views[0] ?? "time");
  const x = t(xName(world));
  const digits = DIGITS[world];
  const label = w(`view.${now}`);
  return (
    <section>
      <SectionTitle>{w("analysis")}</SectionTitle>
      {rows.length < 2 ? (
        <p className="voice max-w-[52ch] text-[17px] text-ivory-300">{w("analysis.none")}</p>
      ) : (
        <>
          <div className="scrollbar-none -mx-4 mb-3 overflow-x-auto px-4 md:mx-0 md:px-0">
            <Segmented className="!max-w-none" label={w("analysis")} value={now} options={views.map((v) => [v, w(`view.${v}`)] as const)} onChange={(v) => (setView(v), v === "places" && setUnder(copy(handle)))} />
          </div>
          <p className="mb-5 max-w-[72ch] text-[13.5px] leading-relaxed text-ivory-400">{any(`view.${now}.${world}`) || w(`view.${now}.lead`)}</p>
          {now === "fan" && <Fan rows={rows.filter((r) => r.v.best !== undefined)} digits={digits} label={label} names={{ best: w("fan.best"), mid: w("fan.mid"), worst: w("fan.worst"), half: w("fan.half"), x }} />}
          {now === "crowd" && <Crowd rows={rows} digits={digits} label={label} names={{ x, people: w("crowd.people", { n: "{n}" }) }} />}
          {now === "time" && <Stacked rows={rows} names={d.acts.map((a) => any(`act.${world}.${a}`) || a)} label={label} xName={x} />}
          {now === "places" && d.heat && (
            <div className="grid items-start gap-x-8 gap-y-4 lg:grid-cols-[minmax(0,1fr)_13rem]">
              <Ground heat={what === "seen" ? (lately ? d.heat.seenNow : d.heat.seen) : lately ? d.heat.fallNow : d.heat.fall} cool={what === "fall"} under={world === "marcheurs" || world === "equilibre" ? null : under} label={label} aspect={world === "marcheurs" ? "aspect-[5/1]" : world === "equilibre" ? "aspect-[2/1]" : ASPECT[world]} />
              <div className="flex flex-wrap gap-3 lg:flex-col lg:items-start">
                <Segmented label={w("places.what")} value={what} options={[["seen", w("places.seen")], ["fall", any(`places.fall.${world}`) || w("places.fall")]]} onChange={setWhat} />
                <Segmented label={w("places.when")} value={lately ? "now" : "all"} options={[["now", w("places.now")], ["all", w("places.all")]]} onChange={(v) => setLately(v === "now")} />
              </div>
            </div>
          )}
          {now === "families" && (
            <div className="[&_canvas]:h-52">
              <Lineages rows={rows.flatMap((r) => (r.river ? [r.river] : []))} label={label} />
            </div>
          )}
          {now === "variety" && (
            <Curve x={rows.map((r) => r.x)} lines={[{ key: "spread", label, color: "#6C8FD6", values: rows.map((r) => (r.v.spread ?? 0) * 100), area: true }]} height={240} unit=" %" digits={0} xLabel={x} summary={label} empty="" />
          )}
          {now === "weights" && <Head source={source} label={label} />}
        </>
      )}
    </section>
  );
}
/** The place as it looks now, to lay the heat over it. */
function copy(handle: RefObject<CanvasHandle | null>): HTMLCanvasElement | null {
  const c = handle.current?.canvas;
  if (!c?.width) return null;
  const s = document.createElement("canvas");
  s.width = 900;
  s.height = Math.round((900 * c.height) / c.width);
  s.getContext("2d")!.drawImage(c, 0, 0, s.width, s.height);
  return s;
}
