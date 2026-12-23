import { clamp, play } from "../stage";
import { typing } from "../alive";

/** Under the blood moon the pointer leaves a few embers, that go out before they land. Nothing runs once they are out. */
export function trail(): () => void {
  let motes: { x: number; y: number; vx: number; vy: number; age: number; life: number; r: number }[] = [];
  let running: (() => void) | null = null;
  let [px, py, left] = [0, 0, 0];
  const move = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || typing()) return;
    const d = Math.hypot(e.clientX - px, e.clientY - py);
    const jump = d > 260;
    [px, py] = [e.clientX, e.clientY];
    if (jump) return;
    left += d;
    if (left < 26) return;
    left = 0;
    if (motes.length > 26) return;
    motes.push({ x: px + (Math.random() - 0.5) * 8, y: py + 6 + Math.random() * 6, vx: (Math.random() - 0.5) * 16, vy: 10 + Math.random() * 20, age: 0, life: 0.6 + Math.random() * 0.6, r: 0.7 + Math.random() * 1.1 });
    running ??= play((g, _t, dt) => {
      motes = motes.filter((m) => (m.age += dt) < m.life);
      for (const m of motes) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        const k = 1 - m.age / m.life;
        g.globalAlpha = clamp(k * 0.75, 0, 1);
        g.fillStyle = k > 0.6 ? "#F2A06A" : "#D42039";
        g.beginPath();
        g.arc(m.x, m.y, m.r * (0.5 + k * 0.5), 0, Math.PI * 2);
        g.fill();
      }
      if (!motes.length) running = null;
      return motes.length > 0;
    });
  };
  window.addEventListener("pointermove", move, { passive: true });
  return () => {
    window.removeEventListener("pointermove", move);
    running?.();
    running = null;
    motes = [];
  };
}
