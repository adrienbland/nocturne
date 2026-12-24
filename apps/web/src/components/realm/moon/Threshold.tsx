import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { usePrefs } from "../../../lib/prefs";
import { Lantern } from "../../rooms/lantern";
import { useLife } from "../alive";
import { disc, fill, hole, masonry, rng, shade, stroke, T, within, type G } from "../sanctuary/pen";
import { Path } from "./BalconyMoon";
import { Firmament } from "./Firmament";
import { lights } from "./heavens";
import { Moon } from "./Moon";
import { useTown } from "./place";
import "./moon.css";

/**
 * The gate of the citadel, closed, with the moon behind its bars. `open` swings it and walks
 * through: 1.2 s, a key or a click goes straight in. `tried` shakes it: the lock has said no.
 */
interface Gate {
  w: number;
  h: number;
  cx: number;
  /** Half of the opening, where its arch begins, its point. */
  a: number;
  spring: number;
  apex: number;
  floor: number;
}
const plan = (w: number, h: number): Gate => {
  const wide = w >= 760;
  const a = Math.round(wide ? Math.min(w * 0.34, h * 0.52, 500) : w / 2 - 22);
  const spring = Math.round(wide ? h * 0.47 : h * 0.4);
  return { w, h, cx: Math.round(w / 2), a, spring, apex: Math.max(wide ? -30 : 26, Math.round(spring - a * (wide ? 1.04 : 1.62))), floor: h - (wide ? 40 : 26) };
};
/** The left side of the arch, from its foot to its point. */
const side = (g: Gate, f: number, out = 0): [number, number] => {
  const [a, rise] = [g.a + out, g.spring - g.apex + out * 1.25];
  const p = [
    [-a, 0],
    [-a, -rise * 0.56],
    [-a * 0.42, -rise * 0.86],
    [0, -rise],
  ] as const;
  const q = 1 - f;
  const b = [q ** 3, 3 * q * q * f, 3 * q * f * f, f ** 3];
  return [b.reduce((s, v, i) => s + v * p[i]![0], 0), b.reduce((s, v, i) => s + v * p[i]![1], 0)];
};
/** Height of the arch over a place `x` from the middle (0 to −a). */
const over = (g: Gate, x: number) => {
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 18; i++) {
    const m = (lo + hi) / 2;
    if (side(g, m)[0] < x) lo = m;
    else hi = m;
  }
  return g.spring + side(g, lo)[1];
};
const vault = (g: Gate, out = 0) => {
  const p = new Path2D();
  p.moveTo(g.cx - g.a - out, g.h + 60);
  for (let i = 0; i <= 40; i++) ((q) => p.lineTo(g.cx + q[0], g.spring + q[1]))(side(g, i / 40, out));
  for (let i = 40; i >= 0; i--) ((q) => p.lineTo(g.cx - q[0], g.spring + q[1]))(side(g, i / 40, out));
  p.lineTo(g.cx + g.a + out, g.h + 60);
  p.closePath();
  return p;
};

