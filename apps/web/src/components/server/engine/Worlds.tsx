import type { GameKind } from "@nocturne/shared";
import { memo, useLayoutEffect, useRef, type ReactNode } from "react";
import { calmMotion } from "../../../lib/transition";
import { BRASS, IRON } from "./pieces";

/*
 * Behind the gate, the world of a game: its country in ten shapes, wide of 600, its ground at 200.
 * A gate shows the middle of it, the page of a server all of it. The same evening light everywhere,
 * so that the gates stand side by side; what tells them apart is what grows there.
 */
const G = 200;
const line = { stroke: "#0d0b10", strokeWidth: 2.4, strokeLinejoin: "round", strokeLinecap: "round" } as const;

/** Hills of square steps, as (x, height) pairs. */
const steps = (list: [number, number][]) => `M0 ${G + 40}${list.map(([x, h], i) => `L${x} ${i ? G - list[i - 1]![1] : G - h}L${x} ${G - h}`).join("")}L600 ${G - list.at(-1)![1]}L600 ${G + 40}Z`;
const Pine = ({ x, y = G, s = 1, c = "#1c3b37" }: { x: number; y?: number; s?: number; c?: string }) => <path transform={`translate(${x} ${y}) scale(${s})`} d="M0-62 13-40H7L18-20H10L22 0H-22L-10-20H-18L-7-40H-13Z" fill={c} {...line} />;
const Palm = ({ x, s = 1 }: { x: number; s?: number }) => (
  <g transform={`translate(${x} ${G}) scale(${s})`} {...line}>
    <path d="M-5 0C-3-26 2-46 10-66L16-63C10-44 5-24 5 0Z" fill="#7b5a3a" />
    <path d="M12-66C-2-84-22-82-32-68-18-70-6-68 12-64ZM12-66C6-88-8-100-24-98-10-90 2-80 12-64ZM14-66C28-86 46-84 54-70 42-72 30-70 14-64ZM14-66C22-92 36-98 50-94 36-86 26-78 14-64Z" fill="#3f7a55" />
  </g>
);

