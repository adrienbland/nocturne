import { useEffect, useRef, type KeyboardEvent } from "react";
import { useT } from "../../../i18n";
import { fmtDayMonth, fmtWeekday, todayLocal } from "../../../lib/date";
import { moonLitPath, moonPhaseName } from "../../../lib/moon";
import { usePrefs } from "../../../lib/prefs";
import { dayFrom, eveningPhase, type Done } from "./days";
import { useGlide } from "./glide";

/**
 * The nights on a ribbon that is pulled with the finger or the mouse: her moons, the date under
 * each, and on those that are past a stroke for each thing done. Slides only while it is pushed.
 */
const GAP = 58;
const lit = new Map<number, Path2D>();
const moon = (phase: number, r: number) => {
  const k = (Math.round(phase * 120) % 120) + r * 1000;
  let p = lit.get(k);
  if (!p) lit.set(k, (p = new Path2D(moonLitPath((k % 1000) / 120, r))));
  return p;
};
export function Ribbon({ day, onDay, done, red, min, max }: { day: number; /** Told at each night that passes the middle, so that she changes while one pulls. */ onDay: (i: number) => void; done: Map<string, Done> | null; red: Map<number, "total" | "partial">; min: number; max: number }) {
  const t = useT();
  const { lang } = usePrefs();
  const canvas = useRef<HTMLCanvasElement>(null);
  const passed = useRef(day);
  /** Sent somewhere by the page: the nights on the way are not chosen. */
  const sent = useRef(false);
  const over = useRef<number | null>(null);
  const paint = (pos: number) => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const [w, h] = [c.clientWidth, c.clientHeight];
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) (c.width = Math.round(w * dpr)), (c.height = Math.round(h * dpr));
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const n = Math.ceil(w / GAP / 2) + 2;
    const mid = Math.round(pos);
    g.textAlign = "center";
    const Y = 52;
    // The ribbon's own line, with a notch a day.
    g.strokeStyle = "rgba(242,237,227,.2)";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, Y + 0.5);
    g.lineTo(w, Y + 0.5);
    g.stroke();
    for (let i = Math.max(min, mid - n); i <= Math.min(max, mid + n); i++) {
      const off = i - pos;
      // Those near the middle are nearer the eye.
      const near = Math.max(0, 1 - Math.abs(off) / 1.6);
      const x = w / 2 + off * GAP + Math.sign(off) * Math.min(1, Math.abs(off)) * 16;
      const r = 13 + near * 10 + (over.current === i ? 2 : 0);
      const fade = Math.min(1, Math.max(0.15, (w / 2 - Math.abs(x - w / 2)) / 130));
      const d = dayFrom(i, 12);
      const phase = eveningPhase(i);
      const blood = red.get(i);
      g.globalAlpha = fade;
      g.save();
      g.translate(x - r, Y - r);
      g.beginPath();
      g.arc(r, r, r + 1.2, 0, 7);
      g.fillStyle = "#101014";
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = blood ? "#b3333f" : "rgba(200,206,226,.4)";
      g.stroke();
      g.scale(r / 20, r / 20);
      g.fillStyle = blood ? (blood === "total" ? "#d9503f" : "#dba08c") : "#ece5d8";
      g.fill(moon(phase, 20));
      g.restore();
      const full = Math.abs(phase - 0.5) < 0.017;
      if (full) {
        g.strokeStyle = blood ? "#d9503f" : "#f2ede3";
        g.lineWidth = 1;
        g.beginPath();
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          g.moveTo(x + Math.cos(a) * (r + 4), Y + Math.sin(a) * (r + 4));
          g.lineTo(x + Math.cos(a) * (r + (k % 2 ? 6 : 9)), Y + Math.sin(a) * (r + (k % 2 ? 6 : 9)));
        }
        g.stroke();
      }
      const today = i === 0;
      const first = d.getDate() === 1;
      g.fillStyle = near > 0.5 ? "#fbf8f1" : today ? "#ff6b7b" : "#a9a49c";
      g.font = `${near > 0.5 || today ? 650 : 450} ${(13 + near * 2).toFixed(1)}px 'Archivo Variable', Archivo, sans-serif`;
      g.fillText(String(d.getDate()), x, Y + 42);
      if (first || (today && Math.abs(off) > 0.8)) {
        g.fillStyle = today ? "#ff6b7b" : "#d8d2c6";
        g.font = "500 13px 'Archivo Variable', Archivo, sans-serif";
        g.fillText(today ? t("sky.today") : d.toLocaleDateString(lang === "fr" ? "fr-FR" : "en-GB", { month: "long" }), x, 13);
      }
      const did = done?.get(todayLocal(d));
      if (did && i <= 0) {
        // One stroke a contract, a hollow bar for the hourglass, a point a habit.
        const marks = Math.min(5, did.contracts);
        g.strokeStyle = "#ff6b7b";
        g.lineWidth = 2;
        g.beginPath();
        for (let k = 0; k < marks; k++) (g.moveTo(x - (marks - 1) * 2.500 + k * 5, Y + 50), g.lineTo(x - (marks - 1) * 2.500 + k * 5, Y + 58));
        g.stroke();
        const bar = Math.min(1, did.focus / 180) * 34;
        g.fillStyle = "#e8c98d";
        if (bar) g.fillRect(x - bar / 2, Y + 62, Math.max(3, bar), 2);
        g.fillStyle = "#cfd6ea";
        const beads = Math.min(7, did.habits);
        for (let k = 0; k < beads; k++) (g.beginPath(), g.arc(x - (beads - 1) * 2.500 + k * 5, Y + 70, 1.3, 0, 7), g.fill());
      }
    }
    g.globalAlpha = 1;
    if (sent.current) {
      if (mid === passed.current) sent.current = false;
    } else if (mid !== passed.current) onDay((passed.current = mid));
  };
  const glide = useGlide({ from: day, min, max, step: (e, last) => -(e.clientX - last.clientX) / GAP, paint, settle: () => undefined });
  const paintNow = useRef(paint);
  paintNow.current = paint;
  useEffect(() => paintNow.current(glide.at()));
  useEffect(() => {
    if (passed.current !== day) ((passed.current = day), (sent.current = true), glide.to(day));
  }, [day]);
  useEffect(() => {
    const o = new ResizeObserver(() => paintNow.current(glide.at()));
    o.observe(canvas.current!);
    return () => o.disconnect();
  }, []);

  const under = (x: number) => {
    const b = canvas.current!.getBoundingClientRect();
    const off = x - b.left - b.width / 2;
    const gone = Math.abs(off) < GAP / 2 + 8 ? 0 : (off - Math.sign(off) * 16) / GAP;
    return Math.max(min, Math.min(max, Math.round(glide.at() + gone)));
  };
  const keys = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: -7, PageDown: 7 }[e.key];
    const to = e.key === "Home" ? 0 : by ? day + by : null;
    if (to === null) return;
    e.preventDefault();
    onDay(Math.max(min, Math.min(max, to)));
  };
  const d = dayFrom(day, 12);
  return (
    <div
      className="obs-ribbon"
      role="slider"
      tabIndex={0}
      aria-label={t("sky.ribbon")}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={day}
      aria-valuetext={`${fmtWeekday(d)} ${fmtDayMonth(d)}, ${t(`moon.${moonPhaseName(eveningPhase(day))}`)}`}
      onKeyDown={keys}
      onPointerDownCapture={() => (sent.current = false)}
      {...glide.bind}
      onClick={(e) => !glide.pushed() && glide.to(under(e.clientX))}
      onPointerMove={(e) => {
        if (e.pointerType === "touch" || e.buttons) return;
        const i = under(e.clientX);
        if (i !== over.current) ((over.current = i), paint(glide.at()));
      }}
      onPointerLeave={() => ((over.current = null), paint(glide.at()))}
      onWheel={(e) => Math.abs(e.deltaX) > Math.abs(e.deltaY) && glide.to(Math.round(glide.at() + Math.sign(e.deltaX)))}
    >
      <canvas ref={canvas} aria-hidden="true" />
      <span className="obs-hand" aria-hidden="true" />
    </div>
  );
}
