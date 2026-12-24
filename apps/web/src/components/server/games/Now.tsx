import type { GameServer } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../../i18n";
import { Segmented } from "../../ui";
import { bytes } from "../admin";
import { useAgo } from "../kit";
import { Curve, type Spot } from "./Curve";
import { span, useHistory } from "./Played";
import type { useConsole } from "./shared";

const RANGE = [0, 3, 24, 168, 720] as const;

/** The server now, and how it got there: processor, memory, players. */
export function Now({ s, c }: { s: GameServer; c: ReturnType<typeof useConsole> }) {
  const t = useT();
  const ago = useAgo();
  const live = c.live.length > 1;
  const [asked, setRange] = useState<(typeof RANGE)[number]>(0);
  // Second by second when the console is open; the kept minutes otherwise.
  const range = asked === 0 && !live ? 3 : asked;
  const q = useHistory(s.id, range || 3);
  const now = Date.now();
  const [from, to] = range ? [now - range * 3_600_000, now] : [Math.min(c.live[0]?.at ?? now, now - 60_000), c.live.at(-1)?.at ?? now];
  const kept = q.data?.samples ?? [];
  const spots = (pick: (x: { cpu: number; mem: number; players?: number | null }) => number | null): Spot[] => (range ? kept.map((x) => ({ at: Date.parse(x.at), v: pick(x) })) : c.live.map((x) => ({ at: x.at, v: pick({ cpu: x.cpu, mem: x.memory }) })));
  const step = range ? Math.max(1, Math.round((range * 60) / 180)) * 60_000 : 3000;
  const limit = s.limits.memory * 1_048_576;
  const on = s.state === "running";
  // The first count comes within a minute of the start.
  const early = s.players === null && !!s.uptime && s.uptime < 150_000;
  const since = s.uptime ? t("gm.n.since", { t: span(s.uptime / 60_000) }) : null;
  const counted = kept.some((x) => x.players !== null);
  return (
    <div>
      {on && (
        <p className="voice mb-8 text-[clamp(1.2rem,2.2vw,1.6rem)] leading-snug text-ivory-50">
          {early ? since : s.players === null ? t("gm.n.unknown") : s.players ? t("gm.n.playing", { n: s.players, m: s.max || "?" }) : t("server.g.empty", { t: ago(s.emptySince) || "0 min" })}
          {s.names.length > 0 && <span className="text-ivory-300"> : {s.names.join(", ")}</span>}
          {!early && since && <span className="block text-[15px] text-ivory-400">{since}</span>}
        </p>
      )}
      <div className="scrollbar-none -mx-1 mb-6 overflow-x-auto px-1">
        <Segmented label={t("gm.n.range")} value={range} options={RANGE.filter((r) => r || live).map((r) => [r, t(`gm.n.r${r}`)] as const)} onChange={setRange} />
      </div>
      {range && q.data && !kept.length ? (
        <p className="text-[15px] text-ivory-400">{t("gm.n.nothing")}</p>
      ) : (
        <div className="grid gap-x-12 gap-y-9 lg:grid-cols-2">
          <Curve label={t("gm.n.cpu")} spots={spots((x) => x.cpu)} from={from} to={to} step={step} top={s.limits.cpu || undefined} fmt={(v) => `${Math.round(v)} %`} />
          <Curve label={t("gm.n.mem")} spots={spots((x) => x.mem / 2 ** 30)} from={from} to={to} step={step} top={limit ? limit / 2 ** 30 : undefined} fmt={(v) => bytes(v * 2 ** 30)} />
          {range > 0 && counted && <Curve label={t("gm.n.players")} spots={spots((x) => x.players ?? null)} from={from} to={to} step={step} top={s.max ?? undefined} fmt={(v) => String(Math.round(v))} height={110} />}
        </div>
      )}
    </div>
  );
}
