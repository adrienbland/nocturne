import type { BackupItem, BackupSettings, Snapshot } from "@nocturne/shared";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useT } from "../../../i18n";
import { sound } from "../../../lib/sound";
import { calmMotion } from "../../../lib/transition";
import { life } from "../../realm/alive";
import { sparks } from "../../realm/air/touch";
import { bytes } from "../admin";
import { clock } from "../kit";
import { BRASS, IRON, Rivet } from "./pieces";
import { lng } from "./lng";

/*
 * The wall of the safes: one for each of the last fourteen nights. Shut with its seal, everything chosen
 * was copied; an amber lamp, something is missing; ajar and hatched, nothing was. Pressed, a safe opens
 * and what it holds is laid out under the wall.
 */
export type Night = { day: string; date: Date; list: Snapshot[]; state: "full" | "part" | "none" | "old" | "tonight" | "unknown" };
const N = 14;

/** YYYY-MM-DD of a moment, here. The copies are counted by hundreds: no date formatter for each. */
export const dayOf = (at: Date | string) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function nights(snaps: Snapshot[] | undefined, s: BackupSettings, items: BackupItem[], now = new Date()): Night[] {
  const chosen = new Set(s.items.map((i) => items.find((x) => x.id === i.id)?.path).filter(Boolean));
  const by = new Map<string, Snapshot[]>();
  for (const x of snaps ?? []) {
    const d = dayOf(x.at);
    by.set(d, [...(by.get(d) ?? []), x]);
  }
  // Before the very first copy, an empty safe is not a missed night.
  const first = (snaps ?? []).reduce((m, x) => (x.at < m ? x.at : m), "9");
  return Array.from({ length: N }, (_, i) => {
    const date = new Date(now);
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - (N - 1 - i));
    const day = dayOf(date);
    const list = by.get(day) ?? [];
    const have = new Set(list.map((x) => x.path));
    const all = [...chosen].every((p) => have.has(p!));
    const ago = N - 1 - i;
    // Past the days one keeps, only one copy a week stays: an empty safe is then nothing to worry about.
    return { day, date, list, state: !snaps ? "unknown" : list.length ? (all || ago >= s.keep.daily ? "full" : "part") : ago === 0 ? "tonight" : ago >= s.keep.daily || date.toISOString() < first ? "old" : "none" };
  });
}