const LAND: Record<GameKind, { sky: string; ground: string; far: ReactNode; near: ReactNode }> = {
  minecraft: {
    sky: "#5d83ad",
    ground: "#4f7f3c",
    far: (
      <>
        <rect x="322" y="34" width="32" height="32" fill="#ffe9a8" />
        <path d="M130 60h54v-12h42v12h30v14H130ZM430 44h48v-10h40v10h26v12H430Z" fill="#cfdae6" className="e-world-air" />
        <path d={steps([[0, 60], [50, 84], [104, 58], [168, 40], [236, 66], [286, 92], [338, 70], [404, 50], [470, 82], [540, 60]])} fill="#3d6a56" />
      </>
    ),
    near: (
      <>
        <path d={steps([[0, 24], [92, 12], [232, 0], [380, 14], [500, 30]])} fill="#4f7f3c" {...line} />
        <path d={`M232 ${G}H380V${G + 40}H232Z`} fill="#6b4a30" {...line} />
        <path d={`M232 ${G}H380V${G + 9}H366v6h-18v-6h-32v8h-22v-8h-34v5h-14v-5Z`} fill="#5f9446" />
        <g {...line}>
          <path d={`M226 ${G}v-30h10v30Z`} fill="#6b4a30" />
          <path d={`M206 ${G - 70}h50v40h-50Z`} fill="#2f5f33" />
          <path d={`M352 ${G - 14}v-44h52v44Z`} fill="#9b7a4d" />
          <path d={`M344 ${G - 58}v-12h12v-12h44v12h12v12Z`} fill="#5a3c25" />
          <path d={`M364 ${G - 48}h12v12h-12Z`} fill="#ffd98a" />
          <path d={`M384 ${G - 14}v-26h12v26Z`} fill="#3a2618" />
        </g>
      </>
    ),
  },
  palworld: {
    sky: "#4d9aa0",
    ground: "#6f9a4e",
    far: (
      <>
        <circle cx="250" cy="66" r="22" fill="#fff1c4" />
        <path d="M120 56c14-16 40-14 48 0 16-4 26 6 24 16H104c-2-10 4-18 16-16ZM420 42c10-12 32-12 40 0 14-2 22 6 20 14h-74c-2-8 4-16 14-14Z" fill="#dcebe6" className="e-world-air" />
        <path d="M348 200C344 140 352 120 340 92 316 92 300 78 306 60 312 40 340 34 356 42 372 26 404 34 406 54 420 64 414 88 392 90 372 94 372 140 380 200Z" fill="#35736c" />
        <path d={`M0 ${G}C70 140 130 160 210 176 300 130 380 150 460 168 520 150 560 150 600 160V${G + 40}H0Z`} fill="#4b8a6a" />
      </>
    ),
    near: (
      <>
        <path d={`M0 186C120 170 220 198 320 194 420 190 520 180 600 190V${G + 40}H0Z`} fill="#7ea653" {...line} />
        <Palm x={228} s={0.95} />
        <Palm x={96} s={1.2} />
        <Palm x={500} s={1.1} />
        <g transform="translate(356 190)" {...line}>
          <path d="M-10 6v10M10 6v10" />
          <path d="M-24-6c-6-10 2-20 10-18 4-8 18-8 22 0 10-2 18 8 12 18 4 8-6 14-14 12H-10C-20 8-28 2-24-6Z" fill="#f2ead8" />
          <path d="M14-12c10-4 18 4 14 14-6 6-16 4-18-4Z" fill="#c9a98a" />
          <path d="M20-4h.1" strokeWidth="4" />
        </g>
      </>
    ),
  },
  ark: {
    sky: "#a2553a",
    ground: "#5b5a34",
    far: (
      <>
        <circle cx="262" cy="118" r="34" fill="#ffd58a" />
        <path d="M368 24 380 40 376 176H360L356 40Z" fill="#33242c" {...line} />
        <path d="M368 24V-20" stroke="#ff8b6a" strokeWidth="7" opacity=".7" />
        <path d="M368 52V150" stroke="#ff8b6a" strokeWidth="3" strokeDasharray="10 7" />
        <path d={`M0 ${G}V150L60 120 110 160 170 130 240 176 330 160 420 130 480 156 540 116 600 150V${G + 40}H0Z`} fill="#6d3a34" />
      </>
    ),
    near: (
      <>
        <path
          d="M196 200v-22c-14-2-26 4-40 10 10-18 24-26 42-28 16-10 38-8 50 2 8-18 12-36 22-46 8-8 22-6 24 2l-16 6c-10 8-10 34-18 52-4 8-10 12-16 14v10h-10v-10h-22v10Z"
          fill="#2c3b34"
          {...line}
        />
        <path d={`M0 190C140 202 260 196 340 200 440 204 520 188 600 194V${G + 40}H0Z`} fill="#5b5a34" {...line} />
        <path d="M400 200c-4-22-20-30-34-28 14 4 22 12 26 28-8-10-20-12-30-8 14 0 24 6 38 8 2-20 14-30 30-28-12 4-20 14-22 28Z" fill="#3f6a3c" {...line} />
        <Palm x={92} s={1.25} />
        <Palm x={520} s={1.1} />
      </>
    ),
  },
  valheim: {
    sky: "#2c4a63",
    ground: "#38505a",
    far: (
      <>
        <path d="M-10 70C120 20 240 52 330 26 420 4 520 40 610 14" fill="none" stroke="#7fa7a5" strokeWidth="9" opacity=".5" />
        <path d="M230 44C250 70 300 70 322 100M420 18C408 44 440 60 430 84" fill="none" stroke="#7fa7a5" strokeWidth="5" opacity=".42" />
        <circle cx="352" cy="74" r="17" fill="#e9eef0" />
        <path d={`M0 ${G}V140L70 90 118 134 176 104 236 160 330 128 400 164 470 100 530 140 600 96V${G + 40}H0Z`} fill="#1f3a4c" />
        <path d="M70 90 88 107 74 112 62 104 54 106ZM470 100 486 112 472 120 458 114ZM176 104 194 121 178 124 164 116Z" fill="#dfe9ee" />
      </>
    ),
    near: (
      <>
        <path d={`M0 184H600V${G + 40}H0Z`} fill="#36617a" />
        <path d="M180 198h50M260 210h70M380 200h60M60 206h50M480 212h60" stroke="#8fb9c6" strokeWidth="2" opacity=".6" />
        <g className="e-world-sail" {...line}>
          <path d="M268 188V96" stroke="#5a3c25" strokeWidth="5" />
          <path d="M236 106C256 114 282 114 302 106 308 128 306 146 300 160 280 152 256 152 238 160 230 142 230 124 236 106Z" fill="#efe5cc" />
          <path d="M250 110c-4 14-4 32 0 45l12-2c-4-14-4-28 0-42ZM276 111c4 14 4 28 0 42l12 2c4-14 4-32 0-46Z" fill="#c2263c" stroke="none" />
          <path d="M206 160c2 10 6 14 14 16h96c10-2 14-10 14-22 6 0 10 6 6 14-6 20-20 28-36 28h-68c-18 0-34-14-26-36Z" fill="#6b452a" />
        </g>
        <path d={`M352 ${G + 40}C356 200 380 190 420 188 500 184 560 190 600 184V${G + 40}Z`} fill="#2f4d40" {...line} />
        <Pine x={394} y={192} s={1.05} />
        <Pine x={440} y={190} s={1.4} />
        <Pine x={520} y={188} s={1.2} />
        <Pine x={70} y={188} s={1.1} c="#234b44" />
        <Pine x={120} y={190} s={0.8} c="#234b44" />
      </>
    ),
  },
  terraria: {
    sky: "#4b7bb0",
    ground: "#7a5236",
    far: (
      <>
        <circle cx="236" cy="60" r="18" fill="#ffe28a" />
        <path d="M322 84c10-10 60-10 72 0-6 20-20 32-36 34-18-2-32-14-36-34Z" fill="#7a5236" {...line} />
        <path d="M318 86c14-14 66-14 80 0-20 6-60 6-80 0Z" fill="#5b9a45" {...line} />
        <path d="M100 40h60v10h-60ZM440 50h70v10h-70Z" fill="#d8e4ee" className="e-world-air" />
      </>
    ),
    near: (
      <>
        <path d={`M0 156H600V${G + 40}H0Z`} fill="#7a5236" {...line} />
        <path d="M0 156H600V166H0Z" fill="#5b9a45" />
        <path d="M262 156v34c14 12 60 12 76 2v-36Z" fill="#241a18" {...line} />
        <path d="M212 196h16v14h-16ZM372 184h20v12h-20ZM420 210h16v12h-16ZM120 200h18v12h-18ZM500 190h16v14h-16Z" fill="#e4b94f" {...line} strokeWidth="1.500" />
        <path d="M206 156v-30h8v30Z" fill="#6b452a" {...line} />
        <circle cx="210" cy="112" r="20" fill="#4d8a3f" {...line} />
        <path d="M296 178c0-14 26-14 26 0v14h-26Z" fill="#48a86b" {...line} />
      </>
    ),
  },
  rust: {
    sky: "#8b8670",
    ground: "#8a7450",
    far: (
      <>
        <circle cx="244" cy="80" r="26" fill="#f3e3b4" />
        <path d="M352 200 372 40 392 200M358 152h28M362 116h20M366 80h12M358 152 382 116M386 152 362 116" fill="none" stroke="#3a3a38" strokeWidth="4" />
        <path d="M372 40v-16" stroke="#c2263c" strokeWidth="4" />
        <path d={`M0 ${G}V160L90 128 160 164 230 146 310 176 420 150 510 128 600 156V${G + 40}H0Z`} fill="#6e6248" />
      </>
    ),
    near: (
      <>
        <path d={`M0 194C160 184 300 204 600 190V${G + 40}H0Z`} fill="#8a7450" {...line} />
        <g {...line}>
          <path d="M216 156h34v44h-34Z" fill="#b2492f" />
          <path d="M216 168h34M216 186h34" />
          <path d="M176 200c-4-22 8-36 26-34 14 4 18 20 16 34Z" fill="#6b6a62" />
          <path d="M412 196v-54h64v54Z" fill="#7b7f7a" />
          <path d="M404 142h80l-12-18h-54Z" fill="#9b5134" />
        </g>
      </>
    ),
  },
  satisfactory: {
    sky: "#b0703c",
    ground: "#5c4a3c",
    far: (
      <>
        <circle cx="300" cy="86" r="40" fill="#ffcf8a" />
        <path d="M356 60c10-14 26-10 30-24 12 6 8 24-4 28 0 0-14 4-26-4Z" fill="#5d4a44" className="e-world-air" />
        <path d={`M0 ${G}V160L110 140 200 168 310 150 420 170 600 140V${G + 40}H0Z`} fill="#7d4a30" />
      </>
    ),
    near: (
      <>
        <g {...line}>
          <path d="M340 200V72h22v128ZM372 200V96h20v104Z" fill="#5a5c60" />
          <path d="M340 88h22M372 112h20" stroke="#f0a03a" strokeWidth="6" />
          <path d="M392 200v-66l34 18v-18l34 18v-18l34 18v48Z" fill="#6e7074" />
          <path d="M404 168h20v14h-20ZM438 168h20v14h-20Z" fill="#ffd98a" />
          <path d="M150 174H330v10H150Z" fill="#33343a" />
          <path d="M176 184v18M236 184v18M300 184v18" strokeWidth="5" />
          <path d="M190 160h16v14h-16ZM240 160h16v14h-16ZM286 160h16v14h-16Z" fill="#f0a03a" />
        </g>
        <path d={`M0 200H600V${G + 40}H0Z`} fill="#5c4a3c" {...line} />
      </>
    ),
  },
  other: {
    sky: "#2a2036",
    ground: "#1d1826",
    far: (
      <>
        <path d="M300 30a80 80 0 1 1-1 0M300 56a54 54 0 1 1-1 0M300 82a28 28 0 1 1-1 0" fill="none" stroke="#a88fd0" strokeWidth="6" strokeDasharray="60 22" opacity=".7" />
        <circle cx="300" cy="110" r="13" fill="#efe5ff" />
        <path d="M120 60h.1M180 120h.1M210 40h.1M400 50h.1M430 130h.1M500 80h.1M60 110h.1M550 40h.1" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      </>
    ),
    near: <path d={`M0 200C160 186 260 204 340 198 440 190 520 200 600 194V${G + 40}H0Z`} fill="#1d1826" {...line} />,
  },
};

