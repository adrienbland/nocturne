import type { LabFamily, LabRecipe } from "@nocturne/shared";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { sparks } from "../../realm/air/touch";
import { calm } from "../api";
import { useNear } from "../near";

export type Sign = "working" | "trained" | "ready" | "short" | "empty";
interface Figure {
  /** The size of its patch of sky, and where it hangs on a wide screen. */
  w: number;
  h: number;
  at: [number, number];
  name: [number, number];
  stars: Record<string, [number, number]>;
  lines: string[];
  /** What the ancients would have seen there, barely engraved. */
  ghost: string;
}

/** Six constellations, one for each area. The stars sit on the drawing they are named after. */
export const SKY: Record<LabFamily, Figure> = {
  server: {
    w: 460,
    h: 640,
    at: [0, 0],
    name: [230, 622],
    stars: {
      "alert-sort": [230, 40],
      "portal-odd": [105, 108],
      "machine-odd": [355, 108],
      command: [230, 176],
      "log-odd": [82, 246],
      rule: [378, 246],
      "memory-ahead": [230, 316],
      "disk-full": [82, 390],
      "heat-ahead": [378, 390],
      "container-memory": [230, 478],
    },
    lines: ["alert-sort portal-odd command machine-odd alert-sort", "portal-odd log-odd memory-ahead rule machine-odd", "command log-odd", "command rule", "log-odd disk-full container-memory heat-ahead rule", "disk-full memory-ahead heat-ahead"],
    ghost: "M230 12 92 86 58 246v170l172 116 172-116V246L368 86ZM230 12v164M58 246h344M58 416h344M230 316v216M200 532h60v34h-60ZM176 566h108",
  },
  school: {
    w: 370,
    h: 310,
    at: [462, 0],
    name: [185, 292],
    stars: { "file-sort": [66, 46], quiz: [185, 84], cards: [304, 46], "mail-sort": [66, 166], sheet: [185, 208], "task-time": [304, 166] },
    lines: ["file-sort quiz cards task-time sheet mail-sort file-sort", "quiz sheet"],
    ghost: "M185 70C150 34 96 22 36 30v150c60-8 114 4 149 40 35-36 89-48 149-40V30C274 22 220 34 185 70ZM185 70v150M60 62c40-2 74 6 100 24M60 92c40-2 74 6 100 24M310 62c-40-2-74 6-100 24M310 92c-40-2-74 6-100 24",
  },
  money: {
    w: 290,
    h: 310,
    at: [830, 0],
    name: [145, 292],
    stars: { receipt: [145, 40], "spending-sort": [68, 132], "spending-odd": [222, 132], "spending-ahead": [145, 212] },
    lines: ["spending-sort receipt spending-odd", "receipt spending-ahead"],
    ghost: "M145 22v206M54 60h182M60 60 30 146h76L68 60M230 60l-38 86h76L222 60M30 146c6 28 70 28 76 0M192 146c6 28 70 28 76 0M112 228h66l12 18H100Z",
  },
  notes: {
    w: 350,
    h: 330,
    at: [452, 310],
    name: [120, 312],
    stars: { "folder-sort": [264, 44], capture: [160, 104], name: [270, 158], "notes-search": [96, 214] },
    lines: ["folder-sort capture notes-search", "capture name folder-sort"],
    ghost: "M56 268C80 190 150 60 306 18 316 110 250 220 110 232M56 268 236 92M128 160l-8 52M166 118l8 88M208 84l24 78M262 56l24 40",
  },
  code: {
    w: 150,
    h: 330,
    at: [806, 310],
    name: [75, 312],
    stars: { commit: [75, 66], review: [75, 196] },
    lines: ["commit review"],
    ghost: "M44 34 6 140l38 106M106 34l38 106-38 106M94 60 56 220",
  },
  words: {
    w: 160,
    h: 330,
    at: [960, 310],
    name: [80, 312],
    stars: { english: [80, 66], reply: [80, 196] },
    lines: ["english reply"],
    ghost: "M10 60h140v150H10ZM10 60l70 66 70-66M10 210l52-98M150 210l-52-98M56 226l-20 26 44-26",
  },
};
export const FAMILIES = Object.keys(SKY) as LabFamily[];

const SPIKE = "M0-14 2.600-2.600 14 0 2.600 2.600 0 14-2.600 2.600-14 0-2.600-2.600Z";
/** What is known shines, what is ready is lit, what waits is only traced: its ring fills with the examples. */
export function Star({ sign, part = 0 }: { sign: Sign; part?: number }) {
  return (
    <svg viewBox="-22 -22 44 44" className="lab-star-sign" data-sign={sign} aria-hidden="true">
      {(sign === "trained" || sign === "working") && (
        <>
          <circle r="20" className="lab-star-halo" />
          <path d={SPIKE} transform="rotate(45) scale(.72)" fill="#9fb8e6" />
          <path d={SPIKE} transform="scale(1.35)" fill="#fffaf0" />
        </>
      )}
      {sign === "working" && (
        <g className="lab-star-moon">
          <ellipse rx="19" ry="7" transform="rotate(-24)" fill="none" stroke="#e2cd9f" strokeWidth="1.600" />
        </g>
      )}
      {sign === "ready" && <path d={SPIKE} fill="#e9eefb" />}
      {sign === "short" && (
        <>
          <circle r="8" fill="#0c1424" stroke="rgb(190 212 255 / .4)" strokeWidth="2" strokeDasharray="1.500 2.700" />
          <circle r="8" fill="none" stroke="#e2cd9f" strokeWidth="2.400" pathLength="100" strokeDasharray={`${Math.max(3, part * 100)} 100`} transform="rotate(-90)" />
        </>
      )}
      {sign === "empty" && <path d={SPIKE} transform="scale(.72)" fill="#0c1424" stroke="rgb(190 212 255 / .62)" strokeWidth="1.800" />}
    </svg>
  );
}

