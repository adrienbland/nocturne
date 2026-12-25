import { useEffect, useRef } from "react";
import { life } from "../../../realm/alive";
import { disc, fill, hatch, poly, rect, stroke, within, type G } from "../../../realm/sanctuary/pen";
import { GOLD, solid, type Metal } from "../../../hall/hero";
import { HOME, LANDS, SEAS } from "./land";

const LINE = "#08080a";
const WOOD: Metal = { c: "#6b4730", lit: "#b98256", dark: "#2c1a10" };
/** The picture is 400 by 470; the sphere is in the middle of the upper part. */
const W = 400;
const H = 470;
const R = 138;
const CX = 200;
const CY = 186;
const D = Math.PI / 180;

function sphere(g: G, lon: number, lat: number, sea: (typeof SEAS)[number], pin: readonly [number, number] | null) {
  const [c, lit, dark] = sea;
  const sf = Math.sin(lat * D);
  const cf = Math.cos(lat * D);
  /** On the sphere: x, y, and how much it looks at us. */
  const at = (lo: number, la: number) => {
    const l = (lo - lon) * D;
    const cl = Math.cos(la * D);
    return [cl * Math.sin(l), cf * Math.sin(la * D) - sf * cl * Math.cos(l), sf * Math.sin(la * D) + cf * cl * Math.cos(l)] as const;
  };
  const ball = disc(0, 0, R);
  fill(g, ball, c);
  within(g, ball, () => {
    const l = g.createRadialGradient(-52, -58, 10, 0, 0, R * 1.05);
    l.addColorStop(0, `${lit}aa`);
    l.addColorStop(0.5, `${lit}00`);
    g.fillStyle = l;
    g.fillRect(-R, -R, R * 2, R * 2);
    // Meridians and parallels.
    g.strokeStyle = lit;
    g.globalAlpha = 0.34;
    g.lineWidth = 1.2;
    const line = (pts: (readonly [number, number])[]) => {
      let on = false;
      g.beginPath();
      for (const [lo, la] of pts) {
        const [x, y, z] = at(lo, la);
        if (z < 0) on = false;
        else (on ? g.lineTo(x * R, -y * R) : g.moveTo(x * R, -y * R), (on = true));
      }
      g.stroke();
    };
    for (let lo = 0; lo < 360; lo += 30) line(Array.from({ length: 31 }, (_, i) => [lo, -90 + i * 6]));
    for (let la = -60; la <= 60; la += 30) line(Array.from({ length: 61 }, (_, i) => [i * 6, la]));
    g.globalAlpha = 1;
    const ground = new Path2D();
    for (const land of LANDS) {
      const pts: number[] = [];
      let seen = false;
      for (let i = 0; i < land.length; i += 2) {
        const j = (i + 2) % land.length;
        const n = Math.max(1, Math.ceil(Math.hypot(land[j]! - land[i]!, land[j + 1]! - land[i + 1]!) / 9));
        for (let k = 0; k < n; k++) {
          const [x, y, z] = at(land[i]! + ((land[j]! - land[i]!) * k) / n, land[i + 1]! + ((land[j + 1]! - land[i + 1]!) * k) / n);
          // What is behind goes to the edge.
          const e = z < 0 ? 1 / (Math.hypot(x, y) || 1) : 1;
          if (z > 0) seen = true;
          pts.push(x * e * R, -y * e * R);
        }
      }
      if (seen) ground.addPath(poly(pts));
    }
    g.save();
    g.translate(3, 4);
    fill(g, ground, dark);
    g.restore();
    fill(g, ground, "#ecd9a8", LINE, 2.4);
    within(g, ground, () => hatch(g, rect(-10, -R, R + 10, R * 2), [-10, -R, R + 10, R * 2], { a: 0.95, gap: 5, w: 1.3, c: "#a5803e", alpha: 0.7 }));
    // The night side.
    const s = new Path2D();
    s.addPath(ball);
    s.addPath(disc(-34, -30, R * 1.02));
    g.save();
    g.clip(s, "evenodd");
    hatch(g, ball, [-R, -R, R * 2, R * 2], { a: 0.8, gap: 5, w: 2.6, c: dark, alpha: 0.85 });
    g.restore();
    if (pin) {
      const [x, y, z] = at(pin[0], pin[1]);
      if (z > 0.05) {
        const px = x * R;
        const py = -y * R;
        const h = g.createRadialGradient(px, py, 0, px, py, 34);
        h.addColorStop(0, "rgba(255,90,100,.75)");
        h.addColorStop(1, "transparent");
        g.fillStyle = h;
        g.fillRect(px - 34, py - 34, 68, 68);
        stroke(g, [px, py, px + 7, py - 30], LINE, 5);
        stroke(g, [px, py, px + 7, py - 30], "#e9e4d8", 2.4);
        fill(g, disc(px + 8, py - 35, 9.5), "#d7263c", LINE, 2.4);
        fill(g, disc(px + 5, py - 38, 2.8), "#ffd0d6");
      }
    }
  });
  g.lineWidth = 4;
  g.strokeStyle = LINE;
  g.stroke(ball);
}

