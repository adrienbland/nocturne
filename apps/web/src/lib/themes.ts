import type { ThemeId } from "@nocturne/shared";
import { BY_HEX } from "./palette.js";

/** The themes, in the order they are shown. Their colours are in styles.css, their conditions on the server. */
export const THEME_IDS: readonly ThemeId[] = ["nocturne", "bloodmoon", "eclipse", "ivory", "verdigris", "frost"];

/** The page itself, for the browser's own bars. */
const PAPER: Record<ThemeId, string> = { nocturne: "#0E0E10", bloodmoon: "#120809", eclipse: "#060607", ivory: "#F4EEE0", verdigris: "#0A100E", frost: "#090D15" };

/**
 * Colours written as attributes in an svg (charts, icons) follow the theme through these rules. They
 * only exist while a theme is worn: the plain night costs nothing.
 */
const rules = () =>
  Object.entries(BY_HEX)
    .flatMap(([hex, name]) => ["fill", "stroke", "stop-color"].map((a) => `svg [${a}="${hex}" i]{${a}:rgb(var(--${name}))}`))
    .join("");

export function paint(theme: ThemeId) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAPER[theme]);
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", theme === "ivory" ? "light" : "dark");
  let style = document.getElementById("theme-svg");
  if (theme === "nocturne") return style?.remove();
  if (style) return;
  style = document.createElement("style");
  style.id = "theme-svg";
  style.textContent = rules();
  document.head.append(style);
}

/** A colour of the theme worn now, for a canvas: `color("crimson-500")`, `color("ivory-100", 0.4)`. */
export const color = (name: string, alpha = 1) => `rgb(${getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()} / ${alpha})`;