/** The ideas already learned the last time one looked: a new one lights up in front of you. */
const KEPT = "nocturne.lab.sky";
function useNewStars(known: string[]) {
  const [fresh, setFresh] = useState<string[]>([]);
  const key = known.join(" ");
  useEffect(() => {
    try {
      const old = localStorage.getItem(KEPT);
      const now = key ? key.split(" ") : [];
      if (old !== null) setFresh(now.filter((id) => !old.split(" ").includes(id)));
      localStorage.setItem(KEPT, key);
    } catch {
      /* without a memory, no star is new */
    }
  }, [key]);
  return fresh;
}

export interface Shown {
  r: LabRecipe;
  name: string;
  sign: Sign;
  part: number;
  /** Answers the search and the filter. */
  on: boolean;
}
/** Everything a model could learn here, as a chart of the sky. */
export function Atlas({ all, family, first, onFamily, onOpen, onLook }: { all: Shown[]; family: LabFamily | "all"; first: string[]; onFamily: (f: LabFamily | "all") => void; onOpen: (id: string) => void; onLook: (id: string | null) => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const near = useNear(box);
  const fresh = useNewStars(all.filter((s) => s.sign === "trained" || s.sign === "working").map((s) => s.r.id));
  useEffect(() => {
    if (!fresh.length || calm()) return;
    const at = fresh.map((id, i) =>
      window.setTimeout(() => {
        const b = box.current?.querySelector(`[data-id="${id}"] svg`)?.getBoundingClientRect();
        if (b && b.top > 0 && b.bottom < innerHeight) sparks(b.x + b.width / 2, b.y + b.height / 2, ["#fffaf0", "#e2cd9f", "#9fb8e6"], 18);
      }, 900 + i * 260),
    );
    return () => at.forEach(clearTimeout);
  }, [fresh]);
  return (
    <div ref={box} className="lab-sky" data-near={near || undefined} data-one={family !== "all" || undefined}>
      <span className="lab-sky-grid" aria-hidden="true" />
      {FAMILIES.map((f, n) => {
        const c = SKY[f];
        const list = all.filter((s) => s.r.family === f);
        const place = (id: string) => c.stars[id] ?? [c.w / 2, c.h / 2];
        const done = list.filter((s) => s.sign === "trained" || s.sign === "working").length;
        return (
          <section key={f} className="lab-cons" data-f={f} data-on={family === f || undefined} data-off={(family !== "all" && family !== f) || !list.some((s) => s.on) || undefined} style={{ "--w": c.w, "--h": c.h, "--x": c.at[0], "--y": c.at[1], "--n": n } as CSSProperties} aria-label={t(`md.f.${f}` as MessageKey)}>
            <svg viewBox={`0 0 ${c.w} ${c.h}`} className="lab-cons-lines" aria-hidden="true">
              <path d={c.ghost} className="lab-cons-ghost" />
              {c.lines.map((l) => (
                <path
                  key={l}
                  pathLength="1"
                  d={l
                    .split(" ")
                    .map((id, i) => `${i ? "L" : "M"}${place(id).join(" ")}`)
                    .join("")}
                />
              ))}
            </svg>
            <ul>
              {list.map((s) => (
                <li key={s.r.id} style={{ left: `${(place(s.r.id)[0] / c.w) * 100}%`, top: `${(place(s.r.id)[1] / c.h) * 100}%` }}>
                  <button
                    data-id={s.r.id}
                    className="lab-star"
                    data-off={!s.on || undefined}
                    data-first={first.includes(s.r.id) || undefined}
                    data-new={fresh.includes(s.r.id) || undefined}
                    onClick={() => onOpen(s.r.id)}
                    onPointerEnter={() => onLook(s.r.id)}
                    onPointerLeave={() => onLook(null)}
                    onFocus={() => onLook(s.r.id)}
                    onBlur={() => onLook(null)}
                  >
                    <Star sign={s.sign} part={s.part} />
                    <span className="lab-star-name">{s.name}</span>
                    <span className="sr-only">{t(`md.i.state.${s.sign}` as MessageKey, { p: Math.min(99, Math.round(s.part * 100)) })}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button className="lab-cons-name" style={{ left: `${(c.name[0] / c.w) * 100}%`, top: `${(c.name[1] / c.h) * 100}%` }} aria-pressed={family === f} onClick={() => onFamily(family === f ? "all" : f)}>
              {t(`md.f.${f}` as MessageKey)}
              <span className="num">{`${done} / ${list.length}`}</span>
            </button>
          </section>
        );
      })}
    </div>
  );
}
