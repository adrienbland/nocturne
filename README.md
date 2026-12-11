# NOCTURNE

**Self-hosted personal productivity, homelab, Git, Obsidian & dark-fantasy RPG command cockpit.**

Nocturne combines an offline-first PWA (and optional Tauri desktop app) with a lightweight Fastify + SQLite backend designed to unify your daily focus, study/knowledge vault, Git repositories, server operations, and self-hosted web apps under one cohesive **Ink, Ivory & Crimson** interface.

---

## Core Pillars

* **Dark-Fantasy RPG Progression:** 4-stat character sheet (*Arcana*, *Forge*, *Dominion*, *Vitality*), Essence (XP), Ranks (*Neophyte → Sovereign*), Daily Contracts (P1–P5), Boss Fights with animated HP bars, floating `+XP` feedback, relics, and optional ambient effects.
* **Obsidian Vault Bridge & Graph View:** Two-way Markdown/frontmatter sync, automatic `[[wikilinks]]` suggestions, spaced-repetition flashcards (SM-2), and a 60 FPS full-screen force-directed **Graph View** with toggleable layers (notes, Git repos, services, Boss Fights).
* **Git & GitHub Command Center:** Multi-repo cards, interactive commit/branch graph, side-by-side colored diff viewer, 365-day crimson commit heatmap, in-app staging/committing (with AI-assisted messages), 1-click GitHub forks, and PR/Actions tracking.
* **Homelab Ops, Terminal & Files:**
  * Embedded `xterm.js` + `node-pty` server terminal with saved macros and an AI Terminal Co-Pilot.
  * Dual-pane file manager (local PC ↔ server).
  * Pterodactyl Client API controls (start/stop/restart/console/stats).
  * Visual **App Portal Gallery** to launch and embed your self-hosted web apps inside Nocturne (via `CSP frame-ancestors` in PWA or native multi-webview in Tauri).
  * Remote desktop integration (`noVNC`/`wayvnc` or Guacamole portal + `rustdesk://` handoff).
* **Context-Aware AI Familiar (`Ctrl+J`):** Routes through any OpenAI-compatible AI gateway and/or local Ollama, reading the active module context (terminal errors, Git diffs, Obsidian notes, server logs).
* **Discord Webhook Dispatcher:** Rich color-coded embeds for upcoming deadlines, Git activity, server alerts, daily briefings, and RPG milestones.

---

## Quick Start

```bash
# 1. Copy example configuration (never commit .env or config.local.json)
cp .env.example .env
cp config.example.json config.local.json

# 2. Install dependencies
pnpm install

# 3. Run in development (Server :4200, Web :4201)
pnpm dev
```

For Docker Compose deployment and reverse proxy setup, see [docs/SETUP.md](docs/SETUP.md).

---

## Documentation

* [Architecture & API Map](docs/ARCHITECTURE.md)
* [Installation & Deployment Guide](docs/SETUP.md)
* [Privacy & Public Repo Hygiene](docs/PRIVACY.md)

---

## Roadmap

* [x] **Phase 0 — Skeleton & Documentation:** Monorepo, shared types, Fastify + SQLite schema, Docker Compose, privacy guard, and docs.
* [ ] **Phase 1 — Core Cockpit & RPG MVP:** GambitLab-inspired Ink/Ivory/Crimson UI shell, `Ctrl+K`, Pomodoro, P1–P5 Contracts, Deadlines Runway, Habits, 4-stat Radar Chart & Boss Fights.
* [ ] **Phase 2 — Obsidian Bridge, Graph View, AI & Discord:** Live vault watcher, auto-wikilinks, 60 FPS Graph View, SM-2 Flashcards, AI Familiar (`Ctrl+J`), and Discord Webhooks.
* [ ] **Phase 3 — Git/GitHub, Terminal, Files & Portals:** Commit/branch graph, forks/PRs, `xterm.js` terminal, dual-pane explorer, Pterodactyl deck, telemetry charts, and embedded App Portals.
* [ ] **Phase 4 — 2D Sanctum Hall & Tauri Desktop (`.exe`):** Interactive 2D hall, sound/relic polish, and native Tauri desktop build with multi-webview portals.
