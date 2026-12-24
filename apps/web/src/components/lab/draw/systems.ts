import type { SystemId } from "../sim/core";
import { AH, AW, CELL, NEST, type AntsFrame, type AntsScene } from "../sim/systems/ants";
import { EH, EW, type EpidemicFrame } from "../sim/systems/epidemic";
import { SQ, VH, VW, type EvacFrame, type EvacScene } from "../sim/systems/evacuation";
import { FLOORS, type LiftsFrame } from "../sim/systems/lifts";
import { HOUSES, type NetFrame, type NetScene } from "../sim/systems/network";
import { FH, FW, type NeuronsFrame } from "../sim/systems/neurons";
import type { PlanFrame, PlanScene } from "../sim/systems/planning";
import { deskAt, SEATS, type ServerFrame } from "../sim/systems/server";
import { stampPerson } from "../people/stamp";
import type { PersonLook } from "../people/draw";
import { at, C, font, halo, Layer, lerp, lineageColor, LINEAGE, ramp, sharp, View, type Drawer, type DrawOptions } from "./base";

type G = CanvasRenderingContext2D;
const canvas = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });

/** A flat place of fixed size, seen from above: the frame around every system. */
abstract class Place implements Drawer {
  protected view = new View();
  protected layer = new Layer();
  protected rev = 0;
  protected sc: never = null as never;
  protected w = 960;
  protected h = 600;
  scene(s: unknown) {
    this.sc = s as never;
    this.rev++;
  }
  world(x: number, y: number): [number, number] {
    return this.view.world(x, y);
  }
  draw(g: G, w: number, h: number, a: never, b: never, k: number, o: DrawOptions) {
    g.fillStyle = C.ink950;
    g.fillRect(0, 0, w, h);
    this.view.fit(w, h, this.w, this.h, o.mini ? 4 : 8);
    g.save();
    this.view.apply(g);
    if (this.sc !== null) this.paint(g, a, b, k, o);
    g.restore();
  }
  protected ground(g: G, key: string, paint: (g: G) => void) {
    this.layer.draw(g, `${key}${this.rev}`, 0, 0, this.w, this.h, this.view.s, paint);
  }
  protected who(g: G, x: number, y: number, size: number, look: PersonLook) {
    stampPerson(g, x, y, size, look, sharp(this.view.s));
  }
  protected abstract paint(g: G, a: never, b: never, k: number, o: DrawOptions): void;
}
const floor = (g: G, w: number, h: number, color: string) => {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(0, 0, w, h, 10);
  g.fill();
};

