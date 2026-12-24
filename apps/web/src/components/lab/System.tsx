import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link, useSearch } from "wouter";
import { useT } from "../../i18n";
import { copyText } from "../../lib/menu";
import { MenuButton } from "../ContextMenu";
import { PageHeader, SectionTitle } from "../ui";
import { useStill } from "./api";
import { Curve } from "./Curve";
import { canFilm, film, saveCsv, savePicture } from "./exports";
import { Counters, KeysSheet, Tray, useFull, useIdle, useShortcuts, useSide, type Shortcut } from "./Desk";
import { NetView } from "./NetView";
import { useCurves, useHud } from "./Panels";
import { Purpose } from "./Purpose";
import { PlanReal, ServerReal } from "./Real";
import { Report } from "./Report";
import { Runs, type PastRun } from "./Runs";
import { Seen } from "./Seen";
import { SimCanvas, type CanvasHandle } from "./SimCanvas";
import { storyOf, type EngineOptions, type SystemId } from "./sim/core";
import { SYSTEM } from "./sim/systems/defs";
import { keepLast, read, write } from "./session";
import { Seed, Settings } from "./Settings";
import { WorkerSource } from "./source";
import { Drive, Reach, Station } from "./Station";
import { Sweep, type Trial } from "./Sweep";
import { useW } from "./words";
import { num } from "./worlds";

/** The settings that draw the place again: what was drawn by hand goes with them. */
const LAYOUT = ["ground", "plan", "drawing"];
const PACES = [0.25, 1, 4, 20, -1] as const;

/** The figures of the place, in words; "–" while there is nothing to say. */
function figures(id: SystemId, h: Record<string, number>, name: (k: string) => string) {
  return SYSTEM[id].hud
    .filter(([k]) => k !== "short" || h.bridges)
    .map(([k, digits, unit]) => {
      const v = h[k]!;
      // No answer from the formula: more work comes in than can be done.
      const none = !Number.isFinite(v) || v < 0 || (k === "t95" && !v);
      return { key: k, value: none ? (k === "theory" ? "∞" : "–") : num(v, digits), unit: none ? undefined : unit, name: name(k) };
    });
}
function Figures({ id, source }: { id: SystemId; source: WorkerSource | null }) {
  const { any } = useW();
  const h = useHud(source);
  return <Counters items={h && figures(id, h, (k) => any(`${id}.h.${k}`))} />;
}

