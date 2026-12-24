import type { LabArch, LabPoint } from "@nocturne/shared";
import { C, font, lerp, num } from "../../draw/base";
import { drawPerson, type Cloak, type Held, type Pose } from "../../people/draw";

/**
 * The workshop: a cut through the house where a model learns. Everything it shows is a number of
 * the job: books are the examples, four carriers are the four examples of a step, the lights in the
 * model's chest are the layers its adapters really changed, the fire is the power of the card and the
 * column beside it its memory, the grains that fly are the tokens read each second.
 */

export type Mood = "asleep" | "setup" | "downloading" | "loading" | "before" | "training" | "after" | "saving" | "done" | "stopped" | "failed" | "installing" | "installed";
export type Spot = "library" | "test" | "carriers" | "model" | "moon" | "board" | "heat" | "teacher" | "furnace" | "queue" | "apprentices";
export interface WorkshopInput {
  mood: Mood;
  name: string;
  /** Examples to learn from, and held out. */
  train: number;
  test: number;
  step: number;
  steps: number;
  seen: number;
  /** Steps per second, measured; 0 when unknown. */
  pace: number;
  loss: LabPoint[];
  evalLoss: LabPoint[];
  change: { attention: number[]; memory: number[] } | null;
  arch: LabArch | null;
  temp: number | null;
  paused: "heat" | "busy" | null;
  exam: boolean;
  examDone: number;
  /** Step whose weights were kept, when it is not the last. */
  kept: number | null;
  examTotal: number;
  /** Download, installation: 0 to 1. */
  progress: number;
  /** Words written on the board, already translated. */
  words: { error: string; test: string; step: string };
  hot: number;
  /** What the card draws, and what is written in its memory (bytes). */
  watts: number | null;
  memory: { used: number; total: number } | null;
  /** Tokens read per second. */
  speed: number | null;
  /** Trainings waiting for their turn. */
  queue: number;
  /** The small models of the processor, and how many watch or are plugged in. */
  small: { n: number; working: number };
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Actor {
  x: number;
  tx: number;
  pose: Pose;
  dir: number;
  hold: Held | null;
  tint: string;
  cloak: Cloak;
  seed: number;
  phase: number;
  /** Carriers: 0 to the shelf, 1 takes a book, 2 to the model, 3 gives it. */
  leg: number;
  wait: number;
  alpha: number;
}

const { sin, cos, PI, min, max, abs, round, floor } = Math;
/** Watts of the card at full work: the fire is then as high as the hearth. */
const FULL = 110;
/** Tokens carried by one spark. */
const GRAINS = 9;
const clamp = (v: number, a = 0, b = 1) => max(a, min(b, v));
const ease = (v: number) => ((v = clamp(v)), v * v * (3 - 2 * v));
const BOOKS = ["#8C1828", "#9A958D", "#6B1220", "#CFC9BE", "#54545C", "#B01E32"];

export class Workshop {
  private s: WorkshopInput | null = null;
  private actors: Actor[] = [];
  private w = 0;
  private h = 0;
  private bg: HTMLCanvasElement | null = null;
  private bgKey = "";
  private last = 0;
  /** What is shown moves towards what is known: the news comes every second or so. */
  private shown = { step: 0, wise: 0, temp: 40, fire: 0, memory: 0, progress: 0, seen: 0, change: [] as number[] };
  private pulses: number[] = [];
  private party: { at: number; line: string } | null = null;
  private wrote = -1e9;
  private trip = 0;
  /** Tokens on their way from the open book to the chest, and the cinders of the hearth. */
  private sparks: { u: number; x: number; y: number; lift: number }[] = [];
  private cinders: { x: number; y: number; v: number; a: number }[] = [];
  private owed = 0;
  spots: { id: Spot; box: Box }[] = [];
  lit: Spot | null = null;

  set(s: WorkshopInput) {
    const old = this.s;
    this.s = s;
    if (!old || old.name !== s.name || s.step < old.step) ((this.shown.step = s.step), (this.shown.seen = s.seen), (this.shown.change = []), (this.shown.wise = this.wisdom()));
    if (old && s.evalLoss.length > old.evalLoss.length) this.wrote = this.last;
    if (!this.actors.length) {
      const one = (cloak: Cloak, seed: number): Actor => ({ x: NaN, tx: 0, pose: "idle", dir: 1, hold: null, tint: BOOKS[seed % BOOKS.length]!, cloak, seed, phase: seed, leg: 0, wait: 0, alpha: 1 });
      this.actors = [one("ivory", 1), one("ivory", 2), one("ivory", 3), one("ivory", 4), one("crimson", 5), one("ink", 6)];
    }
  }
  /** The one staged moment: the model gets its name and its seal. */
  celebrate(line: string) {
    this.party = { at: this.last, line };
  }
  get celebrating() {
    return !!this.party && this.last - this.party.at < PARTY;
  }

  /** 0 at the first error, 1 when almost nothing is left of it. */
  private wisdom(): number {
    const s = this.s!;
    if (["done", "installing", "installed", "saving", "after"].includes(s.mood)) return 1;
    const l = s.evalLoss.length > 1 ? s.evalLoss : s.loss;
    const a = l[0]?.loss;
    const b = l.at(-1)?.loss;
    return a && b !== undefined ? clamp(1 - b / a) : 0;
  }

  /* ── The place ── */

  private plan() {
    const { w, h } = this;
    const tall = w < 620;
    const P = tall ? min(46, w * 0.125) : min(76, h * 0.172);
    const floor1 = tall ? h * 0.535 : h * 0.9;
    const floor2 = (hh: number) => hh * 0.955;
    const box = (x: number, y: number, ww: number, hh: number): Box => ({ x, y, w: ww, h: hh });
    const shelfH = tall ? h * 0.37 : h * 0.5;
    const shelf = box(w * 0.025, floor1 - shelfH, tall ? w * 0.28 : w * 0.185, shelfH);
    const test = box(shelf.x + shelf.w + w * 0.015, floor1 - shelfH * 0.62, tall ? w * 0.085 : w * 0.045, shelfH * 0.62);
    const model = { x: tall ? w * 0.815 : w * 0.585, y: floor1 - P * 0.12, s: tall ? P * 3.15 : P * 3 };
    const board = tall ? box(w * 0.3, h * 0.62, w * 0.66, h * 0.215) : box(w * 0.755, h * 0.2, w * 0.22, h * 0.36);
    const moon = { x: model.x, y: model.y - model.s * (tall ? 1.22 : 1.24), r: P * (tall ? 0.34 : 0.38) };
    const heat = tall ? box(w * 0.06, h * 0.63, 13, h * 0.2) : box(w * 0.36, h * 0.2, 15, h * 0.31);
    // The hearth stands against the wall: those who carry pass in front of it.
    const fw = P * (tall ? 0.95 : 1.15);
    const forge = tall ? box(w * 0.16, floor2(h) - P * 1.15, fw, P * 1.15) : box(w * 0.395, floor1 - P * 1.5, fw, P * 1.5);
    const ledge = tall ? box(w * 0.03, h * 0.115, w * 0.42, P * 0.62) : box(w * 0.025, h * 0.285, w * 0.2, P * 0.56);
    return { forge, ledge, tall, P, floor1, floor2: tall ? h * 0.955 : floor1, shelf, test, model, board, moon, heat };
  }

