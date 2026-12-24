import { life, typing } from "../alive";
import { shown } from "./overlays";
import { drawn, heldBreath, wokeThem } from "./play";
import { gather } from "./nights";

/**
 * What a hand can say where there is nothing to press: a circle drawn with the button held, a press
 * kept for three seconds, a phone that is shaken. Nothing is prevented, nothing runs between two gestures.
 */
const TAKEN = "a,button,input,textarea,select,summary,label,table,li,h1,h2,h3,p,img,video,canvas,svg,[role],[draggable=true],[contenteditable=true],.panel,.row,.paper,.cm-editor,.xterm";
/** The bare stone of the page; `main` has a role of its own, that does not count. */
const bare = (e: Event) => {
  const el = e.target instanceof Element ? e.target : null;
  if (!el || shown() || typing() || document.querySelector('[aria-modal="true"]')) return false;
  const hit = el.closest(TAKEN);
  return !hit || hit.matches("main,[role=main]");
};
const HOLD = 3000;

export function hands(): () => void {
  let pts: { x: number; y: number }[] = [];
  let on = false;
  let start = 0;
  let stopRing: (() => void) | null = null;
  let timer = 0;
  let still = false;
  const drop = () => {
    clearTimeout(timer);
    still = false;
    stopRing?.();
    stopRing = null;
  };
  const down = (e: PointerEvent) => {
    if (e.button || e.pointerType !== "mouse" || !life() || !bare(e)) return;
    on = still = true;
    start = performance.now();
    pts = [{ x: e.clientX, y: e.clientY }];
    const { clientX: x, clientY: y } = e;
    // Nothing shows for the first second: a long click is only a long click.
    timer = window.setTimeout(() => {
      stopRing = gather(x, y, () => (still ? Math.min(1, (performance.now() - start - 900) / (HOLD - 900)) : -1));
      timer = window.setTimeout(() => {
        if (!still) return;
        drop();
        on = false;
        heldBreath(x, y);
      }, HOLD - 900);
    }, 900);
  };
  const move = (e: PointerEvent) => {
    if (!on) return;
    const last = pts.at(-1)!;
    if (Math.hypot(e.clientX - last.x, e.clientY - last.y) < 5) return;
    if (still && Math.hypot(e.clientX - pts[0]!.x, e.clientY - pts[0]!.y) > 9) drop();
    if (pts.length < 500) pts.push({ x: e.clientX, y: e.clientY });
  };
  const up = () => {
    if (!on) return;
    on = false;
    drop();
    const c = circleOf(pts);
    pts = [];
    if (!c || performance.now() - start > 6000) return;
    getSelection()?.removeAllRanges();
    drawn(c.x, c.y, c.r, c.from, c.way);
  };
  document.addEventListener("pointerdown", down, { passive: true });
  document.addEventListener("pointermove", move, { passive: true });
  document.addEventListener("pointerup", up, { passive: true });
  document.addEventListener("pointercancel", up, { passive: true });
  const calm = matchMedia("(pointer: coarse)").matches ? shakes() : () => undefined;
  return () => {
    drop();
    calm();
    document.removeEventListener("pointerdown", down);
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", up);
    document.removeEventListener("pointercancel", up);
  };
}

/** Is it a circle: closed, round enough, gone round once. */
export function circleOf(p: { x: number; y: number }[]): { x: number; y: number; r: number; from: number; way: 1 | -1 } | null {
  if (p.length < 18) return null;
  const x = (Math.min(...p.map((q) => q.x)) + Math.max(...p.map((q) => q.x))) / 2;
  const y = (Math.min(...p.map((q) => q.y)) + Math.max(...p.map((q) => q.y))) / 2;
  const d = p.map((q) => Math.hypot(q.x - x, q.y - y));
  const r = d.reduce((a, b) => a + b, 0) / d.length;
  if (r < 55 || d.some((v) => v < r * 0.62 || v > r * 1.42)) return null;
  let turn = 0;
  for (let i = 1; i < p.length; i++) {
    let a = Math.atan2(p[i]!.y - y, p[i]!.x - x) - Math.atan2(p[i - 1]!.y - y, p[i - 1]!.x - x);
    if (a > Math.PI) a -= Math.PI * 2;
    if (a < -Math.PI) a += Math.PI * 2;
    turn += a;
  }
  const full = Math.abs(turn);
  if (full < 5.5 || full > 8.2) return null;
  return { x, y, r, from: Math.atan2(p[0]!.y - y, p[0]!.x - x), way: turn > 0 ? 1 : -1 };
}

/** A phone is only listened to for ten seconds after a touch: the sensor costs. */
function shakes(): () => void {
  if (typeof DeviceMotionEvent === "undefined" || "requestPermission" in DeviceMotionEvent) return () => undefined;
  let blows: number[] = [];
  let last = 0;
  let rest = 0;
  let listening = false;
  const feel = (e: DeviceMotionEvent) => {
    const a = e.acceleration;
    if (!a || a.x === null) return;
    // The strongest axis, with its sign: a shake goes one way, then the other.
    const v = [a.x ?? 0, a.y ?? 0, a.z ?? 0].reduce((m, n) => (Math.abs(n) > Math.abs(m) ? n : m), 0);
    if (Math.abs(v) < 14 || Math.sign(v) === last) return;
    last = Math.sign(v);
    const now = performance.now();
    blows = [...blows.filter((t) => now - t < 1100), now];
    if (blows.length < 5) return;
    blows = [];
    if (life() && !shown() && !document.querySelector('[aria-modal="true"]')) wokeThem();
  };
  const stop = () => {
    window.removeEventListener("devicemotion", feel);
    listening = false;
  };
  const wake = () => {
    clearTimeout(rest);
    rest = window.setTimeout(stop, 10_000);
    if (!listening) ((listening = true), window.addEventListener("devicemotion", feel, { passive: true }));
  };
  document.addEventListener("pointerdown", wake, { passive: true });
  return () => (clearTimeout(rest), stop(), document.removeEventListener("pointerdown", wake));
}