function stand(g: G, share: number) {
  const box: [number, number, number, number] = [0, 0, W, H];
  g.save();
  g.translate(0, 0);
  solid(g, new Path2D("M112 458C112 436 150 432 176 424V372H224V424C250 432 288 436 288 458Z"), WOOD, { box });
  solid(g, disc(200, 396, 32, 13), WOOD, { box, cut: 5 });
  solid(g, rect(192, 340, 16, 34), GOLD, { box, cut: 4 });
  g.restore();
  // The half circle that carries it, leaning as the earth does, with one mark in ten filled by what is known.
  g.save();
  g.translate(CX, CY);
  g.rotate(0.41);
  const arc = (r: number, a: number, b: number) => {
    const p = new Path2D();
    p.arc(0, 0, r, a, b);
    return p;
  };
  const from = -Math.PI / 2 - 0.12;
  const to = Math.PI / 2 + 0.12;
  g.lineCap = "round";
  for (const [w, c] of [[24, LINE], [18, GOLD.dark], [15, "#7a5f2e"]] as const) {
    g.lineWidth = w;
    g.strokeStyle = c;
    g.stroke(arc(R + 17, from, to));
  }
  if (share > 0) {
    g.lineWidth = 13;
    g.strokeStyle = GOLD.lit;
    g.stroke(arc(R + 17, to - (to - from) * Math.max(0.02, share), to));
  }
  for (let i = 1; i < 20; i++) {
    const a = to - ((to - from) * i) / 20;
    const r0 = R + (i % 5 ? 13 : 10);
    stroke(g, [Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * (R + 24), Math.sin(a) * (R + 24)], i / 20 <= share ? "#6b4c17" : "#c8a562", i % 5 ? 1.6 : 2.6);
  }
  for (const s of [-1, 1]) solid(g, disc(0, s * (R + 9), 8), GOLD, { box: [-20, -200, 40, 400], cut: 3 });
  g.restore();
}

/**
 * A globe that shows its language's land. It turns under the hand, with the weight it has, and makes one
 * whole turn when one comes near. Drawn only while it moves.
 */
export function Globe({ code, tone = 0, share = 0, className = "", onOpen }: { code: string; tone?: number; share?: number; className?: string; onOpen?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const open = useRef(onOpen);
  open.current = onOpen;
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext("2d")!;
    const home = HOME[code];
    const s = { lon: (home?.[0] ?? tone * 70) - 4, lat: Math.min(38, (home?.[1] ?? 20) - 10), v: 0, vy: 0 };
    let base = s.lon;
    let raf = 0;
    let tour = 0;
    let k = 1;
    let back: HTMLCanvasElement | null = null;
    const paint = () => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(back!, 0, 0);
      g.setTransform(k, 0, 0, k, CX * k, CY * k);
      sphere(g, s.lon, s.lat, SEAS[tone % SEAS.length]!, home ? [home[0], home[1]] : null);
    };
    const size = () => {
      const w = Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1));
      if (!w || w === c.width) return;
      c.width = w;
      k = w / W;
      c.height = Math.round(H * k);
      back = Object.assign(document.createElement("canvas"), { width: c.width, height: c.height });
      const b = back.getContext("2d")!;
      b.setTransform(k, 0, 0, k, 0, 0);
      stand(b, share);
      paint();
    };
    const step = () => {
      raf = 0;
      if (tour > 0) {
        tour = Math.max(0, tour - 1 / 75);
        s.lon = base - 360 * (1 - (1 - tour) ** 3) * (tour > 0 ? 1 : 0);
      } else {
        s.lon -= s.v;
        s.lat = Math.max(-70, Math.min(70, s.lat + s.vy));
        s.v *= 0.95;
        s.vy *= 0.92;
      }
      paint();
      if (tour > 0 || held || Math.abs(s.v) > 0.03 || Math.abs(s.vy) > 0.03) raf = requestAnimationFrame(step);
    };
    const wake = () => (raf ||= requestAnimationFrame(step));
    let held: { x: number; y: number; moved: number } | null = null;
    const down = (e: PointerEvent) => {
      if (e.button) return;
      c.setPointerCapture(e.pointerId);
      tour = 0;
      held = { x: e.clientX, y: e.clientY, moved: 0 };
      s.v = s.vy = 0;
    };
    const move = (e: PointerEvent) => {
      if (!held) return;
      const q = 90 / ((c.clientWidth * R) / W);
      const dx = e.clientX - held.x;
      const dy = e.clientY - held.y;
      held = { x: e.clientX, y: e.clientY, moved: held.moved + Math.abs(dx) + Math.abs(dy) };
      s.v = dx * q * 0.62;
      s.vy = dy * q * 0.62;
      wake();
    };
    const up = () => {
      if (!held) return;
      const tap = held.moved < 6;
      held = null;
      if (life() === 0) s.v = s.vy = 0;
      if (tap) open.current?.();
      else wake();
    };
    const enter = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || held || tour || life() === 0 || Math.abs(s.v) > 0.03) return;
      base = s.lon;
      tour = 1;
      wake();
    };
    size();
    const o = new ResizeObserver(size);
    o.observe(c);
    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("pointercancel", () => (held = null));
    c.addEventListener("pointerenter", enter);
    return () => (o.disconnect(), cancelAnimationFrame(raf));
  }, [code, tone, share]);
  return <canvas ref={ref} aria-hidden="true" className={`block w-full cursor-grab touch-pan-y active:cursor-grabbing ${className}`} style={{ aspectRatio: `${W} / ${H}` }} />;
}