  private backdrop(L: ReturnType<Workshop["plan"]>, dpr: number) {
    const { w, h } = this;
    const s = this.s!;
    const { cols, rows, count, read } = this.shelfPlan(L);
    const key = [w, h, dpr, count, read, s.test, s.mood === "asleep", !!s.small.n].join();
    if (this.bg && key === this.bgKey) return this.bg;
    this.bgKey = key;
    const cv = (this.bg ??= document.createElement("canvas"));
    cv.width = round(w * dpr);
    cv.height = round(h * dpr);
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#0a1222");
    sky.addColorStop(0.7, "#152341");
    sky.addColorStop(1, "#101a30");
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    // The workshop stands under the dome: the night comes in between the ribs.
    for (let i = 0; i < (L.tall ? 46 : 90); i++) {
      const [a, b, c] = [sin(i * 91.7) * 43758.5, sin(i * 47.3) * 24634.6, sin(i * 13.1) * 9631.2].map((v) => v - floor(v)) as [number, number, number];
      g.fillStyle = `rgba(223,232,255,${0.18 + c * 0.55})`;
      g.beginPath();
      g.arc(a * w, b * b * L.floor1 * 0.8, 0.5 + c * 0.9, 0, 7);
      g.fill();
    }

    // Vaults, engraved: three arcs of fine lines.
    g.strokeStyle = "rgba(190,164,112,.17)";
    g.lineWidth = 1;
    const bays = L.tall ? 2 : 4;
    const vault = (top: number, bottom: number) => {
      for (let i = 0; i < bays; i++) {
        const x0 = (w / bays) * i;
        const x1 = x0 + w / bays;
        for (let k = 0; k < 5; k++) {
          const q = k * 5;
          g.beginPath();
          g.moveTo(x0 + q, bottom);
          g.lineTo(x0 + q, lerp(bottom, top, 0.55));
          g.quadraticCurveTo(x0 + q, top + q, (x0 + x1) / 2, top - 18 + q * 1.6);
          g.quadraticCurveTo(x1 - q, top + q, x1 - q, lerp(bottom, top, 0.55));
          g.lineTo(x1 - q, bottom);
          g.stroke();
        }
      }
    };
    vault(h * 0.06, L.floor1);
    const ground = (y: number, to: number) => {
      g.fillStyle = "#070b13";
      g.fillRect(0, y, w, to - y);
      g.strokeStyle = "rgba(226,205,159,.7)";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
      g.strokeStyle = "rgba(242,237,227,.1)";
      g.lineWidth = 1;
      for (let x = -30; x < w + 30; x += 9) {
        g.beginPath();
        g.moveTo(x + 14, y + 2);
        g.lineTo(x, min(to, y + 14));
        g.stroke();
      }
    };
    ground(L.floor1, L.tall ? L.floor1 + 13 : h);
    if (L.tall) ground(L.floor2, h);
    this.masonry(g, L);

    // The library. A book read in this pass is solid, one still to read is only etched.
    const cabinet = (b: Box, nx: number, ny: number, n: number, solid: number, locked: boolean) => {
      g.fillStyle = "#0b1120";
      g.beginPath();
      g.moveTo(b.x, b.y + b.h);
      g.lineTo(b.x, b.y);
      g.quadraticCurveTo(b.x + b.w / 2, b.y - b.w * 0.24, b.x + b.w, b.y);
      g.lineTo(b.x + b.w, b.y + b.h);
      g.closePath();
      g.fill();
      g.strokeStyle = C.ivoryDim;
      g.lineWidth = 1.6;
      g.stroke();
      const rh = b.h / ny;
      const cw = (b.w - 8) / nx;
      for (let i = 0; i < n; i++) {
        const cx = b.x + 4 + (i % nx) * cw;
        const row = floor(i / nx);
        const tallness = 0.62 + 0.24 * abs(sin(i * 12.9898));
        const bh = rh * tallness;
        const y = b.y + (row + 1) * rh - 3 - bh;
        const bw = max(1.5, cw - (cw > 5 ? 1.5 : 0.7));
        if (locked) {
          g.fillStyle = "#235040";
          g.fillRect(cx, y, bw, bh);
          g.fillStyle = C.sage;
          g.fillRect(cx, y + bh * 0.2, bw, 1);
        } else if (i < solid) {
          g.fillStyle = BOOKS[(i * 7) % BOOKS.length]!;
          g.fillRect(cx, y, bw, bh);
          if (cw > 5) ((g.fillStyle = "rgba(14,14,16,.5)"), g.fillRect(cx, y + bh * 0.18, bw, 1.4), g.fillRect(cx, y + bh * 0.74, bw, 1.4));
        } else {
          g.strokeStyle = "rgba(181,176,168,.6)";
          g.lineWidth = 0.8;
          g.strokeRect(cx + 0.4, y + 0.4, bw - 0.8, bh);
          if (cw > 4) for (let q = 3; q < bh; q += 3.5) (g.beginPath(), g.moveTo(cx + 0.8, y + q), g.lineTo(cx + bw - 0.8, y + q - 2), g.stroke());
        }
      }
      g.strokeStyle = "rgba(181,176,168,.7)";
      g.lineWidth = 1.4;
      for (let r = 1; r < ny; r++) (g.beginPath(), g.moveTo(b.x, b.y + r * rh - 1), g.lineTo(b.x + b.w, b.y + r * rh - 1), g.stroke());
      if (locked && n) {
        const [x, y, r] = [b.x + b.w / 2, b.y + b.h * 0.5, min(8, b.w * 0.24)];
        g.fillStyle = C.ink950;
        g.strokeStyle = C.sage;
        g.lineWidth = 1.8;
        g.beginPath();
        g.arc(x, y - r * 0.5, r * 0.6, PI, 0);
        g.stroke();
        g.fillRect(x - r, y - r * 0.4, r * 2, r * 1.5);
        g.strokeRect(x - r, y - r * 0.4, r * 2, r * 1.5);
      }
    };
    cabinet(L.shelf, cols, rows, count, read, false);
    const tn = min(s.test, L.tall ? 20 : 24);
    cabinet(L.test, L.tall ? 5 : 4, L.tall ? 4 : 6, tn, 0, true);
    return cv;
  }
  /** What never moves: the hearth and its flue, the gallery of the small models. */
  private masonry(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>) {
    const { x, y, w, h } = L.forge;
    const top = L.tall ? L.floor1 + 13 : this.h * 0.03;
    g.fillStyle = "#1D1D21";
    g.strokeStyle = C.ivoryDim;
    g.lineWidth = 1.4;
    g.fillRect(x + w * 0.36, top, w * 0.28, y - top);
    g.strokeRect(x + w * 0.36, top, w * 0.28, y - top);
    g.beginPath();
    g.moveTo(x - 3, y + h);
    g.lineTo(x - 3, y + h * 0.3);
    g.lineTo(x + w * 0.3, y);
    g.lineTo(x + w * 0.7, y);
    g.lineTo(x + w + 3, y + h * 0.3);
    g.lineTo(x + w + 3, y + h);
    g.closePath();
    g.fill();
    g.stroke();
    g.strokeStyle = "rgba(242,237,227,.13)";
    g.lineWidth = 1;
    for (let r = 1; r < 6; r++) {
      const yy = y + h * (0.3 + r * 0.117);
      g.beginPath();
      g.moveTo(x, yy);
      g.lineTo(x + w, yy);
      g.stroke();
    }
    if (!this.s!.small.n) return;
    const b = L.ledge;
    g.fillStyle = "#1D1D21";
    g.strokeStyle = C.ivoryDim;
    g.lineWidth = 1.4;
    g.fillRect(b.x, b.y + b.h, b.w, 6);
    g.strokeRect(b.x, b.y + b.h, b.w, 6);
    for (const q of [0.14, 0.86]) (g.beginPath(), g.moveTo(b.x + b.w * q - 9, b.y + b.h + 6), g.lineTo(b.x + b.w * q, b.y + b.h + 20), g.lineTo(b.x + b.w * q + 9, b.y + b.h + 6), g.stroke());
  }
  private shelfPlan(L: ReturnType<Workshop["plan"]>) {
    const s = this.s!;
    const rows = L.tall ? 5 : 6;
    const cols = L.tall ? 14 : 20;
    const count = min(rows * cols, s.train);
    const inPass = s.train ? (this.shown.seen % s.train) / s.train : 0;
    const all = ["after", "saving", "done", "installing", "installed"].includes(s.mood);
    return { rows, cols, count, read: all ? count : round(inPass * count) };
  }

