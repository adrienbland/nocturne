import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { MenuButton } from "../ContextMenu";
import { Icon } from "../Icon";
import { SectionTitle, Segmented } from "../ui";
import { useStill } from "./api";
import { Curve } from "./Curve";
import { canFilm, film, saveCsv, savePicture } from "./exports";
import { LabIcon } from "./LabIcon";
import { NetView } from "./NetView";
import { useCurves, useHud } from "./Panels";
import { Purpose } from "./Purpose";
import { PlanReal, ServerReal } from "./Real";
import { Runs, type PastRun } from "./Runs";
import { Seen } from "./Seen";
import { SimCanvas, type CanvasHandle } from "./SimCanvas";
import { storyOf, type EngineOptions, type SystemId } from "./sim/core";
import { SYSTEM } from "./sim/systems/defs";
import { Slider } from "./Slider";
import { WorkerSource } from "./source";
import { Sweep, type Trial } from "./Sweep";
import { useW } from "./words";
import { num } from "./worlds";

/** The settings that draw the place again: what was drawn by hand goes with them. */
const LAYOUT = ["ground", "plan", "drawing"];
const PACES = [1, 4, 20, -1] as const;

function Figures({ id, source }: { id: SystemId; source: WorkerSource | null }) {
  const { any } = useW();
  const h = useHud(source);
  if (!h) return <div className="h-[4.4rem]" />;
  return (
    <dl className="grid grid-cols-3 gap-x-5 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-10">
      {SYSTEM[id].hud
        .filter(([k]) => k !== "short" || h.bridges)
        .map(([k, digits, unit]) => {
          const v = h[k]!;
          // No answer from the formula: more work comes in than can be done.
          const none = !Number.isFinite(v) || v < 0 || (k === "t95" && !v);
          return (
            <div key={k} className="flex min-w-0 flex-col-reverse justify-end sm:min-w-[4.6rem]">
              <dt className="mt-1.5 text-[13px] leading-snug text-ivory-400">{any(`${id}.h.${k}`)}</dt>
              <dd className="num whitespace-nowrap text-ivory-50">
                <span className="figure text-[1.75rem] sm:text-[2rem]">{none ? (k === "theory" ? "∞" : "–") : num(v, digits)}</span>
                {unit && !none && <span className="ml-1 text-sm text-ivory-400">{unit}</span>}
              </dd>
            </div>
          );
        })}
    </dl>
  );
}

function Charts({ id, source }: { id: SystemId; source: WorkerSource | null }) {
  const { w, any } = useW();
  const { x, y } = useCurves(source);
  const xLabel = w(id === "planning" ? "sys.generation" : id === "neurones" ? "sys.lessons" : "sys.time");
  const { charts } = SYSTEM[id];
  return (
    <section>
      <SectionTitle>{w("sys.follow")}</SectionTitle>
      <div className={`grid gap-x-12 gap-y-8 ${id === "neurones" ? "" : charts.length > 1 ? "lg:grid-cols-2" : "max-w-3xl"}`}>
        {charts
          .filter((c) => c.id !== "short" || y.short?.some((v) => v > 0))
          .map((c) => (
            <figure key={c.id} className="min-w-0">
              <figcaption className="mb-2 text-[15px] text-ivory-100">{any(`${id}.c.${c.id}`)}</figcaption>
              <Curve
                x={x.length > 1 ? x : []}
                lines={x.length > 1 ? c.lines.map(([k, color], i) => ({ key: k, label: any(`${id}.l.${k}`), color, values: y[k] ?? x.map(() => 0), area: i === c.lines.length - 1 })) : []}
                xLabel={xLabel}
                max={c.max ?? (c.lines.every(([k]) => !y[k]?.some((v) => v > 0)) ? 4 : undefined)}
                digits={c.digits}
                summary={any(`${id}.c.${c.id}`)}
                empty={w("sys.empty")}
              />
            </figure>
          ))}
      </div>
    </section>
  );
}