class AntsDrawer extends Place {
  private sheet = canvas(AW, AH);
  private seen = -1;
  protected paint(g: G, a: AntsFrame, b: AntsFrame, k: number, o: DrawOptions) {
    const { walls } = this.sc as AntsScene;
    this.ground(g, "a", (q) => floor(q, 960, 600, "#1A1613"));
    if (b.rev !== this.seen) {
      this.seen = b.rev;
      const q = this.sheet.getContext("2d")!;
      const img = q.createImageData(AW, AH);
      for (let i = 0; i < AW * AH; i++) {
        const t = b.trail[i]!;
        const h = b.home[i]!;
        if (t >= h * 0.6) img.data.set([238, 138, 58, Math.min(215, t)], i * 4);
        else img.data.set([108, 143, 214, Math.min(110, h * 0.5)], i * 4);
      }
      q.putImageData(img, 0, 0);
    }
    g.imageSmoothingEnabled = true;
    g.drawImage(this.sheet, 0, 0, 960, 600);
    for (let i = 0; i < AW * AH; i++) if (b.food[i]) ((g.fillStyle = i % 3 ? "#7CCBA8" : "#4FA884"), g.fillRect((i % AW) * CELL + 1, ((i / AW) | 0) * CELL + 1, CELL - 2, CELL - 2));
    if (!this.wall.c || this.wall.rev !== this.rev) {
      const c = (this.wall.c = canvas(960, 600));
      this.wall.rev = this.rev;
      const q = c.getContext("2d")!;
      q.fillStyle = "#0E0C0B";
      for (let i = 0; i < AW * AH; i++) if (walls[i]) q.fillRect((i % AW) * CELL, ((i / AW) | 0) * CELL + 3, CELL + 0.5, CELL + 0.5);
      q.fillStyle = "#3A342E";
      for (let i = 0; i < AW * AH; i++) if (walls[i]) q.fillRect((i % AW) * CELL, ((i / AW) | 0) * CELL, CELL + 0.5, CELL + 0.5);
    }
    g.drawImage(this.wall.c, 0, 0);
    g.fillStyle = "#4A3A2A";
    g.beginPath();
    g.arc(NEST[0], NEST[1], 24, 0, 7);
    g.fill();
    g.fillStyle = "#0E0C0B";
    g.beginPath();
    g.arc(NEST[0], NEST[1], 9, 0, 7);
    g.fill();
    // Three beads and a load: enough for an ant.
    const n = Math.min(a.x.length, b.x.length);
    const body = new Path2D();
    const load = new Path2D();
    const s = o.mini ? 1.5 : 1;
    for (let i = 0; i < n; i++) {
      const jump = Math.abs(a.x[i]! - b.x[i]!) > 40 || Math.abs(a.y[i]! - b.y[i]!) > 40;
      const x = jump ? b.x[i]! : lerp(a.x[i]!, b.x[i]!, k);
      const y = jump ? b.y[i]! : lerp(a.y[i]!, b.y[i]!, k);
      const c = Math.cos(b.a[i]!);
      const q = Math.sin(b.a[i]!);
      for (const [d, r] of [[-3.2, 2.1], [0, 1.4], [2.8, 1.7]] as const) (body.moveTo(x + c * d * s + r * s, y + q * d * s), body.arc(x + c * d * s, y + q * d * s, r * s, 0, 7));
      if (b.load[i]) (load.moveTo(x + c * 6 + 2, y + q * 6), load.arc(x + c * 6 * s, y + q * 6 * s, 2.1 * s, 0, 7));
    }
    g.fillStyle = C.ivory;
    g.fill(body);
    g.fillStyle = C.sage;
    g.fill(load);
  }
  private wall: { c: HTMLCanvasElement | null; rev: number } = { c: null, rev: -1 };
}

class EpidemicDrawer extends Place {
  protected override w = EW;
  protected override h = EH;
  protected paint(g: G, a: EpidemicFrame, b: EpidemicFrame, k: number, o: DrawOptions) {
    this.ground(g, "e", (q) => {
      floor(q, EW, EH, "#1B1D1C");
      q.strokeStyle = "#232625";
      q.lineWidth = 26;
      q.lineCap = "round";
      for (const [x1, y1, x2, y2] of [[40, 300, 920, 300], [480, 40, 480, 560], [160, 60, 160, 540], [800, 60, 800, 540]] as const) (q.beginPath(), q.moveTo(x1, y1), q.lineTo(x2, y2), q.stroke());
    });
    const order = [...b.x.keys()].sort((i, j) => b.y[i]! - b.y[j]!);
    const size = o.mini ? 34 : 25;
    for (const i of order) if (b.s[i] === 1) halo(g, lerp(a.x[i]!, b.x[i]!, k), lerp(a.y[i]!, b.y[i]!, k) - 6, 30, "215,38,61", 0.4);
    for (const i of order) {
      const x = lerp(a.x[i] ?? b.x[i]!, b.x[i]!, k);
      const y = lerp(a.y[i] ?? b.y[i]!, b.y[i]!, k);
      const s = b.s[i]!;
      const still = b.home[i] || s === 4;
      if (still) {
        g.strokeStyle = s === 4 ? C.crimson : "#4A4844";
        g.lineWidth = 1;
        g.strokeRect(x - 11, y - 25, 22, 28);
      }
      this.who(g, x, y, size, { pose: s === 4 ? "slump" : still ? "sit" : "walk", t: o.still ? 0 : b.t * 0.8, seed: i, dir: b.x[i]! < (a.x[i] ?? 0) ? -1 : 1, cloak: s === 1 || s === 4 ? "crimson" : s === 2 ? "sage" : s === 3 ? { fill: "#6C8FD6", shade: "#34527E", line: "#A9BFEE" } : "ivory", wise: s === 1 ? 0 : 0.7, bare: true });
    }
  }
}

