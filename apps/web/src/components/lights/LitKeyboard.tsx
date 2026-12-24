import type { LightEffect, LightMessage, LightPicture } from "@nocturne/shared";
import { useEffect, useRef } from "react";
import { reducedMotion } from "../../lib/transition";
import { KEYS } from "../learn/typing/keyboard";
import { LightLine } from "./line";
import { colourOf, luma, span, UPPER } from "./render";

const U = 60;
const GAP = 5;
const ALL = [...UPPER, ...KEYS].map((k) => {
  const label = "label" in k && k.label ? k.label : "base" in k ? (/[a-z]/.test(k.base ?? "") ? k.shift : k.base) : "";
  return { code: k.code, x: k.x * U + GAP / 2, y: (k.row + 1) * U + (k.row < 0 ? 0 : 10) + GAP / 2, w: k.w * U - GAP, label: label?.trim() ?? "" };
});
const NIGHT: LightPicture = { keys: {}, base: "#000000" };

/** The keyboard as it is lit now. Drawn without React; nothing runs between two messages. */
export function LitKeyboard({ label, onLit }: { label: string; onLit?: (lit: boolean) => void }) {
  const box = useRef<SVGSVGElement>(null);
  const lit = useRef(onLit);
  lit.current = onLit;
  useEffect(() => {
    const svg = box.current!;
    const caps = ALL.map((k) => ({ code: k.code, light: svg.querySelector<SVGRectElement>(`[data-k="${k.code}"]`)!, text: svg.querySelector<SVGTextElement>(`[data-t="${k.code}"]`) }));
    let picture = NIGHT;
    let effect: { e: LightEffect; from: number } | null = null;
    let raf = 0;
    const draw = () => {
      raf = 0;
      const t = effect ? performance.now() - effect.from : 0;
      if (effect && t >= span(effect.e)) effect = null;
      for (const c of caps) {
        const colour = colourOf(c.code, picture, effect?.e ?? null, t);
        c.light.setAttribute("fill", colour);
        // A lamp that is off shows the key, not a black hole.
        const l = luma(colour);
        c.light.setAttribute("fill-opacity", String(Math.min(1, l * 6)));
        c.text?.setAttribute("fill", l > 0.42 ? "#0E0E10" : l > 0.03 ? "#F2EDE3" : "#858078");
      }
      if (effect && !document.hidden) raf = requestAnimationFrame(draw);
    };
    const line = new LightLine({
      watch: (m: LightMessage) => {
        if ("off" in m) picture = NIGHT;
        else if ("flash" in m || "wave" in m) {
          // Less motion: a wave is not drawn, a flash is only a colour that comes and goes.
          if (!("wave" in m && reducedMotion())) effect = { e: m, from: performance.now() };
        } else picture = m;
        lit.current?.(!("off" in m));
        if (!raf) raf = requestAnimationFrame(draw);
      },
    });
    draw();
    return () => {
      line.close();
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <svg ref={box} viewBox={`0 0 ${15 * U} ${6 * U + 10}`} className="num block w-full select-none" role="img" aria-label={label}>
      {ALL.map((k) => (
        <g key={k.code}>
          <rect x={k.x} y={k.y + 3} width={k.w} height={U - GAP - 3} rx="7" fill="#0a0a0c" />
          <rect x={k.x} y={k.y} width={k.w} height={U - GAP - 4} rx="7" fill="#1D1D21" />
          <rect data-k={k.code} x={k.x} y={k.y} width={k.w} height={U - GAP - 4} rx="7" fillOpacity="0" />
          {k.label && (
            <text data-t={k.code} x={k.x + k.w / 2} y={k.y + 31} textAnchor="middle" fontSize={k.label.length > 2 ? 12.5 : 19} fontWeight="600" fill="#858078">
              {k.label}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
