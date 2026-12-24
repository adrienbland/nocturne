import type { LabBrain } from "@nocturne/shared";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useT } from "../../i18n";
import { toast } from "../../lib/menu";
import { brainApi, useBrains, useStill } from "./api";
import { scoreText } from "./Brains";
import { shippedBrain } from "./brains";
import { pickFile, readFile } from "./files";
import { BrassKey, Lever } from "./Desk";
import { LabIcon } from "./LabIcon";
import { useHud } from "./Panels";
import { createEngine, readBrain } from "./sim";
import type { BrainData, EngineOptions, WorldId } from "./sim/core";
import { generateTrack } from "./sim/track";
import { SimCanvas } from "./SimCanvas";
import { WorkerSource } from "./source";
import { ASPECT, DIGITS, DUEL, num } from "./worlds";

const SPEEDS = [1, 4, 20, 100] as const;
interface Entry {
  id: string;
  name: string;
  load: () => Promise<BrainData | null>;
}

/** One picture that plays, and gives its source so that its results can be read. */
function useArena(world: WorldId, o: EngineOptions | null, speed: number) {
  const [source, setSource] = useState<WorkerSource | null>(null);
  useEffect(() => {
    const s = new WorkerSource();
    setSource(s);
    return () => s.stop();
  }, []);
  useEffect(() => {
    if (source && o) source.start(world, o);
  }, [source, o, world]);
  useEffect(() => source?.speed(o ? speed : 0), [source, o, speed]);
  return source;
}

function Choice({ label, value, list, onChange, onFile }: { label: string; value: string; list: Entry[]; onChange: (id: string) => void; onFile: () => void }) {
  const t = useT();
  return (
    <div className="min-w-0 flex-1 basis-60">
      <label className="block text-[13px] text-ivory-400">
        {label}
        <select className="field mt-1.5 block h-11 w-full text-[15px]" value={value} onChange={(e) => onChange(e.target.value)}>
          {list.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name[0]?.toUpperCase() + e.name.slice(1)}
            </option>
          ))}
        </select>
      </label>
      <button className="link mt-1 inline-flex min-h-10 items-center text-sm" onClick={onFile}>
        {t("lab.vs.file")}
      </button>
    </div>
  );
}