function Charts({ id, source }: { id: SystemId; source: WorkerSource | null }) {
  const { w, any } = useW();
  const { x, y } = useCurves(source);
  const xLabel = w(id === "planning" ? "sys.generation" : id === "neurones" ? "sys.lessons" : "sys.time");
  const charts = SYSTEM[id].charts.filter((c) => c.id !== "short" || y.short?.some((v) => v > 0));
  return (
    <section>
      <SectionTitle>{w("sys.follow")}</SectionTitle>
      <div className={`grid gap-x-12 gap-y-8 ${id === "neurones" ? "" : charts.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {charts.map((c) => (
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
  const code = new URLSearchParams(useSearch()).get("partie");
  const [source, setSource] = useState<WorkerSource | null>(null);
  const [config, setConfig] = useState<EngineOptions>(() => read(code, def.params) ?? { seed: 1, params: Object.fromEntries(def.params.map((p) => [p.id, p.value])) });
  const [shown, setShown] = useState<Record<string, number>>(config.params ?? {});
  const [playing, setPlaying] = useState(!still);
  const [speed, setSpeed] = useState<number>(1);
  const [hand, setHand] = useState("watch");
  const [touched, setTouched] = useState(false);
  const [crash, setCrash] = useState("");
  const [camera, setCamera] = useState<(() => void) | null>(null);
  const [trial, setTrial] = useState<(Trial & { n: number }) | null>(null);
  const [before, setBefore] = useState<PastRun[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const [full, setFull] = useFull();
  useIdle(stage, full);
  const [open, setOpen] = useSide();
  const [help, setHelp] = useState(false);
  const [report, setReport] = useState(false);
  const handle = useRef<CanvasHandle | null>(null);

  useEffect(() => {
    const s = new WorkerSource();
    s.onError = setCrash;
    setSource(s);
    return () => s.stop();
  }, []);
  useEffect(() => void source?.start(id, config), [source, id, config]);
  useEffect(() => source?.speed(playing ? speed : 0), [source, playing, speed, config]);

  const codeNow = () => write({ seed: config.seed ?? 1, params: now.current }, def.params);
  const now = useRef(shown);
  now.current = shown;
  useEffect(() => {
    if (!source || !playing) return;
    const i = setInterval(() => {
      const reached = Math.floor(source.curves.x.at(-1) ?? 0);
      if (!document.hidden && reached > 5) keepLast({ place: id, code: codeNow(), reached, at: Date.now() });
    }, 9000);
    return () => clearInterval(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, playing, id, config]);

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
  const pace = (v: number) => (setSpeed(v), setPlaying(true));
  const keys: Shortcut[] = [
    { keys: [" "], shown: w("keys.space"), does: w("keys.play"), run: () => setPlaying(!playing) },
    { keys: ["arrowright"], shown: "→", does: t("lab.step"), run: () => (setPlaying(false), source?.step(1)) },
    { keys: PACES.map((_, i) => String(i + 1)), shown: `1 – ${PACES.length}`, does: w("keys.speed"), run: (k) => pace(PACES[Number(k) - 1]!) },
    { keys: ["f"], shown: "F", does: t("lab.full"), run: () => setFull(!full) },
    { keys: ["r"], shown: "R", does: w("desk.settings"), run: () => setOpen(!open) },
    { keys: ["z"], shown: "Z", does: w("sys.restart"), run: () => restart(shown) },
    { keys: ["?", "h"], shown: "?", does: w("keys.help"), run: () => setHelp(true) },
  ];
  useShortcuts(keys);
  return (
    <>
      <PageHeader
        title={name}
        lead={any(`${id}.lead`)}
        action={
          <Link href="/simulations" className="pill-line">
            {t("lab.back")}
          </Link>
        }
      />
      <Station
        box={stage}
        full={full}
        aspect={def.aspect}
        open={open}
        view={<SimCanvas world={id} source={source} still={still} idle={!playing} handle={handle} label={t("lab.canvas", { name })} onPointer={tool && onPointer} className={tool ? "touch-none cursor-crosshair" : ""} />}
        side={
          <Settings
            title={w("sys.settings")}
            defs={def.params}
            naming={{ label: paramName, hint: (k) => any(`${id}.ph.${k}`), option: (k, v) => any(`${id}.o.${k}${v}`) }}
            again={w("sys.reset")}
            shown={shown}
            onSlide={(k, v) => setShown((p) => ({ ...p, [k]: v }))}
            onChange={change}
          >
            <Seed seed={config.seed ?? 1} label={t("lab.seed")} hint={t("lab.seedHint")} onSeed={(n) => restart(shown, place(), n)} />
          </Settings>
        }
        desk={
          <>
            <div className="sim-row">
              <Drive playing={playing} onPlay={() => setPlaying(!playing)} onStep={() => (setPlaying(false), source?.step(1))} onAgain={() => restart(shown)} again={w("sys.restart")} speed={speed} speeds={PACES} onSpeed={pace} />
              <div className="sim-keys">
                <MenuButton
                  label={t("lab.file.menu")}
                  build={() => [
                    { label: w("report.open"), run: () => setReport(true) },
                    { label: w("link.copy"), run: () => void copyText(`${location.origin}/simulations/${id}?partie=${encodeURIComponent(codeNow())}`, w(touched || config.scene ? "link.partly" : "link.done")) },
                    { label: w("tool.csv"), run: () => source && saveCsv(id, source.curves, null, lang === "fr") },
                    { label: w("tool.png"), run: () => handle.current?.canvas && savePicture(id, handle.current.canvas) },
                    canFilm() && !camera && { label: w("tool.film"), run: () => handle.current?.canvas && setCamera(() => film(id, handle.current!.canvas!, () => setCamera(null))) },
                    "sep" as const,
                    { label: w("keys.title"), run: () => setHelp(true) },
                  ]}
                />
                <Reach open={open} onOpen={() => setOpen(!open)} full={full} onFull={() => setFull(!full)} />
              </div>
            </div>
            {def.tools.length + def.actions.length > 0 && (
              <Tray value={hand} options={def.tools.length ? [["watch", w("sys.watch")] as const, ...def.tools.map((x) => [x.id, any(`${id}.t.${x.id}`)] as const)] : []} onChange={setHand}>
                {def.actions.map((a) => (
                  <button key={a.id} className="pill-line" onClick={() => (source?.input({ type: a.type, value: a.value }), id === "neurones" && setTouched(true))}>
                    {any(`${id}.t.${a.id}`)}
                  </button>
                ))}
              </Tray>
            )}
            <div className="sim-row">
              <Figures id={id} source={source} />
            </div>
            {camera && (
              <p className="mt-3 flex flex-wrap items-center gap-x-4 text-[13.5px] text-ivory-200" role="status">
                {w("tool.filming")}
                <button className="link inline-flex min-h-10 items-center text-sm" onClick={camera}>
                  {w("tool.filmEnd")}
                </button>
              </p>
            )}
            {still && !playing && <p className="mt-3 text-[13px] text-ivory-400">{t("lab.motion")}</p>}
            {crash && (
              <p role="alert" className="mt-3 text-sm text-crimson-400">
                {t("lab.crash", { why: crash })}
              </p>
            )}
          </>
        }
      />

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        {id === "serveur" && <ServerReal onPlay={(p) => restart({ ...shown, ...p })} />}
        {id === "planning" && <PlanReal source={source} real={!!config.scene} onPlay={(scene) => restart(shown, scene ?? null)} />}
        <Seen className={`lab-plate lit night ${id === "neurones" ? "" : "lg:col-span-2"}`}>
          <Charts id={id} source={source} />
        </Seen>
        {id === "neurones" && (
          <Seen className="lab-plate lit night">
            <SectionTitle>{t("lab.brain")}</SectionTitle>
            <NetView source={source} label={t("lab.brainLead")} />
          </Seen>
        )}
        <div className="min-w-0 py-6 lg:col-span-2">
          <Purpose place={id} trials={def.trials} onTry={(x) => setTrial({ ...x, n: Date.now() })} />
        </div>
        <div className="lab-plate lit night lg:col-span-2">
          <Sweep place={id} options={() => ({ seed: 1, params: shown, scene: place() })} params={def.params} names={paramName} choices={(k, v) => any(`${id}.o.${k}${v}`)} measures={measures} until={1e9} seconds={def.seconds} trial={trial} />
        </div>
        <Seen className="lab-plate lit night lg:col-span-2">
          <Runs place={id} source={source} params={shown} names={paramName} measures={lines} before={before} />
        </Seen>
      </div>
      {help && <KeysSheet list={keys} onClose={() => setHelp(false)} />}
      {report && source && (
        <Report
          place={name}
          seed={config.seed ?? 1}
          defs={def.params}
          shown={shown}
          paramName={paramName}
          option={(k, v) => any(`${id}.o.${k}${v}`)}
          figures={figures(id, source.cur?.hud ?? {}, (k) => any(`${id}.h.${k}`)).map((f) => [f.name, `${f.value}${f.unit ? ` ${f.unit}` : ""}`])}
          curves={source.curves}
          columns={lines.map((l) => [l.id, l.label])}
          diary={[]}
          onClose={() => setReport(false)}
        />
      )}
    </>
  );
}