const JAM = ramp(["#1D1D21", "#4A0F18", "#D7263D", "#EE8A3A"], 32);
class EvacDrawer extends Place {
  protected override w = VW * SQ;
  protected override h = VH * SQ;
  protected paint(g: G, a: EvacFrame, b: EvacFrame, k: number, o: DrawOptions) {
    const { plan } = this.sc as EvacScene;
    this.ground(g, "v", (q) => {
      q.fillStyle = "#1D1D21";
      q.fillRect(0, 0, this.w, this.h);
      q.fillStyle = "#212126";
      for (let i = 0; i < VW * VH; i++) if ((i + ((i / VW) | 0)) % 2) q.fillRect((i % VW) * SQ, ((i / VW) | 0) * SQ, SQ, SQ);
    });
    for (let i = 0; i < b.jam.length; i++)
      if (b.jam[i]! > 10 && plan[i] !== 1) {
        g.globalAlpha = Math.min(0.75, b.jam[i]! / 200);
        g.fillStyle = at(JAM, b.jam[i]! / 255);
        g.fillRect((i % VW) * SQ, ((i / VW) | 0) * SQ, SQ, SQ);
      }
    g.globalAlpha = 1;
    for (let i = 0; i < plan.length; i++) {
      const x = (i % VW) * SQ;
      const y = ((i / VW) | 0) * SQ;
      if (plan[i] === 1) {
        g.fillStyle = "#54545C";
        g.fillRect(x, y, SQ + 0.4, SQ + 0.4);
        if (plan[i + VW] !== 1) ((g.fillStyle = "#34343A"), g.fillRect(x, y + SQ - 5, SQ + 0.4, 5));
      } else if (plan[i] === 2) ((g.fillStyle = C.sage), g.fillRect(x + 1, y + 1, SQ - 2, SQ - 2), halo(g, x + SQ / 2, y + SQ / 2, 34, "124,203,168", 0.35));
    }
    const same = a.epoch === b.epoch;
    const order = [...b.x.keys()].filter((i) => b.s[i]).sort((i, j) => b.y[i]! - b.y[j]!);
    for (const i of order) {
      const x = same ? lerp(a.x[i]!, b.x[i]!, k) : b.x[i]!;
      const y = same ? lerp(a.y[i]!, b.y[i]!, k) : b.y[i]!;
      const stuck = b.s[i] === 2;
      this.who(g, x, y + 5, o.mini ? 26 : 21, { pose: stuck ? "idle" : "run", t: o.still ? 0 : b.t, seed: i, dir: same && b.x[i]! < a.x[i]! ? -1 : 1, cloak: stuck ? "ember" : (["ivory", "sage", "crimson"] as const)[i % 3], wise: stuck ? 0.1 : 0.6, bare: true });
    }
  }
}

class ServerDrawer extends Place {
  protected paint(g: G, a: ServerFrame, b: ServerFrame, k: number, o: DrawOptions) {
    this.ground(g, "s", (q) => {
      floor(q, 960, 600, "#17171A");
      q.fillStyle = "#1D1D21";
      q.fillRect(0, 210, 190, 170);
      q.fillStyle = "#26262B";
      q.fillRect(176, 196, 14, 198);
    });
    for (let d = 0; d < b.desk.length; d++) {
      const [x, y] = deskAt(d);
      const on = b.desk[d];
      g.globalAlpha = on ? 1 : 0.25;
      g.fillStyle = on === 2 ? "#4A0F18" : "#2C2C31";
      g.beginPath();
      g.roundRect(x - 14, y - 4, 62, 50, 4);
      g.fill();
      if (on === 1) {
        // Rack lights: how busy it has been lately.
        for (let i = 0; i < 6; i++) ((g.fillStyle = i / 6 < b.busy[d]! ? (b.busy[d]! > 0.85 ? C.crimson : b.busy[d]! > 0.6 ? C.ember : C.sage) : "#3A3A40"), g.fillRect(x - 8 + i * 8.5, y + 36, 6, 5));
        this.who(g, x + 17, y + 32, 34, { pose: b.line[d] ? "write" : "idle", t: o.still ? 0 : b.t, seed: d, dir: -1, cloak: "ink", hold: "quill" });
      } else if (on === 2) ((g.strokeStyle = C.crimson), (g.lineWidth = 3), g.beginPath(), g.moveTo(x + 4, y + 8), g.lineTo(x + 30, y + 32), g.moveTo(x + 30, y + 8), g.lineTo(x + 4, y + 32), g.stroke());
      g.globalAlpha = 1;
    }
    for (let i = 0; i < SEATS; i++) {
      const s = b.s[i];
      if (!s) continue;
      const same = a.id[i] === b.id[i] && a.s[i];
      const x = same ? lerp(a.x[i]!, b.x[i]!, k) : b.x[i]!;
      const y = same ? lerp(a.y[i]!, b.y[i]!, k) : b.y[i]!;
      const moves = same && Math.hypot(b.x[i]! - a.x[i]!, b.y[i]! - a.y[i]!) > 0.8;
      const w = b.wait[i]!;
      this.who(g, x, y, 27, { pose: moves ? "run" : s === 1 && w > 4 ? "hot" : "idle", t: o.still ? 0 : b.t, seed: b.id[i]!, dir: s === 4 ? -1 : 1, cloak: s === 3 ? "sage" : s === 4 ? "crimson" : w > 4 ? "crimson" : w > 1.5 ? "ember" : "ivory", hold: s === 3 ? "paper" : null, wise: w > 4 ? 0 : 0.6, bare: true });
    }
  }
}

