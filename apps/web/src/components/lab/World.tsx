import type { LabBrain, LabWorld } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { ApiError } from "../../lib/api";
import { askText, toast } from "../../lib/menu";
import { MenuButton } from "../ContextMenu";
import { Icon } from "../Icon";
import { SectionTitle, Segmented } from "../ui";
import { brainApi, sendRecord, useBrains, useRecords, useStill } from "./api";
import { BodyEditor } from "./BodyEditor";
import { BrainList, lapse, scoreText } from "./Brains";
import { champion, shippedBrain } from "./brains";
import { ChallengeBar, type Outcome } from "./Challenge";
import { Compare } from "./Compare";
import { pickFile, readFile, saveFile, works } from "./files";
import { LabIcon } from "./LabIcon";
import { Mind, Why } from "./Mind";
import { NetView } from "./NetView";
import { Compass, Genes, Learning, useHud, WhoIsIt } from "./Panels";
import { Settings } from "./Settings";
import { PARAMS, readBrain } from "./sim";
import { BODIES, type Body } from "./sim/body";
import { challengeSetup } from "./sim/challenge";
import { storyOf, type BrainData, type EngineOptions, type WorldId } from "./sim/core";
import { SimCanvas, type CanvasHandle } from "./SimCanvas";
import { WorkerSource } from "./source";
import { TrackPen } from "./TrackPen";
import { Tree } from "./Tree";
import { Analysis } from "./Analysis";
import { canFilm, film, saveCsv, savePicture } from "./exports";
import { Purpose } from "./Purpose";
import { Runs, type PastRun } from "./Runs";
import { Seen } from "./Seen";
import { hear, heard, useSound } from "./sound";
import { Story, useTale } from "./Story";
import { Sweep, type Trial } from "./Sweep";
import { BENCH } from "./trials";
import { useW } from "./words";
import { ASPECT, DAB, DIGITS, FOLLOW, HUD, num, SPEEDS, TOOLS, type Tool } from "./worlds";

interface Config {
  seed: number;
  params: Record<string, number>;
  scene?: unknown;
  brain?: BrainData;
  /** Name of the brain that plays (nothing is learned). */
  replay?: string;
}
/** The end of a curve, over its last four points: one lucky round is not a result. */
const tail = (v: number[] = []) => v.slice(-4).reduce((s, n) => s + n, 0) / Math.min(4, v.length);
const defaults = (w: WorldId) => Object.fromEntries(PARAMS[w].map((p) => [p.id, p.value]));
/** Speed at which learning from nothing is pleasant to watch. */
const LEARN = 20;
/** A record says something once the first lucky tries are over. */
const FROM = 20;
/** Settings that lay the place out again: what was drawn by hand goes. */
const LAYOUT = ["rocks", "crates", "posts"];
const FAMILY: readonly WorldId[] = ["marcheurs", "circuit", "football"];
const BRUSHES = [
  ["1", "lab.brush.wall"],
  ["0", "lab.brush.free"],
  ["2", "lab.brush.reward"],
  ["3", "lab.brush.trap"],
  ["start", "lab.brush.start"],
] as const;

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
  return <span className="num text-[13px] text-ivory-500 max-sm:hidden">{r > 0.05 ? t("lab.real", { n: num(r, r < 10 ? 1 : 0) }) : ""}</span>;
}

/** What just happened, written at the foot of the film. */
function Subtitle({ world, source }: { world: WorldId; source: WorkerSource | null }) {
  const tale = useTale();
  const h = useHud(source);
  const e = source?.diary.events.at(-1);
  const x = source?.diary.rows.at(-1)?.x ?? 0;
  const text = h && e && x - e.x < Math.max(6, x * 0.1) ? tale(world, e) : "";
  return <p className="voice pointer-events-none absolute inset-x-0 bottom-0 grid h-[11%] place-items-center bg-black px-6 text-center text-[clamp(.9rem,1.8vw,1.5rem)] text-ivory-100">{text}</p>;
}

