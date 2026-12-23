import { cutPlate, rnd, shape } from "../ink";
import { GROUND, W } from "./types";

/** What they stand on: broken masonry in a line of night, fading at both ends. */
export function perch(g: CanvasRenderingContext2D, seed = 0) {
  const stones: [number, number, number, number][] = [
    [250, GROUND + 6, 130, 40],
    [390, GROUND - 2, 150, 44],
    [548, GROUND + 8, 116, 36],
    [668, GROUND + 16, 90, 26],
    [150, GROUND + 18, 92, 24],
  ];
  stones.forEach(([x, y, w, h], i) => {
    const j = (n: number) => (rnd(seed * 31 + i * 7 + n) - 0.5) * 9;
    const p = shape([[x + j(1), y + j(2), 0], [x + w * 0.5, y - 4 + j(3)], [x + w + j(4), y + j(5), 0], [x + w + 6 + j(6), y + h, 0], [x - 6 + j(7), y + h, 0]]);
    cutPlate(g, p, { box: [x - 10, y - 8, x + w + 10, y + h], tone: (_, v) => 0.62 - (v - y) / 34, angle: 0.02 + j(8) / 90, gap: 4, line: "#9A958D", rim: 0.9, fill: "#111114" });
  });
  g.strokeStyle = "#3F3F46";
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const y = GROUND + 20 + i * 4;
    const inset = 40 + i * 26 + rnd(i + seed) * 50;
    g.moveTo(inset, y);
    g.lineTo(W - inset, y);
  }
  g.globalCompositeOperation = "destination-over";
  g.stroke();
  g.globalCompositeOperation = "source-over";
}
