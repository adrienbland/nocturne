import type { LabJobId, LabJobState } from "@nocturne/shared";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RP } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { sparks } from "../../realm/air/touch";
import { calm } from "../api";
import { percent } from "./api";

/** A model that can be plugged in: `key` is "l:id" or "s:id", `job` the only place a small one fits. */
export interface Jack {
  key: string;
  name: string;
  note: string;
  job: LabJobId | null;
}
const LEFT: LabJobId[] = ["alert", "command", "rule", "commit", "review", "category", "receipt", "ask"];
const RIGHT: LabJobId[] = ["mail", "file", "sheet", "quiz", "capture", "name", "english", "reply"];
const CORDS = ["#e2cd9f", "#8fd0b6", "#9fb8e6", "#e8a15c", "#f2ede3", "#c9b8a0"];

export const lineKey = (j: LabJobState) => (j.line ? `${j.line.small ? "s" : "l"}:${j.line.id}` : null);

type Place = { x: number; y: number };
/** A cord hangs: the longer the way, the lower it falls. */
const cord = (a: Place, b: Place) => {
  const sag = 26 + Math.hypot(a.x - b.x, a.y - b.y) * 0.16;
  return `M${a.x} ${a.y}C${a.x + (b.x - a.x) * 0.22} ${a.y + sag} ${a.x + (b.x - a.x) * 0.78} ${b.y + sag} ${b.x} ${b.y}`;
};

/**
 * The switchboard: models in the middle, places on both sides, a cord between those who work.
 * A cord is pulled from a model, or both ends are touched one after the other.
 */
