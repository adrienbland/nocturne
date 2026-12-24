import { useState } from "react";
import { SectionTitle } from "../ui";
import type { Trial } from "./Sweep";
import { useW } from "./words";

/** One question on its card. The answer is on the back: one thinks first, then turns it over. */
function Ask({ q, a, onTry }: { q: string; a: string; onTry?: () => void }) {
  const { w } = useW();
  const [turned, setTurned] = useState(false);
  return (
    <li className="ask lit" data-turned={turned || undefined}>
      <button type="button" className="ask-face" aria-expanded={turned} onClick={() => setTurned(!turned)}>
        <span className="ask-q title">{q}</span>
        <span className="ask-a" aria-hidden={!turned}>
          <span>{a}</span>
        </span>
        <span className="ask-more">{w(turned ? "purpose.hide" : "purpose.answer")}</span>
      </button>
      {onTry && (
        <button type="button" className="pill-line ask-try" onClick={onTry}>
          {w("purpose.measure")}
        </button>
      )}
    </li>
  );
}

/** What a world is good for: the idea, where it serves, which course it meets, and questions to answer by oneself. */
export function Purpose({ place, how, trials, onTry }: { place: string; how?: string; trials: (Trial | null)[]; onTry: (t: Trial) => void }) {
  const { w, any } = useW();
  const asks = [1, 2, 3].flatMap((n) => (any(`${place}.q${n}`) ? [{ n, q: any(`${place}.q${n}`).replace(/ \?$/, "\u00a0?"), a: any(`${place}.a${n}`), trial: trials[n - 1] ?? null }] : []));
  return (
    <section>
      <SectionTitle>{w("purpose")}</SectionTitle>
      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <div>
          <p className="voice max-w-[46ch] text-[clamp(1.15rem,1.9vw,1.5rem)] text-ivory-50">{any(`${place}.idea`)}</p>
          {how && <p className="mt-5 max-w-[62ch] text-[15px] leading-[1.7] text-ivory-300">{how}</p>}
        </div>
        <dl className="grid content-start gap-y-5 lg:border-l lg:border-ivory-50/10 lg:pl-8">
          <div>
            <dt className="text-[15px] font-semibold text-ivory-100">{w("purpose.life")}</dt>
            <dd className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{any(`${place}.life`)}</dd>
          </div>
          <div>
            <dt className="text-[15px] font-semibold text-ivory-100">{w("purpose.course")}</dt>
            <dd className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{any(`${place}.course`)}</dd>
          </div>
        </dl>
      </div>
      <h3 className="mb-4 mt-9 text-[15px] font-semibold text-ivory-100">{w("purpose.try")}</h3>
      <ul className="asks night">
        {asks.map(({ n, q, a, trial }) => (
          <Ask key={n} q={q} a={a} onTry={trial ? () => onTry(trial) : undefined} />
        ))}
      </ul>
    </section>
  );
}