/** What the hand holds: one button per tool, on as many lines as it takes. */
function Hand({ value, options, onChange }: { value: string; options: (readonly [string, string])[]; onChange: (v: string) => void }) {
  const t = useT();
  return (
    <div role="group" aria-label={t("lab.life.mode")} className="flex flex-wrap items-center gap-2">
      {options.map(([id, label]) => (
        <button key={id} className={value === id ? "pill-ivory" : "pill-line"} aria-pressed={value === id} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function World({ world }: { world: WorldId }) {
  const t = useT();
  const query = new URLSearchParams(useSearch());
  const name = t(`lab.w.${world}` as MessageKey);
  const compare = query.has("comparer");
  return (
    <>
      <header className="mb-6">
        <Link href={compare ? `/simulations/${world}` : "/simulations"} className="link inline-flex min-h-10 items-center gap-2 text-sm">
          <Icon name="back" className="size-4" />
          {compare ? name : t("lab.back")}
        </Link>
        <h1 className="display mt-2 text-[clamp(2.1rem,5vw,3.6rem)]">{compare ? t("lab.vs.title") : query.has("defi") ? t("lab.defi.title", { name }) : name}</h1>
        <p className="voice mt-3 max-w-[52ch] text-[clamp(1rem,1.4vw,1.15rem)] text-ivory-300">{t(compare ? "lab.vs.lead" : (`lab.lead.${world}` as MessageKey))}</p>
      </header>
      {compare ? <Compare world={world} first={query.get("comparer") || undefined} /> : <Stage world={world} name={name} wanted={query.get("cerveau")} daily={query.has("defi")} />}
    </>
  );
}

function Stage({ world, name, wanted, daily }: { world: WorldId; name: string; wanted: string | null; daily: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const [, go] = useLocation();
  const still = useStill();
  const [source, setSource] = useState<WorkerSource | null>(null);
  const sourceRef = useRef<WorkerSource | null>(null);
  sourceRef.current = source;
  const [config, setConfig] = useState<Config | null>(null);
  const [playing, setPlaying] = useState(!still);
  const [speed, setSpeed] = useState<number>(1);
  const [follow, setFollow] = useState(false);
  const [layer, setLayer] = useState("value");
  const [crash, setCrash] = useState("");
  const [drawing, setDrawing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [hand, setHand] = useState(world === "labyrinthe" ? "1" : "watch");
  const [species, setSpecies] = useState("quadrupede");
  const [full, setFull] = useState(false);
  /** The place was changed by hand since the start. */
  const [touched, setTouched] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const { w, any, lang } = useW();
  const [past, setPast] = useState<number | null>(null);
  const [direct, setDirect] = useState(false);
  const [cinema, setCinema] = useState(false);
  const [near, setNear] = useState(false);
  const [pip, setPip] = useState(false);
  const [sound, setSound] = useState(heard);
  const [camera, setCamera] = useState<(() => void) | null>(null);
  const [trial, setTrial] = useState<(Trial & { n: number }) | null>(null);
  const [before, setBefore] = useState<PastRun[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const handle = useRef<CanvasHandle | null>(null);
  const brains = useBrains();
  const records = useRecords();
  const daily$ = daily && records.data?.challenge.world === world ? records.data.challenge : null;
  // The day may turn during a challenge: it goes on with the one it started.
  const challenge = useRef(daily$);
  if (daily$ && !challenge.current) challenge.current = daily$;
  const defi = challenge.current;

  useEffect(() => {
    const s = new WorkerSource();
    s.onError = setCrash;
    setSource(s);
    return () => s.stop();
  }, []);

  useSound(source, sound && playing);
  // The camera of the film: a while from afar, a while close to somebody.
  useEffect(() => {
    if (!cinema || !FOLLOW.includes(world) || still) return setNear(false);
    const i = setInterval(() => setNear((n) => !n), 9000);
    return () => clearInterval(i);
  }, [cinema, world, still]);
  const film$ = async () => {
    if (cinema) return document.fullscreenElement ? document.exitFullscreen() : setCinema(false);
    setCinema(true);
    await stage.current?.requestFullscreen?.().catch(() => {});
  };
  const look = (x: number | null) => (setPast(x), source?.recall(x));

  /* ── What plays ── */
  const playing$ = useRef<{ config: Config | null; params: Record<string, number> }>({ config: null, params: {} });
  const begin = useCallback((c: Config, pace: number) => {
    // The run that ends is kept in hand, to be compared with the next one.
    const was = playing$.current;
    const s = was.config && !was.config.replay ? storyOf(sourceRef.current?.curves ?? { x: [], y: {} }, 300) : undefined;
    if (s && s.x.length > 3) setBefore((l) => [{ id: `run${Date.now()}`, name: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }), params: was.params, ...s }, ...l].slice(0, 4));
    setPast(null);
    setConfig(c);
    setTouched(false);
    setOutcome(null);
    setCrash("");
    setSpeed(pace);
  }, []);
  const show = useCallback(
    (b: BrainData, label: string) => begin({ seed: 1, params: { ...defaults(world), ...b.params }, brain: b, replay: label }, 1),
    [begin, world],
  );
  const watchChampion = useCallback(
    async (id: string = world) => {
      const b = id === world ? await champion(world) : await shippedBrain(id);
      if (world === "marcheurs") setSpecies(id === "bipede" ? "bipede" : "quadrupede");
      show(b, t("lab.shipped"));
    },
    [show, world, t],
  );
  const startChallenge = useCallback(
    (kind = "quadrupede", params: Record<string, number> = {}) => {
      const c = challenge.current;
      if (!c) return;
      const place = challengeSetup(world, c.seed);
      begin({ seed: c.seed, params: { ...defaults(world), ...params, ...place.params }, scene: world === "marcheurs" ? { ...(place.scene as object), body: BODIES[kind] } : place.scene }, LEARN);
    },
    [begin, world],
  );
  // Every world starts with something worth watching: the brain asked for, the challenge, else the champion.
  const wait = daily && records.isLoading;
  useEffect(() => {
    if (wait) return;
    let on = true;
    if (daily) {
      if (challenge.current) startChallenge();
      else go(`/simulations/${world}`, { replace: true });
    } else if (wanted)
      brainApi
        .get(wanted)
        .then((b) => {
          const data = b.world === world ? readBrain(b.data, world) : null;
          if (data && !works(data)) return on && (toast(t("lab.file.old"), { tone: "err" }), void watchChampion());
          if (on && data) show(data, b.name);
          else if (on) throw new Error();
        })
        .catch(() => on && (toast(t("common.error"), { tone: "err" }), void watchChampion()));
    else champion(world).then((b) => on && show(b, t("lab.shipped"))).catch((e: Error) => on && setCrash(e.message));
    return () => void (on = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, daily, wait, world]);

  useEffect(() => {
    if (!source || !config) return;
    const o: EngineOptions = { seed: config.seed, params: config.params, scene: config.scene, brain: config.brain, replay: !!config.replay };
    source.start(world, o, defi && !config.brain ? defi.generations : undefined);
    // Live settings travel by `set`: only a new `config` object restarts the world.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, config, world]);
  useEffect(() => source?.speed(playing && config ? speed : 0, direct), [source, playing, speed, config, direct]);
  useEffect(() => {
    const f = () => {
      const on = document.fullscreenElement === stage.current;
      setFull(on);
      if (!on) setCinema(false);
    };
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);

  /* ── Settings ── */
  const [shown, setShown] = useState<Record<string, number>>(() => defaults(world));
  const shownRef = useRef(shown);
  shownRef.current = shown;
  playing$.current = { config, params: shown };
  useEffect(() => void (config && setShown(config.params)), [config]);
  /** The place as it is now, with what was drawn in it. */
  const here = () => (touched ? source?.scene : config?.scene);
  const restart = (patch: Partial<Config> = {}, pace = speed) => {
    if (!config) return;
    begin({ seed: config.seed, params: { ...config.params, ...shown }, scene: here(), ...patch }, pace);
    setPlaying(true);
  };
  const change = (id: string, v: number, reset?: boolean) => {
    setShown((p) => ({ ...p, [id]: v }));
    if (!reset) return source?.set(id, v);
    restart({ params: { ...config?.params, ...shown, [id]: v }, ...(LAYOUT.includes(id) ? { scene: undefined } : {}) }, config?.replay ? LEARN : speed);
  };
  /** Nothing in the head: the place stays if it was drawn by hand, else it is the usual one. */
  const fromZero = () => {
    if (defi) return startChallenge(species, shown);
    if (!config?.replay) return restart({ brain: undefined });
    const body = world === "marcheurs" ? { body: BODIES[species] ?? (source?.scene as { body?: Body } | null)?.body } : undefined;
    restart({ seed: 1, params: { ...defaults(world), ...(shown.poles ? { poles: shown.poles } : {}) }, brain: undefined, replay: undefined, scene: touched ? source?.scene : species === "quadrupede" ? undefined : body }, LEARN);
  };

  /* ── Records: only what was learned here from nothing, on the usual place ── */
  const best = records.data?.best.find((b) => b.world === world)?.score;
  const usual = !!config && !daily && !touched && config.seed === 1 && !config.brain && !config.scene && world !== "ecosysteme" && PARAMS[world].every((p) => !p.rule || (shown[p.id] ?? p.value) === p.value);
  useEffect(() => {
    if (!source || !usual || !playing || !records.data) return;
    let top = best ?? 0;
    const i = setInterval(async () => {
      if ((source.cur?.hud.generation ?? 0) < FROM) return;
      const b = await source.save();
      if (b.score <= top || b.generation < FROM) return;
      top = b.score;
      const r = await sendRecord({ world, score: b.score, generation: b.generation, seed: 1 }).catch(() => null);
      if (!r) return;
      if (r.xp) toast(t("lab.record.xp", { s: scoreText(world, b.score), n: r.xp }));
      void qc.invalidateQueries({ queryKey: ["lab", "records"] });
    }, 8000);
    return () => clearInterval(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, usual, playing, !records.data, config, world]);
  useEffect(() => {
    if (!source) return;
    source.onEnd = (b) => {
      const c = challenge.current;
      if (!c) return;
      sendRecord({ world, score: b.score, generation: b.generation, seed: c.seed, challenge: true })
        .then((r) => {
          setOutcome({ score: b.score, ...r });
          void qc.invalidateQueries({ queryKey: ["lab", "records"] });
        })
        .catch(() => setOutcome({ score: b.score, best: false, previous: null, xp: 0, lost: true }));
    };
  }, [source, world, qc]);

  /* ── Brains: keep, send, bring ── */
  /** The brain as it is now, with the story of how it learned. */
  const take = async (): Promise<BrainData> => {
    const b = await source!.save();
    const story = config?.replay ? config.brain?.story : storyOf(source!.curves);
    return story ? { ...b, story } : b;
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
    const data = await take();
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
  const bring = async () => {
    const f = await pickFile();
    if (!f) return;
    const r = await readFile(f, world);
    if ("problem" in r) return toast(t(`lab.file.${r.problem}`), { tone: "err" });
    if (world === "marcheurs") setSpecies("own");
    show(r.brain, f.name.replace(/\.json$/i, ""));
    setPlaying(true);
  };

  /* ── The hand: what a finger or the mouse does in the picture ── */
  const last = useRef<[number, number] | null>(null);
  const tool: Tool | undefined = defi ? undefined : TOOLS[world]?.find((x) => x.id === hand);
  const onPointer = useCallback(
    (kind: "down" | "move" | "up", x: number, y: number, e: ReactPointerEvent) => {
      if (!source) return;
      const held = kind === "down" || (kind === "move" && e.buttons > 0);
      const paint = (step: number, send: (x: number, y: number) => void) => {
        if (!held) return void (last.current = null);
        // What is crossed between two moves is painted too.
        const [px, py] = kind === "down" || !last.current ? [x, y] : last.current;
        const d = Math.hypot(x - px, y - py);
        if (kind === "move" && d < step) return;
        const n = Math.max(1, Math.ceil(d / step));
        for (let i = 1; i <= n; i++) send(px + ((x - px) * i) / n, py + ((y - py) * i) / n);
        last.current = [x, y];
        setTouched(true);
      };
      if (world === "labyrinthe" && !defi) paint(0.5, (px, py) => source.input({ type: "paint", x: px, y: py, value: hand === "start" ? "start" : Number(hand) }));
      else if (world === "equilibre") {
        const s = source.cur as unknown as { s: Float32Array } | null;
        if (s && !defi) source.input({ type: "hold", value: held ? (x - s.s[0]!) * 5 : 0 });
      } else if (tool?.drag) paint(DAB[world] ?? 20, (px, py) => source.input({ type: tool.type, x: px, y: py, value: tool.value }));
      else if (tool && kind === "down") (source.input({ type: tool.type, x, y, value: tool.value }), setTouched(true));
      else if (kind === "down") source.input({ type: "pick", x, y });
    },
    [source, world, hand, tool, defi],
  );

  const row = "flex flex-wrap items-center gap-x-3 gap-y-3";
  const small = "pill-line";
  const watch = ["watch", t("lab.life.watch")] as const;
  const hands = TOOLS[world] && <Hand value={hand} options={[watch, ...TOOLS[world].map((x) => [x.id, t(x.label)] as const)]} onChange={setHand} />;
  const pick = (k: string) => {
    if (k === "own") return;
    setSpecies(k);
    if (defi) startChallenge(k, shown);
    else if (config?.replay && (k === "quadrupede" || k === "bipede")) void watchChampion(k === "bipede" ? "bipede" : world);
    else restart({ scene: { ...(touched ? (source?.scene as object) : {}), body: BODIES[k] }, brain: undefined, replay: undefined }, config?.replay ? LEARN : speed);
  };
  const creatures = <Hand value={species} options={[...Object.keys(BODIES), ...(species === "own" ? ["own"] : [])].map((k) => [k, t(`lab.body.${k}` as MessageKey)] as const)} onChange={pick} />;
  const tools: Partial<Record<WorldId, ReactNode>> = {
    circuit: (
      <>
        {hands}
        <button className={small} onClick={() => (setDrawing(true), setFollow(false))}>
          <LabIcon name="pen" className="size-4" />
          {t("lab.track.draw")}
        </button>
        <button className={small} onClick={() => (source?.input({ type: "track", value: { seed: Math.floor(Math.random() * 1e6) } }), setTouched(true))}>
          <LabIcon name="dice" className="size-4" />
          {t("lab.track.random")}
        </button>
      </>
    ),
    marcheurs: (
      <>
        {creatures}
        <button className={small} onClick={() => (setPlaying(false), setEditing(true))}>
          <LabIcon name="pen" className="size-4" />
          {t("lab.body.make")}
        </button>
        <span className="basis-full max-sm:hidden" />
        {hands}
      </>
    ),
    labyrinthe: (
      <>
        <Hand value={hand} options={BRUSHES.map(([id, k]) => [id, t(k)] as const)} onChange={setHand} />
        <button className={small} onClick={() => restart({ seed: 2 + Math.floor(Math.random() * 1e6), scene: undefined, brain: undefined, replay: undefined }, LEARN)}>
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
        {hands}
        <button className={small} onClick={() => source?.input({ type: "add", value: "grazers" })}>
          {t("lab.life.addGrazers")}
        </button>
        <button className={small} onClick={() => source?.input({ type: "add", value: "hunters" })}>
          {t("lab.life.addHunters")}
        </button>
      </>
    ),
    chasse: hands,
    football: hands,
    cachecache: (
      <>
        {hands}
        <button className={small} onClick={() => restart({ seed: 2 + Math.floor(Math.random() * 1e6), scene: { new: true } })}>
          <LabIcon name="dice" className="size-4" />
          {t("lab.hide.new")}
        </button>
      </>
    ),
    village: (
      <>
        {hands}
        <button className={small} onClick={() => (source?.input({ type: "forget" }), setTouched(true))}>
          {t("lab.maze.forget")}
        </button>
      </>
    ),
  };
  const help: MessageKey | null = world === "equilibre" ? "lab.pole.help" : world === "labyrinthe" ? "lab.maze.help" : tool ? (`lab.hand.${world}` as MessageKey) : null;
  const touchable = !defi && (world === "labyrinthe" || world === "equilibre" || !!tool);
  const mine = useMemo(() => (brains.data as LabBrain[] | undefined)?.filter((b) => b.world === (world as LabWorld)), [brains.data, world]);
  const learning = !!config && !config.replay;
  const bench = BENCH[world];
  const paramName = (id: string) => t(`lab.p.${id}` as MessageKey);
  const lineName = (id: string) => t(`lab.l.${id}` as MessageKey);

  return (
    <>
      <div ref={stage} className={cinema ? "relative flex h-full flex-col justify-center bg-black" : full ? "flex h-full flex-col bg-ink-950 p-5" : ""}>
        <div className={`relative overflow-hidden bg-ink-950 shadow-[inset_0_0_0_1px_rgb(242_237_227/.09)] max-md:-mx-4 md:rounded-lg ${full ? "min-h-0 flex-1" : `${ASPECT[world]} max-h-[70vh] md:w-full`}`}>
          <SimCanvas
            world={world}
            source={source}
            still={still}
            follow={follow || near}
            layer={layer}
            handle={handle}
            label={t("lab.canvas", { name })}
            onPointer={onPointer}
            className={touchable ? "touch-none cursor-crosshair" : "cursor-pointer"}
          />
          {pip && !follow && !cinema && (
            <div className="pointer-events-none absolute bottom-3 right-3 aspect-[8/5] w-[clamp(8rem,24%,17rem)] overflow-hidden rounded-[4px] shadow-[0_0_0_2px_#0E0E10,0_0_0_3px_#B5B0A8]">
              <SimCanvas world={world} source={source} still={still} follow label={w("tool.pip")} />
            </div>
          )}
          {cinema && (
            <>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-[11%] bg-black" aria-hidden="true" />
              <Subtitle world={world} source={source} />
              <button className="pill-line absolute right-4 top-3 bg-ink-950 opacity-40 focus-visible:opacity-100 hover:opacity-100" onClick={() => void film$()}>
                {w("tool.cinemaEnd")}
              </button>
            </>
          )}
          {drawing && (
            <TrackPen
              handle={handle}
              onCancel={() => setDrawing(false)}
              onDone={(stroke) => {
                setDrawing(false);
                source?.input({ type: "track", value: { stroke } });
                setTouched(true);
                setPlaying(true);
              }}
            />
          )}
        </div>

        {camera && (
          <p className="mt-3 flex flex-wrap items-center gap-x-4 text-[13.5px] text-ivory-200" role="status">
            {w("tool.filming")}
            <button className="link inline-flex min-h-10 items-center text-sm" onClick={camera}>
              {w("tool.filmEnd")}
            </button>
          </p>
        )}
        {!cinema && learning && past === null && (speed >= 20 || speed === -1) && (
          <p className="mt-3 flex flex-wrap items-center gap-x-4 text-[13px] text-ivory-400">
            {!direct && w("tool.slow")}
            <button className="link inline-flex min-h-10 items-center text-[13px]" onClick={() => setDirect(!direct)}>
              {w(direct ? "tool.calm" : "tool.direct")}
            </button>
          </p>
        )}
        {config?.replay && !cinema && (
          <div className="panel-quiet mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-lg px-4 py-3.5" role="status">
            <span className="voice min-w-0 text-[17px] text-ivory-100">{t(world === "ecosysteme" ? "lab.replayLife" : "lab.replaying", { name: config.replay, n: config.brain?.generation ?? 0, g: t(lapse(world), { n: config.brain?.generation ?? 0 }) })}</span>
            <span className="flex flex-wrap gap-2">
              <button className="pill-red" onClick={fromZero}>
                {t(world === "ecosysteme" ? "lab.lifeZero" : "lab.fromZero")}
              </button>
              {world !== "ecosysteme" && (
                <button className="pill-line" onClick={() => begin({ ...config, scene: here(), replay: undefined }, LEARN)}>
                  {t("lab.trainFrom")}
                </button>
              )}
            </span>
          </div>
        )}
        {defi && <ChallengeBar c={defi} source={source} outcome={outcome} onAgain={() => (startChallenge(species, shown), setPlaying(true))} />}
        <div className={`${row} mt-4 justify-between ${cinema ? "hidden" : ""}`}>
          <div className={row}>
            <button className="pill-ivory size-11 px-0" onClick={() => setPlaying(!playing)} aria-label={t(playing ? "lab.pause" : "lab.play")} title={t(playing ? "lab.pause" : "lab.play")}>
              <LabIcon name={playing ? "pause" : "play"} />
            </button>
            <button className="pill-line size-10 px-0 max-sm:hidden" onClick={() => (setPlaying(false), source?.step(1))} aria-label={t("lab.step")} title={t("lab.step")}>
              <LabIcon name="step" />
            </button>
            {learning && !defi && (
              <button className="pill-line size-10 px-0" onClick={fromZero} aria-label={t("lab.reset")} title={t("lab.reset")}>
                <LabIcon name="zero" />
              </button>
            )}
            <Segmented className="max-sm:[&_button]:px-2.5" label={t("lab.speed")} value={speed} options={SPEEDS.map((s) => [s, s === -1 ? <span title={t("lab.maxHint")}>{t("lab.max")}</span> : `×${s}`] as const)} onChange={(s) => (setSpeed(s), setPlaying(true))} />
            <Rate source={source} playing={playing} />
          </div>
          <div className={row}>
            {FOLLOW.includes(world) && (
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
            {learning && !defi && (
              <button className="pill-line" onClick={() => void watchChampion(world === "equilibre" && shown.poles === 2 ? "double" : world === "marcheurs" && species === "bipede" ? "bipede" : world)}>
                <LabIcon name="crown" className="size-4" />
                {t("lab.champion")}
              </button>
            )}
            {!defi && world !== "ecosysteme" && (
              <Link href={`/simulations/${world}?comparer=${wanted ?? ""}`} className="pill-line">
                {t("lab.vs.open")}
              </Link>
            )}
            <button className="pill-line" onClick={() => void save()}>
              <LabIcon name="save" className="size-4" />
              {t(world === "ecosysteme" ? "lab.saveLife" : "lab.save")}
            </button>
            <MenuButton
              label={t("lab.file.menu")}
              build={() => [
                { label: w("tool.cinema"), run: () => void film$() },
                FOLLOW.includes(world) && { label: w("tool.pip"), checked: pip, run: () => setPip(!pip) },
                { label: w(sound ? "tool.soundOff" : "tool.sound"), run: () => (hear(!sound), setSound(!sound)) },
                "sep" as const,
                { label: w("tool.csv"), run: () => source && saveCsv(world, source.curves, source.diary, lang === "fr") },
                { label: w("tool.png"), run: () => handle.current?.canvas && savePicture(world, handle.current.canvas) },
                canFilm() && !camera && { label: w("tool.film"), run: () => handle.current?.canvas && setCamera(() => film(world, handle.current!.canvas!, () => setCamera(null))) },
                "sep" as const,
                { label: t("lab.file.out"), run: () => void take().then(saveFile) },
                !defi && { label: t("lab.file.in"), run: () => void bring() },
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
        {!cinema && (defi ? world === "marcheurs" : tools[world]) && (
          <div className={`${row} mt-4`}>
            {defi ? creatures : tools[world]}
            {help && !defi && <p className="text-[13px] text-ivory-400">{t(help)}</p>}
          </div>
        )}
        <div className={`mt-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-4 ${cinema ? "hidden" : ""}`}>
          <Hud world={world} source={source} />
          {best !== undefined && !defi && <p className="text-[13px] text-ivory-400">{t("lab.record.yours", { s: scoreText(world, best) })}</p>}
        </div>
      </div>

      <div className="mt-12 grid gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <Seen className="min-w-0">
          <Learning world={world} source={source} story={config?.replay ? (config.brain?.story ?? null) : undefined} />
        </Seen>
        <Seen className="min-w-0">
          {world === "labyrinthe" ? (
            <Compass source={source} />
          ) : world === "ecosysteme" ? (
            <WhoIsIt source={source} />
          ) : world === "village" ? (
            <Mind source={source} />
          ) : (
            <section>
              <SectionTitle>{t("lab.brain")}</SectionTitle>
              <p className="-mt-2 mb-3 text-[13.5px] leading-relaxed text-ivory-400">
                {t("lab.brainLead")} {world !== "equilibre" && t("lab.pick")}
              </p>
              <NetView source={source} label={t("lab.brainLead")} />
              <Why source={source} />
            </section>
          )}
        </Seen>
        {(learning || world === "ecosysteme") && (
          <>
            <Seen className="min-w-0 lg:col-span-2">
              <Story world={world} source={source} past={past} onPast={look} />
            </Seen>
            <Seen className="min-w-0 lg:col-span-2">
              <Analysis world={world} source={source} handle={handle} />
            </Seen>
          </>
        )}
        {world === "ecosysteme" && (
          <Seen className="min-w-0 lg:col-span-2">
            <Genes source={source} />
          </Seen>
        )}
        {FAMILY.includes(world) && learning && (
          <Seen className="min-w-0 lg:col-span-2">
            <Tree world={world} source={source} />
          </Seen>
        )}
        <div className="min-w-0 lg:col-span-2">
          <Purpose place={world} trials={defi ? [] : bench.trials} onTry={(x) => setTrial({ ...x, n: Date.now() })} />
        </div>
        {!defi && (
          <>
            <div className="min-w-0 lg:col-span-2">
              <Sweep
                place={world}
                options={() => ({ seed: 1, params: shown, scene: touched ? source?.scene : undefined })}
                params={PARAMS[world].filter((p) => p.id !== "ghosts")}
                names={paramName}
                choices={(id, v) => (PARAMS[world].find((p) => p.id === id)?.choice && any(`o.${id}${v}`)) || ""}
                measures={bench.lines.map((id) => ({ id, label: lineName(id), digits: DIGITS[world] || 1, read: (r) => tail(r.y[id]) }))}
                until={bench.until}
                seconds={bench.seconds}
                trial={trial}
              />
            </div>
            <Seen className="min-w-0 lg:col-span-2">
              <Runs place={world} source={learning || world === "ecosysteme" ? source : null} params={shown} names={paramName} measures={bench.lines.map((id) => ({ id, label: lineName(id), digits: DIGITS[world] || 1 }))} before={before} />
            </Seen>
          </>
        )}
        <Settings
          world={world}
          shown={shown}
          seed={config?.seed ?? 1}
          fixed={!!defi}
          onSlide={(id, v) => setShown((s) => ({ ...s, [id]: v }))}
          onChange={change}
          onSeed={(n) => restart({ seed: n, brain: undefined, replay: undefined, scene: world === "marcheurs" ? config?.scene : undefined })}
        />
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
            restart({ scene: { body }, brain: undefined, replay: undefined }, LEARN);
          }}
        />
      )}
    </>
  );
}
