import { useEffect, useRef, useState, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { sound } from "../../../lib/sound";
import { Drawing } from "../../hall/Drawing";
import { COLOURS, fingerOf, KEY, KEYS, strokesFor, type Key } from "./keyboard";
import { LESSONS } from "./lessons";
import { lessonName } from "./Path";
import { BARS, barAt, BODY_BOX, CARRIAGE_BOX, drawCarriage, drawMachine } from "./plates";
import "./machine.css";

/** The writing machine: its sheet holds the session, its keys are the real ones, and it writes. */

const WIDE = 22;
const CAPS = KEYS.filter((k) => k.base && k.code !== "Space");
const STEP = [43, 45, 47, 49];
const placeOf = (k: Key): [number, number] => [380 + (k.x + k.w / 2 - 7.1) * STEP[k.row]!, 232 + k.row * 41];
const lessonOf = (k: Key) => LESSONS.findIndex((l) => l.kind !== "capitals" && (l.keys.includes(k.base!) || (!!k.shift && l.keys.includes(k.shift))));
const ANSWERS: Record<string, string> = { bonjour: "bonsoir", hello: "good evening", "bonne nuit": "je veille", "good night": "i keep watch" };

export function Machine({ passed, current, onLesson, children }: { passed: ReadonlySet<string>; current: number; onLesson: (i: number) => void; children: ReactNode }) {
  const t = useT();
  const [line, setLine] = useState("");
  const [above, setAbove] = useState<string[]>([]);
  const [down, setDown] = useState<string | null>(null);
  const [told, setTold] = useState<Key | null>(null);
  const live = useRef({ line, timer: 0, by: 0 });
  live.current.line = line;
  const strike = (code: string, char: string) => {
    const k = KEY.get(code);
    clearTimeout(live.current.timer);
    setDown(code);
    live.current.timer = window.setTimeout(() => setDown(null), 95);
    if (k?.base && code !== "Space") setTold(k);
    const was = live.current.line;
    if (was.length >= WIDE) {
      feed(was);
      live.current.line = char.trim();
    } else live.current.line = was + char;
    setLine(live.current.line);
  };
  const feed = (was: string) => {
    if (was.trim()) setAbove((a) => [...a, was].slice(-2));
    setLine((live.current.line = ""));
    sound.play("page");
  };
  const enter = () => {
    const was = live.current.line;
    feed(was);
    const said = ANSWERS[was.trim().toLowerCase()];
    if (!said) return;
    clearInterval(live.current.by);
    let i = 0;
    live.current.by = window.setInterval(() => {
      const c = said[i++];
      if (!c) return clearInterval(live.current.by), feed(live.current.line);
      strike(strokesFor(c).at(-1)?.code ?? "Space", c);
    }, 130);
  };
  const hands = useRef({ strike, enter });
  hands.current = { strike, enter };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.defaultPrevented || e.repeat || el.closest?.("input,textarea,select,[contenteditable],[role=dialog]") || document.querySelector("[role=dialog]")) return;
      if ((e.ctrlKey || e.altKey || e.metaKey) && !e.getModifierState("AltGraph")) return;
      const pressing = !!el.closest?.("button,a");
      if (e.key === "Enter") return pressing ? undefined : hands.current.enter();
      if (e.key === "Backspace") return setLine((l) => l.slice(0, -1));
      if ([...e.key].length !== 1 || (e.key === " " && pressing)) return;
      if (e.key === " " && live.current.line) e.preventDefault();
      hands.current.strike(e.code, e.key);
    };
    addEventListener("keydown", on);
    const l = live.current;
    return () => (removeEventListener("keydown", on), clearTimeout(l.timer), clearInterval(l.by));
  }, []);
  const at = told ? lessonOf(told) : -1;
  const [bx, by] = barAt(down ? (Math.max(0, CAPS.findIndex((k) => k.code === down)) * 7) % BARS : 0);
  return (
    <div className="mc">
      <div className="mc-in">
        <div className="mc-carriage" style={{ "--at": line ? WIDE / 2 - line.length : 0 } as never}>
          <div className="paper mc-sheet">
            {children}
            <div className="mc-typed" aria-hidden="true">
              {above.map((l, i) => (
                <p key={i}>{l}</p>
              ))}
              <p>{line || "\u00a0"}</p>
            </div>
          </div>
          <div className="mc-roller">
            <Drawing id="carriage" box={CARRIAGE_BOX} draw={drawCarriage} />
          </div>
        </div>
        <div className="mc-body">
          <Drawing id="machine" box={BODY_BOX} draw={drawMachine} />
          <svg viewBox="0 0 760 440" className="absolute inset-0 size-full" role="group" aria-label={t("mach.keys")}>
            {down && (
              <g aria-hidden="true">
                <path d={`M${bx} ${by}L380 -6`} stroke="#0a0a0c" strokeWidth="9" strokeLinecap="round" />
                <path d={`M${bx} ${by}L380 -6`} stroke="#d3d6e0" strokeWidth="4.5" strokeLinecap="round" />
                <rect x="371" y="-14" width="18" height="14" rx="2" fill="#d8b468" stroke="#0a0a0c" strokeWidth="2.5" />
              </g>
            )}
            {CAPS.map((k) => {
              const [x, y] = placeOf(k);
              const i = lessonOf(k);
              const known = i >= 0 && passed.has(LESSONS[i]!.id);
              const now = i === current;
              const c = COLOURS[k.finger].screen;
              const letter = /[a-z]/.test(k.base!);
              return (
                <g key={k.code} className="mc-key" data-down={down === k.code || undefined} data-now={now || undefined} onPointerDown={(e) => (e.preventDefault(), strike(k.code, k.base!))}>
                  <path d={`M${x} ${y + 4}V${y + 24}`} stroke="#0a0a0c" strokeWidth="9" />
                  <path d={`M${x} ${y + 4}V${y + 24}`} stroke="#8d93a8" strokeWidth="4" />
                  <g className="mc-cap">
                    <circle cx={x} cy={y + 4} r="19.5" fill="#0a0a0c" />
                    <circle cx={x} cy={y} r="19.5" fill={now ? "#fff3cf" : "#c8a562"} stroke="#0a0a0c" strokeWidth="2.4" />
                    <circle cx={x} cy={y} r="15" fill={known || now ? c : "#2a2730"} stroke="#0a0a0c" strokeWidth="2" />
                    <path d={`M${x - 10} ${y - 6}A12 12 0 0 1 ${x + 5} ${y - 11}`} stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity={known || now ? 0.75 : 0.22} />
                    <text x={x} y={y + 6.4} textAnchor="middle" fontSize="18" fontWeight="800" fill={known || now ? "#0e0c10" : "#b9b2a6"}>
                      {letter ? k.shift : k.base}
                    </text>
                  </g>
                </g>
              );
            })}
            <g className="mc-key" data-down={down === "Space" || undefined} onPointerDown={(e) => (e.preventDefault(), strike("Space", " "))}>
              <rect className="mc-cap" x="238" y="389" width="284" height="20" rx="10" fill="#e6dfd1" stroke="#0a0a0c" strokeWidth="3" />
            </g>
          </svg>
        </div>
      </div>
      <p className="mc-told">
        {told ? (
          <>
            <span className="size-3 shrink-0 rounded-full" style={{ background: COLOURS[fingerOf(told.base!) ?? told.finger].screen }} aria-hidden="true" />
            <span>
              {/[a-z]/.test(told.base!) ? told.shift : told.base} : {t(`typing.finger.${told.finger}`)}
              {at >= 0 && ", "}
              {at >= 0 &&
                (at <= current || passed.has(LESSONS[at]!.id) ? (
                  <button className="link" onClick={() => onLesson(at)}>
                    {t("typing.lessonN", { n: at + 1, l: lessonName(LESSONS[at]!.id, t) })}
                  </button>
                ) : (
                  t("typing.lessonN", { n: at + 1, l: lessonName(LESSONS[at]!.id, t) })
                ))}
            </span>
          </>
        ) : (
          t("mach.hint")
        )}
      </p>
    </div>
  );
}
