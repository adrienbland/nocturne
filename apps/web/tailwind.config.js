/** @type {import('tailwindcss').Config} */
// Nocturne Charter: Ink, Ivory & Crimson (Dark Fantasy / Editorial)
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#0E0E10",
          900: "#17171A",
          800: "#26262B",
          700: "#2C2C31",
          600: "#3A3A40",
        },
        ivory: {
          50: "#F7F3EC",
          100: "#F2EDE3",
          200: "#E6DFD1",
          400: "#B5B0A8",
          500: "#8E8A84",
        },
        crimson: {
          400: "#F0707F",
          500: "#D7263D",
          600: "#B01E32",
          700: "#8C1828",
          950: "#2A0E12",
        },
        sage: {
          400: "#7CCBA8",
          500: "#4FA884",
          600: "#3C8A6A",
        },
        ember: {
          400: "#EE8A3A",
          500: "#C4581E",
        },
        loss: {
          500: "#E8302A",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        display: ["Archivo", "Arial Black", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};