/** Those who are in there, a lamp in hand. */
function Folk({ n, square, at = 300 }: { n: number; square: boolean; at?: number }) {
  const shown = Math.min(n, 6);
  return (
    <>
      {Array.from({ length: shown }, (_, i) => {
        const x = at + (i - (shown - 1) / 2) * 25;
        const y = 222 + (i % 2) * 7;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <g className="e-folk" style={{ animationDelay: `${i * -0.7}s` }} {...line} strokeWidth="2">
              <circle cx="9" cy="-15" r="12" fill="url(#e-warm)" stroke="none" />
              {square ? <path d="M-6-37h12v12H-6ZM-6-25h12v15H-6ZM-5-10h4V0h-4ZM1-10h4V0H1Z" fill="#17141b" stroke="#ffd98a" strokeWidth="1" /> : <path d="M0-38a6 6 0 1 1-.1 0ZM-8 0-6-20C-5-26 5-26 6-20L8 0Z" fill="#17141b" stroke="#ffd98a" strokeWidth="1" />}
              <path d="M6-20 10-16" stroke="#17141b" />
              <circle cx="10" cy="-14" r="2.600" fill="#ffe9b4" stroke="none" />
            </g>
          </g>
        );
      })}
    </>
  );
}

export const Panorama = memo(function Panorama({ kind, players, on }: { kind: GameKind; players: number; on: boolean }) {
  const w = LAND[kind] ?? LAND.other;
  return (
    <svg viewBox="0 0 600 240" preserveAspectRatio="xMidYMax slice" className="e-panorama night" data-on={on || undefined} aria-hidden="true">
      <rect width="600" height="240" fill={w.sky} />
      {w.far}
      {w.near}
      <Folk n={players} square={kind === "minecraft"} />
      <rect className="e-world-night" width="600" height="240" fill="#09080c" />
    </svg>
  );
});