class NetDrawer extends Place {
  protected paint(g: G, a: NetFrame, b: NetFrame, k: number, o: DrawOptions) {
    const { nodes, links } = this.sc as NetScene;
    this.ground(g, "n", (q) => floor(q, 960, 600, "#161A18"));
    g.lineCap = "round";
    links.forEach(([p, q], i) => {
      const off = b.cut[i] || b.down[p] || b.down[q];
      g.strokeStyle = off ? "#4A0F18" : "#3A3A33";
      g.lineWidth = off ? 3 : 9;
      g.setLineDash(off ? [6, 10] : []);
      g.beginPath();
      g.moveTo(...nodes[p]!);
      g.lineTo(...nodes[q]!);
      g.stroke();
    });
    g.setLineDash([]);
    nodes.forEach(([x, y], i) => {
      const off = b.down[i];
      if (b.queue[i]! > 4) halo(g, x, y, 56, "215,38,61", Math.min(0.6, b.queue[i]! / 18));
      g.fillStyle = off ? "#26262B" : i === HOUSES - 1 ? "#6B1220" : "#3A3A40";
      g.fillRect(x - 17, y - 14, 34, 26);
      g.beginPath();
      g.moveTo(x - 23, y - 13);
      g.lineTo(x, y - 33);
      g.lineTo(x + 23, y - 13);
      g.fillStyle = off ? "#1D1D21" : i === HOUSES - 1 ? C.crimson : "#6B6760";
      g.fill();
      g.fillStyle = off ? "#17171A" : C.gold;
      g.fillRect(x - 5, y - 3, 10, 15);
      for (let q = 0; q < Math.min(14, b.queue[i]!); q++) ((g.fillStyle = q > 9 ? C.crimson : C.ivory), g.fillRect(x - 17 + (q % 7) * 5, y + 16 + (q > 6 ? 5 : 0), 3.6, 3.6));
    });
    // Runners are matched by their place in the list: between two pictures, only those on the same road.
    for (let i = 0; i < b.runs.length; i += 4) {
      const link = b.runs[i]!;
      const dir = b.runs[i + 1]!;
      const [p, q] = links[link]!;
      const near = a.runs[i] === link && a.runs[i + 1] === dir && a.runs[i + 3] === b.runs[i + 3] && a.runs[i + 2]! < b.runs[i + 2]! ? lerp(a.runs[i + 2]!, b.runs[i + 2]!, k) : b.runs[i + 2]!;
      const u = dir > 0 ? near : 1 - near;
      const [x1, y1] = nodes[p]!;
      const [x2, y2] = nodes[q]!;
      const side = (x2 - x1) * dir;
      this.who(g, x1 + (x2 - x1) * u, y1 + (y2 - y1) * u + 5 * dir + 4, o.mini ? 30 : 23, { pose: "run", t: o.still ? 0 : b.t, seed: i, dir: side < 0 ? -1 : 1, cloak: b.runs[i + 3] === HOUSES - 1 ? "crimson" : "ivory", hold: "paper", bare: true });
    }
  }
}