/** The wall and its portal, lit from behind by the moon and from the sides by two lanterns. */
function wall(c: HTMLCanvasElement, p: Gate, red: boolean) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = Math.round(p.w * dpr);
  c.height = Math.round(p.h * dpr);
  const g = c.getContext("2d") as G;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const wide = p.w >= 760;
  masonry(g, 0, 0, p.w, p.h, { row: wide ? 42 : 30, seed: 8, fill: "#232227", line: "#0e0e10", lit: "#55535a", worn: 0.2 });
  shade(g, 0, 0, p.w, p.h * 0.6, "top", { gap: 3.2, w: 1.6, fade: 1.02, c: "#0b0b0d" });
  if (wide) {
    // The light of the two lanterns on the stone.
    for (const x of [p.cx - p.a - 128, p.cx + p.a + 128]) {
      const l = g.createRadialGradient(x, p.h * 0.5, 6, x, p.h * 0.5, 260);
      l.addColorStop(0, "rgba(238,138,58,.42)");
      l.addColorStop(0.4, "rgba(238,138,58,.12)");
      l.addColorStop(1, "rgba(238,138,58,0)");
      g.fillStyle = l;
      g.fillRect(x - 260, p.h * 0.5 - 260, 520, 520);
    }
  }
  // The stones of the arch: two rings of wedges.
  const band = wide ? 54 : 15;
  for (const [out, n, tone] of [
    [band, wide ? 19 : 17, "#2f2e34"],
    [band * 0.46, wide ? 27 : 23, "#3d3c43"],
  ] as const) {
    fill(g, vault(p, out), tone, "#0b0b0d", 2);
    within(g, vault(p, out), () => {
      for (let i = 0; i <= n; i++)
        for (const s of [1, -1]) {
          const [x, y] = side(p, i / n, -6);
          const [u, v] = side(p, i / n, out + 8);
          stroke(g, [p.cx + s * x, p.spring + y, p.cx + s * u, p.spring + v], "#0b0b0d", 1.6);
        }
      for (let y = p.spring + 34; y < p.h; y += wide ? 46 : 32) stroke(g, [p.cx - p.a - out - 6, y, p.cx - p.a + 6, y], "#0b0b0d", 1.6), stroke(g, [p.cx + p.a - 6, y, p.cx + p.a + out + 6, y], "#0b0b0d", 1.6);
      const r = rng(5);
      g.globalAlpha = 0.5;
      for (let i = 0; i < 260; i++) {
        const [x, y] = side(p, r(), r() * out);
        const s = r() < 0.5 ? 1 : -1;
        const down = r() < 0.5 ? r() * (p.h - p.spring) : 0;
        stroke(g, [p.cx + s * x, p.spring + (down || y), p.cx + s * x + 5, p.spring + (down || y) + 9], "#17161a", 0.9);
      }
      g.globalAlpha = 1;
    });
  }
  // The moon catches the inner edge.
  g.strokeStyle = red ? "#f0707f" : "#f2ede3";
  g.lineWidth = 2.4;
  g.stroke(vault(p, 0.6));
  g.strokeStyle = "rgba(242,237,227,.34)";
  g.lineWidth = 1;
  g.stroke(vault(p, band * 0.46));
  g.stroke(vault(p, band));
  hole(g, vault(p));
  // The doorstep, and the bars' light on it.
  const y = p.floor;
  fill(g, new Path2D(`M0 ${y}H${p.w}V${p.h}H0Z`), "#2b2a30");
  shade(g, 0, y, p.w, p.h - y, "bottom", { gap: 2.6, w: 1.3, c: "#0e0e10" });
  stroke(g, [p.cx - p.a, y + 0.5, p.cx + p.a, y + 0.5], red ? "#f0707f" : "#f2ede3", 1.8);
  g.globalAlpha = 0.24;
  for (let x = -p.a; x < p.a; x += 26) stroke(g, [p.cx + x, y + 1, p.cx + x * 1.07, p.h], T.bone, 3);
  g.globalAlpha = 1;
  fill(g, disc(p.cx, y + (p.h - y) / 2, 3), "#0b0b0d");
}