  /* ── Who does what ── */

  private direct(L: ReturnType<Workshop["plan"]>, dt: number, now: number) {
    const s = this.s!;
    const [a, b, c, d, teacher, helper] = this.actors as [Actor, Actor, Actor, Actor, Actor, Actor];
    const carriers = [a, b, c, d];
    const shelfX = L.test.x + L.test.w + L.P * 0.35;
    const giveX = L.model.x - L.model.s * 0.3;
    const teachX = L.tall ? L.board.x - L.P * 0.2 : L.board.x - L.P * 0.35;
    const speed = L.P * clamp(0.55 + s.pace * 0.55, 0.6, 2.6);
    const post = (p: Actor, x: number, pose: Pose, dir: number, hold: Held | null = null) => ((p.tx = x), (p.pose = pose), (p.dir = abs(p.x - x) < 2 ? dir : p.dir), (p.hold = hold));
    const row = (f: (p: Actor, i: number) => void) => carriers.forEach(f);
    const gap = (giveX - shelfX) / 3;
    const restX = (i: number) => shelfX + gap * i * 0.92;
    const { mood } = s;
    const w = this.shown.wise;
    post(teacher, teachX, "idle", 1);
    post(helper, L.tall ? giveX - L.P * 0.2 : L.model.x + L.model.s * 0.36, "idle", -1);
    helper.alpha += ((["before", "after"].includes(mood) || s.exam ? 1 : 0) - helper.alpha) * min(1, dt * 5);

    const party = this.party && this.last - this.party.at;
    if (party !== null && party < PARTY) {
      row((p, i) => {
        const side = i < 2 ? -1 : 1;
        const x = L.model.x + side * L.model.s * (L.tall ? 0.34 + (i % 2) * 0.2 : (i < 2 ? 0.36 : 0.5) + (i % 2) * 0.22);
        post(p, min(this.w - L.P * 0.3, x), party > 4.1 ? "cheer" : "idle", -side);
      });
      if (!L.tall) post(teacher, L.model.x + L.model.s * 0.3, party > 4.1 ? "cheer" : party > 2.6 && party < 3.5 ? "teach" : "idle", -1, party < 3.5 ? "seal" : null);
      return speed;
    }
    if (mood === "asleep" || mood === "setup") {
      row((p, i) => post(p, restX(i), mood === "setup" && i < 2 ? "seek" : "sleep", i % 2 ? -1 : 1, null));
      post(teacher, teachX, mood === "setup" ? "think" : "sleep", -1);
    } else if (mood === "downloading") {
      // Crates come in from the street, one trip after another.
      row((p) => {
        if (p.wait > 0) return void (p.wait -= dt);
        const [from, to] = [-L.P, giveX - L.P * 0.1];
        if (p.leg < 2) ((p.leg = 2), (p.tx = to));
        if (p.leg === 2) ((p.tint = "#3F3F46"), post(p, to, "idle", 1, "crate"), abs(p.x - to) < 3 && ((p.leg = 3), (p.wait = 0.4)));
        else (post(p, from, "idle", -1, null), abs(p.x - from) < 3 && ((p.leg = 2), (p.wait = 0.3 + p.seed * 0.7)));
      });
      post(teacher, teachX, "think", -1);
    } else if (mood === "loading") {
      row((p, i) => post(p, restX(i), i === 3 ? "seek" : i === 2 ? "think" : "idle", 1, null));
      post(teacher, teachX, "write", -1, "quill");
    } else if (mood === "before" || mood === "after") {
      row((p, i) => post(p, restX(i), mood === "after" && w > 0.6 ? "idle" : "sit", 1));
      post(helper, helper.tx, "teach", -1, "paper");
      post(teacher, teachX, "write", L.tall ? 1 : 1, "quill");
      if (L.tall) helper.dir = 1;
    } else if (mood === "training") {
      if (s.paused) {
        const heat = s.paused === "heat";
        row((p, i) => post(p, restX(i), heat ? "hot" : "sleep", i % 2 ? -1 : 1));
        post(teacher, teachX, heat ? "hot" : "sit", -1);
        return speed;
      }
      if (s.exam) {
        row((p, i) => post(p, min(p.x, restX(i) + 6), "think", 1, null));
        post(helper, helper.tx, "teach", L.tall ? 1 : -1, "paper");
      } else {
        // Four trips a quarter apart: to the shelf, back with a book, and again.
        const there = giveX - shelfX;
        this.trip = (this.trip + (dt * speed) / (there * 2 + speed * 0.8)) % 1;
        row((p, i) => {
          const u = (this.trip + i / 4) % 1;
          const x = u < 0.06 ? 0 : u < 0.5 ? (u - 0.06) / 0.44 : u < 0.56 ? 1 : 1 - (u - 0.56) / 0.44;
          const loaded = u >= 0.05 && u < 0.54;
          if (loaded && p.hold !== "book") p.tint = BOOKS[floor(now * 1.7 + i * 3) % BOOKS.length]!;
          post(p, shelfX + x * there, "idle", loaded ? 1 : -1, loaded ? "book" : null);
        });
      }
      const rising = s.evalLoss.length > 3 && s.evalLoss.at(-1)!.loss > min(...s.evalLoss.map((e) => e.loss)) * 1.08;
      const writing = this.last - this.wrote < 2.4;
      post(teacher, teachX, writing ? "write" : rising ? "think" : "teach", 1, writing ? "quill" : rising ? null : "pointer");
    } else if (mood === "saving") {
      row((p, i) => post(p, restX(i), "idle", 1));
      post(teacher, teachX, "write", -1, "quill");
    } else if (mood === "failed" || mood === "stopped") {
      row((p, i) => post(p, restX(i), mood === "failed" ? (i % 2 ? "think" : "slump") : "sit", i % 2 ? -1 : 1));
      post(teacher, teachX, mood === "failed" ? "slump" : "sit", -1);
    } else if (mood === "installing") {
      const x = this.modelX(L) - L.model.s * 0.3;
      row((p, i) => post(p, x - i * L.P * 0.36, "push", 1));
      post(teacher, teachX, "idle", -1, "lantern");
    } else {
      row((p, i) => post(p, restX(i), i === 1 ? "sit" : "idle", i % 3 ? 1 : -1, null));
      post(teacher, teachX, "idle", -1, null);
    }
    return speed;
  }
  /** While it is installed, the model is pushed on its cart towards the door of Ollama. */
  private modelX(L: ReturnType<Workshop["plan"]>) {
    return this.s!.mood === "installing" && !L.tall ? lerp(L.model.x - L.model.s * 0.35, L.model.x, this.shown.progress) : L.model.x;
  }

