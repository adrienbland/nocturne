import { center, type Spot } from "../moments";

/** Where things happen: the last thing touched, the place essence goes to, and a target of one's own. */

let touched: { at: Spot; when: number } | null = null;
if (typeof document !== "undefined") document.addEventListener("pointerdown", (e) => (touched = { at: { x: e.clientX, y: e.clientY }, when: performance.now() }), { capture: true, passive: true });

/** The next essence comes from here (the hourglass that has run out, nobody having touched anything). */
export const cameFrom = (at: Spot) => void (touched = { at, when: performance.now() });

/** Where the last action was: the finger, or what has the focus, or the foot of the page. */
export function lastPlace(): Spot {
  if (touched && performance.now() - touched.when < 5000) return touched.at;
  const el = document.activeElement;
  if (el && el !== document.body && el instanceof HTMLElement) {
    const r = (el.querySelector("[role=checkbox]") ?? el).getBoundingClientRect();
    if (r.width && r.bottom > 0 && r.top < innerHeight && r.width < innerWidth * 0.9) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return { x: innerWidth / 2, y: innerHeight - (innerWidth < 768 ? 130 : 90) };
}

const seen = (el: Element | null): el is Element => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
};
/** The ring of essence when the page shows it, otherwise the character's place in the navigation. */
export function gauge(): Element | null {
  for (const s of document.querySelectorAll('main svg[viewBox="0 0 260 260"]')) if (seen(s)) return s;
  for (const p of ["/grimoire", "/bosses", "/sanctuary", "/relics", "/constellation"])
    for (const a of document.querySelectorAll(`aside a[href="${p}"]`)) {
      const icon = a.querySelector("svg");
      if (seen(icon)) return icon;
    }
  const more = document.querySelector('.bottombar a[href="/more"] svg');
  return seen(more) ? more : null;
}
export const gaugeSpot = (): Spot => {
  const el = gauge();
  return el ? center(el) : { x: innerWidth - 40, y: 32 };
};

/** Somebody else is waiting for the next spell: a boss, whose step was just done. */
let prey: { spot: () => Spot | null; until: number } | null = null;
export const aimAt = (spot: () => Spot | null) => void (prey = { spot, until: performance.now() + 1500 });
export function takePrey(): (() => Spot | null) | null {
  const p = prey;
  prey = null;
  return p && performance.now() < p.until ? p.spot : null;
}