export function Safes({ list, at, picked, running, sealed, onPick }: { list: Night[]; at: string | null; picked: string | null; running: boolean; sealed: string | null; onPick: (day: string) => void }) {
  const t = useT();
  const box = useRef<HTMLOListElement>(null);
  // A copy has just ended well: its safe is shut before one's eyes.
  const was = useRef(sealed);
  useEffect(() => {
    const fresh = sealed && was.current && sealed !== was.current;
    was.current = sealed;
    const el = fresh ? box.current?.querySelector<HTMLElement>(`[data-night="${dayOf(sealed)}"]`) : null;
    if (!el || !life()) return;
    el.scrollIntoView({ block: "nearest", behavior: calmMotion() ? "auto" : "smooth" });
    sound.play("stone");
    const seal = setTimeout(() => {
      sound.play("seal");
      if (calmMotion()) return;
      const r = el.getBoundingClientRect();
      sparks(r.left + r.width / 2, r.top + r.height * 0.4, ["#ffe9b4", "#e4cf9f", "#d8273f"], 40);
    }, 1150);
    if (!calmMotion()) {
      el.querySelector(".e-safe-leaf")?.animate([{ transform: "scaleX(.12)" }, { transform: "none" }], { duration: 620, easing: "cubic-bezier(.6,0,.4,1)" });
      el.querySelector(".e-safe-wheel")?.animate([{ transform: "rotate(0)" }, { transform: "rotate(540deg)" }], { duration: 1000, delay: 400, easing: "cubic-bezier(.3,.1,.2,1)", fill: "backwards" });
      el.querySelector(".e-safe-seal")?.animate([{ transform: "scale(3)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 260, delay: 1050, easing: "ease-in", fill: "backwards" });
    }
    return () => clearTimeout(seal);
  }, [sealed]);
  return (
    <ol ref={box} className="e-safes night">
      {list.map((n, i) => (
        <li key={n.day}>
          <Safe n={n} at={at} open={picked === n.day} busy={running && i === list.length - 1} onPick={() => onPick(n.day)} label={t} />
        </li>
      ))}
    </ol>
  );
}

function Safe({ n, at, open, busy, onPick, label: t }: { n: Night; at: string | null; open: boolean; busy: boolean; onPick: () => void; label: ReturnType<typeof useT> }) {
  const added = n.list.reduce((a, s) => a + (s.added ?? 0), 0);
  const said = busy
    ? t("watch.b.running")
    : { full: t("eng.safe.full", { n: n.list.length }), part: t("eng.safe.part", { n: n.list.length }), none: t("eng.safe.none"), old: t("eng.safe.old"), tonight: at ? t("eng.safe.tonight", { t: at }) : t("eng.safe.idle"), unknown: t("eng.safe.unknown") }[n.state];
  const [hold] = useState(() => Math.floor(Math.random() * 60));
  const empty = n.state === "none" || n.state === "tonight" || n.state === "old";
  return (
    <button type="button" className="e-safe" data-state={n.state} data-night={n.day} data-open={open || undefined} aria-pressed={open} disabled={!n.list.length} onClick={onPick} title={said} aria-label={`${n.date.toLocaleDateString(lng(), { weekday: "long", day: "numeric", month: "long" })}: ${said}`} style={{ "--turn": `${hold}deg` } as CSSProperties}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <rect x="2" y="2" width="116" height="116" rx="4" fill="url(#e-iron)" stroke={IRON.line} strokeWidth="2.500" />
        <path d="M4 5H116" stroke={IRON.lit} strokeWidth="1.500" />
        <rect x="12" y="12" width="96" height="96" fill="#0f0e11" stroke={IRON.line} strokeWidth="2" />
        {empty && <rect x="13" y="13" width="94" height="94" fill="url(#e-empty)" />}
        {/* what it holds */}
        {n.list.slice(0, 18).map((s, i) => (
          <rect key={s.id} x={18 + (i % 6) * 14.500} y={94 - Math.floor(i / 6) * 14} width="13" height="10" fill="url(#e-brass)" stroke={BRASS.line} strokeWidth="1.200" />
        ))}
        {(n.list.length > 0 || n.state === "unknown") && (
          <g className="e-safe-leaf">
            <rect x="11" y="11" width="98" height="98" rx="2" fill="#5a5860" stroke={IRON.line} strokeWidth="2" />
            <rect x="11" y="11" width="98" height="98" rx="2" fill="url(#e-iron)" opacity=".75" />
            <rect x="19" y="19" width="82" height="82" rx="2" fill="none" stroke="#17161a" strokeWidth="2.500" />
            <path d="M20.500 100V20.500H100" fill="none" stroke="#8b888f" strokeWidth="1.200" />
            {[22, 98].flatMap((x) => [22, 98].map((y) => <Rivet key={`${x}${y}`} x={x} y={y} r={2.600} />))}
            <g className="e-safe-wheel">
              {[0, 60, 120].map((a) => (
                <path key={a} d="M60 34V86" stroke={BRASS.line} strokeWidth="8" strokeLinecap="round" transform={`rotate(${a} 60 60)`} />
              ))}
              {[0, 60, 120].map((a) => (
                <path key={a} d="M60 35V85" stroke={BRASS.mid} strokeWidth="4.500" strokeLinecap="round" transform={`rotate(${a} 60 60)`} />
              ))}
              <circle cx="60" cy="60" r="17" fill="none" stroke={BRASS.line} strokeWidth="8" />
              <circle cx="60" cy="60" r="17" fill="none" stroke={BRASS.lit} strokeWidth="4" />
              <circle cx="60" cy="60" r="6.500" fill={BRASS.lit} stroke={BRASS.line} strokeWidth="1.500" />
            </g>
            {n.state === "full" && (
              <g className="e-safe-seal">
                <path d="M86 78C93 76 101 82 99 90 102 97 94 103 88 100 81 103 74 98 76 90 73 83 80 76 86 78Z" fill="#b01f35" stroke="#2a0710" strokeWidth="1.500" />
                <circle cx="87.500" cy="89.500" r="6.500" fill="none" stroke="#f0a3ae" strokeWidth="1.200" />
                <path d="M84 89.500l2.600 2.800 4.600-5.400" fill="none" stroke="#ffe3e7" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            )}
            {n.state === "part" && <circle cx="88" cy="89" r="8" fill="#ef8b3c" stroke="#2c1608" strokeWidth="2" />}
          </g>
        )}
        {n.state === "none" && <path d="M46 46 74 74M74 46 46 74" stroke="#ee4741" strokeWidth="7" strokeLinecap="round" />}
        {n.state === "tonight" && (
          <g className={busy ? "e-safe-busy" : ""}>
            <circle cx="60" cy="60" r="21" fill="none" stroke="#b9b2a6" strokeWidth="3" strokeDasharray={busy ? "26 10" : undefined} />
            <path d="M60 47V61L69 66" fill="none" stroke="#b9b2a6" strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        )}
      </svg>
      <span className="e-safe-day">
        <span className="figure">{n.date.getDate()}</span> {n.date.toLocaleDateString(lng(), { weekday: "short" })}
      </span>
      <span className="e-safe-say num">{busy ? t("eng.safe.busy") : n.list.length ? (added ? `+${bytes(added)}` : clock(n.list[0]!.at)) : n.state === "tonight" ? (at ?? "–") : n.state === "none" ? t("tower.nocopy") : "–"}</span>
    </button>
  );
}
