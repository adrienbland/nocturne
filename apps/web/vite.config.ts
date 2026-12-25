import { execSync } from "node:child_process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

const commit = (() => {
  try {
    return process.env.APP_COMMIT || execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "dev";
  }
})();

export default defineConfig({
  define: { __APP_BUILD__: JSON.stringify({ commit, date: new Date().toISOString() }) },
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icon.svg"],
      manifest: {
        name: "Nocturne",
        short_name: "Nocturne",
        description: "Personal cockpit: contracts, deadlines, focus and RPG progression.",
        theme_color: "#0E0E10",
        background_color: "#0E0E10",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
        ],
      },
      workbox: {
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//],
        globPatterns: ["**/*.{js,css,html,svg,woff2}"],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // What does not change from one version of the app to the next is not fetched again.
        manualChunks: { base: ["react", "react-dom", "react-dom/client", "wouter", "@tanstack/react-query"] },
      },
    },
  },
  server: {
    port: Number(process.env.WEB_PORT ?? 4201),
    // NOCTURNE_API: another server than the one on :4200 (a worktree has its own)
    proxy: { "/api": { target: process.env.NOCTURNE_API ?? "http://localhost:4200", changeOrigin: true, ws: true } },
  },
});
