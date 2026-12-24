import { zed, type Held, type PersonLook, type Pose } from "../people/draw";
import { stampPerson } from "../people/stamp";
import { LAND, NOTE, OPEN, POSE, TILE, V_H, V_W, VILLAGE_H, VILLAGE_W, type VillageFrame, type VillageScene } from "../sim/village";
import { C, halo, Layer, lerp, sharp, Stamps, View, type Drawer, type DrawOptions } from "./base";
import { rain } from "./sky";

const LOOK: Pose[] = ["idle", "walk", "teach", "seek", "sit", "think", "sleep", "slump"];
/** Cloaks of the two trades: earth for the pickers, water for the fishers. */
const CLOAK: PersonLook["cloak"][] = ["ember", { fill: "#7F98C4", shade: "#36476B", line: "#C4D3F2" }];

/** A village seen from the hill: the light turns, windows light up, and everybody goes about their day. */
export class VillageDrawer implements Drawer {
  private view = new View();
  private stamps = new Stamps();
  private layer = new Layer();
  private sc: VillageScene | null = null;
  private dark = 0;
  scene(s: unknown) {
    this.sc = s as VillageScene;
  }
  world(x: number, y: number) {
    return this.view.world(x, y);
  }
  draw(g: CanvasRenderingContext2D, w: number, h: number, a: VillageFrame, f: VillageFrame, k: number, o: DrawOptions) {
    const sc = this.sc;
    if (!sc) return;
    const n = f.x.length;
    if (a.x.length !== n) a = f;
    // Someone who goes far between two pictures (high speed) does not slide through walls.
    const far = (i: number) => Math.hypot(a.x[i]! - f.x[i]!, a.y[i]! - f.y[i]!) > 90;
    const X = (i: number) => (far(i) ? f.x[i]! : lerp(a.x[i]!, f.x[i]!, k));
    const Y = (i: number) => (far(i) ? f.y[i]! : lerp(a.y[i]!, f.y[i]!, k));
    const v = this.view;
    v.fit(w, h, VILLAGE_W, VILLAGE_H + 16);
    v.oy += 16 * v.s;
    v.follow(o.follow, w, h, X(f.sel), Y(f.sel) - 14, Math.max(2, 600 / w + 1), o.dt);
    const t = o.still ? 0 : o.now / 1000;
    const hour = f.hour;
    // Dusk from 19 to 22, dawn from 5 to 7. At high speed the nights blend into one long evening.
    const night = hour < 5 || hour > 22 ? 1 : hour > 19 ? (hour - 19) / 3 : hour < 7 ? (7 - hour) / 2 : 0;
    this.dark += (night - this.dark) * (1 - Math.exp(-o.dt * 4));
    const dark = o.still ? night : this.dark;
    g.fillStyle = C.ink950;
    g.fillRect(0, 0, w, h);
    g.save();
    v.apply(g);
    // The meadow goes on past the village, as far as the window shows.
    const meadow = () => g.fillRect(-v.ox / v.s, -v.oy / v.s, w / v.s, h / v.s);
    g.fillStyle = "#3A3B2B";
    meadow();

    const at = (i: number): [number, number] => [((i % V_W) + 0.5) * TILE, (((i / V_W) | 0) + 0.5) * TILE];
    const [mx, my] = at(sc.market);
    // The ground only changes when somebody draws in it.
    let key = 7;
    for (const c of f.cells) key = (Math.imul(key, 31) + (c === LAND.water ? 1 : 0)) | 0;
    this.layer.draw(g, String(key), -VILLAGE_W / 2, 0, VILLAGE_W * 2, VILLAGE_H, v.s, (q) => this.ground(q, sc, f));
    this.water(g, f, t);

    // From the back to the front: trees, bushes, houses, people.
    const things: [number, () => void][] = [];
    const s = sharp(v.s);
    for (let i = 0; i < f.cells.length; i++) {
      const c = f.cells[i];
      if (c !== LAND.rock && c !== LAND.bush) continue;
      const [x, y] = at(i);
      if (c === LAND.rock) {
        const kind = (i * 7) % 3;
        things.push([y + 8, () => this.stamps.at(g, `tree${kind}`, x - 30, y - 52, 60, 76, s, (q) => tree(q, kind))]);
      } else {
        const berries = Math.floor(f.stock[i]!);
        things.push([y + 6, () => this.stamps.at(g, `bush${berries}`, x - 24, y - 22, 48, 44, s, (q) => bush(q, berries))]);
      }
    }
    sc.houses.forEach((i, q) => {
      const [x, y] = at(i);
      let home = 0;
      for (let p = q; p < n; p += sc.houses.length) if (f.pose[p] === POSE.home) home++;
      things.push([
        y + 12,
        () => {
          this.stamps.at(g, `house${q % 3}`, x - 48, y - 72, 96, 96, s, (c) => house(c, q % 3));
          // One window lights up for each person inside.
          for (let e = 0; e < 2; e++) {
            g.fillStyle = e < home ? "#F7B27C" : "#151417";
            g.fillRect(x - 25 + e * 37, y - 12, 12, 13);
          }
          if (home && !o.mini) this.snore(g, x + 22, y - 66, t + q);
          // Someone cooks: smoke in the morning and in the evening.
          if (!o.mini && !o.still && ((hour > 6 && hour < 9) || (hour > 17 && hour < 21))) for (let e = 0; e < 3; e++) {
            const p = (t * 0.16 + e / 3 + q * 0.21) % 1;
            halo(g, x + 19 + p * 16, y - 70 - p * 34, 6 + p * 11, "170,166,160", 0.32 * (1 - p));
          }
        },
      ]);
    });
    things.push([my + 14, () => {
      // The stall is painted again when its shelves change.
      const open = f.hour >= OPEN[0] && f.hour < OPEN[1];
      const full = [Math.min(10, Math.ceil(f.store[0] / 2)), Math.min(10, Math.ceil(f.store[1] / 2))] as const;
      this.stamps.at(g, `stall${open ? 1 : 0}|${full}|${dark > 0.05 ? 1 : 0}`, mx - 66, my - 72, 132, 104, s, (q) => (q.translate(66 - mx, 72 - my), this.market(q, mx, my, f, dark)));
    }]);
    const size = 48 * Math.min(1.75, Math.max(1, 0.62 / v.s));
    for (let i = 0; i < n; i++) {
      const p = f.pose[i]!;
      if (p === POSE.home) continue;
      const x = X(i);
      const y = Y(i);
      const hold = f.hold[i]!;
      const held: Held | null = p === POSE.fish || p === POSE.faint ? null : p === POSE.pick || hold & 1 ? "basket" : hold ? "sack" : null;
      things.push([
        y,
        () => {
          if (i === f.sel && !o.mini) {
            g.strokeStyle = C.crimsonLight;
            g.lineWidth = 2;
            g.beginPath();
            g.ellipse(x, y + 9, 18, 7, 0, 0, 7);
            g.stroke();
          }
          stampPerson(g, x, y + 11, size, { pose: LOOK[p]!, t: t + i * 0.61, dir: f.dir[i]!, cloak: CLOAK[f.trade[i]!], hold: held, seed: i, wise: 0.65 - f.need[i]! * 0.6, lit: i === f.sel && !o.mini }, s);
          if (!o.mini && f.need[i]! > 0.72 && p !== POSE.faint) this.need(g, x + 13, y - size * 0.92, f.need[i]!, t + i);
          if (p === POSE.fish) this.rod(g, x, y, f.dir[i]!, size, t + i);
        },
      ]);
    }
    things.sort((p, q) => p[0] - q[0]);
    for (const [, paint] of things) paint();

    // Night falls on everything, then lamps cut holes of light in it.
    if (dark > 0.02) {
      g.fillStyle = `rgba(9,10,24,${dark * 0.7})`;
      meadow();
      g.globalCompositeOperation = "lighter";
      const lamp = (x: number, y: number, r: number, p: number) => {
        halo(g, x, y, r, "238,150,70", p * dark);
      };
      lamp(mx, my - 20, 150, 0.4);
      sc.houses.forEach((i, q) => {
        let home = false;
        for (let p = q; p < n; p += sc.houses.length) home ||= f.pose[p] === POSE.home;
        if (home) lamp(at(i)[0], at(i)[1] - 5, 85, 0.42);
      });
      g.globalCompositeOperation = "source-over";
    }
    if (!o.mini) this.notes(g, f, size);
    g.restore();
    // One day in five or so it rains for a few hours; the bushes do not mind.
    const wet = Math.sin(f.day * 12.9898) * 43758.5;
    const from = 8 + (Math.abs(wet) % 7);
    if (!o.mini && !o.still && Math.abs(wet) % 1 < 0.22 && hour > from && hour < from + 5) rain(g, w, h, t, 0.7 * Math.min(1, hour - from, from + 5 - hour));
  }
  /** Somebody who can hardly go on: a small cloud over the head, darker as it gets worse. */
  private need(g: CanvasRenderingContext2D, x: number, y: number, need: number, t: number) {
    const b = Math.sin(t * 2.4) * 1.2;
    g.fillStyle = need > 0.9 ? C.crimsonLight : C.ivoryDim;
    g.globalAlpha = 0.85;
    g.beginPath();
    g.arc(x, y + b, 4, 0, 7);
    g.arc(x + 5, y - 1 + b, 5, 0, 7);
    g.arc(x + 10, y + b, 3.6, 0, 7);
    g.rect(x, y + b, 10, 4);
    g.fill();
    g.globalAlpha = 1;
  }

