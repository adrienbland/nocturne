import { useEffect, useRef } from "react";
import { useT, type MessageKey } from "../../i18n";
import type { Source } from "./source";

/** "muscle:3" → "Muscle 3". */
export function useNetName() {
  const t = useT();
  return (id: string) => {
    const [k, n] = id.split(":");
    return `${t(`lab.net.${k}` as MessageKey)}${n ? ` ${n}` : ""}`;
  };
}

/** The network of the watched agent: ivory when a neuron says yes, crimson when it says no, brighter links when they carry something. */
export function NetView({ source, label }: { source: Source | null; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const name = useNetName();
  const names = useRef(name);
  names.current = name;
  useEffect(() => {
    const c = ref.current;
    if (!c || !source) return;
    let raf = 0;
    let seen = true;
    let frame = 0;
    let smooth = new Float32Array(0);
    let calm = 0;
    const io = new IntersectionObserver(([e]) => ((seen = !!e?.isIntersecting), (calm = 0), seen && !raf && (raf = requestAnimationFrame(paint))));
    io.observe(c);
    let shown: unknown = null;
    function paint() {
      const cur = source!.cur;
      // The same thought twice in a row: the drawing settles, then waits for the next picture.
      calm = cur === shown ? calm + 1 : 0;
      shown = cur;
      raf = seen && !document.hidden && calm < 60 ? requestAnimationFrame(paint) : 0;
      if (frame++ % 2 || !c) return;
      const net = cur?.net;
      if (!net) return;
      const dpr = Math.min(2, devicePixelRatio || 1);
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) ((c.width = Math.round(w * dpr)), (c.height = Math.round(h * dpr)));
      const g = c.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const { sizes, acts, weights, inputs, outputs } = net;
      if (smooth.length !== acts.length) smooth = acts.slice();
      for (let i = 0; i < acts.length; i++) smooth[i]! += (acts[i]! - smooth[i]!) * 0.35;
      const last = sizes.length - 1;
      const padL = Math.min(118, w * 0.3);
      const padR = Math.min(104, w * 0.27);
      const X = (l: number) => padL + (l / last) * (w - padL - padR);
      const Y = (l: number, i: number) => {
        const n = sizes[l]!;
        const gap = Math.min((h - 20) / n, l === last ? 44 : 30);
        return h / 2 + (i - (n - 1) / 2) * gap;
      };
      const offs: number[] = [];
      sizes.reduce((o, s) => (offs.push(o), o + s), 0);
      g.lineCap = "round";
      let k = 0;
      for (let l = 1; l <= last; l++)
        for (let j = 0; j < sizes[l]!; j++) {
          k++;
          for (let i = 0; i < sizes[l - 1]!; i++) {
            const v = weights[k++]!;
            const flow = v * smooth[offs[l - 1]! + i]!;
            const m = Math.min(1, Math.abs(flow) * 0.55);
            const still = Math.min(0.1, Math.abs(v) * 0.03);
            if (m + still < 0.03) continue;
            g.strokeStyle = flow >= 0 ? `rgba(242,237,227,${still + m * 0.7})` : `rgba(232,72,92,${still + m * 0.85})`;
            g.lineWidth = 0.5 + m * 2;
            const x1 = X(l - 1);
            const x2 = X(l);
            const y1 = Y(l - 1, i);
            const y2 = Y(l, j);
            g.beginPath();
            g.moveTo(x1, y1);
            g.bezierCurveTo((x1 + x2) / 2, y1, (x1 + x2) / 2, y2, x2, y2);
            g.stroke();
          }
        }
      for (let l = 0; l <= last; l++) {
        const n = sizes[l]!;
        const r = Math.max(2.4, Math.min(8, ((h - 20) / n) * 0.36));
        for (let i = 0; i < n; i++) {
          const v = Math.max(-1, Math.min(1, smooth[offs[l]! + i]!));
          const x = X(l);
          const y = Y(l, i);
          g.fillStyle = "#17171A";
          g.strokeStyle = "#54545C";
          g.lineWidth = 1;
          g.beginPath();
          g.arc(x, y, r, 0, 7);
          g.fill();
          g.stroke();
          g.fillStyle = v >= 0 ? "#F2EDE3" : "#E8485C";
          g.beginPath();
          g.arc(x, y, r * Math.sqrt(Math.abs(v)), 0, 7);
          g.fill();
          const text = l === 0 ? inputs[i] : l === last ? outputs[i] : undefined;
          const room = Math.min((h - 20) / n, 30);
          if (!text) continue;
          // Long lists: one name out of two or three, never on top of each other.
          const every = Math.ceil(12.5 / room);
          if (i % every) continue;
          g.font = `${room < 13 ? 11 : 12}px Archivo, sans-serif`;
          g.textBaseline = "middle";
          g.textAlign = l === 0 ? "right" : "left";
          g.fillStyle = Math.abs(v) > 0.35 ? "#E6DFD1" : "#9A958D";
          g.fillText(names.current(text), l === 0 ? x - r - 7 : x + r + 7, y, l === 0 ? padL - r - 9 : padR - r - 9);
        }
      }
    }
    raf = requestAnimationFrame(paint);
    const off = source.onPicture(() => {
      if (raf || !seen || document.hidden) return;
      calm = 0;
      raf = requestAnimationFrame(paint);
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [source]);
  return <canvas ref={ref} role="img" aria-label={label} className="block h-[320px] w-full" />;
}
