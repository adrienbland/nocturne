/** @type {import('tailwindcss').Config} */
// Nocturne charter: Ink, Ivory & Crimson (editorial dark fantasy). The reasons are in docs/DESIGN.md.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { 950: "#0E0E10", 900: "#17171A", 850: "#1D1D21", 800: "#26262B", 700: "#2C2C31", 600: "#3F3F46" },
        ivory: { 50: "#F7F3EC", 100: "#F2EDE3", 200: "#E6DFD1", 300: "#CFC9BE", 400: "#B5B0A8", 500: "#9A958D", 600: "#858078" },
        crimson: { 100: "#FBDCE1", 200: "#F8BDC6", 300: "#F59AA6", 400: "#F0707F", 500: "#D7263D", 600: "#B01E32", 700: "#8C1828", 800: "#6B1220", 900: "#4A0F18", 950: "#2A0E12" },
        sage: { 400: "#7CCBA8", 500: "#4FA884", 600: "#3C8A6A" },
        ember: { 400: "#EE8A3A", 500: "#C4581E" },
        loss: { 500: "#EF4640" },
      },
      fontFamily: {
        sans: ["Archivo", "Inter Variable", "Inter", "system-ui", "sans-serif"],
        display: ["Archivo", "Arial Black", "sans-serif"],
        mono: ["JetBrains Mono Variable", "ui-monospace", "monospace"],
      },
      // Tight corners on surfaces: engraved plates, not bubbles. What you press is round.
      borderRadius: { sm: "2px", DEFAULT: "3px", md: "4px", lg: "6px", xl: "8px", "2xl": "12px", "3xl": "18px" },
      boxShadow: {
        press: "0 6px 0 #000",
        "press-red": "0 6px 0 #8d1524",
        "press-ivory": "0 6px 0 #b9b2a3",
        lift: "0 24px 60px -20px rgba(0,0,0,.9), 0 2px 0 rgba(0,0,0,.4)",
      },
      transitionTimingFunction: { night: "cubic-bezier(.2,.8,.2,1)" },
      keyframes: {
        "rise-fade": { "0%": { opacity: "0", transform: "translateY(0)" }, "15%": { opacity: "1" }, "100%": { opacity: "0", transform: "translateY(-48px)" } },
        stamp: { "0%": { opacity: "0", transform: "scale(1.8) rotate(-18deg)" }, "60%": { opacity: "1", transform: "scale(.92) rotate(-8deg)" }, "100%": { opacity: "1", transform: "scale(1) rotate(-10deg)" } },
        ripple: { from: { opacity: ".7", transform: "scale(.6)" }, to: { opacity: "0", transform: "scale(1.9)" } },
        "sheet-in": { from: { opacity: "0", transform: "translateY(10px) scale(.985)" }, to: { opacity: "1", transform: "none" } },
        "sheet-up": { from: { transform: "translateY(100%)" }, to: { transform: "none" } },
        "drawer-in": { from: { transform: "translateX(100%)" }, to: { transform: "none" } },
        "veil-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "toast-in": { from: { opacity: "0", transform: "translateY(14px)" }, to: { opacity: "1", transform: "none" } },
        breathe: { "0%, 100%": { opacity: ".55" }, "50%": { opacity: "1" } },
      },
      animation: {
        "rise-fade": "rise-fade 1.4s cubic-bezier(.2,.8,.2,1) forwards",
        stamp: "stamp .45s cubic-bezier(.2,.8,.2,1) forwards",
        ripple: "ripple .5s cubic-bezier(.2,.8,.2,1) forwards",
        "sheet-in": "sheet-in .2s cubic-bezier(.2,.8,.2,1)",
        "sheet-up": "sheet-up .28s cubic-bezier(.2,.8,.2,1)",
        "drawer-in": "drawer-in .26s cubic-bezier(.2,.8,.2,1)",
        "veil-in": "veil-in .16s ease-out",
        "toast-in": "toast-in .24s cubic-bezier(.2,.8,.2,1)",
        breathe: "breathe 1.8s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
