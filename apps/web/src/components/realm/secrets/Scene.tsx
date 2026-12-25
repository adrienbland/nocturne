import type { Relic, RelicRarity } from "@nocturne/shared";
import { useEffect, useRef } from "react";
import { useT } from "../../../i18n";
import { usePrefs } from "../../../lib/prefs";
import { Drawing } from "../../hall/Drawing";
import { solid } from "../../hall/hero";
import { disc, fill, poly, rect, stroke, type G } from "../sanctuary/pen";
import { RelicArt } from "./RelicArt";
import { Gem } from "./Reliquary";
import { tale } from "./tales";
import "./scene.css";

/** How long it plays, in ms. */
export const LAST = 2900;

const GEM: Record<RelicRarity, string> = { pewter: "#a9bbd8", silver: "#d6e6ff", vermeil: "#ffc04d", blood: "#ff4560" };
const PLINTH = [-200, -20, 400, 190] as const;
/** The plinth it is set down on: a cushion, a capital, the start of a shaft. */
function drawPlinth(g: G) {
  const box: [number, number, number, number] = [-200, -20, 400, 190];
  const stone = { c: "#575363", lit: "#c9c4d6", dark: "#23202b" };
  solid(g, new Path2D("M-112 14C-138 10 -138 -12 -108 -12C-60 -2 60 -2 108 -12C138 -12 138 10 112 14C60 26 -60 26 -112 14Z"), { c: "#a51b32", lit: "#ff7f92", dark: "#4a0b16" }, { box, cut: 8 });
  for (const s of [-1, 1]) fill(g, disc(s * 122, 0, 9), "#e6c987", "#0a0a0c", 2.4);
  solid(g, rect(-138, 18, 276, 20), stone, { box, cut: 6 });
  solid(g, poly([-122, 38, 122, 38, 92, 66, -92, 66]), stone, { box, cut: 8 });
  solid(g, rect(-88, 66, 176, 110), stone, { box, cut: 18 });
  for (const x of [-56, -28, 0, 28, 56]) stroke(g, [x, 74, x, 172], "#23202b", 4);
  stroke(g, [-134, 28, 134, 28], "#e6c987", 3);
}
/** What bursts when it touches the cushion; over in a second and a half, then the canvas rests. */
function Sparks({ colour }: { colour: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    const [w, h] = [(c.width = innerWidth), (c.height = innerHeight)];
    const [x, y] = [w / 2, h * 0.42];
    const list = Array.from({ length: 90 }, (_, i) => ({ a: (i / 90) * Math.PI * 2 + Math.random(), v: (0.25 + Math.random() ** 2) * h * 0.95, r: 1.2 + Math.random() * 3, end: 0.7 + Math.random() * 0.8 }));
    const from = performance.now() + 620;
    let raf = requestAnimationFrame(function tick(now) {
      const u = (now - from) / 1000;
      g.clearRect(0, 0, w, h);
      if (u > 1.5) return;
      if (u > 0) {
        const f = Math.min(1, u / 0.5);
        g.globalAlpha = 1 - f;
        g.strokeStyle = colour;
        g.lineWidth = 16 * (1 - f) + 1;
        g.beginPath();
        g.arc(x, y, (1 - (1 - f) ** 3) * h * 0.46, 0, Math.PI * 2);
        g.stroke();
        for (const p of list) {
          if (u > p.end) continue;
          const d = p.v * (1 - Math.exp(-3 * u)) * 0.6;
          const [px, py] = [x + Math.cos(p.a) * d, y + Math.sin(p.a) * d + 150 * u * u];
          g.globalAlpha = 1 - u / p.end;
          g.fillStyle = p.r > 3 ? "#fff" : colour;
          g.beginPath();
          g.arc(px, py, p.r, 0, Math.PI * 2);
          g.fill();
        }
        g.globalAlpha = 1;
      }
      raf = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(raf);
  }, [colour]);
  return <canvas ref={ref} className="pointer-events-none fixed inset-0 size-full" aria-hidden="true" />;
}

/** The object comes out of the dark, turned by the light; its name is cut under it. */
export function Scene({ list, onEnd, hold = false }: { list: Relic[]; onEnd: () => void; hold?: boolean }) {
  const t = useT();
  const { lang } = usePrefs();
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (hold) return;
    const id = setTimeout(() => end.current(), LAST);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      end.current();
    };
    window.addEventListener("keydown", key, true);
    return () => (clearTimeout(id), window.removeEventListener("keydown", key, true));
  }, [hold]);
  const many = list.length > 1;
  // Three of them for a handful: the rarest in front.
  const order = ["pewter", "silver", "vermeil", "blood"];
  const front = [...list].sort((a, b) => order.indexOf(b.rarity) - order.indexOf(a.rarity)).slice(0, 3);
  const first = front[0]!;
  const { name } = tale(first.id, lang);
  return (
    <div className="relic-scene relic-found night" style={{ "--gem": GEM[first.rarity] } as never} role="status" onClick={() => end.current()}>
      <span className="relic-beam" aria-hidden="true" />
      <Sparks colour={GEM[first.rarity]} />
      <svg className="relic-rays" viewBox="-200 -200 400 400" aria-hidden="true">
        {Array.from({ length: 48 }, (_, i) => {
          const a = (i / 48) * Math.PI * 2;
          const r = i % 4 === 0 ? 196 : i % 2 ? 150 : 172;
          return <line key={i} x1={Math.cos(a) * 118} y1={Math.sin(a) * 118} x2={Math.cos(a) * r} y2={Math.sin(a) * r} />;
        })}
      </svg>
      <div className="relic-stage" data-many={many || undefined}>
        {front.map((r, i) => (
          <div key={r.id} className={`relic-comes at-${i}`}>
            <RelicArt id={r.id} as="etched" />
            <span className="relic-lit">
              <RelicArt id={r.id} />
            </span>
          </div>
        ))}
        <span className="relic-plinth" aria-hidden="true">
          <Drawing id="found-plinth" box={PLINTH} draw={drawPlinth} />
        </span>
      </div>
      <p className="relic-said">
        <span className="flex items-center justify-center gap-2 text-[15px] text-ivory-300">
          {!many && <Gem rarity={first.rarity} />}
          {many ? t("relics.title") : t("relics.given")}
        </span>
        <span className="relic-name display" data-text={many ? t("relics.givenMany", { n: list.length }) : name}>
          {many ? t("relics.givenMany", { n: list.length }) : name}
        </span>
        {many && <span className="voice mt-3 block text-ivory-300">{t("relics.givenManyText")}</span>}
      </p>
    </div>
  );
}
