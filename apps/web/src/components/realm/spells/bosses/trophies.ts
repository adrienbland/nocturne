import { ball, cutLimb, cutPlate, limb, shape, thorns, type P } from "../ink";
import { arc, rivets } from "./cloth";
import { cog } from "./colossus";
import type { Trophy } from "./index";

/** What hangs on the wall: a plate 200 × 200, the thing on its nail. */
export function trophy(g: CanvasRenderingContext2D, kind: Trophy) {
  // The shield of dark wood behind.
  const wood = shape([[46, 34, 0], [100, 24], [154, 34, 0], [158, 96], [136, 146], [100, 178, 0], [64, 146], [42, 96]]);
  cutPlate(g, wood, { box: [40, 20, 160, 180], tone: (x, y) => 0.3 + 0.24 * Math.sin(x * 0.12 + Math.sin(y * 0.05) * 1.4), angle: Math.PI / 2, gap: 5, line: "#6B6760", fill: "#111114", rim: 1.6 });
  switch (kind) {
    case "horn":
    case "claw":
    case "fang": {
      const l =
        kind === "horn"
          ? limb([[74, 140], [66, 96], [92, 58], [140, 48]], [20, 17, 11, 1], 4)
          : kind === "claw"
            ? limb([[84, 58], [110, 74], [118, 108], [98, 150]], [19, 18, 11, 1], 4)
            : limb([[100, 52], [104, 90], [98, 124], [84, 156]], [20, 17, 11, 1], 4);
      cutLimb(g, l, { gap: 4.4 });
      const [x, y, a] = kind === "horn" ? [74, 142, 1.45] : kind === "claw" ? [80, 56, 3.6] : [100, 50, -1.5];
      g.save();
      g.translate(x, y);
      g.rotate(a);
      cutPlate(g, shape([[-8, -24, 0], [10, -22, 0], [10, 22, 0], [-8, 24, 0]]), { box: [-10, -26, 12, 26], tone: (_, v) => 0.5 - v / 50, angle: 0, gap: 3.4, line: "#D7263D", fill: "#2A0E12", rim: 1.4, turned: a });
      rivets(g, [[1, -15], [1, 0], [1, 15]], 2.2);
      g.restore();
      break;
    }
    case "crown": {
      thorns(g, arc(100, 96, 44, 12, Math.PI, 0, 7).map(([u, v], i) => ({ p: [u, v] as P, a: -1.57 + (i - 3) * 0.1, h: i % 2 ? 30 : 48, w: 6 })), "#CFC9BE");
      cutPlate(g, shape([[54, 88, 0], [100, 104], [146, 88, 0], [146, 112, 0], [100, 130], [54, 112, 0]]), { box: [50, 86, 150, 132], tone: ball(116, 106, 44, 26), angle: 1.45, gap: 3.6, rim: 1.6 });
      g.fillStyle = "#D7263D";
      g.beginPath();
      g.moveTo(100, 100);
      g.lineTo(108, 111);
      g.lineTo(100, 122);
      g.lineTo(92, 111);
      g.fill();
      break;
    }
    case "helm": {
      const p = shape([[62, 74], [80, 48], [116, 46], [138, 70], [142, 120], [136, 142, 0], [104, 152], [66, 142, 0], [58, 110]]);
      cutPlate(g, p, { box: [56, 44, 144, 154], tone: ball(110, 96, 46, 60), angle: 0.05, gap: 4, rim: 1.8 });
      g.fillStyle = "#0E0E10";
      g.fill(shape([[78, 88, 0], [140, 86, 0], [140, 97, 0], [78, 99, 0]]));
      g.fillStyle = "#D7263D";
      g.fillRect(96, 91, 9, 3);
      g.fillRect(124, 90, 8, 3);
      rivets(g, [[70, 78], [68, 108], [70, 134], [126, 118], [126, 132]], 2.2);
      break;
    }
    case "cog":
      cog(g, 100, 98, 50, 13, 0.2);
      break;
    case "ring": {
      g.beginPath();
      g.ellipse(100, 112, 34, 38, 0, 0, 7);
      g.strokeStyle = "#0E0E10";
      g.lineWidth = 17;
      g.stroke();
      const l = limb(arc(100, 112, 34, 38, -1.2, 4.3, 9), Array(9).fill(6.4) as number[], 4);
      cutLimb(g, l, { gap: 3.4 });
      cutPlate(g, shape([[72, 66, 0], [100, 44, 0], [128, 66, 0], [118, 88, 0], [82, 88, 0]]), { box: [70, 42, 130, 90], tone: ball(106, 64, 32, 26), gap: 3.4, line: "#F0707F", fill: "#7C1423", rim: 1.6 });
      break;
    }
  }
}
