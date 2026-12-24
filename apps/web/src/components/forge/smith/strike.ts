import { sfx } from "../../../lib/sound";
import { life } from "../../realm/alive";
import { easeBack, easeIn, easeOut, grains, play, type Grain } from "../../realm/stage";

/**
 * Something left the smithy for good: commits sent, a version published. The anvil comes up, three
 * blows, and the name is struck in the hot bar. Under two seconds; any key or press ends it.
 */
export interface Struck {
  title: string;
  line: string;
  /** A version: one more ring, more sparks. */
  great?: boolean;
}
const BLOWS = [0.34, 0.66, 1.02];
const FONT = 'Archivo, "Arial Black", sans-serif';

export function strike({ title, line, great = false }: Struck) {
  if (life() < 1) return;
  const list: Grain[] = [];
  const done = new Set<number>();
  const end = great ? 2.5 : 2;
  const burst = (x: number, y: number, n: number, v: number) => {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.7;
      const s = v * (0.25 + Math.random());
      const all = 0.4 + Math.random() * 0.55;
      list.push({ x: x + (Math.random() - 0.5) * 80, y, vx: Math.cos(a) * s * 1.25, vy: Math.sin(a) * s, life: all, all, size: 1 + Math.random() * 1.9, color: ["#fff3d6", "#ffc078", "#ef6a2e"][i % 3]! });
    }
  };
  const stop = play((g, t, dt, { w, h }) => {
    const x = w / 2;
    const k = Math.min(1.15, w / 560);
    const out = easeIn((t - end + 0.34) / 0.34);
    const y = h * 0.6 + (1 - easeBack(t / 0.26)) * 170 + out * 40;
    g.save();
    g.globalAlpha = (1 - out) * easeOut(t / 0.18);
    const veil = g.createRadialGradient(x, y - 20, 20, x, y - 20, 460 * k);
    veil.addColorStop(0, "rgba(9,7,8,.93)");
    veil.addColorStop(0.55, "rgba(9,7,8,.74)");
    veil.addColorStop(1, "rgba(9,7,8,0)");
    g.fillStyle = veil;
    g.fillRect(0, 0, w, h);
    const hits = BLOWS.filter((b) => t >= b).length;
    const since = hits ? t - BLOWS[hits - 1]! : 9;
    g.translate(x, y + (since < 0.09 ? 5 * (1 - since / 0.09) : 0));
    g.scale(k, k);
    // The light of the bar.
    const glow = g.createRadialGradient(0, -10, 4, 0, -10, 240);
    glow.addColorStop(0, `rgba(255,150,70,${0.34 + (since < 0.2 ? 0.4 * (1 - since / 0.2) : 0)})`);
    glow.addColorStop(1, "rgba(238,90,40,0)");
    g.fillStyle = glow;
    g.fillRect(-250, -250, 500, 420);
    // The anvil.
    const body = new Path2D("M-150 0H128C160 2 190 8 214 18C186 28 150 34 112 36C92 42 86 56 96 74L118 104H-104L-84 74C-74 56 -80 42 -100 36L-150 30Z");
    g.fillStyle = "#2b2c33";
    g.strokeStyle = "#050506";
    g.lineWidth = 3;
    g.fill(body);
    g.stroke(body);
    g.save();
    g.clip(body);
    g.strokeStyle = "rgba(5,5,6,.7)";
    g.lineWidth = 1.4;
    g.beginPath();
    for (let i = -190; i < 230; i += 6) (g.moveTo(i, 112), g.lineTo(i + 26, 12));
    g.stroke();
    g.restore();
    g.strokeStyle = "#f2ede3";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-149, 1);
    g.lineTo(128, 1);
    g.quadraticCurveTo(170, 4, 208, 17);
    g.stroke();
    // The bar, longer at each blow, and what is written on it.
    const wide = 104 + hits * 26 - (hits && since < 0.12 ? 26 * (1 - since / 0.12) : 0);
    const bar = g.createLinearGradient(-wide, 0, wide, 0);
    bar.addColorStop(0, "#b5341f");
    bar.addColorStop(0.3, "#f0853a");
    bar.addColorStop(0.5, "#ffe2ad");
    bar.addColorStop(0.7, "#f0853a");
    bar.addColorStop(1, "#b5341f");
    g.fillStyle = bar;
    const thick = 40 - hits * 2;
    g.beginPath();
    g.roundRect(-wide, -thick - 1, wide * 2, thick, 5);
    g.fill();
    g.strokeStyle = "#050506";
    g.lineWidth = 2;
    g.stroke();
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = `rgba(48,12,6,${[0, 0.3, 0.62, 1][hits]})`;
    g.font = `900 ${title.length > 14 ? 17 : 23}px ${FONT}`;
    g.fillText(title.length > 24 ? `${title.slice(0, 23)}…` : title, 0, -thick / 2);
    // The hammer.
    const next = BLOWS.find((b) => t < b);
    const before = next === undefined ? 1 : Math.min(1, (next - t) / 0.24);
    const lift = next === undefined ? easeOut(since / 0.35) * 1.15 : since < 0.06 ? 0 : Math.sin(Math.min(1, before) * (Math.PI / 2)) * (hits ? 1 : easeOut(t / 0.2));
    g.save();
    g.translate(190, -92);
    g.rotate(-0.27 + lift * 0.92);
    g.globalAlpha *= next === undefined ? 1 - easeOut((since - 0.12) / 0.35) : 1;
    g.fillStyle = "#6a4a34";
    g.fillRect(-176, -7, 210, 14);
    g.strokeRect(-176, -7, 210, 14);
    g.fillStyle = "#c9a98a";
    g.fillRect(-150, -6, 180, 2);
    g.fillStyle = "#5a5c66";
    g.beginPath();
    g.roundRect(-216, -42, 52, 84, 5);
    g.fill();
    g.stroke();
    g.fillStyle = "#d7d9e2";
    g.fillRect(-213, -39, 5, 76);
    g.restore();
    // The last blow says it.
    if (hits === 3) {
      const f = easeBack(since / 0.3);
      g.save();
      g.translate(0, -148);
      g.scale(1.5 - 0.5 * f, 1.5 - 0.5 * f);
      g.globalAlpha *= easeOut(since / 0.16);
      g.fillStyle = "#f2ede3";
      g.font = `italic 300 26px ${FONT}`;
      g.font = `600 27px ${FONT}`;
      g.fillText(line.length > 38 ? `${line.slice(0, 37)}…` : line, 0, 0);
      g.restore();
      for (let i = 0; i < (great ? 2 : 1); i++) {
        const q = (since - i * 0.16) / 0.7;
        if (q <= 0 || q >= 1) continue;
        g.strokeStyle = `rgba(255,192,120,${0.8 * (1 - q)})`;
        g.lineWidth = 3 * (1 - q);
        g.beginPath();
        g.ellipse(0, -12, 60 + easeOut(q) * 420, 16 + easeOut(q) * 120, 0, 0, 7);
        g.stroke();
      }
    }
    g.restore();
    BLOWS.forEach((b, i) => {
      if (t < b || done.has(i)) return;
      done.add(i);
      sfx.anvil();
      burst(x, y - 20 * k, (i === 2 ? 74 : 34) * (great ? 1.5 : 1), i === 2 ? 520 : 340);
      if (i === 2) document.getElementById("page")?.animate([{ transform: "none" }, { transform: "translateY(5px)" }, { transform: "translateY(-2px)" }, { transform: "none" }], { duration: 220 });
    });
    grains(g, list, dt, { fall: 900, drag: 0.9, glow: true });
    if (t < end) return true;
    off();
    return false;
  });
  const skip = () => (off(), stop());
  const off = () => (removeEventListener("pointerdown", skip, true), removeEventListener("keydown", skip, true));
  addEventListener("pointerdown", skip, true);
  addEventListener("keydown", skip, true);
}