  /* ── One picture ── */

  draw(g: CanvasRenderingContext2D, w: number, h: number, ms: number, dpr: number, still: boolean) {
    const s = this.s;
    if (!s) return;
    const now = ms / 1000;
    const first = !this.last || w !== this.w || h !== this.h;
    const dt = first ? 0 : clamp(now - this.last, 0, 0.1);
    this.last = now;
    ((this.w = w), (this.h = h));
    const L = this.plan();
    const q = this.shown;
    // Ease what is shown towards what is known; a real step passed lights the model once.
    const e = still || first ? 1 : 1 - Math.exp(-dt * 1.6);
    const before = floor(q.step);
    q.step += (s.step - q.step) * e;
    if (floor(q.step) > before && s.mood === "training" && this.pulses.length < 4) this.pulses.push(0);
    q.seen += (s.seen - q.seen) * e;
    q.wise += (this.wisdom() - q.wise) * e;
    q.temp += ((s.temp ?? 40) - q.temp) * e;
    q.fire += (clamp((s.watts ?? 0) / FULL) - q.fire) * e;
    q.memory += ((s.memory ? s.memory.used / s.memory.total : 0) - q.memory) * e;
    q.progress += (s.progress - q.progress) * e;
    const known = s.change ? s.change.attention.flatMap((v, i) => [v, s.change!.memory[i] ?? 0]) : [];
    if (q.change.length !== known.length) q.change = known.map(() => 0);
    known.forEach((v, i) => (q.change[i]! += (v - q.change[i]!) * e));
    this.pulses = this.pulses.map((p) => p + dt * 1.7).filter((p) => p < 1);

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1;
    g.drawImage(this.backdrop(L, dpr), 0, 0, w, h);

    const party = this.party ? now - this.party.at : Infinity;
    const lit = this.lit;
    this.hearth(g, L, now, dt, still, lit === "furnace");
    this.window(g, L, party);
    this.thermometer(g, L, lit === "heat");
    this.board(g, L, lit === "board", now);
    this.frames(g, L, lit);
    this.door(g, L);
    if (s.mood === "downloading") this.crates(g, L);
    else this.model(g, L, now, still, party);

    const speed = this.direct(L, dt, now);
    for (const p of this.actors) {
      if (Number.isNaN(p.x) || still || first) p.x = p.tx;
      const gone = p.tx - p.x;
      const v = min(abs(gone), speed * dt * (party < PARTY ? 1.7 : 1.25));
      const moving = abs(gone) > (s.mood === "training" ? 0.15 : 1.5);
      p.x += Math.sign(gone) * v;
      if (moving) p.dir += (Math.sign(gone) - p.dir) * min(1, dt * 14);
      else if (p.pose !== "sleep") p.dir += (Math.sign(p.dir) - p.dir) * min(1, dt * 14);
      p.phase += moving ? (dt * speed) / (L.P * 0.62) : dt;
      const teacher = p === this.actors[4];
      const helper = p === this.actors[5];
      if (helper && p.alpha < 0.03) continue;
      const y = teacher && L.tall ? L.floor2 : L.floor1;
      const spot: Spot = teacher ? "teacher" : helper ? "test" : "carriers";
      drawPerson(g, p.x, y, L.P * (teacher ? 1.08 : 1), {
        pose: moving ? (p.pose === "push" ? "push" : speed > L.P * 1.9 ? "run" : "walk") : p.pose,
        t: still ? 0 : p.phase,
        dir: abs(p.dir) < 0.05 ? 1 : p.dir,
        cloak: p.cloak,
        hold: p.hold,
        tint: p.tint,
        seed: p.seed,
        wise: teacher ? 0.5 + q.wise / 2 : q.wise,
        alpha: helper ? p.alpha : 1,
        lit: lit === spot,
      });
    }
    this.words(g, L, dt, still);
    this.others(g, L, now, still, lit);
    if (party < PARTY) this.ceremony(g, L, party, still);

    this.spots = [
      { id: "library", box: L.shelf },
      { id: "test", box: L.test },
      { id: "model", box: { x: L.model.x - L.model.s * 0.27, y: L.model.y - L.model.s, w: L.model.s * 0.54, h: L.model.s } },
      { id: "moon", box: { x: L.moon.x - L.moon.r * 1.4, y: L.moon.y - L.moon.r * 1.4, w: L.moon.r * 2.8, h: L.moon.r * 2.4 } },
      { id: "board", box: L.board },
      { id: "heat", box: { x: L.heat.x - 16, y: L.heat.y - 10, w: L.heat.w + 48, h: L.heat.h + 34 } },
      { id: "furnace", box: { x: L.forge.x - 4, y: L.forge.y, w: L.forge.w + L.P * 0.35, h: L.forge.h } },
      ...(s.small.n ? [{ id: "apprentices" as const, box: { x: L.ledge.x, y: L.ledge.y - 6, w: L.ledge.w, h: L.ledge.h + 14 } }] : []),
      ...(s.queue ? [{ id: "queue" as const, box: this.lineBox(L) }] : []),
      { id: "teacher", box: { x: this.actors[4]!.x - L.P * 0.4, y: L.floor2 - L.P * 1.1, w: L.P * 0.8, h: L.P * 1.1 } },
      { id: "carriers", box: { x: L.test.x + L.test.w, y: L.floor1 - L.P * 1.1, w: L.model.x - L.model.s * 0.27 - L.test.x - L.test.w, h: L.P * 1.1 } },
    ];
  }
  hit(x: number, y: number): Spot | null {
    return this.spots.find(({ box: b }) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)?.id ?? null;
  }