const HOLE = "M34 286V132C34 78 74 40 120 16 166 40 206 78 206 132V286Z";
/** Where each gate stood when one last looked: it moves from there. */
const stood = new Map<string, number>();
const OPEN: Record<string, number> = { running: 0.9, starting: 0.42, stopping: 0.3 };

/** The gate of a server: the grate up when it runs, half-way when it moves, down when it sleeps. */
export function Gate({ id, kind, state, players = 0, className = "" }: { id: string; kind: GameKind; state: string; players?: number; className?: string }) {
  const w = LAND[kind] ?? LAND.other;
  const open = OPEN[state] ?? 0;
  const grate = useRef<SVGGElement>(null);
  const clip = `e-gate-${id}`;
  useLayoutEffect(() => {
    const el = grate.current;
    if (!el) return;
    const was = stood.get(id);
    stood.set(id, open);
    el.style.transition = "none";
    el.style.transform = `translateY(${-270 * (was ?? open)}px)`;
    void el.getBoundingClientRect();
    el.style.transition = calmMotion() ? "none" : "";
    el.style.transform = `translateY(${-270 * open}px)`;
  }, [id, open]);
  return (
    <svg viewBox="0 0 240 300" className={`e-gate night ${className}`} data-state={state} data-shut={open === 0 || undefined} aria-hidden="true">
      <clipPath id={clip}>
        <path d={HOLE} />
      </clipPath>
      <path d="M8 296V130C8 62 60 22 120-2 180 22 232 62 232 130V296Z" transform="translate(0 6)" fill="#35343b" stroke="#0c0b0d" strokeWidth="3" />
      <path d="M8 262H34M8 222H34M8 182H34M8 142H34M12 104 38 114M30 66 54 82M62 34 78 54M206 262H232M206 222H232M206 182H232M206 142H232M228 104 202 114M210 66 186 82M178 34 162 54" stroke="#0c0b0d" strokeWidth="2.400" />
      <path d="M10 132C12 72 60 34 116 10" fill="none" stroke="#77747d" strokeWidth="2" transform="translate(2 4)" />
      <path d="M104 6 120-2 136 6 131 34 120 27 109 34Z" transform="translate(0 4)" fill="url(#e-brass)" stroke={BRASS.line} strokeWidth="2.400" />
      <g clipPath={`url(#${clip})`}>
        <g transform="translate(-180 46)">
          <rect x="190" y="-46" width="220" height="290" fill={w.sky} />
          {w.far}
          {w.near}
          <Folk n={players} square={kind === "minecraft"} />
        </g>
        <rect className="e-world-night" width="240" height="300" fill="#09080c" />
        <g className="e-eyes" fill="#ffcf6b">
          <path d="M96 196c6-8 14-8 18 0-6 5-13 5-18 0ZM126 196c4-8 12-8 18 0-5 5-12 5-18 0Z" />
          <path d="M105 191v10M135 191v10" stroke="#1a0d05" strokeWidth="2.600" />
        </g>
        <g ref={grate} className="e-grate">
          <path d="M52 0V276M76 0V276M100 0V276M124 0V276M148 0V276M172 0V276M196 0V276" stroke="#0c0b0d" strokeWidth="10" />
          <path d="M34 40H206M34 88H206M34 136H206M34 184H206M34 232H206" stroke="#0c0b0d" strokeWidth="10" />
          <path d="M52 0V272M76 0V272M100 0V272M124 0V272M148 0V272M172 0V272M196 0V272" stroke={IRON.mid} strokeWidth="5.500" />
          <path d="M34 40H206M34 88H206M34 136H206M34 184H206M34 232H206" stroke="#5e5c65" strokeWidth="5.500" />
          <path d="M46 268h12l-6 16ZM70 268h12l-6 16ZM94 268h12l-6 16ZM118 268h12l-6 16ZM142 268h12l-6 16ZM166 268h12l-6 16ZM190 268h12l-6 16Z" fill={IRON.lit} stroke="#0c0b0d" strokeWidth="2" />
        </g>
      </g>
      <path d={HOLE} fill="none" stroke="#0c0b0d" strokeWidth="4" />
      <path d="M0 286H240V300H0Z" fill="#45444b" stroke="#0c0b0d" strokeWidth="3" />
    </svg>
  );
}