  private ground(g: CanvasRenderingContext2D, sc: VillageScene, f: VillageFrame) {
    // Paths worn between the houses and the market, tufts elsewhere.
    const at = (i: number): [number, number] => [((i % V_W) + 0.5) * TILE, (((i / V_W) | 0) + 0.5) * TILE];
    const [mx, my] = at(sc.market);
    g.strokeStyle = "#4E4632";
    g.lineWidth = 20;
    g.lineCap = "round";
    g.beginPath();
    for (const i of sc.houses) {
      const [x, y] = at(i);
      g.moveTo(x, y + 20);
      g.quadraticCurveTo((x + mx) / 2 + (y - my) * 0.12, (y + my) / 2 + (mx - x) * 0.06, mx, my + 10);
    }
    g.stroke();
    g.strokeStyle = "#54553C";
    g.lineWidth = 1.5;
    g.beginPath();
    for (let q = 0, r = 11; q < 330; q++) {
      r = (r * 48271) % 2147483647;
      const x = (r % (VILLAGE_W * 2)) - VILLAGE_W / 2;
      r = (r * 48271) % 2147483647;
      const y = r % VILLAGE_H;
      g.moveTo(x, y);
      g.lineTo(x - 2, y - 6);
      g.moveTo(x + 3, y);
      g.lineTo(x + 6, y - 5);
    }
    g.stroke();
    const wet = (x: number, y: number) => f.cells[y * V_W + x] === LAND.water;
    const pass = (grow: number, color: string) => {
      g.fillStyle = color;
      g.beginPath();
      for (let y = 0; y < V_H; y++) for (let x = 0; x < V_W; x++) if (wet(x, y)) g.roundRect(x * TILE - grow, y * TILE - grow, TILE + grow * 2, TILE + grow * 2, 14);
      g.fill();
    };
    pass(9, "#5A5138");
    pass(4, "#27425F");
  }
  private water(g: CanvasRenderingContext2D, f: VillageFrame, t: number) {
    const wet = (x: number, y: number) => f.cells[y * V_W + x] === LAND.water;
    // Waves; fewer fish, quieter water.
    g.strokeStyle = `rgba(143,168,232,${0.16 + f.lake * 0.3})`;
    g.lineWidth = 1.8;
    g.beginPath();
    for (let y = 0; y < V_H; y++)
      for (let x = 0; x < V_W; x++) {
        if (!wet(x, y) || (x + y * 2) % 3) continue;
        const d = Math.sin(t * 0.9 + x * 1.7 + y) * 5;
        const px = x * TILE + 8 + d;
        const py = y * TILE + 22;
        g.moveTo(px, py);
        g.quadraticCurveTo(px + 6, py - 5, px + 12, py);
        g.quadraticCurveTo(px + 18, py + 5, px + 24, py);
      }
    g.stroke();
  }
  private market(g: CanvasRenderingContext2D, x: number, y: number, f: VillageFrame, dark: number) {
    const open = f.hour >= OPEN[0] && f.hour < OPEN[1];
    g.fillStyle = "rgba(0,0,0,.35)";
    g.beginPath();
    g.ellipse(x + 4, y + 14, 56, 14, 0, 0, 7);
    g.fill();
    g.fillStyle = "#4A3624";
    g.fillRect(x - 46, y - 14, 92, 24);
    g.fillStyle = "#6E4A2A";
    g.fillRect(x - 46, y - 20, 92, 8);
    g.fillRect(x - 46, y - 58, 5, 50);
    g.fillRect(x + 41, y - 58, 5, 50);
    // The shelves show what is really in stock.
    const show = (from: number, count: number, paint: (px: number, py: number) => void) => {
      for (let i = 0; i < Math.min(10, count); i++) paint(from + (i % 5) * 7.4, y - 24 - Math.floor(i / 5) * 6);
    };
    show(x - 38, Math.ceil(f.store[0] / 2), (px, py) => ((g.fillStyle = C.crimson), g.beginPath(), g.arc(px, py, 3.2, 0, 7), g.fill()));
    show(x + 8, Math.ceil(f.store[1] / 2), (px, py) => fish(g, px, py, 0.62));
    for (let i = 0; i < 8; i++) {
      g.fillStyle = open ? (i % 2 ? "#E6DFD1" : "#C4223A") : i % 2 ? "#55524D" : "#3A3A40";
      g.beginPath();
      g.moveTo(x - 52 + i * 13, y - 60);
      g.lineTo(x - 39 + i * 13, y - 60);
      g.lineTo(x - 39 + i * 13, y - 44);
      g.arc(x - 45.5 + i * 13, y - 44, 6.5, 0, Math.PI);
      g.fill();
    }
    g.fillStyle = "#26262B";
    g.fillRect(x - 54, y - 65, 108, 6);
    if (dark > 0.05) {
      g.fillStyle = "#F7B27C";
      g.beginPath();
      g.arc(x, y - 36, 4, 0, 7);
      g.fill();
    }
  }
  private rod(g: CanvasRenderingContext2D, x: number, y: number, dir: number, size: number, t: number) {
    const r = size / 48;
    const tip = [x + dir * 34 * r, y - 38 * r] as const;
    g.strokeStyle = "#C9A36A";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x + dir * 6 * r, y - 14 * r);
    g.lineTo(...tip);
    g.stroke();
    g.strokeStyle = "rgba(242,237,227,.55)";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(...tip);
    g.lineTo(tip[0] + dir * 3, y + 8 + Math.sin(t * 2.2) * 2);
    g.stroke();
    g.fillStyle = C.crimson;
    g.beginPath();
    g.arc(tip[0] + dir * 3, y + 8 + Math.sin(t * 2.2) * 2, 2.6, 0, 7);
    g.fill();
  }
  private snore(g: CanvasRenderingContext2D, x: number, y: number, t: number) {
    g.strokeStyle = C.ivoryDim;
    for (let i = 0; i < 2; i++) {
      const p = (t * 0.35 + i * 0.5) % 1;
      const r = 2.6 + p * 2.2;
      g.globalAlpha = Math.sin(p * Math.PI) * 0.8;
      zed(g, x + p * 12, y - p * 22 - r, r);
    }
    g.globalAlpha = 1;
  }
  /** What has just happened, above the heads: a coin, a bowl, a closed shop. */
  private notes(g: CanvasRenderingContext2D, f: VillageFrame, size: number) {
    for (let i = 0; i < f.notes.length; i += 4) {
      const age = f.notes[i + 3]!;
      const p = age / 1.2;
      if (p > 1) continue;
      const x = f.notes[i]!;
      const y = f.notes[i + 1]! - size - 2 - p * 20;
      g.save();
      g.globalAlpha = 1 - p * p;
      g.translate(x, y);
      switch (f.notes[i + 2]) {
        case NOTE.meal:
          g.fillStyle = C.ivory;
          g.beginPath();
          g.arc(0, 0, 9, 0, Math.PI);
          g.fill();
          g.strokeStyle = C.ember;
          g.lineWidth = 1.8;
          g.beginPath();
          for (const q of [-4, 3]) (g.moveTo(q, -3), g.quadraticCurveTo(q + 3, -7, q, -11));
          g.stroke();
          break;
        case NOTE.coin:
          g.fillStyle = C.gold;
          g.strokeStyle = "#7A5A1E";
          g.lineWidth = 1.6;
          g.beginPath();
          g.arc(0, 0, 7, 0, 7);
          g.fill();
          g.stroke();
          break;
        case NOTE.berry:
          g.fillStyle = C.crimsonLight;
          g.beginPath();
          g.arc(0, 0, 4.5, 0, 7);
          g.fill();
          break;
        case NOTE.fish:
          fish(g, 0, 0, 1.1);
          break;
        case NOTE.closed:
          g.strokeStyle = C.ivoryDim;
          g.lineWidth = 2.6;
          g.beginPath();
          g.moveTo(-6, -6);
          g.lineTo(6, 6);
          g.moveTo(6, -6);
          g.lineTo(-6, 6);
          g.stroke();
          break;
        case NOTE.faint:
          g.strokeStyle = C.ember;
          g.lineWidth = 2.2;
          g.beginPath();
          for (let q = 0; q < 26; q++) g.lineTo(Math.cos(q * 0.6) * q * 0.36, Math.sin(q * 0.6) * q * 0.36);
          g.stroke();
          break;
        default:
          g.fillStyle = C.ivoryDim;
          g.beginPath();
          g.arc(0, 0, 3, 0, 7);
          g.fill();
      }
      g.restore();
    }
  }
}