export function Board({ jobs, jacks, picked, busy, onPick, onPlug }: { jobs: LabJobState[]; jacks: Jack[]; picked: LabJobId | null; busy: boolean; onPick: (j: LabJobId) => void; onPlug: (job: LabJobId, key: string | null) => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<Record<string, Place>>({});
  /** The cord in hand: where it comes from, and where its free end is. */
  const [held, setHeld] = useState<{ key: string; from: LabJobId | null; end: Place | null } | null>(null);
  const press = useRef<{ x: number; y: number; key: string; from: LabJobId | null; moved: boolean } | null>(null);
  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const o = el.getBoundingClientRect();
    const next: Record<string, Place> = {};
    el.querySelectorAll<HTMLElement>("[data-hole]").forEach((h) => {
      const r = h.getBoundingClientRect();
      next[h.dataset.hole!] = { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2 };
    });
    setAt(next);
  }, []);
  const shape = `${jobs.map((j) => j.job + (lineKey(j) ?? "")).join()}${jacks.map((k) => k.key).join()}`;
  useLayoutEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, [measure, shape]);

  /** A model has an eyelet on each side: the cord leaves by the nearest. */
  const root = (key: string, to: Place) => {
    const [l, r] = [at[`${key}<`], at[`${key}>`]];
    return l && r && Math.abs(r.x - to.x) < Math.abs(l.x - to.x) ? r : l;
  };
  const color = (key: string) => CORDS[Math.max(0, jacks.findIndex((k) => k.key === key)) % CORDS.length]!;
  const fits = (key: string, job: LabJobId) => {
    const k = jacks.find((x) => x.key === key);
    return !!k && (!k.job || k.job === job);
  };
  const drop = (job: LabJobId) => {
    if (!held || !fits(held.key, job)) return;
    if (held.from === job) return setHeld(null);
    onPlug(job, held.key);
    if (held.from) onPlug(held.from, null);
    const o = box.current!.getBoundingClientRect();
    const h = at[`j:${job}`];
    if (h && !calm()) sparks(o.left + h.x, o.top + h.y, ["#fffaf0", "#e2cd9f", color(held.key)], 14);
    setHeld(null);
    onPick(job);
  };
  const latest = useRef({ held, drop, onPlug });
  latest.current = { held, drop, onPlug };

  useEffect(() => {
    if (!held) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setHeld(null);
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [held]);

  const down = (e: RP, key: string, from: LabJobId | null) => {
    if (e.button || e.pointerType === "touch") return;
    press.current = { x: e.clientX, y: e.clientY, key, from, moved: false };
    const move = (m: PointerEvent) => {
      const p = press.current;
      if (!p) return;
      if (!p.moved && Math.hypot(m.clientX - p.x, m.clientY - p.y) < 6) return;
      p.moved = true;
      const o = box.current!.getBoundingClientRect();
      setHeld({ key: p.key, from: p.from, end: { x: m.clientX - o.left, y: m.clientY - o.top } });
    };
    const up = (m: PointerEvent) => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      const p = press.current;
      // The click that ends a pull is not a choice.
      setTimeout(() => (press.current = null), 0);
      if (!p?.moved) return;
      const job = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>("[data-job]")?.dataset.job as LabJobId | undefined;
      if (job && fits(p.key, job)) latest.current.drop(job);
      else {
        // Pulled out and let go: nobody works there any more.
        if (p.from) latest.current.onPlug(p.from, null);
        setHeld(null);
      }
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };
  const click = (run: () => void) => () => !press.current?.moved && run();

  const order = (ids: LabJobId[]) => ids.map((id) => jobs.find((j) => j.job === id)).filter((j) => !!j);
  const sides = [order(LEFT), [...order(RIGHT), ...jobs.filter((j) => !LEFT.includes(j.job) && !RIGHT.includes(j.job))]];
  const Side = (list: LabJobState[], side: "left" | "right") => (
    <ul className="mdl-jobs" data-side={side}>
      {list.map((j) => {
        const key = lineKey(j);
        const judged = j.kept + j.corrected + j.dismissed;
        const free = held && fits(held.key, j.job);
        return (
          <li key={j.job}>
            <button
              className="mdl-job"
              data-job={j.job}
              data-on={!!key || undefined}
              data-open={free || undefined}
              data-off={(held && !free) || undefined}
              aria-pressed={picked === j.job}
              disabled={busy}
              onPointerDown={(e) => key && down(e, key, j.job)}
              onClick={click(() => (free ? drop(j.job) : onPick(j.job)))}
            >
              <span className="mdl-hole-j" data-hole={`j:${j.job}`} />
              <span className="min-w-0 flex-1">
                <span className="mdl-job-name">{t(`lab.j.${j.job}` as MessageKey)}</span>
                {(j.asked > 0 || key) && (
                  <span className="num mdl-job-note">
                    {j.asked > 0 ? `${j.asked.toLocaleString("fr-FR")} ${t("lab.j.asked")}` : t("md.j.fresh")}
                    {judged > 0 && `, ${percent(j.kept / judged)} ${t("lab.j.kept")}`}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
  const loose = held?.end;
  const start = held && loose && root(held.key, loose);
  return (
    <div className="mdl-board night" data-held={!!held || undefined}>
      <div ref={box} className="mdl-board-in">
        {Side(sides[0]!, "left")}
        <div className="mdl-jacks">
          <p className="mb-2 text-center text-[13px] text-ivory-300">{t(held && !held.end ? "md.j.where" : "md.j.hold")}</p>
          <ul>
            {jacks.map((k) => {
              const on = jobs.filter((j) => lineKey(j) === k.key).length;
              return (
                <li key={k.key}>
                  <button className="mdl-jack" aria-pressed={held?.key === k.key} data-on={on > 0 || undefined} disabled={busy} style={{ "--cord": color(k.key) } as React.CSSProperties} onPointerDown={(e) => down(e, k.key, null)} onClick={click(() => setHeld(held?.key === k.key ? null : { key: k.key, from: null, end: null }))}>
                    <span className="mdl-hole-j" data-hole={`${k.key}<`} />
                    <span className="min-w-0 flex-1 text-center">
                      <span className="block truncate text-[14px] font-semibold text-ivory-50">{k.name}</span>
                      <span className="num block truncate text-[12.5px] text-ivory-400">{k.note}</span>
                    </span>
                    <span className="mdl-hole-j" data-hole={`${k.key}>`} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        {Side(sides[1]!, "right")}
        <svg className="mdl-cords" aria-hidden="true">
          {jobs.map((j) => {
            const key = lineKey(j);
            const b = at[`j:${j.job}`];
            const a = key && b && root(key, b);
            if (!key || !a || !b || (held?.from === j.job && held.end)) return null;
            const d = cord(a, b);
            return (
              <g key={`${j.job}${key}`} data-dim={(picked && picked !== j.job) || undefined} style={{ color: color(key) }}>
                <path d={d} className="mdl-cord-shade" />
                <path d={d} className="mdl-cord" pathLength="1" />
                <circle cx={b.x} cy={b.y} r="6.500" className="mdl-plug" />
                <circle cx={a.x} cy={a.y} r="6.500" className="mdl-plug" />
              </g>
            );
          })}
          {held && loose && start && (
            <g style={{ color: color(held.key) }}>
              <path d={cord(start, loose)} className="mdl-cord-shade" />
              <path d={cord(start, loose)} className="mdl-cord" data-held />
              <circle cx={start.x} cy={start.y} r="6.500" className="mdl-plug" />
              <circle cx={loose.x} cy={loose.y} r="8" className="mdl-plug" />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
