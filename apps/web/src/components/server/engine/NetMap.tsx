import type { Traffic } from "@nocturne/shared";
import { useState, type CSSProperties } from "react";
import { useT } from "../../../i18n";
import { askText, copyText } from "../../../lib/menu";
import { useMinWidth } from "../../../lib/ui";
import { Icon } from "../../Icon";
import { BRASS, IRON, Rivet } from "./pieces";
import { useMarks } from "./marks";
import { lng } from "./lng";

/*
 * The day on the network, drawn: the devices of the house on the left, the tower in the middle, the
 * rampart, and what was asked of the outside on the right. A rope is as thick as what went through it.
 * Whoever was reported tries from the outside, and their rope stops at the wall.
 */
const HOME = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|127\.|::1|f[cde])/i;
type Node = { id: string; name: string; note?: string; n: number };
const ROW = 50;
const [L, TOWER, WALL, R] = [245, 440, 610, 700];

export function NetMap({ n }: { n: Traffic }) {
  const t = useT();
  const wide = useMinWidth(860);
  const { marks, set } = useMarks();
  const [near, setNear] = useState<string | null>(null);
  const house: Node[] = n.talkers.filter((x) => HOME.test(x.name)).slice(0, 8).map((x) => ({ id: `h:${x.name}`, name: marks?.devices[x.name] ?? x.name, note: marks?.devices[x.name] ? x.name : undefined, n: x.count }));
  const world: Node[] = n.hosts.slice(0, 9).map((x) => ({ id: `w:${x.name}`, name: x.name, n: x.count }));
  const foes = new Map<string, { n: number; worst: number; title: string }>();
  for (const a of n.alerts)
    if (a.from && !HOME.test(a.from) && a.severity < 3) {
      const f = foes.get(a.from);
      foes.set(a.from, { n: (f?.n ?? 0) + a.count, worst: Math.min(f?.worst ?? 9, a.severity), title: f && f.worst <= a.severity ? f.title : a.title });
    }
  const wild = [...foes].sort((a, b) => a[1].worst - b[1].worst || b[1].n - a[1].n).slice(0, 4);
  const max = Math.max(1, ...house.map((x) => x.n));
  const far = Math.max(1, ...world.map((x) => x.n));
  const thick = (v: number, m: number) => 1.6 + Math.sqrt(v / m) * 9;
  const rows = Math.max(house.length, world.length + (wild.length ? wild.length + 0.6 : 0), 5);
  const H = rows * ROW + 20;
  const mid = H / 2;
  const top = (count: number) => (H - count * ROW) / 2 + ROW / 2;
  const hy = (i: number) => top(house.length) + i * ROW;
  const wy = (i: number) => 10 + ROW / 2 + i * ROW;
  const fy = (i: number) => H - 10 - ROW / 2 - (wild.length - 1 - i) * ROW;
  const curve = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0.toFixed(1)}C${(x0 + (x1 - x0) * 0.55).toFixed(0)} ${y0.toFixed(1)} ${(x0 + (x1 - x0) * 0.45).toFixed(0)} ${y1.toFixed(1)} ${x1} ${y1.toFixed(1)}`;
  const rename = async (id: string) => {
    const ip = id.slice(2);
    const name = await askText({ title: t("eng.net.rename", { ip }), value: marks?.devices[ip] ?? "", label: t("eng.net.renameLabel") });
    if (name === null || !marks) return;
    const devices = { ...marks.devices };
    if (name.trim()) devices[ip] = name.trim().slice(0, 40);
    else delete devices[ip];
    set({ devices });
  };
  const on = (id: string) => ({ onPointerEnter: () => setNear(id), onPointerLeave: () => setNear(null), onFocus: () => setNear(id), onBlur: () => setNear(null), "data-near": near === id || undefined });
  const place = (y: number): CSSProperties | undefined => (wide ? { top: y - ROW / 2 } : undefined);

  const devices = house.map((x, i) => (
    <li key={x.id} style={{ ...place(hy(i)), "--w": `${thick(x.n, max).toFixed(1)}px` } as CSSProperties}>
      <button type="button" className="e-node" {...on(x.id)} onClick={() => void rename(x.id)} title={t("eng.net.renameHint")}>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{x.name}</span>
          <span className="num block truncate text-[12px] opacity-70">
            {t("eng.net.links", { n: x.n.toLocaleString(lng()) })}
            {x.note && `, ${x.note}`}
          </span>
        </span>
      </button>
    </li>
  ));
  const sites = world.map((x, i) => (
    <li key={x.id} style={{ ...place(wy(i)), "--w": `${thick(x.n, far).toFixed(1)}px` } as CSSProperties}>
      <button type="button" className="e-node" {...on(x.id)} onClick={() => void copyText(x.name, t("eng.net.copied"))} title={x.name}>
        <span className="min-w-0">
          <span className="block truncate">{x.name}</span>
          <span className="num block text-[12px] opacity-70">{t("eng.net.links", { n: x.n.toLocaleString(lng()) })}</span>
        </span>
      </button>
    </li>
  ));
  const foesList = wild.map(([ip, f], i) => (
    <li key={ip} style={place(fy(i))} data-foe={f.worst === 1 ? "bad" : "soon"}>
      <button type="button" className="e-node" {...on(`x:${ip}`)} onClick={() => void copyText(ip, t("eng.net.copied"))} title={f.title}>
        <span className="min-w-0">
          <span className="num block truncate font-semibold">{ip}</span>
          <span className="block truncate text-[12px] opacity-80">{f.title}</span>
        </span>
      </button>
    </li>
  ));
  if (!wide)
    return (
      <div className="e-net e-net-tall night">
        <h3>{t("eng.net.home")}</h3>
        <ul>{devices}</ul>
        <p className="e-net-keep">
          <Keep />
        </p>
        {wild.length > 0 && (
          <>
            <h3 className="is-foe">
              <Icon name="shield" className="size-4" /> {t("eng.net.stopped")}
            </h3>
            <ul className="is-foe">{foesList}</ul>
          </>
        )}
        <h3>{t("eng.net.world")}</h3>
        <ul>{sites}</ul>
      </div>
    );
  return (
    <div className="e-net night" style={{ height: H + 40 }} data-near={near ? "" : undefined}>
      <h3 style={{ left: 0 }}>{t("eng.net.home")}</h3>
      <h3 style={{ left: `${R / 10}%` }}>{t("eng.net.world")}</h3>
      <div className="e-net-field" style={{ height: H }}>
        <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {house.map((x, i) => (
            <path key={x.id} data-near={near === x.id || undefined} className="e-line" d={curve(L, hy(i), TOWER, mid)} strokeWidth={thick(x.n, max)} />
          ))}
          {world.map((x, i) => (
            <path key={x.id} data-near={near === x.id || undefined} className="e-line is-out" d={curve(TOWER, mid, R, wy(i))} strokeWidth={thick(x.n, far)} />
          ))}
          {wild.map(([ip], i) => (
            <path key={ip} data-near={near === `x:${ip}` || undefined} className="e-line is-foe" d={curve(WALL + 14, fy(i) - (fy(i) - mid) * 0.12, R, fy(i))} strokeWidth="3" />
          ))}
        </svg>
        <span className="e-net-tower" style={{ left: `${TOWER / 10}%`, top: mid }}>
          <Keep />
        </span>
        <span className="e-net-wall" style={{ left: `${WALL / 10}%` }} aria-hidden="true">
          {wild.map(([ip], i) => (
            <span key={ip} data-near={near === `x:${ip}` || undefined} style={{ top: fy(i) - (fy(i) - mid) * 0.12 }}>
              <svg viewBox="0 0 24 24">
                <path d="M12 1.500 21 5v7c0 5.500-4 9-9 10.700C7 21 3 17.500 3 12V5Z" fill="#8a1729" stroke="#f0a3ae" strokeWidth="1.500" />
                <path d="M8 8.500l8 7.500M16 8.500l-8 7.500" stroke="#fff" strokeWidth="2.200" strokeLinecap="round" />
              </svg>
            </span>
          ))}
        </span>
        <ul className="is-home">{devices}</ul>
        <ul className="is-world">{sites}</ul>
        {wild.length > 0 && (
          <ul className="is-world">
            {foesList}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The tower one lives in, small. */
function Keep() {
  return (
    <svg viewBox="0 0 120 170" className="e-keep" aria-hidden="true">
      <path d="M22 60H98V160H22Z" fill="url(#e-iron)" stroke={IRON.line} strokeWidth="2.500" />
      <path d="M22 60H98V160H22Z" fill="url(#e-round)" />
      {[78, 96, 114, 132, 150].map((y, i) => (
        <path key={y} d={`M22 ${y}H98M${i % 2 ? 40 : 52} ${y}v-18M${i % 2 ? 76 : 84} ${y}v-18`} stroke="#17161a" strokeWidth="1.300" />
      ))}
      <path d="M12 44H108V62H12Z" fill="url(#e-iron)" stroke={IRON.line} strokeWidth="2.500" />
      <path d="M12 28H28V44H12ZM39 28H53V44H39ZM67 28H81V44H67ZM92 28H108V44H92Z" fill="url(#e-iron)" stroke={IRON.line} strokeWidth="2.500" />
      <path d="M48 160V132C48 116 72 116 72 132V160Z" fill="#0c0b0d" stroke={BRASS.mid} strokeWidth="2" />
      <path d="M52 98V84C52 74 68 74 68 84V98Z" fill="#f6b75c" stroke="#0c0b0d" strokeWidth="2" />
      <path d="M60 76V98M52 87H68" stroke="#0c0b0d" strokeWidth="1.600" />
      <path d="M60 28V4" stroke="#8d867b" strokeWidth="2.500" />
      <path d="M60 4C70 2 78 9 90 6L86 13 90 20C78 23 70 16 60 18Z" fill="url(#e-red)" stroke="#2a0710" strokeWidth="1.300" />
      <Rivet x={18} y={53} />
      <Rivet x={102} y={53} />
      <path d="M14 46H106" stroke={IRON.lit} strokeWidth="1.300" />
    </svg>
  );
}