  /** The fire is the power the card really draws; the column beside it, its memory, a block a gigabyte. */
  private hearth(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>, now: number, dt: number, still: boolean, lit: boolean) {
    const s = this.s!;
    const { x, y, w, h } = L.forge;
    const f = this.shown.fire;
    const mouth = { x: x + w * 0.14, y: y + h * 0.42, w: w * 0.72, h: h * 0.52 };
    const arch = () => {
      g.beginPath();
      g.moveTo(mouth.x, mouth.y + mouth.h);
      g.lineTo(mouth.x, mouth.y + mouth.h * 0.35);
      g.quadraticCurveTo(mouth.x, mouth.y, mouth.x + mouth.w / 2, mouth.y);
      g.quadraticCurveTo(mouth.x + mouth.w, mouth.y, mouth.x + mouth.w, mouth.y + mouth.h * 0.35);
      g.lineTo(mouth.x + mouth.w, mouth.y + mouth.h);
      g.closePath();
    };
    if (f > 0.08) {
      const [cx, cy] = [mouth.x + mouth.w / 2, mouth.y + mouth.h * 0.7];
      const glow = g.createRadialGradient(cx, cy, 2, cx, cy, h * (0.9 + f * 1.1));
      glow.addColorStop(0, `rgba(224,145,47,${0.3 * f})`);
      glow.addColorStop(1, "rgba(224,145,47,0)");
      g.fillStyle = glow;
      g.fillRect(cx - h * 2, cy - h * 2, h * 4, min(h * 2.6, L.tall ? h * 2.4 : h * 2.6));
    }
    arch();
    g.fillStyle = "#070708";
    g.fill();
    g.save();
    g.clip();
    // Embers are always there; tongues rise with the watts.
    g.fillStyle = f > 0.03 ? "#7C1423" : "#2C1417";
    g.fillRect(mouth.x, mouth.y + mouth.h * 0.88, mouth.w, mouth.h * 0.12);
    const t = still ? 0 : now;
    for (const [color, k] of [["#B01E32", 1], ["#E0912F", 0.68], ["#F2E3B8", 0.34]] as const) {
      if (f < 0.03) break;
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(mouth.x, mouth.y + mouth.h);
      const n = 5;
      for (let i = 0; i <= n; i++) {
        const bx = mouth.x + (mouth.w * i) / n;
        const lift = (0.24 + 0.76 * f) * k * (1 - abs(i / n - 0.5) * 0.9) * (0.78 + 0.22 * sin(t * (6 + k * 3) + i * 2.1 + k * 5));
        g.quadraticCurveTo(bx - mouth.w / n / 2, mouth.y + mouth.h * (1 - lift * 0.45), bx + sin(t * 4 + i) * 1.5, mouth.y + mouth.h * (1 - lift * 0.92));
      }
      g.lineTo(mouth.x + mouth.w, mouth.y + mouth.h);
      g.fill();
    }
    g.restore();
    arch();
    g.strokeStyle = lit ? C.ivory : C.ivoryDim;
    g.lineWidth = lit ? 2.5 : 1.6;
    g.stroke();
    if (!still && f > 0.18 && this.cinders.length < 14 && Math.random() < dt * f * 9) this.cinders.push({ x: mouth.x + mouth.w * Math.random(), y: mouth.y + 4, v: 14 + Math.random() * 22, a: 1 });
    this.cinders = this.cinders.filter((c) => (c.a -= dt * 0.9) > 0);
    for (const c of this.cinders) {
      c.y -= c.v * dt;
      c.x += sin(c.y * 0.12) * 0.4;
      g.fillStyle = `rgba(240,170,80,${c.a})`;
      g.fillRect(c.x, c.y, 2, 2);
    }
    if (!s.memory) return;
    const cells = max(1, round(s.memory.total / 1.074e9));
    const full = this.shown.memory * cells;
    const [mx, mw] = [x + w + (L.tall ? 7 : 9), L.tall ? 7 : 10];
    const mh = (h * 0.7) / cells;
    for (let i = 0; i < cells; i++) {
      const my = y + h - (i + 1) * mh;
      const on = clamp(full - i);
      g.strokeStyle = "rgba(181,176,168,.55)";
      g.lineWidth = 1;
      g.strokeRect(mx, my + 1, mw, mh - 2.5);
      if (on > 0.03) ((g.fillStyle = full > cells * 0.94 ? C.crimson : C.ivoryDim), g.fillRect(mx + 1.5, my + 1 + (mh - 5.5) * (1 - on) + 1.5, mw - 3, (mh - 5.5) * on));
    }
  }

  /** The pieces of words being read, from the open book to the chest: one grain for a few tokens a second. */
  private words(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>, dt: number, still: boolean) {
    const s = this.s!;
    const reading = s.mood === "training" && !s.paused && !still;
    if (reading && s.speed) this.owed = min(3, this.owed + (dt * s.speed) / GRAINS);
    for (; reading && this.owed >= 1 && this.sparks.length < 60; this.owed--) this.sparks.push({ u: -Math.random() * 0.12, x: Math.random() - 0.5, y: Math.random(), lift: 0.4 + Math.random() * 0.6 });
    this.sparks = this.sparks.filter((p) => (p.u += dt * 1.05) < 1);
    const { s: size } = L.model;
    const [x0, y0] = [L.model.x - size * 0.31, L.floor1 - L.P * 0.52];
    const [x1, y1] = [this.modelX(L) - size * 0.02, L.floor1 - size * 0.5];
    for (const p of this.sparks) {
      if (p.u < 0) continue;
      const k = ease(p.u);
      const x = lerp(x0 + p.x * 8, x1 + p.x * size * 0.16, k);
      const y = lerp(y0, y1 + (p.y - 0.5) * size * 0.26, k) - sin(p.u * PI) * size * 0.12 * p.lift;
      g.fillStyle = `rgba(242,237,227,${sin(min(1, p.u * 1.2) * PI) * 0.9})`;
      const wide = 2.5 + p.y * 3.5;
      g.fillRect(x - wide / 2, y, wide, 2);
    }
  }

