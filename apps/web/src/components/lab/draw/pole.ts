import { RAIL, type PoleFrame } from "../sim/pole";
import { stampPerson } from "../people/stamp";
import { at, C, font, halo, Layer, lerp, num, ramp, sharp, type Drawer, type DrawOptions } from "./base";

const TRUST = ramp(["#D7263D", "#EE8A3A", "#E8C47A", "#7CCBA8"]);

/** Like the first photographs of movement: every past instant of the pole stays on the plate for a while. */
export class PoleDrawer implements Drawer {
  private s = 100;
  private hall = new Layer();
  private ox = 0;
  private gy = 0;
  private plate: { p: number[]; at: number }[] = [];
  private life = -1;
  private last = 0;
  private top = 0;
  scene() {
    this.plate = [];
  }
  world(x: number, y: number): [number, number] {
    return [(x - this.ox) / this.s, (this.gy - y) / this.s];
  }
  draw(g: CanvasRenderingContext2D, w: number, h: number, a: PoleFrame, f: PoleFrame, k: number, o: DrawOptions) {
    const tall = f.two ? f.len * 1.1 : f.len;
    this.s = Math.min(w / (RAIL * 2 + 0.7), (h * 0.62) / Math.max(1, tall));
    this.ox = w / 2;
    this.gy = h * 0.8;
    const S = this.s;
    const l1 = f.two ? f.len * 0.55 : f.len;
    const l2 = f.len * 0.55;
    g.fillStyle = C.ink950;
    g.fillRect(0, 0, w, h);

    // The ring of a small circus: a beam from above, a curtain, the boards, the first rows in the dark.
    const boards = this.gy + 10;
    this.hall.draw(g, `${Math.round(w)}x${Math.round(h)}`, 0, 0, w, h, 1, (q) => {
      const back = q.createLinearGradient(0, 0, 0, boards);
      back.addColorStop(0, "#180A10");
      back.addColorStop(1, "#2A0F18");
      q.fillStyle = back;
      q.fillRect(0, 0, w, boards);
      // Folds of the curtain, and its scallops.
      const fold = Math.max(16, w / 34);
      for (let x = 0; x < w; x += fold) {
        const l = q.createLinearGradient(x, 0, x + fold, 0);
        l.addColorStop(0, "rgba(0,0,0,.42)");
        l.addColorStop(0.45, "rgba(150,30,50,.2)");
        l.addColorStop(1, "rgba(0,0,0,.42)");
        q.fillStyle = l;
        q.fillRect(x, 0, fold + 1, boards);
      }
      const cup = Math.max(46, w / 9);
      const drop = Math.min(h * 0.09, 44);
      for (let x = 0; x < w; x += cup) {
        q.fillStyle = "#5A1422";
        q.beginPath();
        q.ellipse(x + cup / 2, 0, cup / 2, drop, 0, 0, Math.PI);
        q.fill();
        q.strokeStyle = "#A58A5C";
        q.lineWidth = 2;
        q.stroke();
      }
      const beam = q.createLinearGradient(0, 0, 0, boards);
      beam.addColorStop(0, "rgba(255,240,205,.16)");
      beam.addColorStop(1, "rgba(255,240,205,.045)");
      q.fillStyle = beam;
      q.beginPath();
      q.moveTo(w / 2 - w * 0.05, 0);
      q.lineTo(w / 2 + w * 0.05, 0);
      q.lineTo(w / 2 + w * 0.4, boards);
      q.lineTo(w / 2 - w * 0.4, boards);
      q.fill();
      q.fillStyle = "#3B2A1E";
      q.fillRect(0, boards, w, h - boards);
      q.fillStyle = "rgba(0,0,0,.32)";
      for (let i = -12; i <= 12; i++) {
        q.beginPath();
        q.moveTo(w / 2 + i * (w / 16), boards);
        q.lineTo(w / 2 + i * (w / 16) + 1.5, boards);
        q.lineTo(w / 2 + i * (w / 11) + 3, h);
        q.lineTo(w / 2 + i * (w / 11), h);
        q.fill();
      }
      const pool = q.createRadialGradient(w / 2, 0, 0, w / 2, 0, w * 0.42);
      pool.addColorStop(0, "rgba(255,226,170,.26)");
      pool.addColorStop(1, "rgba(255,226,170,0)");
      q.save();
      q.translate(0, boards + 16);
      q.scale(1, 0.16);
      q.fillStyle = pool;
      q.fillRect(0, -60, w, h);
      q.restore();
      // Heads of the first row.
      q.fillStyle = "#0B090B";
      const head = Math.max(9, w / 70);
      q.fillRect(0, h - head * 0.7, w, head);
      for (let x = -head; x < w + head; x += head * 2.7) {
        const y = h - head * (0.75 + 0.4 * Math.abs(Math.sin(x * 12.9)));
        q.beginPath();
        q.moveTo(x - head, h);
        q.quadraticCurveTo(x - head, y, x + head * 0.15, y - head * 1.05);
        q.quadraticCurveTo(x + head, y, x + head, h);
        q.fill();
      }
    });

    // How long it has been up, engraved behind the scene.
    if (!o.mini) {
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      g.font = font(Math.min(h * 0.56, w * 0.34), 900);
      g.fillStyle = "rgba(240,190,170,.1)";
      const up = f.hud.up!;
      g.fillText(up < 100 ? num(up) : String(Math.floor(up)), w / 2, h * 0.63);
    }

    // Rail.
    const y0 = this.gy;
    g.strokeStyle = "#8D6D2C";
    g.lineWidth = 1;
    g.beginPath();
    for (let x = -24; x <= 24; x++) {
      const px = this.ox + (x / 10) * S;
      g.moveTo(px, y0 + 16);
      g.lineTo(px, y0 + (x % 5 ? 21 : 28));
    }
    g.stroke();
    g.strokeStyle = "#D3B67C";
    g.lineWidth = 4;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(this.ox - RAIL * S - 14, y0 + 10);
    g.lineTo(this.ox + RAIL * S + 14, y0 + 10);
    g.stroke();
    for (const side of [-1, 1]) {
      g.strokeStyle = C.crimson;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(this.ox + side * (RAIL * S + 14), y0 - 10);
      g.lineTo(this.ox + side * (RAIL * S + 14), y0 + 14);
      g.stroke();
    }

    const joints = (e: number): number[] => {
      const alive = a.life[e] === f.life[e] && a.s.length === f.s.length;
      const v = (i: number) => (alive ? lerp(a.s[e * 6 + i]!, f.s[e * 6 + i]!, k) : f.s[e * 6 + i]!);
      const x = this.ox + v(0) * S;
      const x1 = x + Math.sin(v(2)) * l1 * S;
      const y1 = y0 - Math.cos(v(2)) * l1 * S;
      if (!f.two) return [x, y0, x1, y1];
      return [x, y0, x1, y1, x1 + Math.sin(v(4)) * l2 * S, y1 - Math.cos(v(4)) * l2 * S];
    };
    const line = (p: number[]) => {
      g.beginPath();
      g.moveTo(p[0]!, p[1]!);
      for (let i = 2; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
      g.stroke();
    };
    // The fifteen others, learning at the same time.
    g.lineJoin = "round";
    for (let e = 1; e < f.life.length; e++) {
      const p = joints(e);
      g.strokeStyle = "rgba(143,168,232,.17)";
      g.lineWidth = 2.5;
      line(p);
      g.fillStyle = "rgba(143,168,232,.28)";
      g.beginPath();
      g.arc(p.at(-2)!, p.at(-1)!, 3.5, 0, 7);
      g.fill();
    }

    const p = joints(0);
    if (f.life[0] !== this.life) ((this.life = f.life[0]!), (this.plate = []), (this.top = o.now));
    // Photographic plate.
    if (o.now - this.last > 55 && !o.still) {
      this.last = o.now;
      this.plate.push({ p, at: o.now });
      if (this.plate.length > 40) this.plate.shift();
    }
    for (const q of this.plate) {
      const age = (o.now - q.at) / 2200;
      if (age >= 1) continue;
      g.strokeStyle = `rgba(242,237,227,${0.2 * (1 - age) ** 1.5})`;
      g.lineWidth = 2;
      line(q.p);
    }
    const tipX = p.at(-2)!;
    const tipY = p.at(-1)!;
    const mood = at(TRUST, f.trust);

    // The push of the motor.
    const push = f.force * S * 0.55;
    if (Math.abs(push) > 3) {
      g.strokeStyle = C.ember;
      g.fillStyle = C.ember;
      g.lineWidth = 3.5;
      const yy = y0 + 42;
      g.beginPath();
      g.moveTo(p[0]!, yy);
      g.lineTo(p[0]! + push, yy);
      g.stroke();
      const d = Math.sign(push);
      g.beginPath();
      g.moveTo(p[0]! + push + d * 9, yy);
      g.lineTo(p[0]! + push - d * 2, yy - 6);
      g.lineTo(p[0]! + push - d * 2, yy + 6);
      g.fill();
    }

    // Two judges at the ends of the rail: they hold their breath, then they cheer.
    if (!o.mini) {
      const up = f.hud.up ?? 0;
      const lean = Math.abs(f.s[2]!);
      for (const side of [-1, 1]) {
        const x = this.ox + side * (RAIL * S + 14 + Math.min(34, w * 0.03));
        if (x < 12 || x > w - 12) continue;
        stampPerson(g, x, y0 + 16, Math.max(34, S * 0.42), { pose: up > 10 ? "cheer" : lean > 0.35 ? "hot" : up > 4 ? "teach" : "think", t: o.still ? 0 : o.now / 1000 + side, dir: -side, cloak: side < 0 ? "ink" : "sage", seed: side + 2, wise: 0.8 }, sharp(1));
      }
    }

    // Cart.
    const cw = Math.max(34, S * 0.36);
    const ch = Math.max(15, S * 0.15);
    g.fillStyle = "#35343A";
    g.strokeStyle = C.ivoryDim;
    g.lineWidth = 1.5;
    g.beginPath();
    g.roundRect(p[0]! - cw / 2, y0 - ch / 2, cw, ch, 5);
    g.fill();
    g.stroke();
    g.fillStyle = C.ink950;
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.arc(p[0]! + sx * cw * 0.3, y0 + ch / 2, ch * 0.24, 0, 7);
      g.fill();
      g.stroke();
    }
    // Pole.
    g.strokeStyle = C.ivory;
    g.lineWidth = Math.max(5, S * 0.045);
    line(p);
    if (f.two) {
      g.fillStyle = C.ink950;
      g.strokeStyle = C.ivory;
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(p[2]!, p[3]!, Math.max(4.5, S * 0.036), 0, 7);
      g.fill();
      g.stroke();
    }
    g.fillStyle = C.crimson;
    g.beginPath();
    g.arc(p[0]!, p[1]!, Math.max(4, S * 0.032), 0, 7);
    g.fill();
    // The weight glows with what the critic expects.
    const r = Math.max(9, S * 0.085);
    halo(g, tipX, tipY, r * 4, mood.slice(4, -1), 0.55);
    g.fillStyle = mood;
    g.beginPath();
    g.arc(tipX, tipY, r, 0, 7);
    g.fill();
    g.fillStyle = "rgba(14,14,16,.32)";
    g.beginPath();
    g.arc(tipX, tipY, r, 0.4, 3.2);
    g.quadraticCurveTo(tipX, tipY + r * 0.2, tipX + Math.cos(0.4) * r, tipY + Math.sin(0.4) * r);
    g.fill();

    // A shove, by chance or by the visitor.
    if (Math.abs(f.shove) > 0.25) {
      const d = Math.sign(f.shove);
      const len = Math.min(130, 26 + Math.abs(f.shove) * 16);
      g.strokeStyle = C.crimsonLight;
      g.fillStyle = C.crimsonLight;
      g.globalAlpha = Math.min(1, Math.abs(f.shove) / 1.2);
      g.lineWidth = 3;
      const x2 = tipX - d * (r + 8);
      g.beginPath();
      g.moveTo(x2 - d * len, tipY);
      g.lineTo(x2 - d * 6, tipY);
      g.stroke();
      g.beginPath();
      g.moveTo(x2, tipY);
      g.lineTo(x2 - d * 10, tipY - 6);
      g.lineTo(x2 - d * 10, tipY + 6);
      g.fill();
      g.globalAlpha = 1;
    }
    // A fresh start: a short flash on the cart.
    const born = (o.now - this.top) / 400;
    if (born < 1 && !o.still) {
      g.strokeStyle = C.ivory;
      g.globalAlpha = 1 - born;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(p[0]!, y0, cw * 0.6 + born * 34, 0, 7);
      g.stroke();
      g.globalAlpha = 1;
    }
  }
}