class NeuronsDrawer extends Place {
  private sheet = canvas(FW, FH);
  private last: Int8Array | null = null;
  protected paint(g: G, _: NeuronsFrame, b: NeuronsFrame, _k: number, o: DrawOptions) {
    if (this.last !== b.field) {
      this.last = b.field;
      const q = this.sheet.getContext("2d")!;
      const img = q.createImageData(FW, FH);
      for (let i = 0; i < b.field.length; i++) {
        const v = b.field[i]! / 127;
        const p = Math.min(1, Math.abs(v) * 0.72);
        const [r, gr, bl] = v > 0 ? [170, 34, 54] : [72, 104, 176];
        img.data.set([20 + (r - 20) * p, 20 + (gr - 20) * p, 24 + (bl - 24) * p, 255], i * 4);
      }
      q.putImageData(img, 0, 0);
    }
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(this.sheet, 0, 0, 960, 600);
    for (let i = 0; i < b.px.length; i++) {
      const c = b.pc[i]!;
      g.beginPath();
      g.arc(b.px[i]!, b.py[i]!, o.mini ? 8 : 6, 0, 7);
      g.fillStyle = c > 0 ? "#F0707F" : "#A9BFEE";
      g.strokeStyle = C.ink950;
      g.lineWidth = 1.6;
      // Those kept for the exam are rings: the network never learns from them.
      if (Math.abs(c) === 2) ((g.strokeStyle = g.fillStyle), (g.lineWidth = 2.4), g.stroke());
      else (g.fill(), g.stroke());
    }
    this.who(g, 910, 588, 74, { pose: b.hud.exam! > 95 ? "cheer" : "think", t: o.still ? 0 : o.now / 1000, dir: -1, cloak: "ivory", hold: "quill", wise: b.hud.exam! / 100 });
  }
}

const TINTS = LINEAGE.filter((_, i) => i !== 5);
class PlanDrawer extends Place {
  protected override h = 480;
  protected paint(g: G, _: PlanFrame, b: PlanFrame, _k: number, o: DrawOptions) {
    const s = this.sc as PlanScene;
    const hours = s.slots.map((v) => v % 24);
    const first = Math.min(...hours);
    const rows = Math.max(...hours) - first + 1;
    const cw = 900 / s.days;
    const rh = 370 / rows;
    const X = (d: number) => 48 + d * cw;
    const Y = (h: number) => 34 + (h - first) * rh;
    this.ground(g, "p", (q) => {
      floor(q, 960, 480, "#17171A");
      q.font = font(12, 600);
      q.textAlign = "center";
      const from = s.from ? new Date(s.from) : null;
      for (let d = 0; d < s.days; d++) {
        const day = from ? new Date(from.getFullYear(), from.getMonth(), from.getDate() + d) : null;
        q.fillStyle = C.ivoryDim;
        if (d % Math.ceil(s.days / 16) === 0) q.fillText(day ? `${day.getDate()}/${day.getMonth() + 1}` : `${d + 1}`, X(d) + cw / 2, 22);
        q.fillStyle = "#1D1D21";
        q.fillRect(X(d) + 1, 34, cw - 2, rows * rh);
      }
      q.textAlign = "right";
      q.fillStyle = C.ivoryLow;
      for (let h = 0; h < rows; h++) if (rows < 9 || h % 2 === 0) q.fillText(`${first + h} h`, 42, Y(first + h) + rh / 2 + 4);
      q.fillStyle = "#2C2C31";
      for (const v of s.slots) q.fillRect(X(Math.floor(v / 24)) + 2, Y(v % 24) + 1, cw - 4, rh - 2);
    });
    // Faint, one of the plans being tried; in full, the best one.
    s.slots.forEach((v, i) => {
      const x = X(Math.floor(v / 24)) + 2;
      const y = Y(v % 24) + 1;
      const j = b.best[i]!;
      if (j >= 0) {
        g.fillStyle = TINTS[j % TINTS.length]!;
        g.fillRect(x, y, cw - 4, rh - 2);
        if (v + 1 > s.jobs[j]!.due) ((g.strokeStyle = C.ivory), (g.lineWidth = 2), g.strokeRect(x + 1, y + 1, cw - 6, rh - 4));
      }
      const q = b.tried[i]!;
      if (q >= 0 && !o.still) ((g.fillStyle = TINTS[q % TINTS.length]!), g.fillRect(x + cw - 11, y + rh / 2 - 3, 5, 5));
    });
    // The dates that matter: a flag in the colour of the work.
    s.jobs.forEach((j, i) => {
      const d = Math.min(s.days - 0.02, j.due / 24);
      const x = X(d);
      g.fillStyle = TINTS[i % TINTS.length]!;
      g.fillRect(x - 1, 34, 2, rows * rh);
      g.beginPath();
      g.moveTo(x, 34 + i * 3);
      g.lineTo(x - 13, 39 + i * 3);
      g.lineTo(x, 44 + i * 3);
      g.fill();
    });
    const n = b.scores.length;
    const w = 900 / n;
    for (let i = 0; i < n; i++) {
      const h = Math.max(1, (b.scores[i]! / 100) * 44);
      g.fillStyle = i ? "#54545C" : C.crimson;
      g.fillRect(48 + i * w, 468 - h, Math.max(1, w - 1), h);
    }
  }
}

