import type { LabBrain, LabWorld } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Link, useSearch } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { ApiError } from "../../lib/api";
import { askText, toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { SectionTitle, Segmented, SwitchRow } from "../ui";
import { brainApi, useBrains, useStill } from "./api";
import { BodyEditor } from "./BodyEditor";
import { BrainList, scoreText } from "./Brains";
import { champion, shippedBrain } from "./brains";
import { LabIcon } from "./LabIcon";
import { Compass, Genes, Learning, useHud, WhoIsIt } from "./Panels";
import { NetView } from "./NetView";
import { PARAMS, readBrain } from "./sim";
import { BODIES, type Body } from "./sim/body";
import type { BrainData, EngineOptions, WorldId } from "./sim/core";
import { trackFromStroke } from "./sim/track";
import { SimCanvas, type CanvasHandle } from "./SimCanvas";
import { WorkerSource } from "./source";

interface Config {
  seed: number;
  params: Record<string, number>;
  scene?: unknown;
  brain?: BrainData;
  /** Name of the brain that plays (nothing is learned). */
  replay?: string;
}
const SPEEDS = [1, 4, 16, -1] as const;
const num = (v: number, d = 0) => v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
const defaults = (w: WorldId) => Object.fromEntries(PARAMS[w].map((p) => [p.id, p.value]));

/** The figures under the picture: value, unit, name. */
const HUD: Record<WorldId, (h: Record<string, number>) => [string, string, MessageKey, Record<string, number>?][]> = {
  circuit: (h) => [
    [num(h.generation!), "", "lab.h.generation"],
    [num(h.score!, 2), "", "lab.h.laps"],
    [num(h.best!, 2), "", "lab.h.bestLaps"],
    [num(h.alive!), `/ ${h.total}`, "lab.h.alive"],
    [h.lap ? num(h.lap, 1) : "–", h.lap ? "s" : "", "lab.h.lap"],
    [num(h.speed!), "", "lab.h.speed"],
  ],
  marcheurs: (h) => [
    [num(h.generation!), "", "lab.h.generation"],
    [num(h.score!, 1), "m", "lab.h.meters"],
    [num(h.best!, 1), "m", "lab.h.record"],
    [num(h.alive!), `/ ${h.total}`, "lab.h.alive"],
    [num(h.left!, 1), "s", "lab.h.left"],
  ],
  labyrinthe: (h) => [
    [num(h.generation!), "", "lab.h.episode"],
    [num(h.score!, 2), "", "lab.h.score"],
    [h.path ? num(h.path) : "–", "", "lab.h.path"],
    [h.shortest ? num(h.shortest) : "–", "", "lab.h.shortest"],
  ],
  chasse: (h) => [
    [num(h.generation!), "", "lab.h.generation"],
    [num(h.caught!), `/ ${h.total}`, "lab.h.caught", { n: h.round! }],
    [num(h.hunterSkill!), "/ 100", "lab.h.hunterSkill"],
    [num(h.preySkill!), "/ 100", "lab.h.preySkill"],
    [num(h.left!, 1), "s", "lab.h.left"],
  ],
  equilibre: (h) => [
    [num(h.generation!), "", "lab.h.update"],
    [num(h.up!, 1), "s", "lab.h.up"],
    [num(h.score!, 1), "s", "lab.h.mean"],
    [num(h.noise! * 100), "%", "lab.h.noise"],
  ],
  ecosysteme: (h) => [
    [num(Math.floor(h.year!) + 1), "", "lab.h.year"],
    [num(h.grazers!), "", "lab.h.grazers"],
    [num(h.hunters!), "", "lab.h.hunters"],
    [num(h.plants!), "", "lab.h.plants"],
    [num(h.oldest!), "", "lab.h.oldest"],
  ],
};
const ASPECT: Record<WorldId, string> = {
  circuit: "aspect-[5/3]",
  marcheurs: "aspect-[5/4] sm:aspect-[2/1]",
  labyrinthe: "aspect-[5/3]",
  chasse: "aspect-[5/3]",
  equilibre: "aspect-[5/4] sm:aspect-[2/1]",
  ecosysteme: "aspect-[5/3]",
};

function Hud({ world, source }: { world: WorldId; source: WorkerSource | null }) {
  const t = useT();
  const h = useHud(source);
  if (!h) return <div className="h-[4.4rem]" />;
  return (
    <dl className="grid grid-cols-3 gap-x-5 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-10">
      {HUD[world](h).map(([v, unit, label, vars]) => (
        <div key={label} className="flex min-w-0 flex-col-reverse justify-end sm:min-w-[4.6rem]">
          <dt className="mt-1.5 text-[13px] leading-snug text-ivory-400">{t(label, vars)}</dt>
          <dd className="num whitespace-nowrap text-ivory-50">
            <span className="figure text-[1.75rem] sm:text-[2rem]">{v}</span>
            {unit && <span className="ml-1 text-sm text-ivory-400">{unit}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** How fast it really goes: the machine decides at full speed. */
function Rate({ source, playing }: { source: WorkerSource | null; playing: boolean }) {
  const t = useT();
  useHud(source);
  const r = playing ? (source?.rate ?? 0) : 0;
  return <span className="num text-[13px] text-ivory-500">{r > 0.05 ? t("lab.real", { n: num(r, r < 10 ? 1 : 0) }) : ""}</span>;
}

export function World({ world }: { world: WorldId }) {
  const t = useT();
  const qc = useQueryClient();
  const still = useStill();
  const wanted = new URLSearchParams(useSearch()).get("cerveau");
  const name = t(`lab.w.${world}` as MessageKey);
  const [source, setSource] = useState<WorkerSource | null>(null);
  const [config, setConfig] = useState<Config>(() => ({ seed: 1, params: defaults(world) }));
  const [playing, setPlaying] = useState(!still);
  const [speed, setSpeed] = useState<number>(1);
  const [follow, setFollow] = useState(false);
  const [layer, setLayer] = useState("value");
  const [crash, setCrash] = useState("");
  const [drawing, setDrawing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [brush, setBrush] = useState<string>("1");
  const [hand, setHand] = useState("watch");
  const [species, setSpecies] = useState("quadrupede");
  const [ready, setReady] = useState(!wanted);
  const [full, setFull] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const handle = useRef<CanvasHandle | null>(null);
  const brains = useBrains();

  useEffect(() => {
    const s = new WorkerSource();
    s.onError = setCrash;
    setSource(s);
    return () => s.stop();
  }, []);
  // A saved brain given in the address plays at once.
  useEffect(() => {
    if (!wanted) return;
    let on = true;
    brainApi
      .get(wanted)
      .then((b) => {
        const data = b.world === world ? readBrain(b.data, world) : null;
        if (on && data) setConfig((c) => ({ ...c, brain: data, params: { ...defaults(world), ...data.params }, scene: undefined, replay: b.name }));
        else if (on) toast(t("common.error"), { tone: "err" });
      })
      .catch(() => on && toast(t("common.error"), { tone: "err" }))
      .finally(() => on && setReady(true));
    return () => void (on = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, world]);
  useEffect(() => {
    if (!source || !ready) return;
    setCrash("");
    const o: EngineOptions = { seed: config.seed, params: config.params, scene: config.scene, brain: config.brain, replay: !!config.replay };
    source.start(world, o);
    // Live settings travel by `set`: only a new `config` object restarts the world.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, ready, config, world]);
  useEffect(() => source?.speed(playing ? speed : 0), [source, playing, speed, config]);
  useEffect(() => {
    const f = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);

  const params = useRef(config.params);
  params.current = config.params;
  const [shown, setShown] = useState(config.params);
  useEffect(() => setShown(config.params), [config]);
  const change = (id: string, v: number, reset?: boolean) => {
    setShown((p) => ({ ...p, [id]: v }));
    if (reset) setConfig((c) => ({ ...c, params: { ...c.params, ...shown, [id]: v }, brain: undefined, replay: undefined }));
    else {
      params.current[id] = v;
      source?.set(id, v);
    }
  };
  const restart = (patch: Partial<Config> = {}) => {
    setConfig((c) => ({ seed: c.seed, params: { ...c.params, ...shown }, scene: c.scene, ...patch }));
    setPlaying(true);
  };
  const watchChampion = async () => {
    const id = world === "equilibre" && shown.poles === 2 ? "double" : world === "marcheurs" && species === "bipede" ? "bipede" : world;
    const b = id === world ? await champion(world) : await shippedBrain(id);
    if (world === "marcheurs" && id === world) setSpecies("quadrupede");
    setConfig((c) => ({ seed: c.seed, params: { ...defaults(world), ...b.params }, brain: b, replay: t("lab.shipped") }));
    setPlaying(true);
  };

  const save = async () => {
    const c = handle.current?.canvas;
    let thumb: string | null = null;
    if (c?.width) {
      const s = document.createElement("canvas");
      s.width = 288;
      s.height = 180;
      const k = Math.max(s.width / c.width, s.height / c.height);
      s.getContext("2d")!.drawImage(c, (s.width - c.width * k) / 2, (s.height - c.height * k) / 2, c.width * k, c.height * k);
      thumb = s.toDataURL("image/webp", 0.72);
      if (!thumb.startsWith("data:image/webp")) thumb = s.toDataURL("image/jpeg", 0.7);
    }
    const data = await source!.save();
    const title = await askText({ title: t("lab.save"), label: t("lab.saveName"), value: `${name}, ${scoreText(world, data.score)}` });
    if (!title?.trim()) return;
    try {
      await brainApi.save({ world, name: title.trim(), score: data.score, generation: data.generation, thumb, data });
      void qc.invalidateQueries({ queryKey: ["lab"] });
      toast(t("lab.savedOk"));
    } catch (e) {
      toast(e instanceof ApiError && e.status < 500 ? e.message : t("lab.saveFail"), { tone: "err" });
    }
  };

  /* What a finger or the mouse does in the picture. */
  const last = useRef<[number, number] | null>(null);
  const onPointer = useCallback(
    (kind: "down" | "move" | "up", x: number, y: number, e: ReactPointerEvent) => {
      if (!source) return;
      const held = kind === "down" || (kind === "move" && e.buttons > 0);
      if (world === "labyrinthe") {
        if (!held) return void (last.current = null);
        // Squares crossed between two moves are painted too.
        const [px, py] = kind === "down" || !last.current ? [x, y] : last.current;
        const n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) * 2));
        for (let i = 1; i <= n; i++) source.input({ type: "paint", x: px + ((x - px) * i) / n, y: py + ((y - py) * i) / n, value: brush === "start" ? "start" : Number(brush) });
        last.current = [x, y];
      } else if (world === "equilibre") {
        const s = source.cur as unknown as { s: Float32Array } | null;
        if (!s) return;
        source.input({ type: "hold", value: held ? (x - s.s[0]!) * 5 : 0 });
      } else if (world === "ecosysteme" && hand === "sow") {
        if (held && (kind === "down" || !last.current || Math.hypot(x - last.current[0], y - last.current[1]) > 28)) (source.input({ type: "sow", x, y }), (last.current = [x, y]));
      } else if (kind === "down") source.input({ type: "pick", x, y });
    },
    [source, world, brush, hand],
  );

  const row = "flex flex-wrap items-center gap-x-3 gap-y-3";
  const small = "pill-line";
  const tools: Partial<Record<WorldId, ReactNode>> = {
    circuit: (
      <>
        <button className={small} onClick={() => (setDrawing(true), setFollow(false))}>
          <LabIcon name="pen" className="size-4" />
          {t("lab.track.draw")}
        </button>
        <button className={small} onClick={() => source?.input({ type: "track", value: { seed: Math.floor(Math.random() * 1e6) } })}>
          <LabIcon name="dice" className="size-4" />
          {t("lab.track.random")}
        </button>
      </>
    ),
    marcheurs: (
      <>
        <div className="scrollbar-none max-w-full overflow-x-auto">
          <Segmented
            label={t("lab.body")}
            value={species}
            options={[...Object.keys(BODIES), ...(species === "own" ? ["own"] : [])].map((k) => [k, t(`lab.body.${k}` as MessageKey)] as const)}
            onChange={(k) => {
              if (k === "own") return;
              setSpecies(k);
              restart({ scene: { body: BODIES[k] } });
            }}
          />
        </div>
        <button className={small} onClick={() => (setPlaying(false), setEditing(true))}>
          <LabIcon name="pen" className="size-4" />
          {t("lab.body.make")}
        </button>
      </>
    ),
    labyrinthe: (
      <>
        <div className="scrollbar-none max-w-full overflow-x-auto">
          <Segmented
            label={t("lab.brush")}
            value={brush}
            options={[
              ["1", t("lab.brush.wall")],
              ["0", t("lab.brush.free")],
              ["2", t("lab.brush.reward")],
              ["3", t("lab.brush.trap")],
              ["start", t("lab.brush.start")],
            ]}
            onChange={setBrush}
          />
        </div>
        <button className={small} onClick={() => restart({ seed: Math.floor(Math.random() * 1e6), scene: undefined })}>
          <LabIcon name="dice" className="size-4" />
          {t("lab.maze.new")}
        </button>
        <button className={small} onClick={() => source?.input({ type: "forget" })}>
          {t("lab.maze.forget")}
        </button>
      </>
    ),
    equilibre: (
      <>
        <button className={small} onClick={() => source?.input({ type: "shove", value: -6 })}>
          {t("lab.pole.left")}
        </button>
        <button className={small} onClick={() => source?.input({ type: "shove", value: 6 })}>
          {t("lab.pole.right")}
        </button>
      </>
    ),
    ecosysteme: (
      <>
        <Segmented
          label={t("lab.life.mode")}
          value={hand}
          options={[
            ["watch", t("lab.life.watch")],
            ["sow", t("lab.life.sow")],
          ]}
          onChange={setHand}
        />
        <button className={small} onClick={() => source?.input({ type: "add", value: "grazers" })}>
          {t("lab.life.addGrazers")}
        </button>
        <button className={small} onClick={() => source?.input({ type: "add", value: "hunters" })}>
          {t("lab.life.addHunters")}
        </button>
      </>
    ),
  };
  const help: Partial<Record<WorldId, MessageKey>> = { labyrinthe: "lab.maze.help", equilibre: "lab.pole.help" };
  const touchable = world === "labyrinthe" || world === "equilibre" || (world === "ecosysteme" && hand === "sow");
  const mine = useMemo(() => (brains.data as LabBrain[] | undefined)?.filter((b) => b.world === (world as LabWorld)), [brains.data, world]);

  return (
    <>
      <header className="mb-6">
        <Link href="/simulations" className="link inline-flex min-h-10 items-center gap-2 text-sm">
          <Icon name="back" className="size-4" />
          {t("lab.back")}
        </Link>
        <h1 className="display mt-2 text-[clamp(2.1rem,5vw,3.6rem)]">{name}</h1>
        <p className="voice mt-3 max-w-[52ch] text-[clamp(1rem,1.4vw,1.15rem)] text-ivory-300">{t(`lab.lead.${world}` as MessageKey)}</p>
      </header>

      <div ref={stage} className={full ? "flex h-full flex-col bg-ink-950 p-5" : ""}>
        <div className={`relative overflow-hidden bg-ink-950 shadow-[inset_0_0_0_1px_rgb(242_237_227/.09)] max-md:-mx-4 md:rounded-lg ${full ? "min-h-0 flex-1" : `${ASPECT[world]} max-h-[70vh] w-auto`}`}>
          <SimCanvas
            world={world}
            source={source}
            still={still}
            follow={follow}
            layer={layer}
            handle={handle}
            label={t("lab.canvas", { name })}
            onPointer={onPointer}
            className={touchable ? "touch-none cursor-crosshair" : "cursor-pointer"}
          />
          {drawing && (
            <TrackPen
              handle={handle}
              onCancel={() => setDrawing(false)}
              onDone={(stroke) => {
                setDrawing(false);
                source?.input({ type: "track", value: { stroke } });
                setPlaying(true);
              }}
            />
          )}
        </div>

        <div className={`${row} mt-4 justify-between`}>
          <div className={row}>
            <button className="pill-red size-11 px-0" onClick={() => setPlaying(!playing)} aria-label={t(playing ? "lab.pause" : "lab.play")} title={t(playing ? "lab.pause" : "lab.play")}>
              <LabIcon name={playing ? "pause" : "play"} />
            </button>
            <button className="pill-line size-10 px-0" onClick={() => (setPlaying(false), source?.step(1))} aria-label={t("lab.step")} title={t("lab.step")}>
              <LabIcon name="step" />
            </button>
            <button className="pill-line size-10 px-0" onClick={() => restart({ brain: undefined, replay: undefined })} aria-label={t("lab.reset")} title={t("lab.reset")}>
              <LabIcon name="zero" />
            </button>
            <Segmented label={t("lab.speed")} value={speed} options={SPEEDS.map((s) => [s, s === -1 ? <span title={t("lab.maxHint")}>{t("lab.max")}</span> : `×${s}`] as const)} onChange={(s) => (setSpeed(s), setPlaying(true))} />
            <Rate source={source} playing={playing} />
          </div>
          <div className={row}>
            {world === "circuit" && (
              <button className={follow ? "pill-ivory" : "pill-line"} aria-pressed={follow} onClick={() => setFollow(!follow)}>
                <LabIcon name="eye" className="size-4" />
                {t("lab.follow")}
              </button>
            )}
            {world === "labyrinthe" && (
              <Segmented
                label={t("lab.layer")}
                value={layer}
                options={[
                  ["value", t("lab.layer.value")],
                  ["visits", t("lab.layer.visits")],
                ]}
                onChange={setLayer}
              />
            )}
            {world !== "ecosysteme" && !config.replay && (
              <button className="pill-line" onClick={() => void watchChampion()}>
                <LabIcon name="crown" className="size-4" />
                {t("lab.champion")}
              </button>
            )}
            <button className="pill-line" onClick={() => void save()}>
              <LabIcon name="save" className="size-4" />
              {t("lab.save")}
            </button>
            {document.fullscreenEnabled && (
              <button className="pill-line size-10 px-0" onClick={() => void (full ? document.exitFullscreen() : stage.current?.requestFullscreen())} aria-label={t(full ? "lab.fullExit" : "lab.full")} title={t(full ? "lab.fullExit" : "lab.full")}>
                <LabIcon name={full ? "small" : "full"} />
              </button>
            )}
          </div>
        </div>
        {tools[world] && (
          <div className={`${row} mt-3`}>
            {tools[world]}
            {help[world] && <p className="text-[13px] text-ivory-400">{t(help[world])}</p>}
          </div>
        )}
        {still && !playing && <p className="mt-3 text-[13px] text-ivory-400">{t("lab.motion")}</p>}
        {crash && (
          <p role="alert" className="mt-3 text-sm text-crimson-400">
            {t("lab.crash", { why: crash })}
          </p>
        )}
        {config.replay && (
          <div className="panel-quiet mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm text-ivory-200" role="status">
            <span className="min-w-0">{t("lab.replaying", { name: config.replay })}</span>
            <span className="flex flex-wrap gap-2">
              {world !== "ecosysteme" && (
                <button className="pill-ivory" onClick={() => setConfig((c) => ({ ...c, replay: undefined }))}>
                  {t("lab.trainFrom")}
                </button>
              )}
              <button className="pill-line" onClick={() => restart({ brain: undefined, replay: undefined })}>
                {t("lab.fromZero")}
              </button>
            </span>
          </div>
        )}
        <div className="mt-6">
          <Hud world={world} source={source} />
        </div>
      </div>

      <div className="mt-12 grid gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="min-w-0">
          <Learning world={world} source={source} replay={!!config.replay} />
        </div>
        <div className="min-w-0">
          {world === "labyrinthe" ? (
            <Compass source={source} />
          ) : world === "ecosysteme" ? (
            <WhoIsIt source={source} />
          ) : (
            <section>
              <SectionTitle>{t("lab.brain")}</SectionTitle>
              <p className="-mt-2 mb-3 text-[13.5px] leading-relaxed text-ivory-400">
                {t("lab.brainLead")} {world !== "equilibre" && t("lab.pick")}
              </p>
              <NetView source={source} label={t("lab.brainLead")} />
            </section>
          )}
        </div>
        {world === "ecosysteme" && (
          <div className="min-w-0 lg:col-span-2">
            <Genes source={source} />
          </div>
        )}
        <section className="min-w-0">
          <SectionTitle>{t("lab.settings")}</SectionTitle>
          <div className="grid gap-x-10 sm:grid-cols-2">
            {PARAMS[world].map((p) => {
              const label = t(`lab.p.${p.id}` as MessageKey);
              const hint = `${t(`lab.ph.${p.id}` as MessageKey)}${p.reset ? ` (${t("lab.resetNeeded")})` : ""}`;
              const v = shown[p.id] ?? p.value;
              if (p.id === "bodyEvolves") return <SwitchRow key={p.id} label={label} hint={hint} checked={v > 0} onChange={(on) => change(p.id, on ? 1 : 0, p.reset)} />;
              if (p.choice)
                return (
                  <div key={p.id} className="py-3">
                    <p className="mb-2 text-[15px] text-ivory-100">{label}</p>
                    <Segmented label={label} value={v} options={Array.from({ length: p.choice }, (_, i) => [p.min + i, t(`lab.o.${p.id}${p.min + i}` as MessageKey)] as const)} onChange={(n) => change(p.id, n, p.reset)} />
                    <p className="mt-2 text-[13px] leading-relaxed text-ivory-400">{hint}</p>
                  </div>
                );
              return (
                <label key={p.id} className="block py-3">
                  <span className="flex items-baseline justify-between gap-3 text-[15px] text-ivory-100">
                    {label}
                    <span className="num text-ivory-50">{num(v, p.step < 0.01 ? 3 : p.step < 0.1 ? 2 : p.step < 1 ? 1 : 0)}</span>
                  </span>
                  <Slider min={p.min} max={p.max} step={p.step} value={v} label={label} onChange={(n) => (p.reset ? setShown((s) => ({ ...s, [p.id]: n })) : change(p.id, n))} onCommit={(n) => p.reset && change(p.id, n, true)} />
                  <span className="block text-[13px] leading-relaxed text-ivory-400">{hint}</span>
                </label>
              );
            })}
            <label className="block py-3">
              <span className="flex items-center justify-between gap-3 text-[15px] text-ivory-100">
                {t("lab.seed")}
                <input
                  className="field num w-28 text-right"
                  inputMode="numeric"
                  key={config.seed}
                  defaultValue={config.seed}
                  onBlur={(e) => {
                    const n = Math.max(1, Math.min(999999, Math.floor(Number(e.target.value)) || 1));
                    e.target.value = String(n);
                    if (n !== config.seed) restart({ seed: n, brain: undefined, replay: undefined, scene: world === "marcheurs" ? config.scene : undefined });
                  }}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                />
              </span>
              <span className="mt-1.5 block text-[13px] leading-relaxed text-ivory-400">{t("lab.seedHint")}</span>
            </label>
          </div>
        </section>
        <section className="min-w-0">
          <SectionTitle>{t("lab.how")}</SectionTitle>
          <p className="max-w-[60ch] text-[15px] leading-[1.7] text-ivory-200">{t(`lab.how.${world}` as MessageKey)}</p>
        </section>
        <section className="min-w-0 lg:col-span-2">
          <SectionTitle>{t("lab.saved")}</SectionTitle>
          <BrainList brains={mine} loading={brains.isLoading} error={brains.isError} onRetry={() => void brains.refetch()} />
        </section>
      </div>

      {editing && (
        <BodyEditor
          body={((source?.scene as { body?: Body } | null)?.body ?? BODIES.quadrupede)!}
          onClose={() => setEditing(false)}
          onDone={(body) => {
            setEditing(false);
            setSpecies("own");
            restart({ scene: { body }, brain: undefined, replay: undefined });
          }}
        />
      )}
    </>
  );
}

/** A slider with a filled track; `onCommit` when the hand lets go. */
function Slider({ min, max, step, value, label, onChange, onCommit }: { min: number; max: number; step: number; value: number; label: string; onChange: (n: number) => void; onCommit: (n: number) => void }) {
  const p = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerUp={(e) => onCommit(Number(e.currentTarget.value))}
      onKeyUp={(e) => onCommit(Number(e.currentTarget.value))}
      style={{ background: `linear-gradient(90deg,#CFC9BE ${p}%,#3F3F46 ${p}%) center/100% 3px no-repeat` }}
      className="my-1 block h-8 w-full cursor-pointer appearance-none rounded-full [&::-moz-range-thumb]:size-[18px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-ivory-50 [&::-webkit-slider-thumb]:size-[18px] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-ivory-50 [&::-webkit-slider-thumb]:shadow-[0_2px_0_#000]"
    />
  );
}

/** Over the picture: one stroke of the pen becomes a road. */
function TrackPen({ handle, onCancel, onDone }: { handle: React.RefObject<CanvasHandle | null>; onCancel: () => void; onDone: (stroke: [number, number][]) => void }) {
  const t = useT();
  const [pts, setPts] = useState<[number, number][]>([]);
  const [error, setError] = useState<string>("");
  const on = useRef(false);
  const at = (e: ReactPointerEvent): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const end = () => {
    if (!on.current) return;
    on.current = false;
    const stroke = pts.map(([x, y]) => handle.current!.drawer!.world(x, y));
    const r = trackFromStroke(stroke);
    if ("problem" in r) return (setError(t(`lab.track.${r.problem}` as MessageKey)), setPts([]));
    onDone(stroke);
  };
  return (
    <div
      className="absolute inset-0 cursor-crosshair touch-none bg-ink-950/80"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        on.current = true;
        setError("");
        setPts([at(e)]);
      }}
      onPointerMove={(e) => {
        if (!on.current) return;
        const p = at(e);
        setPts((l) => (l.length && Math.hypot(p[0] - l.at(-1)![0], p[1] - l.at(-1)![1]) < 4 ? l : [...l, p]));
      }}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
        <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#3F3F46" strokeWidth="38" strokeLinejoin="round" strokeLinecap="round" />
        <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#F2EDE3" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {pts.length > 8 && <line x1={pts[0]![0]} y1={pts[0]![1]} x2={pts.at(-1)![0]} y2={pts.at(-1)![1]} stroke="#D7263D" strokeWidth="2" strokeDasharray="4 7" />}
      </svg>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-center justify-between gap-3 p-4">
        <p className={`voice text-[17px] ${error ? "text-crimson-300" : "text-ivory-100"}`} role="status">
          {error || (pts.length ? "" : t("lab.track.help"))}
        </p>
        <button className="pill-line pointer-events-auto bg-ink-950" onClick={onCancel}>
          {t("lab.track.cancel")}
        </button>
      </div>
    </div>
  );
}
