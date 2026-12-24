import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useT } from "../../../i18n";
import type { MenuEntry } from "../../../lib/menu";
import { MenuButton, useMenu } from "../../ContextMenu";
import { Icon, type IconName } from "../../Icon";
import { WheelArt } from "../../rooms/wheels";
import { BRASS } from "./pieces";
import { Switch } from "../../ui";
import { lng } from "./lng";

/** The automations as mechanisms: what sets off, a wheel, what is done. And the desk of push-buttons. */

/** The face of an event or an action, by its family. */
export const FACE: Record<string, IconName> = {
  schedule: "timeline",
  manual: "play",
  app: "globe",
  container: "box",
  network: "shield",
  honeypot: "shield",
  game: "target",
  git: "branch",
  preview: "code",
  build: "code",
  budget: "wallet",
  lab: "flask",
  eco: "flame",
  backup: "server",
  chaos: "bolt",
  notify: "envelope",
  stack: "folder",
  webhook: "link",
  capture: "note",
};
export const faceOf = (type: string): IconName => FACE[type.split(".")[0]!] ?? "bolt";

/** One rule. The wheel turns under the hand; out of gear, it has slipped from its rod; red, it last failed. */
export function Mechanism({ name, when, whenFace, then, thenFace, on, failed, last, locked, busy, onEdit, onSwitch, menu }: { name: string; when: ReactNode; whenFace: IconName; then: ReactNode; thenFace: IconName; on: boolean; failed: boolean; last: string | null; locked: boolean; busy: boolean; onEdit: () => void; onSwitch: (v: boolean) => void; menu: () => MenuEntry[] }) {
  const t = useT();
  const props = useMenu(menu, name);
  return (
    <li className="e-mech arrive" data-on={on || undefined} data-busy={busy || undefined} {...props}>
      <div className="e-mech-head">
        <button type="button" className="min-w-0 flex-1 truncate text-left font-semibold text-ivory-50 disabled:cursor-default" disabled={locked} onClick={onEdit}>
          {name}
        </button>
        <Switch label={name} checked={on} disabled={locked} onChange={onSwitch} />
        <MenuButton build={menu} label={t("eng.more")} />
      </div>
      <button type="button" className="e-mech-works night" disabled={locked} onClick={onEdit} aria-label={`${name}, ${t("common.edit")}`}>
        <span className="e-mech-plate">
          <Icon name={whenFace} className="size-5 shrink-0" />
          <span className="min-w-0">{when}</span>
        </span>
        <span className="e-mech-gear" aria-hidden="true">
          <span className="e-mech-rod" />
          <span className="e-mech-wheel is-big">
            <WheelArt n={18} tone={failed ? "sick" : on ? "brass" : "still"} />
          </span>
          <span className="e-mech-wheel is-small">
            <WheelArt n={11} tone={on ? "iron" : "still"} />
          </span>
        </span>
        <span className="e-mech-plate is-then">
          <Icon name={thenFace} className="size-5 shrink-0" />
          <span className="min-w-0">{then}</span>
        </span>
      </button>
      {last && <p className={`e-mech-last ${failed ? "text-crimson-400" : "text-ivory-500"}`}>{last}</p>}
    </li>
  );
}

/** A push-button on the desk: it goes down under the finger, and its lamp stays lit while the work is done. */
export function Push({ name, what, face, busy, locked, onPress, menu }: { name: string; what: string; face: IconName; busy: boolean; locked: boolean; onPress: () => void; menu: () => MenuEntry[] }) {
  const t = useT();
  const props = useMenu(menu, name);
  return (
    <li className="e-push" data-busy={busy || undefined}>
      <button type="button" className="e-push-key" disabled={locked} onClick={onPress} {...props}>
        <span className="e-push-lamp" aria-hidden="true" />
        <span className="e-push-cap" aria-hidden="true">
          <Icon name={face} className="size-8" />
        </span>
        <span className="mt-3 block text-[15px] font-semibold leading-tight text-[#fffaf0] [overflow-wrap:anywhere]">{name}</span>
        <span className="mt-1 block text-[13px] leading-snug text-[#b9b2a6]">{busy ? "…" : what}</span>
      </button>
      <MenuButton build={menu} label={t("server.a.editName", { name })} className="absolute right-0 top-0 !text-[#b9b2a6]" />
    </li>
  );
}

