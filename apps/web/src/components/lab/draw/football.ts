import { drawPerson, type Cloak, type Pose } from "../people/draw";
import { BALL_R, PITCH, type FootFrame, type Post } from "../sim/football";
import { C, font, lerp, View, type Drawer, type DrawOptions } from "./base";

const LEFT = 58;
const TOP = 92;
const WW = PITCH.w + LEFT * 2;
const WH = PITCH.h + TOP + 40;
const SIDES: Cloak[] = ["crimson", "ivory"];

/** A pitch at night, two hoods against two, and a few people on the wall who care about the score. */
export class FootballDrawer implements Drawer {
  private view = new View();
  private posts: Post[] = [];
  private trail: [number, number][] = [];
  private epoch = -1;
  private roll = 0;
  private turn = [1, 1, -1, -1];
  scene(s: unknown) {
    this.posts = (s as { posts: Post[] }).posts;
  }
  world(x: number, y: number) {
    return this.view.world(x, y);
  }
  draw(g: CanvasRenderingContext2D, w: number, h: number, fa: FootFrame, f: FootFrame, k: number, o: DrawOptions) {
    // After a goal everybody is back in the middle at once: nothing slides across the pitch.
    const jump = fa.epoch !== f.epoch || Math.hypot(fa.ball[0] - f.ball[0], fa.ball[1] - f.ball[1]) > 160;
    const a = jump ? f : fa;
    if (jump) this.trail = [];
    this.epoch = f.epoch;
    const v = this.view;
    v.fit(w, h, WW, WH);
    v.ox += LEFT * v.s;
    v.oy += TOP * v.s;
    const bx = lerp(a.ball[0], f.ball[0], k);
    const by = lerp(a.ball[1], f.ball[1], k);
    v.follow(o.follow, w, h, bx, by - 20, Math.max(1.7, 520 / w + 0.9), o.dt);
    g.fillStyle = C.ink950;
    g.fillRect(0, 0, w, h);
    g.save();
    v.apply(g);
    const t = o.still ? 0 : o.now / 1000;
    this.stand(g, f, t, o);
    this.pitch(g);

    // The ball's wake.
    this.trail.push([bx, by]);
    if (this.trail.length > 22) this.trail.shift();
    const fast = Math.hypot(f.ball[2], f.ball[3]);
    if (!o.still && fast > 120) {
      g.lineCap = "round";
      g.strokeStyle = C.ivory;
      for (let i = 1; i < this.trail.length; i++) {
        g.globalAlpha = (i / this.trail.length) * 0.28;
        g.lineWidth = (i / this.trail.length) * BALL_R * 1.6;
        g.beginPath();
        g.moveTo(...this.trail[i - 1]!);
        g.lineTo(...this.trail[i]!);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    this.goal(g, 0);
    this.goal(g, 1);

    // Everything that stands, from the back to the front.
    const size = 66 * Math.min(1.5, Math.max(1, 0.5 / v.s));
    const things: [number, () => void][] = this.posts.map((p) => [p.y + p.r * 0.5, () => this.post(g, p)]);
    for (let i = 0; i < 4; i++) {
      const x = lerp(a.x[i]!, f.x[i]!, k);
      const y = lerp(a.y[i]!, f.y[i]!, k);
      const speed = Math.hypot(f.vx[i]!, f.vy[i]!);
      if (Math.abs(f.vx[i]!) > 25) this.turn[i] = Math.sign(f.vx[i]!);
      else if (speed < 20) this.turn[i] = Math.sign(bx - x) || 1;
      const side = i >> 1;
      const pose: Pose = f.cheer >= 0 ? (f.cheer === side ? "cheer" : "hot") : f.kicked[i]! < 0.28 ? "kick" : speed > 95 ? "run" : speed > 18 ? "walk" : "idle";
      things.push([
        y,
        () => {
          if (i === f.sel && !o.mini) {
            g.strokeStyle = C.ember;
            g.lineWidth = 2.2;
            g.beginPath();
            g.ellipse(x, y + 14, 25, 10, 0, 0, 7);
            g.stroke();
          }
          drawPerson(g, x, y + 16, size, { pose, t: pose === "kick" ? 0.12 + f.kicked[i]! : t + i * 0.37, dir: this.turn[i], cloak: SIDES[side], seed: pose === "kick" ? 0 : i, wise: 0.7, lit: i === f.sel && !o.mini });
        },
      ]);
    }
    things.push([
      by,
      () => {
        this.roll += (fast * o.dt) / BALL_R;
        g.fillStyle = "rgba(0,0,0,.45)";
        g.beginPath();
        g.ellipse(bx + 3, by + BALL_R * 0.8, BALL_R * 1.1, BALL_R * 0.5, 0, 0, 7);
        g.fill();
        g.fillStyle = C.ivory;
        g.beginPath();
        g.arc(bx, by, BALL_R * 1.15, 0, 7);
        g.fill();
        g.fillStyle = C.ink900;
        for (let q = 0; q < 3; q++) {
          const an = this.roll + (q * Math.PI * 2) / 3;
          g.beginPath();
          g.arc(bx + Math.cos(an) * BALL_R * 0.62, by + Math.sin(an) * BALL_R * 0.62, BALL_R * 0.3, 0, 7);
          g.fill();
        }
      },
    ]);
    things.sort((p, q) => p[0] - q[0]);
    for (const [, paint] of things) paint();

    // Score, over the stand.
    g.textBaseline = "alphabetic";
    g.font = font(54, 850);
    g.textAlign = "right";
    g.fillStyle = C.crimsonLight;
    g.fillText(String(f.goals[0]), PITCH.w / 2 - 26, -30);
    g.textAlign = "left";
    g.fillStyle = C.ivory;
    g.fillText(String(f.goals[1]), PITCH.w / 2 + 26, -30);
    g.fillStyle = C.ivoryLow;
    g.fillRect(PITCH.w / 2 - 10, -52, 20, 5);
    if (f.cheer >= 0 && !o.mini) {
      const p = Math.min(1, f.since / 0.22);
      g.globalAlpha = p * Math.min(1, (1.1 - f.since) / 0.25);
      g.textAlign = "center";
      g.font = font(210 * (1.5 - 0.5 * p), 850);
      g.fillStyle = f.cheer ? C.ivory : C.crimson;
      g.strokeStyle = C.ink950;
      g.lineWidth = 14;
      g.lineJoin = "round";
      const y = PITCH.h / 2 + 70;
      g.strokeText(o.words.goal ?? "", PITCH.w / 2, y);
      g.fillText(o.words.goal ?? "", PITCH.w / 2, y);
      g.globalAlpha = 1;
    }
    g.restore();
  }

  private pitch(g: CanvasRenderingContext2D) {
    const { w, h } = PITCH;
    for (let i = 0; i < 10; i++) {
      g.fillStyle = i % 2 ? "#16211d" : "#1a2722";
      g.fillRect((i * w) / 10, 0, w / 10 + 0.5, h);
    }
    g.strokeStyle = "rgba(242,237,227,.5)";
    g.lineWidth = 3;
    g.strokeRect(0, 0, w, h);
    g.beginPath();
    g.moveTo(w / 2, 0);
    g.lineTo(w / 2, h);
    g.moveTo(w / 2 + 78, h / 2);
    g.arc(w / 2, h / 2, 78, 0, 7);
    g.stroke();
    for (const x of [0, w - 130]) g.strokeRect(x, h / 2 - 165, 130, 330);
    // A low wall keeps the ball in.
    g.fillStyle = "#26262B";
    g.fillRect(-6, h, w + 12, 12);
    g.fillRect(-6, -16, w + 12, 16);
    g.fillStyle = "rgba(242,237,227,.14)";
    g.fillRect(-6, -16, w + 12, 2);
    g.fillRect(-6, h, w + 12, 2);
  }
  private goal(g: CanvasRenderingContext2D, side: 0 | 1) {
    const y0 = PITCH.h / 2 - PITCH.goal / 2;
    const y1 = PITCH.h / 2 + PITCH.goal / 2;
    const x = side ? PITCH.w : 0;
    const d = side ? 40 : -40;
    g.strokeStyle = "rgba(242,237,227,.2)";
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i <= 12; i++) {
      const y = y0 + ((y1 - y0) * i) / 12;
      g.moveTo(x, y);
      g.lineTo(x + d, y - 6);
    }
    for (let i = 1; i <= 4; i++) {
      g.moveTo(x + (d * i) / 4, y0 - i * 1.5);
      g.lineTo(x + (d * i) / 4, y1 - i * 1.5);
    }
    g.stroke();
    // The goal each side has to reach wears the colour of the other.
    g.strokeStyle = side ? C.ivory : C.crimson;
    g.lineWidth = 7;
    g.lineCap = "round";
    g.beginPath();
    for (const y of [y0, y1]) (g.moveTo(x, y), g.lineTo(x, y - 34));
    g.moveTo(x, y0 - 34);
    g.lineTo(x, y1 - 34);
    g.stroke();
  }
  private post(g: CanvasRenderingContext2D, p: Post) {
    g.fillStyle = "rgba(0,0,0,.4)";
    g.beginPath();
    g.ellipse(p.x + 5, p.y + 5, p.r * 1.1, p.r * 0.7, 0, 0, 7);
    g.fill();
    g.fillStyle = "#3A3A40";
    g.beginPath();
    g.ellipse(p.x, p.y, p.r, p.r * 0.62, 0, 0, 7);
    g.rect(p.x - p.r, p.y - 30, p.r * 2, 30);
    g.fill();
    g.fillStyle = "#6B6760";
    g.beginPath();
    g.ellipse(p.x, p.y - 30, p.r, p.r * 0.62, 0, 0, 7);
    g.fill();
    g.fillStyle = C.crimson;
    g.fillRect(p.x - p.r, p.y - 16, p.r * 2, 6);
  }
  private stand(g: CanvasRenderingContext2D, f: FootFrame, t: number, o: DrawOptions) {
    g.fillStyle = "#17171A";
    g.fillRect(-LEFT, -TOP, WW, TOP - 16);
    if (o.mini) return;
    for (let i = 0; i < 12; i++) {
      const x = i < 6 ? 40 + i * 62 : PITCH.w - 40 - (i - 6) * 62;
      const fan = i < 6 ? 0 : 1;
      drawPerson(g, x, -14, 46, { pose: f.cheer === fan ? "cheer" : f.cheer >= 0 ? "hot" : i % 4 === 1 ? "sit" : "idle", t: t + i * 0.41, dir: i < 6 ? 1 : -1, cloak: SIDES[fan], seed: i * 3, alpha: 0.62 });
    }
  }
}
