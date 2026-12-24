import { useEffect, useMemo, useRef, type PointerEvent } from "react";
import { useT } from "../../i18n";
import { getPrefs } from "../../lib/prefs";
import { sound } from "../../lib/sound";
import { cutPlate, shape } from "../realm/spells/ink";
import { clamp, easeBack, easeInOut, easeOut } from "../realm/stage";
import { rng, shuffle, type GameProps } from "./gates";
import { MADE } from "./made";
import { kept, STEP, useKeys, useTable, wayOf, WAYS, wayTo, type Frame, type G, type Way } from "./table";
import { tune } from "./tunes";

/**
 * The riddle of the vault: expenses already sorted come back mixed up. Each one goes to the chest of
 * its family, thrown by hand; and the chests change places. No amount is ever shown.
 */
const FONT = "Archivo, sans-serif";
interface Slip {
  label: string;
  group: number;
  /** From the centre, in pixels. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  turn: number;
  spin: number;
  /** Where it flies, and since when. */
  to: number | null;
  t: number;
  from: { x: number; y: number };
  wrong: boolean;
  born: number;
}

export default function Slips({ trial, pack, hud, live, end }: GameProps) {
  const t = useT();
  const { groups, deck, made } = useMemo(() => {
    const r = rng(trial.seed);
    const by = new Map<string, string[]>();
    for (const s of pack.slips) by.set(s.group, [...(by.get(s.group) ?? []), s.label]);
    let four = [...by].filter(([, l]) => l.length >= 4).sort((a, b) => b[1].length - a[1].length).slice(0, 4);
    const invented = four.length < 4;
    if (invented) four = MADE[getPrefs().lang].map(([g, l]) => [g, [...l]]);
    const order = shuffle(r, four);
    const all: { label: string; group: number }[] = [];
    // Long enough for anybody; never three times the same chest in a row.
    while (all.length < 160) {
      const bag = shuffle(r, order.flatMap(([, l], g) => shuffle(r, l).slice(0, 9).map((label) => ({ label, group: g }))));
      for (const s of bag) if (!(all.at(-1)?.group === s.group && all.at(-2)?.group === s.group)) all.push(s);
    }
    return { groups: order.map(([g]) => g), deck: all, made: invented };
  }, [trial, pack]);

  const total = (trial.red ? 50 : 60) / (trial.twist === "swift" ? 1.25 : 1);
  const every = trial.red ? 7 : 13;
  const s = useRef({
    left: total,
    i: 0,
    right: 0,
    wrong: 0,
    now: 0,
    /** Side of each chest, and the one it leaves. */
    at: [0, 1, 2, 3],
    was: [0, 1, 2, 3],
    turned: -9,
    lid: [0, 0, 0, 0],
    kick: [0, 0, 0, 0],
    fill: [0, 0, 0, 0],
    fly: [] as Slip[],
    hand: null as Slip | null,
    grab: null as { id: number; x: number; y: number; px: number; py: number; at: number; vx: number; vy: number } | null,
    said: null as { text: string; t: number; chest: number } | null,
    over: false,
    hearts: trial.twist === "life" ? 1 : null,
    low: 0,
  }).current;
  const word = useRef(t);
  word.current = t;
  const paper = useRef(kept());
  const table = useTable((g, f) => paint(g, f), live);
  const { weight } = table;

  const draw = (): Slip => ({ ...deck[s.i % deck.length]!, x: 0, y: 0, vx: 0, vy: 0, turn: ((s.i * 37) % 11) / 90 - 0.06, spin: 0, to: null, t: 0, from: { x: 0, y: 0 }, wrong: false, born: s.now });
  s.hand ??= draw();
  const chests = () => WAYS.map((w, side) => `${t(`arena.slips.${w}`)} ${groups[s.at.indexOf(side)]}`).join(", ");
  const announce = () => hud.set({ say: word.current("arena.slips.to", { l: s.hand!.label, g: chests() }) });
  useEffect(() => {
    hud.set({ hearts: s.hearts, left: 1, line: made ? t("arena.slips.made") : "" });
    announce();
  }, []);

  const place = (side: number, w: number, h: number) => {
    const [dx, dy] = STEP[WAYS[side]!];
    const phone = w < 700;
    return { x: w / 2 + dx * (phone ? w * 0.36 : Math.min(w * 0.35, 520)), y: h * 0.53 + dy * (phone ? h * 0.29 : Math.min(h * 0.32, 310)) };
  };
  const scale = (w: number, h: number) => (w < 700 ? Math.min(w / 700, h / 900) : Math.min(1.3, h / 700, w / 1050));

  const over = () => {
    if (s.over) return;
    s.over = true;
    const spent = total - s.left || 1;
    setTimeout(
      () =>
        end({
          won: s.left <= 0,
          facts: [
            { label: t("arena.slips.sorted"), value: `${s.right}/${s.right + s.wrong}` },
            { label: t("arena.slips.speed"), value: String(Math.round((s.right / spent) * 60)) },
            { label: t("arena.combo"), value: String(hud.best) },
          ],
        }),
      700,
    );
  };
  const send = (way: Way, vx = 0, vy = 0) => {
    const it = s.hand;
    if (!it || !live || s.over || s.now - s.turned < 0.3) return;
    const side = WAYS.indexOf(way);
    const chest = s.at.indexOf(side);
    it.to = chest;
    it.t = s.now;
    it.from = { x: it.x, y: it.y };
    it.spin = (vx - vy) * 0.002 + (way === "left" ? -1 : 1) * 2.4;
    it.wrong = chest !== it.group;
    s.fly.push(it);
    tune.swish(0.1);
    if (it.wrong) {
      s.wrong++;
      s.left = Math.max(0, s.left - 2);
      s.said = { text: word.current("arena.slips.wrong", { g: groups[it.group]! }), t: s.now, chest: it.group };
      hud.set({ combo: 0 });
      if (s.hearts !== null) (s.hearts--, hud.set({ hearts: s.hearts }), over());
    } else {
      s.right++;
      const combo = hud.now.combo + 1;
      hud.add((40 + Math.max(0, 1.4 - (s.now - it.born)) * 22) * (1 + Math.min(combo, 30) * 0.06), combo);
    }
    s.i++;
    s.hand = draw();
    s.grab = null;
    // The chests walk to the next side.
    if (s.i % every === 0) {
      s.was = [...s.at];
      const back = trial.red && s.i % (every * 2) === 0;
      s.at = s.at.map((q) => (q + (back ? 3 : 1)) % 4);
      s.turned = s.now;
      s.said = { text: word.current("arena.slips.turn"), t: s.now, chest: -1 };
      sound.play("stone");
      weight.shake(5);
    }
    announce();
  };
  useKeys(live, (e) => {
    const way = wayOf(e);
    if (!way) return;
    if (!e.repeat) send(way);
    return true;
  });
  const press = {
    onPointerDown: (e: PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      s.grab = { id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, at: performance.now(), vx: 0, vy: 0 };
    },
    onPointerMove: (e: PointerEvent) => {
      const q = s.grab;
      if (!q || q.id !== e.pointerId) return;
      const now = performance.now();
      const dt = Math.max(4, now - q.at) / 1000;
      q.vx += ((e.clientX - q.px) / dt - q.vx) * 0.45;
      q.vy += ((e.clientY - q.py) / dt - q.vy) * 0.45;
      ((q.px = e.clientX), (q.py = e.clientY), (q.at = now));
    },
    onPointerUp: (e: PointerEvent) => {
      const q = s.grab;
      s.grab = null;
      if (!q || q.id !== e.pointerId) return;
      const [dx, dy] = [q.px - q.x, q.py - q.y];
      // Thrown, carried far enough, or a chest simply pressed.
      const still = performance.now() - q.at > 90;
      const [ux, uy] = [dx + (still ? 0 : q.vx * 0.14), dy + (still ? 0 : q.vy * 0.14)];
      if (Math.hypot(ux, uy) > 62) return send(wayTo(ux, uy), q.vx, q.vy);
      const { w, h } = table.size();
      const box = (e.currentTarget as Element).getBoundingClientRect();
      const [mx, my] = [e.clientX - box.left, e.clientY - box.top];
      if (Math.hypot(dx, dy) < 8 && Math.hypot(mx - w / 2, my - h * 0.53) > 90 * scale(w, h)) send(wayTo(mx - w / 2, (my - h * 0.53) * (w / h > 1 ? 1.4 : 0.8)));
    },
    onPointerCancel: () => (s.grab = null),
  };

  function paint(g: G, f: Frame) {
    const { w, h, dt } = f;
    s.now = f.t;
    const now = f.t;
    const k = scale(w, h);
    if (live && !s.over) {
      s.left = Math.max(0, s.left - dt);
      hud.set({ left: Math.round((s.left / total) * 400) / 400 });
      if (s.left < 5 && Math.ceil(s.left) !== s.low) ((s.low = Math.ceil(s.left)), tune.tick());
      if (!s.left) over();
    }
    g.drawImage(paper.current("vault", w, h, (q) => crypt(q, w, h)), 0, 0, w, h);

    // The chests, on their way or in their place.
    const m = easeInOut(clamp((now - s.turned) / 0.55));
    const spots = groups.map((_, c) => {
      const [a, b] = [place(s.was[c]!, w, h), place(s.at[c]!, w, h)];
      if (m >= 1) return b;
      const [cx, cy] = [w / 2, h * 0.53];
      // Round the table, not through it.
      const [a0, r0] = [Math.atan2(a.y - cy, a.x - cx), Math.hypot(a.x - cx, a.y - cy)];
      let da = Math.atan2(b.y - cy, b.x - cx) - a0;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const r1 = r0 + (Math.hypot(b.x - cx, b.y - cy) - r0) * m;
      return { x: cx + Math.cos(a0 + da * m) * r1, y: cy + Math.sin(a0 + da * m) * r1 };
    });
    const aimed = s.grab ? [s.grab.px - s.grab.x, s.grab.py - s.grab.y] : [0, 0];
    const toward = s.grab && Math.hypot(aimed[0]!, aimed[1]!) > 24 ? s.at.indexOf(WAYS.indexOf(wayTo(aimed[0]!, aimed[1]!))) : -1;
    groups.forEach((name, c) => {
      const open = toward === c || s.fly.some((q) => q.to === c && now - q.t < 0.24) ? 1 : 0;
      s.lid[c]! += (open - s.lid[c]!) * Math.min(1, dt * (open ? 26 : 11));
      s.kick[c] = Math.max(0, s.kick[c]! - dt * 4.5);
      const p = spots[c]!;
      g.save();
      g.translate(p.x, p.y + s.kick[c]! * 7);
      g.scale(k * (1 + s.kick[c]! * 0.05), k * (1 - s.kick[c]! * 0.06));
      const lit = toward === c || (s.said?.chest === c && now - s.said.t < 0.9);
      chest(g, s.lid[c]!, s.fill[c]!, lit);
      g.fillStyle = lit ? "#D7263D" : "#0E0E10";
      const z = w < 700 ? 25 : 20;
      g.font = `760 ${z}px ${FONT}`;
      const tw = Math.min(210, g.measureText(name).width);
      g.fillRect(-tw / 2 - 12, 62, tw + 24, z + 15);
      g.strokeStyle = "rgb(242 237 227 / .5)";
      g.lineWidth = 1.2;
      g.strokeRect(-tw / 2 - 12, 62, tw + 24, z + 15);
      g.fillStyle = "#F2EDE3";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(name, 0, 62 + (z + 16) / 2, 210);
      g.restore();
    });

    // The ones that fly.
    for (let i = s.fly.length - 1; i >= 0; i--) {
      const q = s.fly[i]!;
      const u = (now - q.t) / 0.24;
      const goal = spots[q.to!]!;
      if (u >= 1) {
        s.fly.splice(i, 1);
        s.kick[q.to!] = 1;
        if (q.wrong) {
          tune.wrong();
          weight.shake(6);
          weight.sparks(goal.x, goal.y - 20, 18, { color: ["#D7263D", "#7C1423"], speed: 220 });
        } else {
          s.fill[q.to!] = Math.min(1, s.fill[q.to!]! + 0.055);
          tune.coin(hud.now.combo);
          weight.sparks(goal.x, goal.y - 26 * k, 16 + Math.min(24, hud.now.combo), { color: ["#E2CD9F", "#A58A5C", "#F2EDE3"], speed: 250, aim: -Math.PI / 2, wide: 1.7, size: 2 });
        }
        continue;
      }
      const e = u * u * 0.6 + u * 0.4;
      const x = w / 2 + q.from.x + (goal.x - w / 2 - q.from.x) * e;
      const y = h * 0.53 + q.from.y + (goal.y - 26 * k - h * 0.53 - q.from.y) * e - Math.sin(u * Math.PI) * 46 * k;
      slip(g, x, y, k * (1 - 0.68 * easeOut(u)), q.turn + q.spin * u, q.label, 1);
    }
    // The heap, then the one in hand.
    if (!s.over) {
      for (const d of [2, 1]) slip(g, w / 2 + d * 3, h * 0.53 + d * 5, k, d * 0.035 - 0.05, "", 1 - d * 0.22);
      const q = s.hand!;
      const [gx, gy] = [aimed[0]!, aimed[1]!];
      const hard = s.grab ? 34 : 16;
      q.vx += (gx - q.x) * hard * hard * dt - q.vx * Math.min(1, dt * hard * 1.5);
      q.vy += (gy - q.y) * hard * hard * dt - q.vy * Math.min(1, dt * hard * 1.5);
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      const come = clamp((now - q.born) / 0.16);
      const lift = s.grab ? 1.07 : 1;
      slip(g, w / 2 + q.x, h * 0.53 + q.y + (1 - easeOut(come)) * 30 * k, k * lift * (0.9 + 0.1 * easeBack(come)), q.turn * come + clamp(q.vx * 0.00022, -0.35, 0.35), q.label, 1, !!s.grab);
    }
    weight.draw(g, dt, 700);
    if (s.said && now - s.said.t < 1) {
      const a = now - s.said.t;
      g.globalAlpha = Math.min(1, (1 - a) * 3);
      g.fillStyle = "#F2EDE3";
      g.font = `800 ${Math.round(24 * Math.max(0.8, k))}px ${FONT}`;
      g.textAlign = "center";
      g.lineWidth = 6;
      g.strokeStyle = "#0B0B0D";
      g.lineJoin = "round";
      const y = h * 0.53 + 112 * k - a * 8;
      g.strokeText(s.said.text, w / 2, y);
      g.fillText(s.said.text, w / 2, y);
      g.globalAlpha = 1;
    }
  }
  return <canvas ref={table.ref} className="gate-table" {...press} aria-hidden="true" />;
}