/** Two brains, the same place, the same chance: which one does better, and how it shows. */
export function Compare({ world, first }: { world: WorldId; first?: string }) {
  const t = useT();
  const still = useStill();
  const brains = useBrains();
  const duel = DUEL.includes(world);
  const [files, setFiles] = useState<Entry[]>([]);
  const list = useMemo<Entry[]>(() => {
    const shipped = (id: string, name: string): Entry => ({ id, name, load: () => shippedBrain(id) });
    return [
      shipped(world, t("lab.shipped")),
      ...(world === "marcheurs" ? [shipped("bipede", t("lab.vs.biped"))] : []),
      { id: "zero", name: t("lab.vs.zero"), load: async () => createEngine(world, { seed: 99, scene: (await shippedBrain(world)).scene }).save() },
      ...((brains.data as LabBrain[] | undefined) ?? []).filter((b) => b.world === world).map((b) => ({ id: b.id, name: b.name, load: () => brainApi.get(b.id).then((f) => readBrain(f.data, world)) })),
      ...files,
    ];
  }, [world, brains.data, files, t]);
  const [ids, setIds] = useState<[string, string]>([first ?? world, first ? world : "zero"]);
  const [pair, setPair] = useState<[BrainData, BrainData] | null>(null);
  const [road, setRoad] = useState<unknown>(undefined);
  const [playing, setPlaying] = useState(!still);
  const [speed, setSpeed] = useState<number>(1);
  const name = (k: 0 | 1) => list.find((e) => e.id === ids[k])?.name ?? "";
  const known = ids.every((id) => list.some((e) => e.id === id));
  useEffect(() => {
    if (!known) return;
    let on = true;
    void Promise.all(ids.map((id) => list.find((e) => e.id === id)!.load()))
      .then(([a, b]) => {
        if (!on) return;
        if (a && b) setPair([a, b]);
        else toast(t("lab.file.shape"), { tone: "err" });
      })
      .catch(() => on && toast(t("common.error"), { tone: "err" }));
    return () => void (on = false);
    // The list is rebuilt when a brain is saved elsewhere: only the two names matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, known]);

  // Where two sides meet, each brain plays both sides in turn; elsewhere both get the same place.
  const [left, right] = useMemo<[EngineOptions | null, EngineOptions | null]>(() => {
    if (!pair) return [null, null];
    const [a, b] = pair;
    const base = { seed: 11, replay: true, params: a.params };
    if (world === "football") return [{ ...base, brain: a, rival: b, scene: a.scene }, null];
    if (duel) return [{ ...base, brain: a, rival: b, scene: a.scene }, { ...base, brain: b, rival: a, scene: a.scene }];
    const ground = (x: BrainData) => (world === "marcheurs" ? { ...(x.scene as object), bumps: (a.scene as { bumps?: unknown }).bumps } : (road ?? a.scene));
    return [
      { ...base, brain: a, scene: ground(a) },
      { ...base, brain: b, scene: ground(b) },
    ];
  }, [pair, world, duel, road]);
  const pace = playing ? speed : 0;
  const L = useArena(world, left, pace);
  const R = useArena(world, right, pace);
  const hl = useHud(L);
  const hr = useHud(R);
  const one = world === "football";
  const mean = (h: Record<string, number> | null, k: "sum" | "against") => (h?.rounds ? h[k]! / h.rounds : null);
  const a = mean(hl, "sum");
  const b = one ? mean(hl, "against") : mean(hr, "sum");
  const rounds = one ? (hl?.rounds ?? 0) : Math.min(hl?.rounds ?? 0, hr?.rounds ?? 0);
  const d = DIGITS[world];
  const far = a !== null && b !== null && Math.abs(a - b) > Math.max(0.02, Math.abs(a + b) * 0.03);
  const verdict = rounds < 3 || a === null || b === null ? t("lab.vs.wait") : !far ? t("lab.vs.even", { n: rounds }) : t("lab.vs.better", { name: a > b ? name(0) : name(1), n: rounds });

  const importFile = (k: 0 | 1) => async () => {
    const f = await pickFile();
    if (!f) return;
    const r = await readFile(f, world);
    if ("problem" in r) return toast(t(`lab.file.${r.problem}`), { tone: "err" });
    const e: Entry = { id: `file:${Date.now()}`, name: f.name.replace(/\.json$/i, ""), load: async () => r.brain };
    setFiles((l) => [...l, e]);
    setIds((v) => (k ? [v[0], e.id] : [e.id, v[1]]));
  };
  const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const score = (v: number | null, best: boolean) => (
    <span className={`figure text-[2.6rem] leading-none ${best ? "text-ivory-50" : "etched py-[.06em] text-ivory-300"}`}>{v === null ? "–" : num(v, d)}</span>
  );
  const caption = (k: 0 | 1) => upper(duel && !one ? t(`lab.vs.${world as "chasse" | "cachecache"}`, { a: name(k), b: name(k ? 0 : 1) }) : name(k));
  const box = `sim-view night ${ASPECT[world]}`;
  const lean = a === null || b === null || !(Math.abs(a) + Math.abs(b)) ? 0 : Math.max(-1, Math.min(1, ((b - a) / (Math.abs(a) + Math.abs(b))) * 1.6));

  return (
    <section>
      <div className="mb-5 flex flex-wrap gap-x-8 gap-y-4">
        <Choice label={t("lab.vs.first")} value={ids[0]} list={list} onChange={(id) => setIds([id, ids[1]])} onFile={() => void importFile(0)()} />
        <Choice label={t("lab.vs.second")} value={ids[1]} list={list} onChange={(id) => setIds([ids[0], id])} onFile={() => void importFile(1)()} />
      </div>
      <div className={one ? "" : "grid gap-3 lg:grid-cols-2"}>
        <div className={box}>
          <SimCanvas world={world} source={L} still={still} idle={!playing} label={caption(0)} />
        </div>
        {!one && (
          <div className={box}>
            <SimCanvas world={world} source={R} still={still} idle={!playing} label={caption(1)} />
          </div>
        )}
      </div>
      <div className="sim-desk night">
        <div className="versus">
          <div className="min-w-0 text-right">
            {score(a, !far || (a ?? 0) >= (b ?? 0))}
            <p className="mt-2 text-[15px] leading-snug text-ivory-200">{caption(0)}</p>
          </div>
          <Balance lean={lean} />
          <div className="min-w-0">
            {score(b, !far || (b ?? 0) >= (a ?? 0))}
            <p className="mt-2 text-[15px] leading-snug text-ivory-200">{caption(1)}</p>
          </div>
        </div>
        <p className="voice mx-auto mt-4 max-w-[52ch] text-center text-[clamp(1.1rem,1.7vw,1.35rem)] text-ivory-50" role="status">
          {verdict}
        </p>
        <p className="mx-auto mt-2 max-w-[64ch] text-center text-[13.5px] leading-relaxed text-ivory-400">
          {t(`lab.vs.unit.${world as "circuit"}`)} {pair && t("lab.vs.known", { a: scoreText(world, pair[0].score), b: scoreText(world, pair[1].score) })}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-4 border-t border-[rgb(165_138_92/.32)] pt-4">
          <BrassKey big icon={playing ? "pause" : "play"} label={t(playing ? "lab.pause" : "lab.play")} onClick={() => setPlaying(!playing)} />
          <Lever value={speed} options={SPEEDS} onChange={(s) => (setSpeed(s), setPlaying(true))} />
          {world === "circuit" && (
            <button className="pill-line" onClick={() => setRoad({ points: generateTrack(Math.floor(Math.random() * 1e6)).points })}>
              <LabIcon name="dice" className="size-4" />
              {t("lab.vs.road")}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

/** The scales between the two: they lean to the better one, by as much as it is better. */
function Balance({ lean }: { lean: number }) {
  return (
    <svg viewBox="0 0 220 130" className="balance" aria-hidden="true" style={{ "--lean": `${lean * 15}deg` } as CSSProperties}>
      <path d="M96 122h28M110 122V30" stroke="#a58a5c" strokeWidth="6" strokeLinecap="round" />
      <g className="balance-beam">
        <path d="M24 34 110 28l86 6" stroke="#e2cd9f" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        {[24, 196].map((x, i) => (
          <g key={x} className="balance-pan" style={{ transformOrigin: `${x}px 34px` }}>
            <path d={`M${x} 34 ${x - 18} 78M${x} 34 ${x + 18} 78`} stroke="#a58a5c" strokeWidth="1.500" />
            <path d={`M${x - 23} 78h46c-3 11-12 16-23 16s-20-5-23-16Z`} fill={i ? "#CFC9BE" : "#D7263D"} stroke="#0a0e17" strokeWidth="1.500" />
          </g>
        ))}
      </g>
      <circle cx="110" cy="29" r="7" fill="#e2cd9f" stroke="#5d4824" strokeWidth="2" />
    </svg>
  );
}
