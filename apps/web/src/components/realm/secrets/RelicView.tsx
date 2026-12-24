import type { Relic, Reliquary } from "@nocturne/shared";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer } from "react";
import { useT } from "../../../i18n";
import { fmtDayMonth } from "../../../lib/date";
import { toast } from "../../../lib/menu";
import { usePrefs } from "../../../lib/prefs";
import { sound } from "../../../lib/sound";
import { useOverlay } from "../../Overlay";
import { StatGlyph } from "../../StatGlyph";
import { useLife } from "../alive";
import { wear } from "./queries";
import { RelicArt } from "./RelicArt";
import { Gem } from "./Reliquary";
import { tale } from "./tales";

/** The relic in the hand: dragged or with the arrows it turns, and the light stays where it is. */
export function RelicView({ relic: r, no, list, all, onMove, onClose }: { relic: Relic; no: string; list: Relic[]; all: Reliquary; onMove: (id: string) => void; onClose: () => void }) {
  const t = useT();
  const { lang } = usePrefs();
  const box = useRef<HTMLDivElement>(null);
  useOverlay(box, onClose);
  const [busy, setBusy] = useState(false);
  const { name, riddle, legend, why } = tale(r.id, lang);
  const found = r.foundAt ? new Date(r.foundAt) : null;
  const empty = r.secret && !found;
  const at = list.findIndex((x) => x.id === r.id);
  const step = (d: number) => list.length > 1 && (sound.play("stone"), onMove(list[(at + d + list.length) % list.length]!.id));
  const worn = all.relics.filter((x) => x.worn).sort((a, b) => a.worn! - b.worn!).map((x) => x.id);
  const toggle = async () => {
    setBusy(true);
    try {
      // A fourth takes the place of the first one put on.
      await wear(r.worn ? worn.filter((x) => x !== r.id) : [...worn, r.id].slice(-3));
    } catch {
      toast(t("common.error"), { tone: "err" });
    }
    setBusy(false);
  };
  const theme = all.themes.find((x) => x.relic === r.id);
  return (
    <div className="veil night fixed inset-0 z-40 overflow-y-auto overscroll-contain" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={empty ? t("relics.a.empty", { no }) : name} data-rarity={r.rarity} className="relic-view outline-none" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => (e.key === "PageDown" ? step(1) : e.key === "PageUp" && step(-1))}>
        <Hand key={r.id} relic={r} label={t(found ? "relics.turn" : "relics.turnOutline")} />
        <div className="relic-words" key={`w${r.id}`}>
          <p className="flex items-center gap-2.5 text-sm text-ivory-400">
            <span className="num">{no}</span>
            {!empty && (
              <>
                <Gem rarity={r.rarity} />
                <span>{t(`relics.r.${r.rarity}`)}</span>
              </>
            )}
            {r.stat && (
              <span className="flex items-center gap-1.5">
                <StatGlyph stat={r.stat} className="size-3.5" />
                {t(`stat.${r.stat}`)}
              </span>
            )}
          </p>
          <h2 className={`display mt-3 text-[clamp(1.9rem,4.4vw,3.4rem)] ${found ? "text-ivory-50" : "etched"}`}>{empty ? t("relics.empty") : name}</h2>
          {found ? (
            <>
              <p className="voice mt-5 text-[clamp(1.05rem,1.5vw,1.25rem)] text-ivory-200">{legend}</p>
              <dl className="mt-7 grid gap-3 text-[15px]">
                <div>
                  <dt className="text-sm text-ivory-400">{t("relics.why")}</dt>
                  <dd className="text-ivory-100">{why}</dd>
                </div>
                <div>
                  <dt className="text-sm text-ivory-400">{t("relics.when")}</dt>
                  <dd className="text-ivory-100">{t(r.how === "history" ? "relics.how.history" : r.how === "secret" ? "relics.how.secret" : "relics.how.deed", { date: `${fmtDayMonth(found)} ${found.getFullYear()}` })}</dd>
                </div>
                {theme && (
                  <div>
                    <dt className="text-sm text-ivory-400">{t("relics.opens")}</dt>
                    <dd className="text-ivory-100">{t("relics.opensTheme", { name: t(`theme.${theme.id}`) })}</dd>
                  </div>
                )}
              </dl>
            </>
          ) : (
            <>
              <p className="voice mt-5 text-[clamp(1.1rem,1.7vw,1.4rem)] text-ivory-200">{empty ? t("relics.emptyText") : riddle}</p>
              {r.progress && r.progress.of > 1 && (
                <div className="mt-6 max-w-xs">
                  <span className="block h-1.5 bg-ink-600" aria-hidden="true">
                    <i className="block h-full bg-ivory-300" style={{ width: `${(100 * Math.min(r.progress.at, r.progress.of)) / r.progress.of}%` }} />
                  </span>
                  <p className="num mt-2 text-sm text-ivory-400">{t("relics.of", { at: Math.min(r.progress.at, r.progress.of), of: r.progress.of })}</p>
                </div>
              )}
              {theme && !empty && <p className="mt-5 text-sm text-ivory-400">{t("relics.opensTheme", { name: t(`theme.${theme.id}`) })}</p>}
            </>
          )}
          <div className="mt-8 flex flex-wrap items-center gap-2">
            {found && (
              <button className={r.worn ? "pill-line" : "pill-ivory"} disabled={busy} onClick={() => void toggle()} aria-pressed={!!r.worn}>
                {t(r.worn ? "relics.takeOff" : "relics.wear")}
              </button>
            )}
            <button className="pill-ghost size-10 px-0" onClick={() => step(-1)} aria-label={t("relics.prev")}>
              <Chevron d="M10 3 5 8l5 5" />
            </button>
            <button className="pill-ghost size-10 px-0" onClick={() => step(1)} aria-label={t("relics.nextOne")}>
              <Chevron d="M6 3l5 5-5 5" />
            </button>
            <button className="pill-ghost text-ivory-400" onClick={onClose}>
              {t("common.close")}
            </button>
          </div>
          {found && !r.worn && worn.length === 3 && <p className="mt-3 text-sm text-ivory-400">{t("relics.wearFull", { name: tale(worn[0]!, lang).name })}</p>}
        </div>
      </div>
    </div>
  );
}
const Chevron = ({ d }: { d: string }) => (
  <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

const LAYERS = 6;
function Hand({ relic: r, label }: { relic: Relic; label: string }) {
  const alive = useLife();
  const stage = useRef<HTMLDivElement>(null);
  const s = useRef({ x: 0, y: 0, tx: 0, ty: 0, raf: 0, drag: null as null | { px: number; py: number; x: number; y: number } });
  const found = !!r.foundAt;
  const empty = r.secret && !found;

  // Turns towards where it was sent, then stops asking for frames.
  const paint = () => {
    const el = stage.current;
    const v = s.current;
    if (!el) return;
    el.style.setProperty("--rx", `${v.x.toFixed(2)}deg`);
    el.style.setProperty("--ry", `${v.y.toFixed(2)}deg`);
    // The light does not turn with it: it slides over.
    el.style.setProperty("--gx", `${(38 - v.y * 1.25).toFixed(1)}%`);
    el.style.setProperty("--gy", `${(30 + v.x * 1.25).toFixed(1)}%`);
  };
  const go = () => {
    const v = s.current;
    if (!alive) return ((v.x = v.tx), (v.y = v.ty), paint());
    if (v.raf) return;
    const tick = () => {
      v.x += (v.tx - v.x) * 0.16;
      v.y += (v.ty - v.y) * 0.16;
      paint();
      v.raf = Math.abs(v.tx - v.x) + Math.abs(v.ty - v.y) > 0.05 ? requestAnimationFrame(tick) : 0;
    };
    v.raf = requestAnimationFrame(tick);
  };
  const aim = (x: number, y: number) => {
    s.current.tx = Math.max(-38, Math.min(38, x));
    s.current.ty = Math.max(-62, Math.min(62, y));
    go();
  };
  useEffect(() => {
    paint();
    const v = s.current;
    return () => cancelAnimationFrame(v.raf);
  }, []);
  const move = (e: ReactPointer<HTMLDivElement>) => {
    const d = s.current.drag;
    if (d) return aim(d.x - (e.clientY - d.py) * 0.35, d.y + (e.clientX - d.px) * 0.45);
    if (e.pointerType !== "mouse") return;
    const b = e.currentTarget.getBoundingClientRect();
    aim(-((e.clientY - b.top) / b.height - 0.5) * 34, ((e.clientX - b.left) / b.width - 0.5) * 46);
  };
  const keys = (e: ReactKey) => {
    const k = { ArrowLeft: [0, -14], ArrowRight: [0, 14], ArrowUp: [12, 0], ArrowDown: [-12, 0] }[e.key];
    if (k) (e.preventDefault(), aim(s.current.tx + k[0]!, s.current.ty + k[1]!));
  };
  return (
    <div
      ref={stage}
      className="relic-hand"
      data-found={found || undefined}
      role="img"
      aria-label={label}
      tabIndex={empty ? -1 : 0}
      onKeyDown={keys}
      onPointerDown={(e) => {
        s.current.drag = { px: e.clientX, py: e.clientY, x: s.current.tx, y: s.current.ty };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={() => (s.current.drag = null)}
      onPointerCancel={() => (s.current.drag = null)}
      onPointerLeave={() => !s.current.drag && aim(0, 0)}
    >
      {empty ? (
        <svg viewBox="0 0 120 120" className="relic-void" aria-hidden="true">
          <path d="M22 92C22 80 98 80 98 92C98 104 22 104 22 92Z" />
          <path d="M32 92C32 85 88 85 88 92C88 99 32 99 32 92Z" />
        </svg>
      ) : (
        <>
          <div className="relic-turn">
            <div className="relic-body">
              {found && Array.from({ length: LAYERS }, (_, i) => <RelicArt key={i} id={r.id} as="slab" className={`relic-slab ${i === LAYERS - 1 ? "is-back" : ""}`} />)}
              <RelicArt id={r.id} as={found ? "solid" : "etched"} className="relic-face" />
              {found && (
                <span className="relic-gleam" aria-hidden="true">
                  <RelicArt id={r.id} />
                </span>
              )}
            </div>
          </div>
          <span className="relic-shadow" aria-hidden="true" />
          {found && alive >= 1 && (
            <span className="relic-dust" aria-hidden="true">
              {Array.from({ length: 16 }, (_, i) => (
                <i key={i} style={{ left: `${(i * 61) % 100}%`, top: `${(i * 37 + 11) % 100}%`, animationDelay: `${-((i * 1.7) % 11)}s`, animationDuration: `${8 + ((i * 3) % 7)}s` }} />
              ))}
            </span>
          )}
        </>
      )}
    </div>
  );
}
