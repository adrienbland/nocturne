/** @type {import('tailwindcss').Config} */
// Nocturne charter: Ink, Ivory & Crimson (editorial dark fantasy, from GambitLab)
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { 950: "#0E0E10", 900: "#17171A", 850: "#1D1D21", 800: "#26262B", 700: "#2C2C31", 600: "#3A3A40" },
        ivory: { 50: "#F7F3EC", 100: "#F2EDE3", 200: "#E6DFD1", 300: "#CFC9BE", 400: "#B5B0A8", 500: "#8E8A84", 600: "#6B6760" },
        crimson: { 300: "#F59AA6", 400: "#F0707F", 500: "#D7263D", 600: "#B01E32", 700: "#8C1828", 900: "#4A0F18", 950: "#2A0E12" },
        sage: { 400: "#7CCBA8", 500: "#4FA884", 600: "#3C8A6A" },
        ember: { 400: "#EE8A3A", 500: "#C4581E" },
        loss: { 500: "#E8302A" },
      },
      fontFamily: {
        sans: ["Inter Variable", "Inter", "system-ui", "sans-serif"],
        display: ["Archivo", "Arial Black", "sans-serif"],
        mono: ["JetBrains Mono Variable", "ui-monospace", "monospace"],
      },
      boxShadow: {
        press: "0 6px 0 #000",
        "press-red": "0 6px 0 #8d1524",
        "press-ivory": "0 6px 0 #b9b2a3",
      },
      keyframes: {
        "rise-fade": { "0%": { opacity: "0", transform: "translateY(0)" }, "15%": { opacity: "1" }, "100%": { opacity: "0", transform: "translateY(-48px)" } },
        stamp: { "0%": { opacity: "0", transform: "scale(1.8) rotate(-18deg)" }, "60%": { opacity: "1", transform: "scale(.92) rotate(-8deg)" }, "100%": { opacity: "1", transform: "scale(1) rotate(-10deg)" } },
        "sheet-in": { from: { opacity: "0", transform: "translateY(8px) scale(.985)" }, to: { opacity: "1", transform: "none" } },
        "drawer-in": { from: { transform: "translateX(100%)" }, to: { transform: "none" } },
      },
      animation: {
        "rise-fade": "rise-fade 1.4s cubic-bezier(.2,.8,.2,1) forwards",
        stamp: "stamp .45s cubic-bezier(.2,.8,.2,1) forwards",
        "sheet-in": "sheet-in .18s cubic-bezier(.2,.8,.2,1)",
        "drawer-in": "drawer-in .22s cubic-bezier(.2,.8,.2,1)",
      },
    },
  },
  plugins: [],
};
