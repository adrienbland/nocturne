import { useLayoutEffect, useRef, type ReactNode } from "react";
import { calmMotion } from "../../../lib/transition";
import { Icon, type IconName } from "../../Icon";
import { lng } from "./lng";

/** The register is one long sheet between two rollers. What is written on it is ink; what went wrong is wax. */
export function Scroll({ children }: { children: ReactNode }) {
  return (
    <div className="e-scroll">
      <div className="e-roller" aria-hidden="true" />
      <div className="paper e-sheet">{children}</div>
      <div className="e-roller" aria-hidden="true" />
    </div>
  );
}

/** The day in the margin: its number big, as one looks for it. */
export function Day({ at, children }: { at: string; children: ReactNode }) {
  const d = new Date(at);
  return (
    <section className="e-day">
      <h3 className="e-day-head">
        <span className="figure text-[44px] leading-none text-ivory-50">{d.getDate()}</span>
        <span className="text-[14px] leading-tight text-ivory-300">
          <span className="block font-semibold text-ivory-100 first-letter:uppercase">{d.toLocaleDateString(lng(), { weekday: "long" })}</span>
          {d.toLocaleDateString(lng(), { month: "long" })}
        </span>
      </h3>
      <ul className="min-w-0">{children}</ul>
    </section>
  );
}

const FACE: Record<string, IconName> = { container: "box", network: "shield", git: "branch", preview: "branch", budget: "wallet", rule: "bolt", game: "play", backup: "relic", app: "globe", service: "server", quiet: "stars", admin: "terminal", term: "terminal", login: "logout", file: "folder", stack: "server" };
/** The mark in front of a line: a little stamp in ink, a wax seal when it went wrong. */
export function Stamp({ type, tone }: { type: string; tone: "info" | "success" | "warn" | "error" }) {
  return (
    <span className="e-stamp" data-tone={tone} aria-hidden="true">
      <Icon name={FACE[type.split(".")[0]!] ?? "note"} className="size-[15px]" />
    </span>
  );
}

/** The ribbon that keeps the place one read to. Moved, it slides to its new line. */
export function Ribbon({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const y = el.getBoundingClientRect().top + scrollY;
    const was = Ribbon.at;
    Ribbon.at = y;
    if (was !== null && Math.abs(was - y) > 4 && !calmMotion()) el.animate([{ transform: `translateY(${Math.max(-600, Math.min(600, was - y))}px)` }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(.3,1.3,.5,1)" });
    return () => void setTimeout(() => (Ribbon.at = null), 900);
  }, []);
  return (
    <li ref={ref} className="e-ribbon">
      <span>{children}</span>
    </li>
  );
}
Ribbon.at = null as number | null;