/* ── What it is made of ── */

const TORN = (() => {
  const r = rng(5);
  const p: [number, number, 0][] = [];
  for (let x = -132; x <= 132; x += 12) p.push([x, -58 + r() * 5, 0]);
  for (let y = -50; y <= 50; y += 12) p.push([132 - r() * 4, y, 0]);
  for (let x = 132; x >= -132; x -= 12) p.push([x, 58 - r() * 6, 0]);
  for (let y = 50; y >= -50; y -= 12) p.push([-132 + r() * 4, y, 0]);
  return shape(p);
})();
function slip(g: G, x: number, y: number, k: number, turn: number, label: string, light: number, held = false) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(k, k);
  g.fillStyle = `rgb(0 0 0 / ${held ? 0.4 : 0.5})`;
  g.save();
  g.translate(held ? 12 : 4, held ? 22 : 7);
  g.fill(TORN);
  g.restore();
  g.fillStyle = light > 0.9 ? "#F2E8D2" : light > 0.7 ? "#CFC3A8" : "#A89D85";
  g.fill(TORN);
  g.strokeStyle = "rgb(120 98 60 / .55)";
  g.lineWidth = 1.2;
  g.stroke(TORN);
  if (label) {
    // The hole of the spike it was kept on, and the ruled lines.
    g.fillStyle = "#1A1510";
    g.beginPath();
    g.arc(0, -43, 3.6, 0, 7);
    g.fill();
    g.strokeStyle = "rgb(120 98 60 / .3)";
    g.beginPath();
    for (const q of [-26, 38]) (g.moveTo(-112, q), g.lineTo(112, q));
    g.stroke();
    g.fillStyle = "#17171A";
    g.textAlign = "center";
    g.textBaseline = "middle";
    let size = 30;
    let lines: string[] = [];
    for (; size > 15; size -= 2) {
      g.font = `780 ${size}px ${FONT}`;
      lines = [""];
      for (const word of label.split(" ")) {
        const next = `${lines.at(-1)} ${word}`.trim();
        if (g.measureText(next).width > 224 && lines.at(-1)) lines.push(word);
        else lines[lines.length - 1] = next;
      }
      if (lines.length <= 2 && lines.every((l) => g.measureText(l).width <= 230)) break;
    }
    lines.slice(0, 2).forEach((l, i, all) => g.fillText(l, 0, 6 + (i - (all.length - 1) / 2) * size * 1.08, 236));
  }
  g.restore();
}

