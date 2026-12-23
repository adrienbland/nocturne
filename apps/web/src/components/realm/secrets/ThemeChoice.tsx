import type { ThemeId } from "@nocturne/shared";
import { useRef, useState, type KeyboardEvent } from "react";
import { useT } from "../../../i18n";
import { usePrefs } from "../../../lib/prefs";
import { sound } from "../../../lib/sound";
import { THEME_IDS } from "../../../lib/themes";
import { moonEngraving } from "../../Etching";
import { useReliquary } from "./queries";
import { wearTheme } from "./sweep";
import { tale } from "./tales";
import "./secrets.css";

/** Its paper, its hills, its line, its accent: the colours of styles.css, given here because each plate shows its own. */
const PLATE: Record<ThemeId, [paper: string, hill: string, line: string, accent: string, moon: string]> = {
  nocturne: ["#0e0e11", "#1d1d22", "#f2ede4", "#d7263c", "#f2ede4"],
  bloodmoon: ["#12080a", "#2c171c", "#f6e7e0", "#d42039", "#f0707e"],
  eclipse: ["#060608", "#1c1c21", "#edeff4", "#f39e50", "#f39e50"],
  ivory: ["#f4eee1", "#d3c8b2", "#1e1915", "#bc1d33", "#1e1915"],
  verdigris: ["#0a100f", "#1d2927", "#ebeee2", "#279075", "#ebeee2"],
  frost: ["#090d16", "#1c2537", "#e7edf7", "#7099e6", "#c9dcfa"],
};

/** The night of each theme, engraved small. */
function Plate({ id, sealed }: { id: ThemeId; sealed: boolean }) {
  const [paper, hill, line, accent, moon] = PLATE[id];
  const rays = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    const r = i % 3 ? 27 : 33;
    return `M${(80 + Math.cos(a) * 22).toFixed(1)} ${(42 + Math.sin(a) * 22).toFixed(1)}L${(80 + Math.cos(a) * r).toFixed(1)} ${(42 + Math.sin(a) * r).toFixed(1)}`;
  }).join("");
  const house = "M0 78L16 72 28 76 34 74V63L38 52 42 63V68H47V60L50 54 53 60V68H58V56L63 42 68 56V74L84 78 104 71 124 77 144 70 160 74V101H0Z";
  if (sealed)
    return (
      <svg viewBox="0 0 160 100" className="theme-plate" aria-hidden="true">
        <g className="etch">
          <circle cx="80" cy="42" r="20" />
          <path d={house} />
        </g>
        <g transform="translate(62 32)">
          <path d="M18 0C23 1 25 4 29 5C34 7 35 11 35 16C36 20 38 23 35 28C33 33 29 33 25 35C21 38 15 37 11 35C6 34 3 31 1 26C-1 22 1 18 1 13C1 8 5 6 9 4C12 1 14 0 18 0Z" fill="#7c1424" stroke="#d7263c" strokeWidth=".9" />
          <circle cx="18" cy="18" r="11.5" fill="none" stroke="#d7263c" strokeWidth=".9" />
          <path d="M18 11.500A3.6 3.6 0 0 1 20 18.200L21.2 25H14.800L16 18.200A3.6 3.6 0 0 1 18 11.500Z" fill="#0b0b0d" />
        </g>
      </svg>
    );
  return (
    <svg viewBox="0 0 160 100" className="theme-plate" aria-hidden="true">
      <rect width="160" height="100" fill={paper} />
      {id === "eclipse" ? (
        <>
          <path d={rays} stroke={moon} strokeWidth=".9" />
          <circle cx="80" cy="42" r="21" fill="#020202" stroke={line} strokeWidth=".9" />
        </>
      ) : (
        <>
          <g transform="translate(58 20) scale(.22)">
            <path d={moonEngraving(id === "ivory" ? 0.36 : id === "frost" ? 0.2 : id === "verdigris" ? 0.7 : 0.5, 26)} fill={moon} />
          </g>
          {id === "ivory" && <path d={rays} stroke="#a9843f" strokeWidth=".9" />}
        </>
      )}
      {id === "frost" && <path d="M22 16v10M17 21h10M18.5 17.500l7 7M25.5 17.500l-7 7M134 26v8M130 30h8M131.2 27.200l5.6 5.600M136.8 27.200l-5.6 5.600M116 12v6M113 15h6M44 34v6M41 37h6" stroke={line} strokeWidth=".8" strokeOpacity=".75" />}
      <path d={house} fill={hill} stroke={line} strokeWidth="1" strokeLinejoin="round" />
      <path d="M36 66v7M40 62v11M44 71v7M56 71v6M61 58v16M65 58v17M10 80v20M20 78v22M30 80v20M72 80v20M90 80v20M100 77v23M110 78v22M120 80v20M136 78v22M148 74v26" stroke={line} strokeWidth=".6" strokeOpacity=".35" />
      <path d="M61.5 52h3v5h-3zM36.8 60h2.400v4h-2.400z" fill={accent} />
      <path d="M0 97.500H160" stroke={accent} strokeWidth="5" />
    </svg>
  );
}

/** Settings: the themes, the ones already earned to be worn, the others under their seal. */
export function ThemeChoice() {
  const t = useT();
  const { theme, lang } = usePrefs();
  const { data } = useReliquary();
  const [asked, setAsked] = useState<ThemeId | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const state = (id: ThemeId) => data?.themes.find((x) => x.id === id);
  // The one worn is always allowed: a red moon from before the reliquary stays.
  const open = (id: ThemeId) => id === "nocturne" || id === theme || !!state(id)?.open;
  const need = (id: ThemeId) => {
    const s = state(id);
    const name = t(`theme.${id}`);
    if (!s) return t("theme.sealed");
    if (s.level) return t("theme.needLevel", { name, n: s.level });
    const relic = data?.relics.find((r) => r.id === s.relic);
    return relic && !relic.secret ? t("theme.needRelic", { name, relic: tale(relic.id, lang).name }) : t("theme.needSecret", { name });
  };
  const pick = (id: ThemeId) => {
    if (!open(id)) return sound.play("stone"), setAsked(id);
    setAsked(null);
    wearTheme(id);
  };
  const keys = (e: KeyboardEvent) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const all = [...box.current!.querySelectorAll<HTMLElement>("[role=radio]")];
    all[(all.indexOf(document.activeElement as HTMLElement) + d + all.length) % all.length]!.focus();
  };
  return (
    <div className="row py-4">
      <p className="text-[15px] text-ivory-100" id="theme-choice">
        {t("theme.title")}
      </p>
      <div ref={box} role="radiogroup" aria-labelledby="theme-choice" onKeyDown={keys} className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
        {THEME_IDS.map((id) => {
          const ok = open(id);
          const on = id === theme;
          return (
            <button key={id} type="button" role="radio" aria-checked={on} aria-disabled={!ok} tabIndex={on ? 0 : -1} onClick={() => pick(id)} onFocus={() => !ok && setAsked(id)} className="theme-card group text-left">
              <Plate id={id} sealed={!ok} />
              <span className={`mt-2 flex items-center gap-2 text-[14.5px] ${on ? "font-semibold text-ivory-50" : ok ? "text-ivory-200" : "text-ivory-400"}`}>
                {on && <span className="size-2 shrink-0 rounded-full bg-crimson-500" aria-hidden="true" />}
                {t(`theme.${id}`)}
              </span>
              {!ok && <span className="sr-only">{need(id)}</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-3 min-h-10 text-sm text-ivory-400" aria-hidden="true">
        {asked && !open(asked) && need(asked)}
      </p>
    </div>
  );
}