export interface Run {
  at: Date;
  name: string;
  id?: string;
}
/** When each timed thing runs next, over the coming week. `days`: "1234567", Monday first. */
export function runs(list: { name: string; at: string; days: string; id?: string }[], now = new Date()): Run[] {
  const out: Run[] = [];
  for (const r of list) {
    const [h, m] = r.at.split(":").map(Number);
    for (let i = 0; i < 8; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, h, m);
      if (d > now && d.getTime() - now.getTime() < 7 * 86_400_000 && r.days.includes(String(d.getDay() || 7))) out.push({ at: d, name: r.name, id: r.id });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** The coming week as a rail: a bead for each run, the next ones said below. */
export function Rail({ list, onPick }: { list: Run[]; onPick: (id: string) => void }) {
  const t = useT();
  const [near, setNear] = useState<string | null>(null);
  const now = useMemo(() => new Date(), [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const x = (d: Date) => ((d.getTime() - now.getTime()) / (7 * 86_400_000)) * 100;
  const days = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i + 1));
  const word = (d: Date) => {
    const n = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
    return `${n === 0 ? t("eng.rail.today") : n === 1 ? t("eng.rail.tomorrow") : d.toLocaleDateString(lng(), { weekday: "long" })} ${d.toLocaleTimeString(lng(), { hour: "2-digit", minute: "2-digit" })}`;
  };
  return (
    <section className="mb-14">
      <h2 className="title mb-5 text-[21px] text-ivory-50">{t("eng.rail")}</h2>
      <div className="e-rail" aria-hidden="true">
        {days.map((d) => (
          <span key={d.getTime()} className="e-rail-day" style={{ left: `${x(d)}%` }}>
            {d.toLocaleDateString(lng(), { weekday: "short" })}
          </span>
        ))}
        {list.map((r) => (
          <span key={`${r.name}${r.at.getTime()}`} className="e-rail-bead" data-near={near === r.name || undefined} data-dim={(near !== null && near !== r.name) || undefined} style={{ left: `${x(r.at)}%` }} title={`${r.name}, ${word(r.at)}`} onPointerEnter={() => setNear(r.name)} onPointerLeave={() => setNear(null)} />
        ))}
      </div>
      <ul className="mt-4 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-4">
        {list.filter((r, i) => list.findIndex((x) => x.name === r.name) === i).slice(0, 4).map((r, i) => (
          <li key={i} className="py-1.5" onPointerEnter={() => setNear(r.name)} onPointerLeave={() => setNear(null)}>
            <span className="num block text-[13px] text-ivory-400 first-letter:uppercase">{word(r.at)}</span>
            {r.id ? (
              <button className="link text-[15px] text-ivory-100" onClick={() => onPick(r.id!)}>
                {r.name}
              </button>
            ) : (
              <span className="text-[15px] text-ivory-100">{r.name}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A choice laid out as plates, each with its face. */
export function Plates<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: (readonly [T, IconName, string])[]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-ivory-200">{label}</legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(6.6rem,1fr))] gap-2">
        {options.map(([id, icon, text]) => (
          <button key={id} type="button" aria-pressed={value === id} className="e-choice" onClick={() => onChange(id)}>
            <Icon name={icon} className="size-5" />
            <span>{text}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** A key on its hook. Its bits are its own; one that never opened anything is dull. */
export function KeyArt({ seed, used, className = "", style }: { seed: string; used: boolean; className?: string; style?: CSSProperties }) {
  let h = 7;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const bits = [0, 1, 2].map((i) => 8 + ((h >> (i * 4)) % 4) * 3);
  const [fill, line] = used ? ["url(#e-brass)", "#1f1709"] : ["url(#e-iron)", "#0c0b0d"];
  return (
    <svg viewBox="0 0 60 150" className={`e-key ${className}`} style={style} aria-hidden="true">
      <path d="M30 2V14" stroke="#0c0b0d" strokeWidth="6" strokeLinecap="round" />
      <path d="M22 4C22-2 38-2 38 5 38 12 30 11 30 17" fill="none" stroke="#a9a6ab" strokeWidth="3" strokeLinecap="round" />
      <g className="e-key-swing">
        <path fillRule="evenodd" d={h % 2 ? "M30 14A22 22 0 1 0 30.100 14ZM30 24A12 12 0 1 1 29.900 24Z" : "M30 14C44 10 56 24 46 34 58 42 46 58 34 52L30 58 26 52C14 58 2 42 14 34 4 24 16 10 30 14ZM30 27A7 7 0 1 0 30.100 27Z"} fill={fill} stroke={line} strokeWidth="2" />
        <path d={`M26 54H34V140H26ZM34 ${108}h${bits[0]}v8h-${bits[0]}ZM34 ${119}h${bits[1]}v8h-${bits[1]}ZM34 ${130}h${bits[2]}v8h-${bits[2]}Z`} fill={fill} stroke={line} strokeWidth="2" strokeLinejoin="round" />
        <path d="M22 60H38V67H22Z" fill={fill} stroke={line} strokeWidth="2" />
        <path d="M28 70V136" stroke="#fff" strokeOpacity=".5" strokeWidth="1.600" />
      </g>
    </svg>
  );
}

/** A speaking tube: open, muffled with a cloth, plugged, or not fitted yet. */
export function Horn({ mode, ready }: { mode: "on" | "silent" | "off"; ready: boolean }) {
  return (
    <svg viewBox="0 0 76 48" className="e-horn" data-mode={ready ? mode : "none"} aria-hidden="true">
      <path d="M0 19H26C38 19 44 13 52 4L58 44C46 35 38 29 26 29H0Z" fill={ready ? "url(#e-brass)" : "none"} stroke={ready ? BRASS.line : "#8b888f"} strokeWidth="2" strokeDasharray={ready ? undefined : "4 3"} />
      {ready && <path d="M0 21H26C38 21 45 15 53 7" fill="none" stroke={BRASS.lit} strokeWidth="1.800" />}
      <ellipse cx="55" cy="24" rx="8" ry="21" fill={ready ? "#131013" : "none"} stroke={ready ? BRASS.lit : "#8b888f"} strokeWidth="2.600" strokeDasharray={ready ? undefined : "4 3"} />
      {ready && mode === "silent" && <path d="M50 9C62 4 68 16 62 24 68 32 60 44 52 40 46 32 46 16 50 9Z" fill="#8f8a84" stroke="#17161a" strokeWidth="1.800" />}
      {ready && mode === "off" && <ellipse cx="57" cy="24" rx="7.500" ry="17" fill="#5a3c25" stroke="#17100a" strokeWidth="2" />}
      {ready && mode === "on" && (
        <g className="e-horn-voice" fill="none" stroke="#f6b75c" strokeWidth="2.400" strokeLinecap="round">
          <path d="M66 17C69 21 69 27 66 31" />
          <path d="M71 12C76 19 76 29 71 36" />
        </g>
      )}
    </svg>
  );
}