/** One leaf, hung on the left; the other is its mirror. */
function Leaf({ p, name }: { p: Gate; name: "left" | "right" }) {
  const d = useMemo(() => {
    const gap = p.a > 300 ? 34 : 24;
    const n = Math.floor(p.a / gap);
    const step = p.a / n;
    const rails = [p.spring + 6, p.spring + 40, p.floor - 86, p.floor - 16].map((y) => y);
    let bars = "";
    let heads = "";
    let hoops = "";
    for (let i = 0; i <= n; i++) {
      const x = i * step;
      const top = over(p, x - p.a) + (i === n ? 10 : 24);
      bars += `M${x.toFixed(1)} ${top.toFixed(1)}V${p.floor - 4}`;
      if (i && i < n) heads += `M${x.toFixed(1)} ${(top - 16).toFixed(1)}l4.500 11 -4.500 9 -4.500 -9Z`;
      if (i < n) {
        const m = (x + step / 2).toFixed(1);
        hoops += `M${m} ${p.spring + 12}a11 11 0 0 1 0 22a11 11 0 0 1 0 -22`;
        // Two curls back to back over the foot of the gate.
        const y = p.floor - 80;
        hoops += `M${(x + 2).toFixed(1)} ${y + 60}C${(x + step * 0.5).toFixed(1)} ${y + 44} ${(x + step * 0.9).toFixed(1)} ${y + 34} ${m} ${y + 26}S${(x + step * 0.1).toFixed(1)} ${y + 6} ${(x + step - 2).toFixed(1)} ${y}`;
      }
    }
    let edge = `M2 ${p.floor}`;
    for (let i = 0; i <= 30; i++) ((q) => (edge += `L${(q[0] + p.a + 4).toFixed(1)} ${(p.spring + q[1] + 7).toFixed(1)}`))(side(p, i / 30));
    edge += `V${p.floor}`;
    return { bars, heads, hoops, edge, rails: rails.map((y) => `M0 ${y}H${p.a}`).join("") };
  }, [p]);
  return (
    <svg className={`gate-leaf is-${name}`} style={{ left: name === "left" ? p.cx - p.a : p.cx, width: p.a, height: p.h }} viewBox={`0 0 ${p.a} ${p.h}`} aria-hidden="true">
      <g transform={name === "right" ? `translate(${p.a} 0) scale(-1 1)` : undefined} fill="none">
        <path d={d.bars} className="iron" strokeWidth="6" />
        <path d={d.edge} className="iron" strokeWidth="8" />
        <path d={d.rails} className="iron" strokeWidth="8" />
        <path d={d.hoops} className="iron" strokeWidth="4" />
        <path d={d.bars} className="shine" transform="translate(-2 0)" />
        <path d={d.rails} className="shine" transform="translate(0 -3)" />
        <path d={d.hoops} className="shine is-low" transform="translate(-1.200 -1)" />
        <path d={d.heads} className="head" />
      </g>
    </svg>
  );
}

/** From the doorstep to the citadel. */
function Road({ p }: { p: Gate }) {
  const d = useMemo(() => {
    const top = p.h * (p.w >= 760 ? 0.62 : 0.6) + 34;
    const H = p.floor - top;
    // Middle and half width of the road at a depth f: 0 at the gate, 1 at the walls.
    const at = (f: number): [number, number, number] => [p.cx + Math.sin(f * 4.6) * p.a * 0.3 * f * (1 - f * 0.55) - p.a * 0.03 * f, p.floor - H * (1 - (1 - f) ** 1.9), p.a * 0.42 * (1 - f) ** 1.7 + 3];
    let [l, r, ruts] = ["", "", ""];
    for (let i = 0; i <= 40; i++) {
      const [x, y, w] = at(i / 40);
      l += `${i ? "L" : "M"}${(x - w).toFixed(1)} ${y.toFixed(1)}`;
      r = `L${(x + w).toFixed(1)} ${y.toFixed(1)}` + r;
    }
    const k = rng(4);
    for (let i = 0; i < 90; i++) {
      const [x, y, w] = at(k() ** 1.5);
      const o = x + (k() * 1.4 - 0.9) * w;
      ruts += `M${o.toFixed(1)} ${y.toFixed(1)}h${(w * (0.1 + k() * 0.3)).toFixed(1)}`;
    }
    return { road: `${l}${r}Z`, ruts };
  }, [p]);
  return (
    <svg className="gate-road" viewBox={`0 0 ${p.w} ${p.h}`} aria-hidden="true">
      <path d={d.road} fill="#26252b" stroke="rgb(226 221 211 / .5)" strokeWidth="1.2" />
      <path d={d.ruts} fill="none" stroke="rgb(226 221 211 / .34)" strokeWidth="1.1" />
    </svg>
  );
}

