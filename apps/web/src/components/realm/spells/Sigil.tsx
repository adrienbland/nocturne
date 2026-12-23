import type { RpgRank } from "@nocturne/shared";
import { useEffect, useRef } from "react";
import { ball, cutLimb, cutPlate, limb, polar, shape, thorns, web, type P } from "./ink";
import { arc, tongue } from "./bosses/cloth";

/** One sigil a rank, each on a plate 200 × 200: the light of the apprentice, then what he makes of it. */
const DRAW: Record<RpgRank, (g: CanvasRenderingContext2D) => void> = {
  /** A stub of candle in a bone saucer. */
  Neophyte(g) {
    cutPlate(g, shape([[36, 160, 0], [58, 148], [142, 148], [164, 160, 0], [146, 176], [100, 182], [54, 176]]), { box: [34, 144, 166, 184], tone: ball(120, 156, 60, 26), angle: 0.02, rim: 1.8 });
    cutPlate(g, shape([[74, 160, 0], [74, 92], [80, 84], [92, 90], [102, 84], [114, 86], [126, 92], [126, 160, 0], [100, 166]]), { box: [72, 82, 128, 168], tone: ball(114, 122, 26, 90), angle: 0, rim: 1.8 });
    cutLimb(g, limb([[122, 100], [128, 118], [126, 140]], [4, 5, 6.5], 3), { gap: 3 });
    cutLimb(g, limb([[78, 96], [74, 110], [76, 124]], [3.6, 4, 5], 3), { gap: 3, light: 0.6 });
    g.strokeStyle = "#CFC9BE";
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(99, 90);
    g.quadraticCurveTo(97, 80, 102, 74);
    g.stroke();
    tongue(g, 101, 74, 54, 0.4, "#D7263D", "#F7B27C");
  },
  /** The owl that does not sleep, on its branch. */
  Watcher(g) {
    cutLimb(g, limb([[20, 172], [70, 164], [130, 170], [184, 158]], [6, 8, 7, 3], 5), { gap: 3.4 });
    cutLimb(g, limb([[140, 168], [160, 150], [172, 146]], [4, 3, 1], 4), { gap: 3 });
    const body = shape([[60, 60], [52, 20, 0], [76, 32], [100, 28], [124, 32], [148, 20, 0], [140, 60], [148, 104], [132, 148], [100, 162], [68, 148], [52, 104]]);
    cutPlate(g, body, { box: [48, 16, 152, 164], tone: ball(112, 92, 52, 78), angle: 1.2, gap: 3.4, rim: 2 });
    g.strokeStyle = "#0E0E10";
    g.lineWidth = 2;
    g.beginPath();
    for (let r = 0; r < 5; r++) for (let i = 0; i < 6 - (r % 2); i++) (g.moveTo(68 + i * 12 + (r % 2) * 6, 98 + r * 11), g.quadraticCurveTo(74 + i * 12 + (r % 2) * 6, 108 + r * 11, 80 + i * 12 + (r % 2) * 6, 98 + r * 11));
    g.stroke();
    // The folded wings.
    for (const d of [-1, 1]) cutPlate(g, shape([[100 + d * 44, 78], [100 + d * 58, 112], [100 + d * 44, 154, 0], [100 + d * 32, 122]]), { box: [30, 74, 170, 160], tone: (x, y) => (d > 0 ? 0.75 : 0.22) - (y - 78) / 300, angle: 1.45, gap: 3.2, rim: 1.4 });
    for (const x of [79, 121]) {
      cutPlate(g, shape(arc(x, 62, 21, 21, 0, 5.6, 9).map(([a, b]) => [a, b])), { box: [x - 23, 40, x + 23, 85], tone: ball(x, 62, 30), angle: 0.6, gap: 2.8, rim: 1.5, gapInk: 3 });
      g.fillStyle = "#0E0E10";
      g.beginPath();
      g.arc(x, 62, 12.5, 0, 7);
      g.fill();
      g.fillStyle = "#D7263D";
      g.beginPath();
      g.arc(x, 62, 9, 0, 7);
      g.fill();
      g.fillStyle = "#0E0E10";
      g.beginPath();
      g.arc(x, 62, 4.6, 0, 7);
      g.fill();
      g.fillStyle = "#F2EDE3";
      g.beginPath();
      g.arc(x + 3, 58.500, 2, 0, 7);
      g.fill();
    }
    thorns(g, [{ p: [100, 68], a: 1.57, h: 21, w: 6 }], "#F2EDE3");
    for (const x of [84, 116]) thorns(g, [-6, 0, 6].map((d) => ({ p: [x + d, 156] as P, a: 1.57, h: 15, w: 2.6 })), "#CFC9BE");
  },
  /** The open book, and the key that is laid in it. */
  Archivist(g) {
    for (const d of [-1, 1]) {
      const X = (u: number) => 100 + d * u;
      cutPlate(g, shape([[X(0), 72, 0], [X(34), 54], [X(82), 64, 0], [X(86), 150, 0], [X(40), 142], [X(0), 162, 0]]), { box: [10, 50, 190, 166], tone: () => 0.16, angle: 0, fill: "#2A0E12", line: "#D7263D", rim: 2 });
      cutPlate(g, shape([[X(0), 66, 0], [X(32), 46], [X(76), 56, 0], [X(79), 140, 0], [X(38), 132], [X(0), 154, 0]]), { box: [14, 44, 186, 158], tone: (x) => (d > 0 ? 0.95 - Math.abs(x - 140) / 120 : 0.34 + (x - 24) / 220), angle: d * 0.16, gap: 5.4, rim: 1.8 });
    }
    // The key.
    g.lineCap = "round";
    for (const [c, w] of [["#0E0E10", 13], ["#F2EDE3", 6.4]] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      g.arc(100, 40, 15, 0, 7);
      g.moveTo(100, 55);
      g.lineTo(100, 142);
      g.moveTo(100, 140);
      g.lineTo(116, 140);
      g.moveTo(100, 126);
      g.lineTo(112, 126);
      g.stroke();
    }
    g.fillStyle = "#D7263D";
    g.beginPath();
    g.arc(100, 40, 6, 0, 7);
    g.fill();
  },
  /** A blade that has wings. */
  Nightblade(g) {
    for (const d of [-1, 1]) {
      const X = (u: number) => 100 + d * u;
      const wr: P = [X(34), 44];
      const tips: P[] = [[X(94), 30], [X(98), 72], [X(76), 106], [X(42), 122], [X(6), 98]];
      web(g, wr, tips, { fill: "#1C0F13", edge: "#D7263D", line: d > 0 ? "#F2EDE3" : "#9A958D", vein: 6, sag: 0.2 });
      for (const p of tips.slice(0, 4)) cutLimb(g, limb([wr, [(wr[0] + p[0]) / 2, (wr[1] + p[1]) / 2 - 4], p], [3.4, 2.6, 0.8], 5), { gap: 3, gapInk: 2 });
      cutLimb(g, limb([[X(4), 84], [X(22), 62], wr], [6, 5, 4], 4), { gap: 3 });
    }
    cutPlate(g, shape([[88, 72, 0], [112, 72, 0], [109, 158, 0], [100, 190, 0], [91, 158, 0]]), { box: [86, 70, 114, 192], tone: (x) => (x > 100 ? 0.95 : 0.12), angle: 0.5, gap: 3.4, rim: 1.4 });
    cutLimb(g, limb([[66, 60], [80, 68], [100, 66], [120, 68], [134, 60]], [3, 6, 7, 6, 3], 4), { gap: 3 });
    cutLimb(g, limb([[100, 62], [100, 26]], [6, 5], 4), { gap: 4.2 });
    cutPlate(g, shape(arc(100, 17, 11, 11, 0, 5.6, 8).map(([a, b]) => [a, b])), { box: [87, 4, 113, 30], tone: ball(100, 17, 12), line: "#F0707F", fill: "#7C1423", gap: 3 });
  },
  /** A crown of thorns and towers, and the moon caught in it. */
  Sovereign(g) {
    const moon = new Path2D("M108 14 A 36 36 0 1 0 134 62 A 29 29 0 1 1 108 14 Z");
    cutPlate(g, moon, { box: [60, 8, 138, 90], tone: () => 0.8, angle: 0.4, gap: 3.4, rim: 1.4 });
    const spikes = arc(100, 122, 68, 18, Math.PI, 0, 9);
    thorns(g, spikes.map(([x, y], i) => ({ p: [x, y] as P, a: -1.57 + (i - 4) * 0.115, h: i === 4 ? 74 : i % 2 ? 36 : 58, w: 9, bend: 0 })), "#CFC9BE");
    g.fillStyle = "#D7263D";
    g.strokeStyle = "#0E0E10";
    g.lineWidth = 2;
    spikes.forEach(([x, y], i) => {
      if (i % 2) return;
      const p = polar([x, y], -1.57 + (i - 4) * 0.115, i === 4 ? 78 : 62);
      g.beginPath();
      g.arc(p[0], p[1], 5, 0, 7);
      g.fill();
      g.stroke();
    });
    cutPlate(g, shape([[28, 116, 0], [100, 142], [172, 116, 0], [170, 156, 0], [100, 184], [30, 156, 0]]), { box: [24, 112, 176, 186], tone: ball(126, 146, 74, 40), angle: 1.5, gap: 3.6, rim: 2 });
    for (const [x, y, r] of [[100, 158, 11], [62, 150, 7], [138, 150, 7]] as const) {
      g.beginPath();
      g.moveTo(x, y - r);
      g.lineTo(x + r * 0.8, y);
      g.lineTo(x, y + r);
      g.lineTo(x - r * 0.8, y);
      g.closePath();
      g.fillStyle = "#D7263D";
      g.fill();
      g.strokeStyle = "#0E0E10";
      g.lineWidth = 2.4;
      g.stroke();
    }
  },
};

/** The sigil of a rank, engraved. `size` in CSS pixels sets how fine it is cut; the class its place. */
export function Sigil({ rank, size = 200, className = "" }: { rank: RpgRank; size?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = c.height = Math.round(size * dpr);
    const g = c.getContext("2d")!;
    g.scale(c.width / 200, c.width / 200);
    DRAW[rank](g);
  }, [rank, size]);
  return <canvas ref={ref} className={className} style={{ width: size, height: size }} aria-hidden="true" />;
}
