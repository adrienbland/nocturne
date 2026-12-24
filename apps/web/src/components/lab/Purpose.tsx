import { SectionTitle } from "../ui";
import type { Trial } from "./Sweep";
import { useW } from "./words";

/** What a world is good for: the idea, where it serves, which course it meets, and questions to answer by oneself. */
export function Purpose({ place, trials, onTry }: { place: string; trials: (Trial | null)[]; onTry: (t: Trial) => void }) {
  const { w, any } = useW();
  const asks = [1, 2, 3].flatMap((n) => (any(`${place}.q${n}`) ? [{ n, q: any(`${place}.q${n}`), a: any(`${place}.a${n}`), trial: trials[n - 1] ?? null }] : []));
  return (
    <section>
      <SectionTitle>{w("purpose")}</SectionTitle>
      <p className="voice max-w-[62ch] text-[clamp(1.05rem,1.6vw,1.25rem)] leading-relaxed text-ivory-50">{any(`${place}.idea`)}</p>
      <dl className="mt-6 grid gap-x-12 gap-y-6 md:grid-cols-2">
        <div>
          <dt className="text-[15px] font-semibold text-ivory-100">{w("purpose.life")}</dt>
          <dd className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{any(`${place}.life`)}</dd>
        </div>
        <div>
          <dt className="text-[15px] font-semibold text-ivory-100">{w("purpose.course")}</dt>
          <dd className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{any(`${place}.course`)}</dd>
        </div>
      </dl>
      <h3 className="mt-8 text-[15px] font-semibold text-ivory-100">{w("purpose.try")}</h3>
      <ul className="mt-1 max-w-4xl">
        {asks.map(({ n, q, a, trial }) => (
          <li key={n} className="row py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <p className="min-w-0 flex-1 basis-72 text-[15px] leading-relaxed text-ivory-100">{q}</p>
              {trial && (
                <button className="pill-line" onClick={() => onTry(trial)}>
                  {w("purpose.measure")}
                </button>
              )}
            </div>
            <details className="group">
              <summary className="link inline-flex min-h-10 cursor-pointer list-none items-center text-sm [&::-webkit-details-marker]:hidden">{w("purpose.answer")}</summary>
              <p className="max-w-[70ch] pb-1 text-[15px] leading-relaxed text-ivory-300">{a}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
