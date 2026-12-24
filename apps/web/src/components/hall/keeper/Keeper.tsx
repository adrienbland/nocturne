import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { setPrefs, usePrefs } from "../../../lib/prefs";
import { sound } from "../../../lib/sound";
import { Icon } from "../../Icon";
import { setLife } from "../../realm/alive";
import { fold } from "../../realm/constellation/model";
import { Drawing } from "../Drawing";
import { DESK_BOX, drawDesk, drawer, SPOT, type Desk, type Thing } from "./desk";
import "./keeper.css";

export type DrawerId = "device" | "notify" | "lights" | "moodle" | "conn" | "tfa" | "account" | "state";
export const DRAWERS: DrawerId[] = ["device", "notify", "lights", "moodle", "conn", "tfa", "account", "state"];
const [, , W, H] = DESK_BOX;
const put = ([x, y, w, h]: readonly [number, number, number, number]): CSSProperties => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` });

/**
 * The settings as a keeper's table. Each thing on it is one setting, drawn as it is set, and turns when it
 * is touched; the drawers below hold them all, in full. `drawers` are always mounted: the search reads them.
 */
export function Keeper({ notify, locked, keys, onNotify, drawers }: { notify: boolean; locked: boolean; keys: number; onNotify: (on: boolean) => void; drawers: Record<DrawerId, ReactNode> }) {
  const t = useT();
  const p = usePrefs();
  const [at, setAt] = useState<DrawerId>(() => DRAWERS.find((d) => `#${d}` === location.hash) ?? "device");
  const [pulled, setPulled] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Set<DrawerId> | null>(null);
  const out = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const boxes = useRef<Partial<Record<DrawerId, HTMLElement | null>>>({});
  useEffect(() => {
    const w = fold(q.trim());
    if (!w) return setHits(null);
    setHits(new Set(DRAWERS.filter((d) => fold(`${t(`keeper.d.${d}`)} ${boxes.current[d]?.textContent ?? ""} ${[...(boxes.current[d]?.querySelectorAll("[placeholder],[aria-label]") ?? [])].map((e) => `${e.getAttribute("placeholder") ?? ""} ${e.getAttribute("aria-label") ?? ""}`).join(" ")}`).includes(w))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const open = (d: DrawerId, show = true) => {
    sound.play("drop");
    setQ("");
    setPulled(true);
    setAt(d);
    history.replaceState(history.state, "", `#${d}`);
    if (show) requestAnimationFrame(() => out.current!.getBoundingClientRect().top > innerHeight - 260 && out.current!.scrollIntoView({ behavior: p.life ? "smooth" : "auto", block: "center" }));
  };
  const minutes = [15, 25, 50];
  const desk: Desk = { theme: p.theme, lang: p.lang, minutes: Math.min(50, p.focusMinutes), life: p.life, sound: p.sound, notify, locked, keys };
  const things: [Thing, string, () => void][] = [
    ["theme", t("keeper.theme", { v: t(`theme.${p.theme}`) }), () => (open("device", false), requestAnimationFrame(() => document.getElementById("theme-choice")?.scrollIntoView({ behavior: p.life ? "smooth" : "auto", block: "center" })))],
    ["lang", t("keeper.lang", { v: p.lang === "fr" ? "français" : "English" }), () => (sound.play("page"), setPrefs({ lang: p.lang === "fr" ? "en" : "fr" }))],
    ["focus", t("keeper.focus", { n: p.focusMinutes }), () => (sound.play("stone"), setPrefs({ focusMinutes: minutes.find((n) => n > p.focusMinutes) ?? minutes[0]! }))],
    ["life", t("keeper.life", { v: t(`realm.life.${p.life}`) }), () => (sound.play("breath"), setLife(((p.life + 1) % 3) as 0 | 1 | 2))],
    ["sound", t(p.sound ? "keeper.sound.1" : "keeper.sound.0"), () => (setPrefs({ sound: !p.sound }), !p.sound && setTimeout(() => sound.play("rune"), 60))],
    ["notify", t(notify ? "keeper.notify.1" : "keeper.notify.0"), () => (open("notify", false), onNotify(!notify))],
    ["keys", t("keeper.keys", { n: keys }), () => open("conn")],
    ["tfa", t(locked ? "keeper.tfa.1" : "keeper.tfa.0"), () => open("tfa")],
  ];
  const arrows = (e: KeyboardEvent<HTMLElement>) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const next = DRAWERS[(DRAWERS.indexOf(at) + d + DRAWERS.length) % DRAWERS.length]!;
    open(next, false);
    e.currentTarget.querySelector<HTMLElement>(`[data-drawer="${next}"]`)?.focus();
  };
  // On a phone, the open drawer comes in sight.
  useEffect(() => {
    const r = rail.current!;
    if (r.scrollWidth <= r.clientWidth || (!pulled && at === "device")) return;
    const [x, , w] = drawer(DRAWERS.indexOf(at));
    r.scrollTo({ left: ((x + w / 2) / W) * r.scrollWidth - r.clientWidth / 2, behavior: "smooth" });
  }, [at, pulled]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <p className="max-w-[52ch] text-[15px] text-ivory-300">{t("keeper.lead")}</p>
        <label className="relative w-full sm:w-72">
          <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ivory-400" />
          <input type="search" className="field w-full pl-10" placeholder={t("keeper.search")} aria-label={t("keeper.search")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQ("")} />
        </label>
      </div>
      <div ref={rail} className="keep-rail">
        <div className="keep-table">
          <Drawing id={JSON.stringify(desk)} box={DESK_BOX} draw={(g) => drawDesk(g, desk)} />
          {things.map(([id, word, run]) => (
            <button key={id} type="button" className="keep-thing" style={put(SPOT[id])} onClick={run} data-low={id === "sound" || id === "keys" || id === "theme" || undefined} data-edge={id === "theme" || undefined}>
              <span className="keep-word">{word}</span>
            </button>
          ))}
          <div role="tablist" aria-label={t("keeper.drawers")} onKeyDown={arrows}>
            {DRAWERS.map((d, i) => (
              <button
                key={d}
                type="button"
                role="tab"
                id={`tab-${d}`}
                data-drawer={d}
                className="keep-drawer"
                style={put(drawer(i))}
                aria-selected={!hits && at === d}
                aria-controls={`drawer-${d}`}
                tabIndex={at === d ? 0 : -1}
                data-hit={hits?.has(d) || undefined}
                data-miss={(hits && !hits.has(d)) || undefined}
                onClick={() => open(d)}
              >
                <span>{t(`keeper.d.${d}`)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <p role="status" className={hits ? "mt-6 text-[15px] text-ivory-300" : "sr-only"}>
        {hits && (hits.size ? t("keeper.found", { n: hits.size }) : t("keeper.none", { q: q.trim() }))}
      </p>
      <div ref={out} className={`keep-out ${hits && !hits.size ? "hidden" : ""}`} data-new={pulled || undefined}>
        {DRAWERS.map((d) => (
          <section key={d} role="tabpanel" id={`drawer-${d}`} aria-labelledby={`tab-${d}`} hidden={hits ? !hits.has(d) : at !== d} ref={(e) => void (boxes.current[d] = e)}>
            {drawers[d]}
          </section>
        ))}
      </div>
    </>
  );
}
