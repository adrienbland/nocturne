# Architecture

## Monorepo Layout

```text
nocturne/
├── apps/
│   ├── server/          # Fastify API, SQLite, Git engine, PTY terminal, Obsidian watcher, Discord webhooks
│   └── web/             # React + Vite + TypeScript + Tailwind PWA (Tauri-ready)
├── packages/
│   └── shared/          # Shared TypeScript domain contracts (RPG, Vault, Git, Portals)
├── docker/
│   ├── Dockerfile       # Multi-stage pnpm production build
│   └── docker-compose.yml
├── docs/                # Architecture, Setup & Privacy guides
├── scripts/
│   └── check-privacy.sh # Pre-commit secret & personal-data guard
├── .env.example         # Generic environment template
└── config.example.json  # Generic workspace/portal configuration template
```

## System Topology

```mermaid
flowchart TD
    subgraph Clients["Clients"]
        PWA["Web App / PWA (IndexedDB Offline Cache)"]
        EXE["Optional Tauri Desktop (.exe / AppImage)"]
    end

    subgraph Server["Nocturne Backend (:4200)"]
        API["Fastify REST + WebSocket API"]
        DB[("SQLite (WAL Mode)")]
        OBS["Obsidian Vault Watcher & Graph Indexer"]
        GIT["Git CLI + GitHub API Service"]
        PTY["node-pty WebSocket Terminal"]
        HOOK["Discord Webhook Scheduler"]
    end

    subgraph Integrations["Optional Self-Hosted Integrations"]
        VAULT[("Markdown / Obsidian Vault")]
        AI["OpenAI-Compatible Gateway / Ollama"]
        PTERO["Pterodactyl Client API"]
        PORTALS["Self-Hosted Web Apps & Remote Desktop"]
        DISCORD["Discord Webhooks"]
    end

    PWA --> API
    EXE --> API
    API --> DB
    API --> OBS
    API --> GIT
    API --> PTY
    API --> HOOK

    OBS <--> VAULT
    API <--> AI
    API <--> PTERO
    Clients <--> PORTALS
    HOOK --> DISCORD
```

## Planned API Surface

| Prefix | Phase | Responsibilities |
| :--- | :---: | :--- |
| `GET /api/health` | 0 | Liveness check + configured integration flags |
| `/api/rpg` | 1 | Profile, 4-stat XP, ranks, events, radar metrics |
| `/api/contracts` | 1 | P1–P5 daily priorities CRUD + completion XP |
| `/api/deadlines` | 1 | Runway items, urgency calculation, renewals |
| `/api/bosses` | 1 | Boss Fights, subtasks, HP damage & defeat rewards |
| `/api/habits` | 1 | 7-day habit grid, streaks, velocity chart data |
| `/api/vault` | 2 | Markdown read/write, frontmatter, auto-wikilinks, `/graph` JSON, flashcards |
| `/api/ai` | 2 | Context-aware chat proxy (Gateway + Ollama fallback) |
| `/api/discord` | 2 | Webhook test, schedule config, event dispatch |
| `/api/git` | 3 | Multi-repo status, stage/commit, diffs, branch graph, GitHub forks/PRs |
| `/api/terminal` | 3 | Authenticated WebSocket PTY session (`xterm.js`) |
| `/api/files` | 3 | Server filesystem browsing, upload/download, inline edit |
| `/api/pterodactyl` | 3 | Game server list, power actions, live resource stats |
| `/api/telemetry` | 3 | Live host CPU, RAM, GPU, and disk sparkline stream |
| `/api/portals` | 3 | App gallery registry + live health/latency checks |

## Embedded App Portals Strategy

1. **Web / PWA Mode:** Renders target web apps inside a full-bleed `<iframe>` wrapped in Nocturne's collapsible chrome so `Ctrl+K`, Pomodoro, and `Ctrl+J` remain accessible. For self-hosted apps you control, allow Nocturne's origin via `Content-Security-Policy: frame-ancestors 'self' https://your-nocturne-origin`.
2. **Tauri Desktop Mode (Phase 4):** Uses native child webviews (`WebviewWindow`) to embed *any* web application without `X-Frame-Options` or iframe restrictions, preserving native sessions and cookies.