const BODY = shape([[-92, -8, 0], [92, -8, 0], [86, 56, 0], [-86, 56, 0]]);
/** A chest seen from the front: the lid goes back, and what was put in it shows. */
function chest(g: G, open: number, fill: number, lit: boolean) {
  g.fillStyle = "rgb(0 0 0 / .5)";
  g.beginPath();
  g.ellipse(0, 58, 112, 13, 0, 0, 7);
  g.fill();
  const rim = lit ? "#F2EDE3" : "#B8B1A2";
  // The lid: its height goes with the angle.
  const lift = open * 34;
  const tall = 40 * (1 - open * 0.45);
  const lid = new Path2D();
  lid.moveTo(-95, -8 - lift);
  lid.bezierCurveTo(-95, -8 - lift - tall * 1.35, 95, -8 - lift - tall * 1.35, 95, -8 - lift);
  lid.closePath();
  if (open > 0.02 || fill > 0) {
    g.fillStyle = "#050506";
    g.fillRect(-90, -10 - lift, 180, lift + 8);
    const n = Math.round(6 + fill * 16);
    for (let i = 0; i < n; i++) {
      const x = -74 + ((i * 53) % 149);
      const y = -8 - Math.min(lift, fill * 26) * (1 - Math.abs(x) / 100) + (i % 3) * 3;
      g.fillStyle = i % 2 ? "#E2CD9F" : "#A58A5C";
      g.beginPath();
      g.ellipse(x, y, 11, 5, (i % 5) * 0.2 - 0.4, 0, 7);
      g.fill();
      g.strokeStyle = "#3A2C14";
      g.lineWidth = 1;
      g.stroke();
    }
  }
  cutPlate(g, lid, { box: [-96, -70 - lift, 96, -6 - lift], tone: (x, y) => 0.55 - Math.abs(x - 20) / 180 - (y + lift + 30) / 130, angle: 0, gap: 5, line: rim, fill: "#1B181A", gapInk: 4, rim: 1.8 });
  cutPlate(g, BODY, { box: [-94, -10, 94, 58], tone: (x, y) => 0.36 - Math.abs(x - 34) / 190 - y / 170, angle: 0, gap: 6, line: rim, fill: "#171517", gapInk: 4, rim: 1.6 });
  // Iron bands and the lock.
  for (const x of [-60, 60]) {
    g.fillStyle = "#0E0E10";
    g.fillRect(x - 8, -8, 16, 64);
    g.fillStyle = "#8F887B";
    g.fillRect(x + 5, -8, 1.6, 64);
    for (const y of [4, 24, 44]) (g.beginPath(), g.arc(x, y, 2.4, 0, 7), g.fill());
  }
  g.fillStyle = "#A58A5C";
  g.fillRect(-15, -14, 30, 32);
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 1.5;
  g.strokeRect(-15, -14, 30, 32);
  g.fillStyle = "#0E0E10";
  g.beginPath();
  g.arc(0, -2, 4.6, 0, 7);
  g.fill();
  g.fillRect(-1.8, -2, 3.6, 13);
}
/** The floor of the vault: flags in rings around the table, light from above. */
function crypt(q: G, w: number, h: number) {
  q.fillStyle = "#0B0B0D";
  q.fillRect(0, 0, w, h);
  const [cx, cy] = [w / 2, h * 0.53];
  const light = q.createRadialGradient(cx, cy, 20, cx, cy, Math.max(w, h) * 0.6);
  light.addColorStop(0, "rgb(222 178 84 / .22)");
  light.addColorStop(0.5, "rgb(222 178 84 / .06)");
  light.addColorStop(1, "rgb(222 178 84 / 0)");
  q.fillStyle = light;
  q.fillRect(0, 0, w, h);
  q.strokeStyle = "rgb(242 237 227 / .17)";
  q.lineWidth = 1.1;
  const r = rng(3);
  for (let i = 0; i < 11; i++) {
    const R = 86 + i * 74;
    q.beginPath();
    q.ellipse(cx, cy, R, R * 0.82, 0, 0, 7);
    q.stroke();
    const n = 8 + i * 3;
    q.beginPath();
    for (let j = 0; j < n; j++) {
      const a = (j / n) * 6.283 + i * 0.37;
      const [c, z] = [Math.cos(a), Math.sin(a) * 0.82];
      q.moveTo(cx + c * R, cy + z * R);
      q.lineTo(cx + c * (R + 74), cy + z * (R + 74));
      // A few flags keep the marks of the chisel.
      if (r() < 0.3)
        for (let v = 0; v < 6; v++) {
          const b = a + 0.03 + (v / 6) * (6.283 / n) * 0.8;
          q.moveTo(cx + Math.cos(b) * (R + 10), cy + Math.sin(b) * 0.82 * (R + 10));
          q.lineTo(cx + Math.cos(b) * (R + 10 + 34 * r()), cy + Math.sin(b) * 0.82 * (R + 10 + 34 * r()));
        }
    }
    q.stroke();
  }
}
