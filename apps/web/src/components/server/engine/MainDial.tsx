import type { HostHistory } from "@nocturne/shared";
import { useMemo } from "react";
import { useT } from "../../../i18n";
import { useWalk } from "../../charts";
import { bytes } from "../admin";
import type { HubEvent } from "../Events";
import { clock } from "../kit";
import type { Pulse } from "../Pulse";
import { BRASS } from "./pieces";
import { lng } from "./lng";

/*
 * The great dial. A day goes once round it, noon at the top; the crimson hand is now. Each stroke of the
 * crown is ten minutes of the processor, the thin ring under it their heat, and the beads on the brass
 * what went wrong and when. In the middle, the machine as it is this minute.
 */
const DAY = 86_400_000;
const TAU = Math.PI * 2;
const f = (v: number) => v.toFixed(1);
/** Midnight below, noon above, with the sun. */
const turn = (ms: number) => {
  const d = new Date(ms);
  return ((d.getHours() * 60 + d.getMinutes()) / 1440) * TAU + Math.PI;
};
const at = (a: number, r: number): [number, number] => [Math.sin(a) * r, -Math.cos(a) * r];
const ray = (a: number, r0: number, r1: number) => {
  const [x, y] = at(a, r0);
  const [u, v] = at(a, r1);
  return `M${f(x)} ${f(y)}L${f(u)} ${f(v)}`;
};
const arc = (r: number, a: number, b: number) => {
  const [x, y] = at(a, r);
  const [u, v] = at(b, r);
  return `M${f(x)} ${f(y)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${f(u)} ${f(v)}`;
};
const [CROWN, TALL, HEAT] = [204, 64, 192];
const heatOf = (c: number) => (c >= 88 ? 3 : c >= 75 ? 2 : c >= 60 ? 1 : 0);
const HEATS = ["#6e6a70", "#cfc3a4", "#ef8b3c", "#ee4741"];