  private lineBox(L: ReturnType<Workshop["plan"]>): Box {
    const n = min(5, this.s!.queue);
    const wide = L.P * 0.5;
    const right = L.board.x + L.board.w * (L.tall ? 1 : 0.88);
    return { x: right - n * wide, y: L.floor2 - L.P * 0.66, w: n * wide, h: L.P * 0.66 };
  }
  /** Those who wait their turn below the board, and the small models of the processor on their gallery. */
  private others(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>, now: number, still: boolean, lit: Spot | null) {
    const s = this.s!;
    if (s.queue) {
      const b = this.lineBox(L);
      const n = min(5, s.queue);
      for (let i = 0; i < n; i++) drawPerson(g, b.x + b.w * ((i + 0.5) / n), L.floor2, L.P * 0.6, { pose: "sit", t: still ? 0 : now + i * 1.7, dir: -1, cloak: "ink", seed: 20 + i, hold: i ? null : "lantern", lit: lit === "queue" });
    }
    if (!s.small.n) return;
    const b = L.ledge;
    const n = min(L.tall ? 5 : 6, s.small.n);
    const step = b.w / n;
    for (let i = 0; i < n; i++) {
      const at = i < s.small.working;
      // Those at work pace their stretch of the gallery; the others rest on it.
      const u = (now * 0.16 + i * 0.37) % 2;
      const go = still ? 0.5 : u < 1 ? u : 2 - u;
      const x = b.x + step * (i + (at ? 0.24 + go * 0.52 : 0.5));
      const dir = at && !still && u >= 1 ? -1 : 1;
      drawPerson(g, x, b.y + b.h, L.P * 0.52, { pose: at ? "walk" : "sit", t: still ? 0 : now * (at ? 0.8 : 1) + i, dir, cloak: at ? "sage" : "ink", hold: at ? "lantern" : null, seed: 30 + i, lit: lit === "apprentices" });
    }
  }

  private frames(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>, lit: Spot | null) {
    if (lit !== "library" && lit !== "test") return;
    const b = L[lit === "library" ? "shelf" : "test"];
    g.strokeStyle = C.ivory;
    g.lineWidth = 2.5;
    g.strokeRect(b.x - 3, b.y - 3, b.w + 6, b.h + 3);
  }

  /** The moon fills as the steps go by: the same sign as in Revision. */
  private window(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>, party: number) {
    const s = this.s!;
    const { x, y, r } = L.moon;
    const over = ["after", "saving", "done", "installing", "installed"].includes(s.mood);
    const f = over ? 1 : s.steps ? clamp(this.shown.step / s.steps) : 0;
    const strong = 0.05 + f * 0.1 + (party < PARTY ? 0.12 * ease(party / 1.5) : 0);
    const beam = g.createLinearGradient(0, y, 0, L.floor1);
    beam.addColorStop(0, `rgba(242,237,227,${strong})`);
    beam.addColorStop(1, "rgba(242,237,227,0)");
    g.fillStyle = beam;
    g.beginPath();
    g.moveTo(x - r, y);
    g.lineTo(x + r, y);
    g.lineTo(x + L.model.s * 0.5, L.floor1);
    g.lineTo(x - L.model.s * 0.5, L.floor1);
    g.closePath();
    g.fill();
    g.fillStyle = "#0B0B0D";
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = "rgba(242,237,227,.28)";
    g.lineWidth = 1;
    for (let q = -r * 2; q < r * 2; q += 4) (g.beginPath(), g.moveTo(x + q, y - r), g.lineTo(x + q - r, y + r), g.stroke());
    if (f > 0.005) {
      g.fillStyle = C.ivory;
      g.beginPath();
      g.arc(x, y, r, -PI / 2, PI / 2);
      g.ellipse(x, y, r * abs(1 - 2 * f), r, 0, PI / 2, -PI / 2, f < 0.5);
      g.fill();
      g.fillStyle = "rgba(154,149,141,.28)";
      for (const [a, b, c] of [[0.3, -0.35, 0.16], [0.5, 0.25, 0.12], [-0.3, 0.3, 0.2]] as const) if (f > 0.5 - a / 2) (g.beginPath(), g.arc(x + a * r, y + b * r, c * r, 0, 7), g.fill());
    }
    g.restore();
    g.strokeStyle = this.lit === "moon" ? C.ivory : C.ivoryDim;
    g.lineWidth = this.lit === "moon" ? 3 : 1.6;
    g.beginPath();
    g.arc(x, y, r + 1, 0, 7);
    g.stroke();
  }

  private thermometer(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>, lit: boolean) {
    const s = this.s!;
    if (s.temp === null) return;
    const { x, y, w, h } = L.heat;
    const f = clamp((this.shown.temp - 30) / 65);
    const hot = this.shown.temp >= s.hot - 1;
    g.fillStyle = "#0B0B0D";
    g.strokeStyle = lit ? C.ivory : C.ivoryDim;
    g.lineWidth = lit ? 2.5 : 1.4;
    g.beginPath();
    g.roundRect(x, y, w, h, w / 2);
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(x + w / 2, y + h + w * 0.35, w * 0.8, 0, 7);
    g.fill();
    g.stroke();
    g.fillStyle = hot ? C.crimson : C.ember;
    g.beginPath();
    g.arc(x + w / 2, y + h + w * 0.35, w * 0.55, 0, 7);
    g.fill();
    g.fillRect(x + w * 0.3, y + h * (1 - f), w * 0.4, h * f + 3);
    const mark = y + h * (1 - (s.hot - 30) / 65);
    g.strokeStyle = C.crimsonLight;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(x - 4, mark);
    g.lineTo(x + w + 6, mark);
    g.stroke();
    g.fillStyle = C.ivory;
    g.textAlign = "left";
    g.font = font(L.tall ? 13 : 15, 700);
    g.fillText(`${round(this.shown.temp)} °C`, x + w + 8, min(y + h, max(mark + 18, y + h * (1 - f) + 5)));
    if (!L.tall) ((g.fillStyle = C.crimsonLight), (g.font = font(12, 600)), g.fillText(`${s.hot}`, x + w + 9, mark + 4));
  }

