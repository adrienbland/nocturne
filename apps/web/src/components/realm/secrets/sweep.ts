import type { ThemeId } from "@nocturne/shared";
import { getPrefs, setPrefs } from "../../../lib/prefs";
import { life } from "../alive";
import "./secrets.css";

/**
 * Changes the theme behind a black sun that crosses the window: the browser keeps a picture of the
 * page before and after, the disc hides the line between them. At once without motion or support.
 */
export function wearTheme(theme: ThemeId) {
  if (getPrefs().theme === theme) return;
  const change = () => setPrefs({ theme });
  if (!document.startViewTransition || life() === 0 || document.hidden) return change();
  const root = document.documentElement;
  root.classList.remove("vt");
  root.classList.add("vt-eclipse");
  const sun = document.createElement("div");
  sun.className = "eclipse-sun";
  sun.setAttribute("aria-hidden", "true");
  sun.innerHTML = SUN;
  const vt = document.startViewTransition(() => {
    change();
    document.body.append(sun);
  });
  const over = () => (sun.remove(), root.classList.remove("vt-eclipse"));
  vt.ready.catch(() => undefined);
  vt.finished.then(over, over);
}

/** The disc and its corona, hair by hair. */
const SUN = (() => {
  let d = "";
  let bright = "";
  for (let i = 0; i < 240; i++) {
    const a = (i / 240) * Math.PI * 2;
    const l = 2 + 9 * Math.abs(Math.sin(i * 12.9898) * Math.sin(a * 3 + 0.7)) * (i % 3 ? 0.7 : 1.3);
    const p = (r: number) => `${(100 + Math.cos(a) * r).toFixed(1)} ${(100 + Math.sin(a) * r).toFixed(1)}`;
    if (i % 4) d += `M${p(84.5)}L${p(84.5 + l)}`;
    else bright += `M${p(84.5)}L${p(84.5 + l * 1.25)}`;
  }
  return `<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="84.5" class="sun-disc"/><path d="${d}" class="sun-hair"/><path d="${bright}" class="sun-fire"/></svg>`;
})();