/** A system to understand: rules to turn, a place to touch, figures to read. Nothing here is learned from one visit to the next. */
export function SystemPage({ id }: { id: SystemId }) {
  const t = useT();
  const { w, any, lang } = useW();
  const def = SYSTEM[id];
  const still = useStill();
  const [source, setSource] = useState<WorkerSource | null>(null);
  const [config, setConfig] = useState<EngineOptions>(() => ({ seed: 1, params: Object.fromEntries(def.params.map((p) => [p.id, p.value])) }));
  const [shown, setShown] = useState<Record<string, number>>(config.params ?? {});
  const [playing, setPlaying] = useState(!still);
  const [speed, setSpeed] = useState<number>(1);
  const [hand, setHand] = useState("watch");
  const [touched, setTouched] = useState(false);
  const [crash, setCrash] = useState("");
  const [full, setFull] = useState(false);
  const [camera, setCamera] = useState<(() => void) | null>(null);
  const [trial, setTrial] = useState<(Trial & { n: number }) | null>(null);
  const [before, setBefore] = useState<PastRun[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const handle = useRef<CanvasHandle | null>(null);

  useEffect(() => {
    const s = new WorkerSource();
    s.onError = setCrash;
    setSource(s);
    return () => s.stop();
  }, []);
  useEffect(() => void source?.start(id, config), [source, id, config]);
  useEffect(() => source?.speed(playing ? speed : 0), [source, playing, speed, config]);
  useEffect(() => {
    const f = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);

  const place = () => (touched ? source?.scene : config.scene);
  const restart = (params: Record<string, number>, scene: unknown = place(), seed = config.seed) => {
    const s = source ? storyOf(source.curves, 300) : undefined;
    if (s && s.x.length > 3) setBefore((l) => [{ id: `run${Date.now()}`, name: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }), params: shown, ...s }, ...l].slice(0, 4));
    setCrash("");
    setShown(params);
    setTouched(false);
    setConfig({ seed, params, scene });
    setPlaying(true);
  };
  const change = (k: string, v: number, reset?: boolean) => {
    if (reset) return restart({ ...shown, [k]: v }, LAYOUT.includes(k) ? null : place());
    setShown((p) => ({ ...p, [k]: v }));
    source?.set(k, v);
  };

  const last = useRef<[number, number] | null>(null);
  const tool = def.tools.find((x) => x.id === hand);
  const onPointer = useCallback(
    (kind: "down" | "move" | "up", x: number, y: number, e: ReactPointerEvent) => {
      if (!source || !tool) return;
      const send = (px: number, py: number) => (source.input({ type: tool.type, x: px, y: py, value: tool.value }), setTouched(true));
      if (kind === "down") return ((last.current = [x, y]), send(x, y));
      if (kind === "up" || !e.buttons || !tool.drag || !last.current) return;
      // What is crossed between two moves is painted too.
      const [px, py] = last.current;
      const d = Math.hypot(x - px, y - py);
      if (d < tool.drag) return;
      const n = Math.ceil(d / tool.drag);
      for (let i = 1; i <= n; i++) send(px + ((x - px) * i) / n, py + ((y - py) * i) / n);
      last.current = [x, y];
    },
    [source, tool],
  );

  const name = any(`${id}.name`);
  const paramName = (k: string) => any(`${id}.p.${k}`);
  const measures = def.measures.map(([k, digits]) => ({ id: k, label: any(`${id}.m.${k}`), digits, read: (r: { hud: Record<string, number> }) => r.hud[k] ?? NaN }));
  // Only what is also drawn as a curve can be laid over another run.
  const lines = def.charts.flatMap((c) => c.lines.map(([k]) => ({ id: k, label: any(`${id}.l.${k}`), digits: c.digits ?? 1 }))).filter((l) => l.id !== "simple");
  const row = "flex flex-wrap items-center gap-x-3 gap-y-3";
  return (
    <>
      <header className="mb-6">
        <Link href="/simulations" className="link inline-flex min-h-10 items-center gap-2 text-sm">
          <Icon name="back" className="size-4" />
          {t("lab.back")}
        </Link>
        <h1 className="display mt-2 text-[clamp(2.1rem,5vw,3.6rem)]">{name}</h1>
        <p className="voice mt-3 max-w-[52ch] text-[clamp(1rem,1.4vw,1.15rem)] text-ivory-300">{any(`${id}.lead`)}</p>
      </header>
      <div ref={stage} className={full ? "flex h-full flex-col overflow-y-auto bg-ink-950 p-5" : ""}>
        <div className={`relative overflow-hidden bg-ink-950 shadow-[inset_0_0_0_1px_rgb(242_237_227/.09)] max-md:-mx-4 md:rounded-lg ${full ? "min-h-0 flex-1" : `${def.aspect} max-h-[70vh] md:w-full`}`}>
          <SimCanvas world={id} source={source} still={still} handle={handle} label={t("lab.canvas", { name })} onPointer={tool && onPointer} className={tool ? "touch-none cursor-crosshair" : ""} />
        </div>
        {camera && (
          <p className="mt-3 flex flex-wrap items-center gap-x-4 text-[13.5px] text-ivory-200" role="status">
            {w("tool.filming")}
            <button className="link inline-flex min-h-10 items-center text-sm" onClick={camera}>
              {w("tool.filmEnd")}
            </button>
          </p>
        )}
        <div className={`${row} mt-4 justify-between`}>
          <div className={row}>
            <button className="pill-ivory size-11 px-0" onClick={() => setPlaying(!playing)} aria-label={t(playing ? "lab.pause" : "lab.play")} title={t(playing ? "lab.pause" : "lab.play")}>
              <LabIcon name={playing ? "pause" : "play"} />
            </button>
            <button className="pill-line size-10 px-0 max-sm:hidden" onClick={() => (setPlaying(false), source?.step(1))} aria-label={t("lab.step")} title={t("lab.step")}>
              <LabIcon name="step" />
            </button>
            <button className="pill-line size-10 px-0" onClick={() => restart(shown)} aria-label={w("sys.restart")} title={w("sys.restart")}>
              <LabIcon name="zero" />
            </button>
            <Segmented className="max-sm:[&_button]:px-2.5" label={t("lab.speed")} value={speed} options={PACES.map((s) => [s, s === -1 ? <span title={t("lab.maxHint")}>{t("lab.max")}</span> : `×${s}`] as const)} onChange={(s) => (setSpeed(s), setPlaying(true))} />
          </div>
          <div className={row}>
            <MenuButton
              label={t("lab.file.menu")}
              build={() => [
                { label: w("tool.csv"), run: () => source && saveCsv(id, source.curves, null, lang === "fr") },
                { label: w("tool.png"), run: () => handle.current?.canvas && savePicture(id, handle.current.canvas) },
                canFilm() && !camera && { label: w("tool.film"), run: () => handle.current?.canvas && setCamera(() => film(id, handle.current!.canvas!, () => setCamera(null))) },
              ]}
            />
            {document.fullscreenEnabled && (
              <button className="pill-line size-10 px-0" onClick={() => void (full ? document.exitFullscreen() : stage.current?.requestFullscreen())} aria-label={t(full ? "lab.fullExit" : "lab.full")} title={t(full ? "lab.fullExit" : "lab.full")}>
                <LabIcon name={full ? "small" : "full"} />
              </button>
            )}
          </div>
        </div>
        {still && !playing && <p className="mt-3 text-[13px] text-ivory-400">{t("lab.motion")}</p>}
        {crash && (
          <p role="alert" className="mt-3 text-sm text-crimson-400">
            {t("lab.crash", { why: crash })}
          </p>
        )}
        {def.tools.length + def.actions.length > 0 && (
          <div className={`${row} mt-4`}>
            <div role="group" aria-label={t("lab.life.mode")} className="flex flex-wrap items-center gap-2">
              {[["watch", w("sys.watch")], ...def.tools.map((x) => [x.id, any(`${id}.t.${x.id}`)])].map(([k, label]) => (
                <button key={k} className={hand === k ? "pill-ivory" : "pill-line"} aria-pressed={hand === k} onClick={() => setHand(k!)}>
                  {label}
                </button>
              ))}
            </div>
            {def.actions.map((a) => (
              <button key={a.id} className="pill-line" onClick={() => (source?.input({ type: a.type, value: a.value }), id === "neurones" && setTouched(true))}>
                {any(`${id}.t.${a.id}`)}
              </button>
            ))}
          </div>
        )}
        <div className="mt-6">
          <Figures id={id} source={source} />
        </div>
      </div>

      <div className="mt-12 grid gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        {id === "serveur" && <ServerReal onPlay={(p) => restart({ ...shown, ...p })} />}
        {id === "planning" && <PlanReal source={source} real={!!config.scene} onPlay={(scene) => restart(shown, scene ?? null)} />}
        <Seen className={`min-w-0 ${id === "neurones" ? "" : "lg:col-span-2"}`}>
          <Charts id={id} source={source} />
        </Seen>
        {id === "neurones" && (
          <Seen className="min-w-0">
            <SectionTitle>{t("lab.brain")}</SectionTitle>
            <NetView source={source} label={t("lab.brainLead")} />
          </Seen>
        )}
        <section className="min-w-0 lg:col-span-2">
          <SectionTitle>{w("sys.settings")}</SectionTitle>
          <div className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {def.params.map((p) => {
              const hint = `${any(`${id}.ph.${p.id}`)}${p.reset ? ` (${w("sys.reset")})` : ""}`;
              const v = shown[p.id] ?? p.value;
              if (p.choice)
                return (
                  <div key={p.id} className="py-3">
                    <p className="mb-2 text-[15px] text-ivory-100">{paramName(p.id)}</p>
                    <Segmented className="[&_button]:px-3" label={paramName(p.id)} value={v} options={Array.from({ length: p.choice }, (_, i) => [p.min + i, any(`${id}.o.${p.id}${p.min + i}`)] as const)} onChange={(n) => change(p.id, n, p.reset)} />
                    <p className="mt-2 text-[13px] leading-relaxed text-ivory-400">{hint}</p>
                  </div>
                );
              return (
                <label key={p.id} className="block py-3">
                  <span className="flex items-baseline justify-between gap-3 text-[15px] text-ivory-100">
                    {paramName(p.id)}
                    <span className="num text-ivory-50">{num(v, p.step < 0.1 ? 2 : p.step < 1 ? 1 : 0)}</span>
                  </span>
                  <Slider min={p.min} max={p.max} step={p.step} value={v} label={paramName(p.id)} onChange={(n) => (p.reset ? setShown((s) => ({ ...s, [p.id]: n })) : change(p.id, n))} onCommit={(n) => p.reset && change(p.id, n, true)} />
                  <span className="block text-[13px] leading-relaxed text-ivory-400">{hint}</span>
                </label>
              );
            })}
          </div>
        </section>
        <div className="min-w-0 lg:col-span-2">
          <Purpose place={id} trials={def.trials} onTry={(x) => setTrial({ ...x, n: Date.now() })} />
        </div>
        <div className="min-w-0 lg:col-span-2">
          <Sweep place={id} options={() => ({ seed: 1, params: shown, scene: place() })} params={def.params} names={paramName} choices={(k, v) => any(`${id}.o.${k}${v}`)} measures={measures} until={1e9} seconds={def.seconds} trial={trial} />
        </div>
        <Seen className="min-w-0 lg:col-span-2">
          <Runs place={id} source={source} params={shown} names={paramName} measures={lines} before={before} />
        </Seen>
      </div>
    </>
  );
}