  private board(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>, lit: boolean, now: number) {
    const s = this.s!;
    const { x, y, w, h } = L.board;
    g.fillStyle = "#0A0A0C";
    g.fillRect(x, y, w, h);
    g.strokeStyle = lit ? C.ivory : "#8A5A3A";
    g.lineWidth = lit ? 3 : 4;
    g.strokeRect(x, y, w, h);
    if (!L.tall) {
      // Its feet.
      g.strokeStyle = "#5A3A26";
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(x + w * 0.14, y + h + 2);
      g.lineTo(x + w * 0.08, L.floor1);
      g.moveTo(x + w * 0.86, y + h + 2);
      g.lineTo(x + w * 0.92, L.floor1);
      g.stroke();
    }
    const marks = s.mood === "before" || s.mood === "after";
    if (marks && s.examTotal) {
      // The exam paper: one square per question.
      const n = s.examTotal;
      const cols = L.tall ? 10 : 8;
      const rows = Math.ceil(n / cols);
      const cell = min((w - 28) / cols, (h - 52) / rows);
      const x0 = x + (w - cell * cols) / 2;
      g.fillStyle = C.ivory;
      g.font = font(L.tall ? 15 : 17, 800);
      g.textAlign = "center";
      g.fillText(`${s.examDone} / ${n}`, x + w / 2, y + 27);
      for (let i = 0; i < n; i++) {
        const cx = x0 + (i % cols) * cell + 2;
        const cy = y + 40 + floor(i / cols) * cell + 2;
        g.strokeStyle = i < s.examDone ? C.ivory : "rgba(181,176,168,.45)";
        g.lineWidth = 1.2;
        g.strokeRect(cx, cy, cell - 5, cell - 5);
        if (i < s.examDone) ((g.fillStyle = C.ivoryDim), g.fillRect(cx + 2, cy + 2, cell - 9, cell - 9));
      }
      return;
    }
    const all = [...s.loss, ...s.evalLoss];
    if (all.length < 2) {
      g.strokeStyle = "rgba(242,237,227,.22)";
      g.lineWidth = 1.2;
      for (let i = 0; i < 4; i++) (g.beginPath(), g.moveTo(x + 14, y + h * (0.28 + i * 0.17)), g.lineTo(x + w * (0.85 - (i % 2) * 0.2), y + h * (0.28 + i * 0.17)), g.stroke());
      return;
    }
    const top = max(...all.map((p) => p.loss)) || 1;
    const X = (v: number) => x + 12 + (v / max(1, s.steps)) * (w - 24);
    const Y = (v: number) => y + h - 12 - (v / top) * (h - (L.tall ? 44 : 58));
    const line = (pts: LabPoint[], color: string, width: number) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(X(p.step), Y(p.loss)) : g.moveTo(X(p.step), Y(p.loss))));
      g.stroke();
    };
    g.lineJoin = "round";
    line(s.loss, "rgba(242,237,227,.6)", 1.3);
    if (s.evalLoss.length > 1) line(s.evalLoss, C.sage, 2.4);
    const seen = s.evalLoss.length > 1 ? s.evalLoss : s.loss;
    // Once finished, the point stands where the weights were kept.
    const end = seen.find((p) => p.step === s.kept) ?? seen.at(-1)!;
    g.fillStyle = C.sage;
    g.beginPath();
    g.arc(X(end.step), Y(end.loss), 3.5 + (this.last - this.wrote < 1 ? 3 * sin((now - this.wrote) * PI) : 0), 0, 7);
    g.fill();
    g.textAlign = "left";
    g.fillStyle = C.ivoryDim;
    g.font = font(L.tall ? 11.5 : 12.5, 500);
    g.fillText(s.evalLoss.length > 1 ? s.words.test : s.words.error, x + 12, y + 20);
    g.textAlign = "right";
    g.fillStyle = C.ivory;
    g.font = font(L.tall ? 18 : 24, 850);
    g.fillText(num(end.loss, end.loss < 0.1 ? 3 : 2), x + w - 12, y + (L.tall ? 23 : 29));
  }

  /** Where it will live once it is installed. */
  private door(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>) {
    const m = this.s!.mood;
    if (m !== "installing" && m !== "installed") return;
    const w = L.model.s * 0.62;
    const x = L.model.x;
    const top = L.floor1 - L.model.s * 1.06;
    const path = (o: number) => {
      g.beginPath();
      g.moveTo(x - w / 2 - o, L.floor1);
      g.lineTo(x - w / 2 - o, top + w * 0.5);
      g.quadraticCurveTo(x - w / 2 - o, top - o, x, top - w * 0.16 - o);
      g.quadraticCurveTo(x + w / 2 + o, top - o, x + w / 2 + o, top + w * 0.5);
      g.lineTo(x + w / 2 + o, L.floor1);
    };
    path(0);
    const glow = g.createLinearGradient(0, top, 0, L.floor1);
    glow.addColorStop(0, "rgba(215,38,61,.42)");
    glow.addColorStop(1, "rgba(215,38,61,.08)");
    g.fillStyle = glow;
    g.fill();
    for (const o of [0, 5, 10]) (path(o), (g.strokeStyle = `rgba(242,237,227,${0.7 - o * 0.05})`), (g.lineWidth = o ? 1 : 2), g.stroke());
  }

  /** The first time, the model comes in crates: those that are here are solid. */
  private crates(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>) {
    const n = 20;
    const here = this.shown.progress * n;
    const c = L.model.s * 0.2;
    for (let i = 0; i < n; i++) {
      const x = L.model.x + ((i % 4) - 2) * c;
      const y = L.floor1 - (floor(i / 4) + 1) * c;
      const on = i < floor(here);
      g.fillStyle = "#2C2C31";
      g.strokeStyle = on ? C.ivory : "rgba(181,176,168,.35)";
      g.lineWidth = 1.2;
      if (on) g.fillRect(x + 1, y + 1, c - 2, c - 2);
      g.strokeRect(x + 1, y + 1, c - 2, c - 2);
      if (on) (g.beginPath(), g.moveTo(x + 2, y + 2), g.lineTo(x + c - 2, y + c - 2), g.moveTo(x + c - 2, y + 2), g.lineTo(x + 2, y + c - 2), g.stroke());
    }
  }

  /** The model: a great hooded figure whose chest shows its layers. */
  private model(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>, now: number, still: boolean, party: number) {
    const s = this.s!;
    const { s: size } = L.model;
    const x = this.modelX(L);
    const away = s.mood === "asleep" || s.mood === "setup";
    const wise = this.shown.wise;
    const tired = s.mood === "failed";
    const sleepy = away || s.mood === "loading" || s.mood === "stopped" || !!s.paused;
    const pose: Pose = tired ? "slump" : sleepy ? "slump" : s.mood === "before" || s.mood === "after" || s.exam ? "think" : party > 4.1 && party < PARTY ? "cheer" : "idle";
    // Its plinth, or the cart it leaves on.
    g.fillStyle = "#1D1D21";
    g.strokeStyle = C.ivoryDim;
    g.lineWidth = 1.5;
    const py = L.floor1 - size * 0.045;
    g.fillRect(x - size * 0.27, py, size * 0.54, size * 0.045);
    g.strokeRect(x - size * 0.27, py, size * 0.54, size * 0.045);
    if (s.mood === "installing")
      for (const q of [-0.17, 0.17]) {
        g.beginPath();
        g.arc(x + q * size, L.floor1 - size * 0.02, size * 0.045, 0, 7);
        g.fillStyle = C.ink950;
        g.fill();
        g.stroke();
      }
    drawPerson(g, x, py, size, { pose, t: still ? 0 : now * 0.55, cloak: { fill: "#222227", shade: "#101013", line: this.lit === "model" ? C.ivory : C.ivoryDim }, wise: 0.35 + wise * 0.65, seed: 9, alpha: away ? 0.45 : 1, lit: this.lit === "model" });
    if (away) return;

    // The chest: one line per layer, attention on the left, memory on the right.
    const n = s.arch?.layers ?? 24;
    const lean = pose === "slump" ? 0.16 : 0;
    const cw = size * 0.2;
    const ch = size * 0.33;
    g.save();
    g.translate(x - size * 0.02, py - size * 0.33);
    g.rotate(lean);
    g.translate(0, -size * 0.17);
    if (party > 4.1 && party < PARTY) g.translate(0, -abs(sin(now * 0.55 * 5.2 + 9 * 1.37 * 5.2)) * size * 0.13);
    g.fillStyle = "#08080A";
    g.strokeStyle = C.ivoryDim;
    g.lineWidth = 1.2;
    g.beginPath();
    g.roundRect(-cw / 2 - 4, -ch / 2 - 4, cw + 8, ch + 8, 5);
    g.fill();
    g.stroke();
    const lh = ch / n;
    const most = max(0.02, ...this.shown.change);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 2; k++) {
        const v = (this.shown.change[i * 2 + k] ?? 0) / most;
        const cx = k ? 1 : -cw / 2;
        const cy = ch / 2 - (i + 1) * lh; // the first layer is at the bottom
        g.fillStyle = "#33333A";
        g.fillRect(cx, cy + lh * 0.14, cw / 2 - 1, lh * 0.72);
        if (v > 0.01) {
          // A step just passed: its light climbs through the layers.
          const wave = this.pulses.reduce((m, p) => max(m, 1 - abs(p * 1.25 - i / n) * 6), 0);
          g.fillStyle = `rgba(${wave > 0.1 ? "255,120,136" : "215,38,61"},${clamp(0.15 + v * 0.85 + wave * 0.4)})`;
          const len = (cw / 2 - 1) * (0.25 + 0.75 * v);
          g.fillRect(k ? cx : -1 - len, cy + lh * 0.14, len, lh * 0.72);
        }
      }
    g.restore();
    if (s.mood === "installed" || (party > 3.3 && party < Infinity && s.mood === "done")) seal(g, x + size * 0.15, py - size * 0.24, size * 0.075, party > 3.3 && party < 3.7 ? 1 + (3.7 - party) * 1.6 : 1);
  }

  /** Seven seconds: the light goes to the model, it is sealed, it is named, everyone rejoices. */
  private ceremony(g: CanvasRenderingContext2D, L: ReturnType<Workshop["plan"]>, t: number, still: boolean) {
    const s = this.s!;
    const { w, h } = this;
    const dark = ease(t / 0.9) * (1 - ease((t - PARTY + 0.9) / 0.9));
    const cx = L.model.x;
    const cy = L.model.y - L.model.s * 0.5;
    const shade = g.createRadialGradient(cx, cy, L.model.s * 0.62, cx, cy, L.model.s * (L.tall ? 1.5 : 1.7));
    shade.addColorStop(0, "rgba(8,8,10,0)");
    shade.addColorStop(1, `rgba(8,8,10,${0.88 * dark})`);
    g.fillStyle = shade;
    g.fillRect(0, 0, w, h);
    const hit = t - 3.3;
    if (hit > 0 && hit < 0.8 && !still) {
      g.strokeStyle = `rgba(240,112,127,${1 - hit / 0.8})`;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(cx + L.model.s * 0.15, L.model.y - L.model.s * 0.24, 8 + hit * L.model.s * 0.8, 0, 7);
      g.stroke();
    }
    // The name, letter after letter, on its ribbon.
    const shown = s.name.slice(0, Math.ceil(clamp((t - 3.7) / 1.1) * s.name.length));
    if (t > 3.5) {
      const mid = L.tall ? w / 2 : w * 0.25;
      const by = L.tall ? h * 0.72 : h * 0.36;
      const a = ease((t - 3.5) / 0.4) * (1 - ease((t - PARTY + 0.7) / 0.7));
      g.save();
      g.globalAlpha = a;
      let px = L.tall ? 34 : 52;
      g.font = font(px, 850);
      const width = g.measureText(s.name).width;
      px = min(px, (px * ((L.tall ? w : w * 0.46) - 90)) / max(1, width));
      g.font = font(px, 850);
      const tw = g.measureText(s.name).width;
      const [bw, bh] = [tw + 56, px * 1.55 + 28];
      const y0 = by - bh / 2;
      g.fillStyle = "#B01E32";
      g.strokeStyle = C.ivory;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(mid - bw / 2 - 18, y0 + 10);
      g.lineTo(mid - bw / 2, y0);
      g.lineTo(mid + bw / 2, y0);
      g.lineTo(mid + bw / 2 + 18, y0 + 10);
      g.lineTo(mid + bw / 2 + 6, by + 4);
      g.lineTo(mid + bw / 2 + 18, y0 + bh);
      g.lineTo(mid - bw / 2 - 18, y0 + bh);
      g.lineTo(mid - bw / 2 - 6, by + 4);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = C.ivory;
      g.textAlign = "left";
      g.fillText(shown, mid - tw / 2, y0 + px * 1.12);
      g.textAlign = "center";
      g.font = font(L.tall ? 13 : 16, 600);
      g.globalAlpha = a * ease((t - 4.7) / 0.5);
      g.fillText(this.party!.line, mid, y0 + bh - 14);
      g.restore();
    }
    g.textAlign = "left";
  }
}
export const PARTY = 8;

export function seal(g: CanvasRenderingContext2D, x: number, y: number, r: number, k = 1) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.17);
  g.scale(k, k);
  g.fillStyle = "#B01E32";
  g.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * PI * 2;
    const q = r * (1 + 0.1 * sin(a * 7 + 1) * cos(a * 2));
    if (i) g.lineTo(cos(a) * q, sin(a) * q);
    else g.moveTo(cos(a) * q, sin(a) * q);
  }
  g.fill();
  g.fillStyle = C.crimson;
  g.strokeStyle = "#7C1423";
  g.lineWidth = r * 0.08;
  g.beginPath();
  g.arc(0, 0, r * 0.68, 0, 7);
  g.fill();
  g.stroke();
  // Nocturne's crescent.
  g.fillStyle = C.ivory;
  g.beginPath();
  g.arc(0, 0, r * 0.4, 0.6, 5.2);
  g.arc(r * 0.16, -r * 0.05, r * 0.32, 4.9, 0.9, true);
  g.fill();
  g.restore();
}
