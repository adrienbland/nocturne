/**
 * The colours of the app, once. Each is a variable of `styles.css` ("Realm: themes and secrets")
 * holding "R G B", so that a theme changes them all: Tailwind reads them (tailwind.config.js), the
 * hexes of the charter written in a class or in a rule become them at build time (postcss.config.js),
 * and those written in an svg follow in the page (lib/theme.ts).
 *
 * @type {Record<string, Record<string, string>>}
 */
export const COLORS = {
  ink: { 950: "#0E0E10", 900: "#17171A", 850: "#1D1D21", 800: "#26262B", 700: "#2C2C31", 600: "#3F3F46", 550: "#54545C", 500: "#6B6760" },
  ivory: { 50: "#F7F3EC", 100: "#F2EDE3", 200: "#E6DFD1", 300: "#CFC9BE", 400: "#B5B0A8", 500: "#9A958D", 600: "#858078" },
  crimson: { 100: "#FBDCE1", 200: "#F8BDC6", 300: "#F59AA6", 400: "#F0707F", 450: "#E02F46", 500: "#D7263D", 600: "#B01E32", 700: "#8C1828", 750: "#7C1423", 800: "#6B1220", 900: "#4A0F18", 950: "#2A0E12" },
  sage: { 400: "#7CCBA8", 500: "#4FA884", 600: "#3C8A6A" },
  ember: { 400: "#EE8A3A", 500: "#C4581E" },
  loss: { 500: "#EF4640" },
};

/** Hexes close to one of the charter, found here and there: they follow it. */
const ALIASES = { "#3A3A40": "ink-600", "#5C5A5C": "ink-550", "#121214": "ink-950", "#222227": "ink-850", "#8D1524": "crimson-700", "#A8A192": "ivory-500", "#B9B2A3": "ivory-400", "#8E8A84": "ivory-600", "#15131A": "ink-900", "#EFE9DC": "ivory-100" };

const triple = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(" ");

/** "#D7263D" → "crimson-500". @type {Record<string, string>} */
export const BY_HEX = {
  ...Object.fromEntries(Object.entries(COLORS).flatMap(([n, shades]) => Object.entries(shades).map(([s, hex]) => [hex, `${n}-${s}`]))),
  ...ALIASES,
};
/** "215 38 61" → "crimson-500". */
const BY_TRIPLE = Object.fromEntries(Object.entries(BY_HEX).map(([hex, name]) => [triple(hex), name]));

/** A value of a css declaration, its colours turned into variables. What is inside url() stays. */
export function toVariables(value) {
  if (!/#[0-9a-f]{3}|rgba?\(/i.test(value)) return value;
  return value
    .split(/(url\([^)]*\))/)
    .map((part) =>
      part.startsWith("url(")
        ? part
        : part
            .replace(/#[0-9a-f]{6}\b/gi, (hex) => (BY_HEX[hex.toUpperCase()] ? `rgb(var(--${BY_HEX[hex.toUpperCase()]}))` : hex))
            .replace(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[/,]\s*([^()]+?|var\([^)]*\))\s*)?\)/g, (all, r, g, b, a) => {
              // Shadows weigh less on paper.
              if (r === "0" && g === "0" && b === "0" && a) return `rgb(0 0 0 / calc(${a} * var(--shade)))`;
              const name = BY_TRIPLE[`${r} ${g} ${b}`];
              return name ? `rgb(var(--${name})${a ? ` / ${a}` : ""})` : all;
            })
            .replace(/(^|\s)#000(?=\s|,|$)/g, "$1rgb(0 0 0 / var(--shade))"),
    )
    .join("");
}