const SKIN = ["#e3b28a", "#c98f63", "#8e5b3c", "#f0cda6", "#6b4630"];
const HAIR = ["#2c1b10", "#6b3a1d", "#c99a45", "#8c2f22", "#3b3b46", "#d9d2c4"];
const COAT = ["#3f7a55", "#5d83ad", "#a3152c", "#a98d5d", "#6d5a94", "#4d9aa0"];
/** The square face of a player: always the same one for the same name. */
export function Face({ name, size = 34 }: { name: string; size?: number }) {
  let h = 7;
  for (const c of name.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pick = <T,>(l: T[], by: number) => l[Math.floor(h / by) % l.length]!;
  const long = h % 3;
  return (
    <svg viewBox="0 0 8 8" width={size} height={size} className="shrink-0 rounded-[3px]" shapeRendering="crispEdges" aria-hidden="true">
      <rect width="8" height="8" fill={pick(SKIN, 3)} />
      <path d={long === 0 ? "M0 0H8V2H7V3H1V2H0Z" : long === 1 ? "M0 0H8V5H7V2H1V5H0Z" : "M0 0H8V2H5V3H4V2H2V3H0Z"} fill={pick(HAIR, 17)} />
      <path d="M1 4H3V5H1ZM5 4H7V5H5Z" fill="#fff" />
      <path d="M2 4H3V5H2ZM5 4H6V5H5Z" fill="#221a2c" />
      <path d="M3 6H5V7H3Z" fill="#7b3a2c" opacity=".7" />
      <path d="M0 7H8V8H0Z" fill={pick(COAT, 101)} />
    </svg>
  );
}