function fish(g: CanvasRenderingContext2D, x: number, y: number, s: number) {
  g.fillStyle = "#A9BCE8";
  g.beginPath();
  g.ellipse(x, y, 6.5 * s, 3.4 * s, 0, 0, 7);
  g.moveTo(x - 5 * s, y);
  g.lineTo(x - 10 * s, y - 4 * s);
  g.lineTo(x - 10 * s, y + 4 * s);
  g.fill();
}
/** Painted in a box of 60 by 76, foot at (30, 68). */
function tree(g: CanvasRenderingContext2D, kind: number) {
  g.fillStyle = "rgba(0,0,0,.35)";
  g.beginPath();
  g.ellipse(33, 68, 20, 6, 0, 0, 7);
  g.fill();
  g.fillStyle = "#4A3624";
  g.fillRect(27, 54, 6, 14);
  const top = [6, 14, 2][kind]!;
  for (let i = 0; i < 3; i++) {
    const y = top + i * ((56 - top) / 3.4);
    const r = 11 + i * 5;
    g.fillStyle = ["#2C5C48", "#264F3F", "#204236"][i]!;
    g.beginPath();
    g.moveTo(30, y);
    g.lineTo(30 + r, y + 23);
    g.quadraticCurveTo(30, y + 28, 30 - r, y + 23);
    g.fill();
  }
  g.strokeStyle = "rgba(154,223,194,.4)";
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(30, top + 2);
  g.lineTo(21, top + 20);
  g.stroke();
}
function bush(g: CanvasRenderingContext2D, berries: number) {
  g.fillStyle = "rgba(0,0,0,.32)";
  g.beginPath();
  g.ellipse(26, 35, 19, 6, 0, 0, 7);
  g.fill();
  g.fillStyle = berries ? "#356B52" : "#33463C";
  g.beginPath();
  g.arc(14, 26, 10, 0, 7);
  g.arc(24, 19, 12, 0, 7);
  g.arc(34, 26, 10, 0, 7);
  g.rect(12, 26, 24, 9);
  g.fill();
  g.fillStyle = C.crimsonLight;
  for (const [x, y] of ([[16, 25], [31, 22], [24, 15], [25, 29]] as const).slice(0, berries)) (g.beginPath(), g.arc(x, y, 3.3, 0, 7), g.fill());
}
/** Painted in a box of 96 by 96, door at the bottom in the middle. */
function house(g: CanvasRenderingContext2D, kind: number) {
  g.fillStyle = "rgba(0,0,0,.38)";
  g.beginPath();
  g.ellipse(53, 85, 42, 9, 0, 0, 7);
  g.fill();
  g.fillStyle = "#4B463E";
  g.fillRect(16, 48, 64, 38);
  g.fillStyle = "#3B3731";
  g.fillRect(64, 48, 16, 38);
  g.fillStyle = "#241A12";
  g.fillRect(41, 64, 14, 22);
  g.fillStyle = ["#6B1220", "#5A3A22", "#3D3A45"][kind]!;
  g.beginPath();
  g.moveTo(8, 52);
  g.lineTo(30, 16);
  g.lineTo(66, 16);
  g.lineTo(88, 52);
  g.fill();
  g.strokeStyle = "rgba(242,237,227,.18)";
  g.lineWidth = 1.3;
  g.beginPath();
  for (let i = 1; i < 4; i++) (g.moveTo(30 - i * 5.5, 16 + i * 9), g.lineTo(66 + i * 5.5, 16 + i * 9));
  g.stroke();
  g.fillStyle = "#5C564C";
  g.fillRect(62, 4, 9, 20);
}
