import type { LabHostState, LabRun } from "@nocturne/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT, type MessageKey } from "../../../../i18n";
import { bytes } from "../../../server/admin";
import { calm, useStill } from "../../api";
import { useNear } from "../../near";
import { useQueue, useSmalls } from "../api";
import { PARTY, Workshop, type Mood, type Spot, type WorkshopInput } from "./workshop";

const HOT = 84; // the same as in lab/finetune.py
const SPOTS: Spot[] = ["library", "carriers", "model", "teacher", "board", "moon", "test", "heat", "furnace", "queue", "apprentices"];

export function moodOf(run: LabRun | undefined, host: LabHostState | undefined): Mood {
  if (host?.env.installing) return "setup";
  if (!run) return "asleep";
  if (run.installing) return "installing";
  if (run.status === "failed" || run.status === "stopped") return run.status;
  if (run.status === "done") return run.installed ? "installed" : "done";
  return (["downloading", "loading", "before", "training", "after", "saving"] as Mood[]).find((m) => m === run.phase) ?? "loading";
}
/** Steps per second, from what the training itself says is left. */
const pace = (r: LabRun) => (r.status === "running" && r.eta && r.step > 1 ? (r.steps - r.step) / r.eta : 0.4);

/** The live scene of a training, and what each of its parts means under the finger or the pointer. */
export function WorkshopView({ run, host, rows, title, party, onPartyEnd }: { run?: LabRun; host?: LabHostState; rows?: { train: number; test: number }; title: string; party?: { line: string } | null; onPartyEnd?: () => void }) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useMemo(() => new Workshop(), []);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [held, setHeld] = useState<Spot | null>(null);
  const redraw = useRef(() => {});
  const mood = moodOf(run, host);
  const queue = useQueue().data?.waiting.length ?? 0;
  const smalls = useSmalls().data ?? [];
  const small = { n: smalls.length, working: smalls.filter((s) => s.watch || s.job).length };
  const gpu = host?.gpu;
  const input: WorkshopInput = {
    mood,
    name: run?.name ?? "",
    train: run?.rows.train ?? rows?.train ?? 0,
    test: run?.rows.test ?? rows?.test ?? 0,
    step: run?.step ?? 0,
    steps: run?.steps ?? 0,
    seen: run?.seen ?? 0,
    pace: run ? pace(run) : 0,
    loss: run?.loss ?? [],
    evalLoss: run?.evalLoss ?? [],
    change: run?.change ?? null,
    arch: run?.arch ?? null,
    temp: host?.gpu?.temp ?? null,
    paused: run?.paused ?? null,
    exam: run?.exam ?? false,
    examDone: run?.examDone ?? 0,
    examTotal: run?.examTotal ?? 0,
    kept: run?.kept ?? null,
    progress: host?.job && host.job.id === run?.id ? host.job.progress : (host?.env.progress ?? 0),
    words: { error: t("lab.w.error"), test: t("lab.w.testError"), step: t("lab.m.step") },
    hot: HOT,
    watts: gpu?.watts ?? null,
    memory: gpu ? { used: gpu.used, total: gpu.total } : null,
    speed: run?.speed ?? null,
    queue,
    small,
  };
  scene.set(input);
  const lit = held ?? spot;
  scene.lit = lit;
  useEffect(() => redraw.current());
  const quiet = useStill();
  const near = useNear(canvas);
  const live = useRef(false);
  live.current = near || !!party;

  useEffect(() => {
    const c = canvas.current!;
    const g = c.getContext("2d", { alpha: false })!;
    let raf = 0;
    let seen = false;
    let dpr = 1;
    const size = () => {
      const r = c.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const [w, h] = [Math.max(1, Math.round(r.width * dpr)), Math.max(1, Math.round(r.height * dpr))];
      if (c.width !== w || c.height !== h) ((c.width = w), (c.height = h));
    };
    const paint = (now: number) => {
      raf = 0;
      scene.draw(g, c.width / dpr, c.height / dpr, now, dpr, quiet);
      if (!quiet && live.current && seen && !document.hidden) raf = requestAnimationFrame(paint);
    };
    const wake = () => {
      if (!raf && seen && !document.hidden) raf = requestAnimationFrame(paint);
    };
    size();
    // Awake it draws by itself; at rest, once for each thing that changes.
    redraw.current = wake;
    const io = new IntersectionObserver(([e]) => ((seen = !!e?.isIntersecting), wake()), { rootMargin: "240px" });
    io.observe(c);
    const ro = new ResizeObserver(() => (size(), wake()));
    ro.observe(c);
    document.addEventListener("visibilitychange", wake);
    // The letters are drawn once the font is there.
    void document.fonts?.ready.then(wake);
    return () => (cancelAnimationFrame(raf), io.disconnect(), ro.disconnect(), document.removeEventListener("visibilitychange", wake));
  }, [scene, quiet]);

  useEffect(() => {
    if (!party) return;
    if (calm()) return onPartyEnd?.();
    canvas.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    scene.celebrate(party.line);
    const end = setTimeout(() => onPartyEnd?.(), PARTY * 1000);
    return () => clearTimeout(end);
    // `party` is a new object for each moment.
  }, [party, scene]);

  const find = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    return scene.hit(e.clientX - r.left, e.clientY - r.top);
  };
  const say = (s: Spot) =>
    t(`lab.w.${s}.what` as MessageKey, {
      n: s === "queue" ? queue : s === "apprentices" ? small.n : input.train.toLocaleString("fr-FR"),
      a: small.working,
      t: s === "furnace" ? bytes(gpu?.total ?? 0) : input.test.toLocaleString("fr-FR"),
      l: input.arch?.layers ?? 24,
      hot: HOT,
      w: Math.round(gpu?.watts ?? 0),
      m: bytes(gpu?.used ?? 0),
      pass: input.train ? Math.floor(input.seen / input.train) + 1 : 1,
    });
  return (
    <div>
      <canvas
        ref={canvas}
        role="img"
        aria-label={`${title}. ${t(`lab.w.mood.${mood}` as MessageKey)}`}
        className="mdl-scene block h-[470px] w-full touch-pan-y sm:h-[clamp(340px,40vw,460px)]"
        style={{ cursor: spot ? "help" : undefined }}
        onPointerMove={(e) => e.pointerType === "mouse" && setSpot(find(e))}
        onPointerLeave={() => setSpot(null)}
        onClick={(e) => {
          const s = find(e);
          setHeld((h) => (s === h ? null : s));
        }}
      />
      <div className="mt-3 flex flex-wrap gap-x-1 gap-y-0" role="group" aria-label={t("lab.w.what")}>
        {SPOTS.filter((s) => (s === "queue" ? queue : s === "apprentices" ? small.n : s === "furnace" ? gpu : true)).map((s) => (
          <button key={s} type="button" aria-pressed={held === s} onClick={() => setHeld((h) => (h === s ? null : s))} onPointerEnter={(e) => e.pointerType === "mouse" && setSpot(s)} onPointerLeave={() => setSpot(null)} className={`min-h-10 rounded-key px-3 text-[13.5px] transition-colors ${lit === s ? "bg-ivory-100/[.09] text-ivory-50" : "text-ivory-400 hover:text-ivory-100"}`}>
            {t(`lab.w.${s}` as MessageKey)}
          </button>
        ))}
      </div>
      <p className="mt-1 min-h-[3.2em] max-w-[78ch] px-3 text-[14.5px] leading-relaxed text-ivory-200" aria-live="polite">
        {lit ? say(lit) : t("lab.w.hint")}
      </p>
    </div>
  );
}
