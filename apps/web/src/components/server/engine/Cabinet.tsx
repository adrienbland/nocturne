import type { ReactNode } from "react";
import { useT } from "../../../i18n";

const SAID = { on: "eng.cab.on", off: "eng.cab.off", wait: "eng.cab.wait", bad: "eng.cab.bad" } as const;
/** The iron case of an instrument: its lamp, its keys, its glass. Terminal and screens are held in one. */
export function Cabinet({ state, title, keys, end, children }: { state: keyof typeof SAID; title: ReactNode; /** The title is a row of keys: on a phone it takes its own line. */ keys?: boolean; end?: ReactNode; children: ReactNode }) {
  const t = useT();
  return (
    <div className="e-cab">
      <div className="e-cab-bar night">
        <span className="e-cab-lamp" data-state={state} role="img" aria-label={t(SAID[state])} title={t(SAID[state])} />
        <div className={`min-w-0 flex-1 ${keys ? "e-cab-keys" : ""}`}>{title}</div>
        {end && <div className="ml-auto flex flex-wrap items-center gap-2">{end}</div>}
      </div>
      <div className="e-cab-glass night">{children}</div>
    </div>
  );
}

/** The seal that closes a letter: struck once, when the link is made. */
export function Wax({ struck }: { struck?: boolean }) {
  return (
    <svg viewBox="0 0 80 80" className="e-wax" data-struck={struck || undefined} aria-hidden="true">
      <path d="M40 5C50 3 57 9 64 14 73 20 77 29 75 39 78 49 72 59 64 65 57 73 47 77 38 74 28 77 18 71 13 62 5 55 3 45 6 36 4 26 11 16 20 13 26 7 33 4 40 5Z" fill="url(#e-red)" stroke="#2a0710" strokeWidth="2.600" />
      <circle cx="40" cy="40" r="23" fill="none" stroke="#ffb9c0" strokeOpacity=".5" strokeWidth="2" />
      <path d="M46 24A17 17 0 1 0 46 56 14 14 0 1 1 46 24Z" fill="#ffd3d6" fillOpacity=".85" />
      <path d="M19 26C23 18 30 13 38 12" fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** What goes from one side to the other travels in a tube of glass. */
export function Tube({ busy, back }: { busy: boolean; back?: boolean }) {
  return (
    <div className="e-tube night" data-busy={busy || undefined} data-back={back || undefined} aria-hidden="true">
      <i />
    </div>
  );
}
