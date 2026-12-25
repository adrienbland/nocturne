import { useEffect, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { Dialog } from "../../ui";
import { Hands } from "./Hands";
import type { Finger } from "./keyboard";
import { rested, STRETCH_S, STRETCHES, tipOf, TIPS } from "./rest";

const NONE: ReadonlySet<Finger> = new Set();

/** One tip a day, the others on demand, and a short pause for the hands. */
export function Comfort() {
  const t = useT();
  const [all, setAll] = useState(false);
  const [pause, setPause] = useState(false);
  const today = tipOf();
  return (
    <section className="mt-14 border-t border-ivory-100/[.09] pt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3">
        <h2 className="title text-[19px] text-ivory-50">{t("typing.hands")}</h2>
        <button className="pill-line" onClick={() => setPause(true)}>
          {t("typing.pause.start", { n: STRETCHES.length * STRETCH_S })}
        </button>
      </div>
      <Hands active={NONE} className="mt-4 max-w-md opacity-90 md:float-right md:-mt-4 md:ml-10" label={t("typing.handsLabel")} />
      <p className="mt-2 max-w-[62ch] text-[15px] leading-relaxed text-ivory-200">{t(`typing.comfort.${today}`)}</p>
      {all && (
        <ul className="mt-4 grid gap-x-12 md:grid-cols-2">
          {TIPS.filter((x) => x !== today).map((x) => (
            <li key={x} className="row py-3 text-[14px] leading-relaxed text-ivory-300">
              {t(`typing.comfort.${x}`)}
            </li>
          ))}
        </ul>
      )}
      <button className="link mt-3 text-sm" aria-expanded={all} onClick={() => setAll(!all)}>
        {t(all ? "typing.comfort.less" : "typing.comfort.more")}
      </button>
      {pause && <Pause onClose={() => setPause(false)} />}
    </section>
  );
}

/** Four movements, ten seconds each; the clock only runs while it is open. */
export function Pause({ onClose }: { onClose: () => void }) {
  const t = useT();
  const from = useRef(performance.now());
  const [at, setAt] = useState(0);
  const total = STRETCHES.length * STRETCH_S;
  useEffect(() => {
    const id = setInterval(() => {
      const s = Math.min(total, Math.floor((performance.now() - from.current) / 1000));
      setAt(s);
      if (s < total) return;
      clearInterval(id);
      rested();
    }, 250);
    return () => clearInterval(id);
  }, [total]);
  const i = Math.min(STRETCHES.length - 1, Math.floor(at / STRETCH_S));
  const over = at >= total;
  return (
    <Dialog onClose={onClose} title={t(over ? "typing.pause.over" : "typing.pause.title")}>
      <div className="min-h-36">
        <p className="voice text-[19px] leading-snug text-ivory-50" role="status">
          {t(over ? "typing.pause.overLead" : `typing.pause.${STRETCHES[i]!}`)}
        </p>
        {!over && <p className="figure mt-5 text-4xl text-ivory-300">{STRETCH_S - (at % STRETCH_S)}</p>}
      </div>
      <div className="flex gap-1" aria-hidden="true">
        {STRETCHES.map((s, k) => (
          <span key={s} className="h-1 flex-1 overflow-hidden rounded-full bg-ivory-100/15">
            <span className="block h-full bg-ivory-100" style={{ width: `${100 * Math.min(1, Math.max(0, at / STRETCH_S - k))}%` }} />
          </span>
        ))}
      </div>
      {over && (
        <button className="pill-red mt-6" onClick={onClose}>
          {t("typing.pause.back")}
        </button>
      )}
    </Dialog>
  );
}