export function MainDial({ p, day, events, small }: { p: Pulse; day?: HostHistory; events: HubEvent[]; small: boolean }) {
  const t = useT();
  const now = Date.now();
  const points = useMemo(() => (day?.points ?? []).filter((x) => now - Date.parse(x.at) < DAY).map((x) => ({ ...x, ms: Date.parse(x.at) })), [day]); // eslint-disable-line react-hooks/exhaustive-deps
  const marks = useMemo(() => events.filter((e) => (e.level === "error" || e.level === "warn") && now - Date.parse(e.at) < DAY).map((e) => ({ e, ms: Date.parse(e.at) })), [events]); // eslint-disable-line react-hooks/exhaustive-deps
  const crown = useMemo(() => {
    let [calm, hot] = ["", ""];
    const heats = ["", "", "", ""];
    const half = (TAU / 288) * 1.04;
    for (const x of points) {
      const a = turn(x.ms);
      if (x.cpu !== null) {
        const d = ray(a, CROWN, CROWN + 3 + x.cpu * TALL);
        if (x.cpu > 0.9) hot += d;
        else calm += d;
      }
      if (x.cpuTemp !== null) heats[heatOf(x.cpuTemp)] += arc(HEAT, a - half, a + half);
    }
    return { calm, hot, heats };
  }, [points]);
  const near = (i: number) => marks.find((m) => Math.abs(m.ms - points[i]!.ms) < 8 * 60_000)?.e;
  const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)} %`);
  const say = (i: number) => {
    const x = points[i]!;
    return `${clock(x.at)}: ${t("srv.cpu")} ${pct(x.cpu)}${x.cpuTemp === null ? "" : `, ${Math.round(x.cpuTemp)} °C`}${near(i) ? `, ${near(i)!.title}` : ""}`;
  };
  const walk = useWalk({
    n: points.length,
    label: t("eng.dial"),
    say,
    find: (x, y) => {
      const [dx, dy] = [x - 0.5, y - 0.5];
      if (Math.hypot(dx, dy) < 0.27 || !points.length) return null;
      const min = ((Math.atan2(dx, -dy) - Math.PI + TAU * 2) % TAU) / TAU;
      let best = 0;
      let gap = 9;
      points.forEach((q, i) => {
        const d = new Date(q.ms);
        const g = Math.abs((d.getHours() * 60 + d.getMinutes()) / 1440 - min);
        if (Math.min(g, 1 - g) < gap) [gap, best] = [Math.min(g, 1 - g), i];
      });
      return gap < 0.012 ? best : null;
    },
  });
  const seen = walk.at === null ? null : points[walk.at]!;
  const word = walk.at === null ? null : near(walk.at);
  const used = p.mem.total - (p.mem.available ?? p.mem.free);
  const hand = turn(now);
  const cpu = seen ? seen.cpu : p.cpu.use;
  const temp = seen ? seen.cpuTemp : p.cpu.temp;
  const mem = seen ? seen.mem : used / p.mem.total;
  const gpu = seen ? seen.gpu : (p.gpu?.use ?? null);
  const three = (
    <>
          <Small label={t("tower.heat")} value={temp === null ? null : (temp - 20) / 80} text={temp === null ? "–" : `${Math.round(temp)}°`} hot={(temp ?? 0) >= 88} />
          <Small label={t("srv.ram")} value={mem} text={pct(mem)} hot={(mem ?? 0) > 0.92} title={`${bytes(used)} / ${bytes(p.mem.total)}`} />
          {p.gpu && <Small label={t("eng.dial.gpu")} value={gpu} text={pct(gpu)} hot={p.gpu.temp >= 82} title={`${bytes(p.gpu.memUsed)} / ${bytes(p.gpu.memTotal)}, ${p.gpu.temp} °C`} />}
        </>
  );
  return (
    <>
    <div {...walk.props} className="e-dial night">
      <svg viewBox="-322 -322 644 644" className="block w-full" aria-hidden="true">
        <circle r="319" fill="#0c0b0d" />
        <circle r="315" fill="url(#e-brass)" />
        <circle r="314" fill="none" stroke={BRASS.lit} strokeWidth="1.600" />
        <circle r="297" fill="#131215" stroke={BRASS.line} strokeWidth="3" />
        <circle r="293.500" fill="none" stroke={BRASS.mid} strokeWidth="1" />
        <path d={Array.from({ length: 288 }, (_, i) => ray((i / 288) * TAU, 293, i % 12 ? 288 : 281)).join("")} stroke="#8d867b" strokeWidth="1" />
        <path d={Array.from({ length: 48 }, (_, i) => ray((i / 48) * TAU, 303, 309)).join("")} stroke={BRASS.line} strokeWidth="1.400" />
        {/* how far a full processor goes, and half of one */}
        <circle r={CROWN + 3 + TALL} fill="none" stroke="#f0e9dc" strokeOpacity=".14" />
        <circle r={CROWN + 3 + TALL / 2} fill="none" stroke="#f0e9dc" strokeOpacity=".09" strokeDasharray="2 5" />
        <path d={crown.calm} stroke="#e9e1d1" strokeWidth="5.200" />
        <path d={crown.hot} stroke="#ee4741" strokeWidth="5.200" />
        <circle r={HEAT} fill="none" stroke="#2b292e" strokeWidth="9" />
        {crown.heats.map((d, i) => d && <path key={i} d={d} fill="none" stroke={HEATS[i]} strokeWidth="7" />)}
        {/* the hours, on the inside of the crown */}
        {(small ? [0, 6, 12, 18] : [0, 6, 9, 12, 15, 18]).map((h) => {
          const [x, y] = at((h / 24) * TAU + Math.PI, 171);
          return (
            <text key={h} x={x} y={y + (small ? 9 : 6)} textAnchor="middle" fontSize={small ? 25 : 17} className="num" fill={h % 6 ? "#9b958b" : "#f0e9dc"} fontWeight={h % 6 ? 500 : 750}>
              {h}
            </text>
          );
        })}
        {marks.map(({ e, ms }) => {
          const [x, y] = at(turn(ms), 306);
          return <circle key={e.id} cx={x} cy={y} r={e.level === "error" ? 7.500 : 5} fill={e.level === "error" ? "#ee4741" : "#ef8b3c"} stroke={BRASS.line} strokeWidth="2" />;
        })}
        {seen && <path d={ray(turn(seen.ms), 184, 296)} stroke="#fffaf0" strokeWidth="2.400" />}
        {/* now */}
        <g transform={`rotate(${((hand * 180) / Math.PI).toFixed(2)})`}>
          <g className="e-hand">
          <path d="M0-296-4.500-187 0-181 4.500-187Z" fill="#d8273f" stroke="#2a0710" strokeWidth="1.200" />
          <path d="M-8-318H8L0-298Z" fill="#d8273f" stroke="#2a0710" strokeWidth="1.400" />
          </g>
        </g>
        <circle r="153" fill="#1a191d" stroke="#0c0b0d" strokeWidth="3" />
        <circle r="150" fill="none" stroke="#f0e9dc" strokeOpacity=".2" />
        <path d={arc(150, -0.2, 1.5)} fill="none" stroke="#f0e9dc" strokeOpacity=".75" strokeWidth="1.500" />
      </svg>
      <div className="e-dial-heart">
        <p className="num text-[13px] text-ivory-400 sm:text-[15px]">{seen ? clock(seen.at) : t("srv.cpu")}</p>
        <p className={`figure text-[clamp(3.1rem,14vw,5.6rem)] ${(cpu ?? 0) > 0.9 ? "text-crimson-400" : "text-ivory-50"}`}>
          {cpu === null ? "–" : Math.round(cpu * 100)}
          <span className="text-[.42em]"> %</span>
        </p>
        {word ? (
          <p className={`max-w-[15rem] text-[13px] leading-snug max-sm:max-w-[9.500rem] ${word.level === "error" ? "text-crimson-400" : "text-ember-400"}`}>{word.title}</p>
        ) : (
          <p className="num text-[13px] text-ivory-300 sm:text-[15px]">{seen ? t("srv.cpu") : t("eng.dial.cores", { n: p.cpu.cores, l: p.load[0]?.toLocaleString(lng(), { maximumFractionDigits: 1 }) ?? "?" })}</p>
        )}
        {!small && <div className="mt-4 flex justify-center gap-5">{three}</div>}
      </div>
    </div>
    {small && <div className="relative -mt-3 flex justify-center gap-4">{three}</div>}
    </>
  );
}

/** A small dial in the big one. */
function Small({ label, value, text, hot, title }: { label: string; value: number | null; text: string; hot?: boolean; title?: string }) {
  const v = Math.min(1, Math.max(0, value ?? 0));
  const [a, b] = [-2.36, 2.36];
  return (
    <span className="relative block w-[5.6rem] text-center sm:w-[4.900rem]" title={title}>
      <svg viewBox="-50 -50 100 88" className="night block w-full" aria-hidden="true">
        <circle r="46" fill="#131215" stroke="#0c0b0d" strokeWidth="3" />
        <path d={arc(39, a, b)} fill="none" stroke="#37353b" strokeWidth="6" />
        {v > 0.01 && <path d={arc(39, a, a + (b - a) * v)} fill="none" stroke={hot ? "#ee4741" : "#e9e1d1"} strokeWidth="6" />}
      </svg>
      <span className={`night figure absolute inset-x-0 top-[36%] text-[1.450rem] sm:text-[1.350rem] ${hot ? "text-crimson-400" : "text-ivory-50"}`}>{text}</span>
      <span className="block truncate text-[13px] leading-tight text-ivory-400 sm:text-[12.500px]">{label}</span>
    </span>
  );
}