class LiftsDrawer extends Place {
  protected paint(g: G, a: LiftsFrame, b: LiftsFrame, k: number, o: DrawOptions) {
    const fh = 58;
    const Y = (f: number) => 592 - f * fh;
    const n = b.at.length;
    const lx = (i: number) => 120 + i * 78;
    const door = lx(n - 1) + 64;
    this.ground(g, `l${n}`, (q) => {
      floor(q, 960, 600, "#17171A");
      for (let f = 0; f < FLOORS; f++) {
        q.fillStyle = f % 2 ? "#1F1F23" : "#1B1B1F";
        q.fillRect(80, Y(f) - fh, 860, fh);
        q.fillStyle = "#3A3A40";
        q.fillRect(80, Y(f) - 2, 860, 2);
        q.fillStyle = C.ivoryDim;
        q.font = font(17);
        q.textAlign = "right";
        q.fillText(String(f), 68, Y(f) - 20);
        q.fillStyle = "#2A2622";
        for (let i = 0; i < 4; i++) q.fillRect(740 + i * 48, Y(f) - 44, 28, 24);
      }
      q.fillStyle = C.ink950;
      for (let i = 0; i < n; i++) q.fillRect(lx(i) - 33, Y(FLOORS - 1) - fh, 66, FLOORS * fh);
    });
    const ats = Array.from(b.at, (v, i) => lerp(a.at[i] ?? v, v, k));
    ats.forEach((v, i) => {
      const y = Y(v);
      g.strokeStyle = "#54545C";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(lx(i), Y(FLOORS - 1) - fh);
      g.lineTo(lx(i), y - fh + 4);
      g.stroke();
      g.fillStyle = b.door[i] ? "#4A3F2E" : "#2C2C31";
      g.fillRect(lx(i) - 31, y - fh + 4, 62, fh - 6);
      if (b.way[i]) {
        g.fillStyle = C.ember;
        const u = b.way[i]!;
        g.beginPath();
        g.moveTo(lx(i) - 6, y - fh + (u > 0 ? 14 : 8));
        g.lineTo(lx(i) + 6, y - fh + (u > 0 ? 14 : 8));
        g.lineTo(lx(i), y - fh + (u > 0 ? 7 : 15));
        g.fill();
      }
    });
    for (let q = 0; q < b.people.length; q += 5) {
      const [f, l, i, w, to] = [b.people[q]!, b.people[q + 1]!, b.people[q + 2]!, b.people[q + 3]!, b.people[q + 4]!];
      const inside = l >= 0;
      const x = inside ? lx(l) - 24 + (i % 4) * 16 : door + 14 + i * 19;
      const y = inside ? Y(ats[l]!) - 4 - (i > 3 ? 7 : 0) : Y(f) - 3;
      this.who(g, x, y, inside ? 33 : 38, { pose: w > 40 ? "hot" : "idle", t: o.still ? 0 : b.t, seed: q, dir: inside ? 1 : -1, cloak: inside ? "sage" : w > 40 ? "crimson" : w > 18 ? "ember" : "ivory", wise: w > 40 ? 0 : 0.6, bare: true });
      if (!inside && !o.mini && i < 14) ((g.font = font(10, 700)), (g.textAlign = "center"), (g.fillStyle = C.ivoryDim), g.fillText(String(to), x, y - 41));
    }
  }
}

export const SYSTEM_DRAWERS: Record<SystemId, new () => Drawer> = {
  fourmis: AntsDrawer as unknown as new () => Drawer,
  epidemie: EpidemicDrawer as unknown as new () => Drawer,
  evacuation: EvacDrawer as unknown as new () => Drawer,
  serveur: ServerDrawer as unknown as new () => Drawer,
  reseau: NetDrawer as unknown as new () => Drawer,
  neurones: NeuronsDrawer as unknown as new () => Drawer,
  planning: PlanDrawer as unknown as new () => Drawer,
  ascenseur: LiftsDrawer as unknown as new () => Drawer,
};
export const jobColor = (i: number) => TINTS[i % TINTS.length] ?? lineageColor(i);