export function Threshold({ open, tried, level, onIn, children }: { open: boolean; tried: number; /** 0 to 1: how many letters are in the lock. */ level: number; onIn: () => void; children: ReactNode }) {
  const { bloodmoon, lang } = usePrefs();
  const life = useLife();
  const town = useTown();
  const scene = useRef<HTMLDivElement>(null);
  const stone = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  const [now] = useState(() => Date.now());
  useLayoutEffect(() => {
    const el = scene.current!;
    const fit = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    fit();
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const p = useMemo(() => plan(size.w, size.h), [size]);
  const wide = p.w >= 760;
  useLayoutEffect(() => wall(stone.current!, p, bloodmoon), [p, bloodmoon]);
  const r = Math.round(wide ? Math.min(p.a * 0.62, p.h * 0.29) : p.a * 0.74);
  const moon = { x: p.cx, y: Math.round(wide ? p.h * 0.345 : p.apex + r + p.a * 0.62) };
  const lean = useMemo(() => -lights(now, town).moon.lean, [now, town]);

  // The lock says no.
  useEffect(() => {
    if (!tried || !life) return;
    for (const el of scene.current!.querySelectorAll(".gate-leaf")) el.animate([0, 7, -6, 4, -3, 0].map((x) => ({ transform: `translateX(${el.matches(".is-right") ? -x : x}px)` })), { duration: 340 });
  }, [tried, life]);

  // The lock says yes.
  const go = useRef(onIn);
  go.current = onIn;
  useEffect(() => {
    if (!open) return;
    if (!life) return go.current();
    let done = false;
    const end = () => {
      if (!done) ((done = true), go.current());
    };
    const el = scene.current!;
    el.style.transformOrigin = `${moon.x}px ${moon.y + r * 0.7}px`;
    const walk = el.animate([{ transform: "none", filter: "brightness(1)" }, { transform: "scale(1.14)", filter: "brightness(1.12)", offset: 0.5, easing: "cubic-bezier(.6,0,.9,.6)" }, { transform: "scale(3.4)", filter: "brightness(.12)" }], { duration: 1250, easing: "cubic-bezier(.3,0,.5,1)", fill: "forwards" });
    walk.finished.then(end, () => undefined);
    const skip = setTimeout(() => {
      addEventListener("pointerdown", end);
      addEventListener("keydown", end);
    }, 150);
    return () => {
      clearTimeout(skip);
      removeEventListener("pointerdown", end);
      removeEventListener("keydown", end);
    };
  }, [open]);

  return (
    <div className={`gate night ${open ? "is-open" : ""}`} style={{ "--a": `${p.a}px` } as CSSProperties}>
      <div className="gate-scene" ref={scene}>
        <Firmament ms={now} place={town} view={{ ...moon, r, k: 8, horizon: Math.round(p.h * (wide ? 0.62 : 0.6)) }} figures="lines" fr={lang === "fr"}>
          <div className="obs-moon" style={{ left: moon.x, top: moon.y }}>
            <div className="gate-moon" style={{ left: -r, top: -r, width: r * 2, height: r * 2 }}>
              <Path r={r} level={level} />
              <Moon r={r} at={now} lean={lean} pad={[r, r * 1.5, r, r * 1.5]} clouds={1} blood={bloodmoon} grab halo={1.15} />
            </div>
          </div>
        </Firmament>
        <Road p={p} />
        <Leaf p={p} name="left" />
        <Leaf p={p} name="right" />
        <canvas ref={stone} className="gate-wall" aria-hidden="true" />
        {wide &&
          [-1, 1].map((s) => (
            <span key={s} className="gate-lantern" style={{ left: p.cx + s * (p.a + 128) - 40, top: p.h * 0.5 - 92 }}>
              <Lantern lit />
            </span>
          ))}
      </div>
      {children}
    </div>
  );
}
