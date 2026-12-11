# Installation & Deployment Guide

## Prerequisites

* **Node.js** `>= 22` and **pnpm** `9.x` (for local development)
* **Docker** & **Docker Compose** (for production self-hosting)

---

## 1. Configuration

Never commit `.env` or `config.local.json`. Start from the templates:

```bash
cp .env.example .env
cp config.example.json config.local.json
```

Edit `.env` to set:
* `PORT` (default `4200`)
* `AUTH_PASSWORD_HASH` (required): run `pnpm --filter @nocturne/server hash-password`, type a password of 12+ characters and paste the printed line into `.env`
* `BIND_ADDR`: the host interface the Docker port is published on (default `127.0.0.1`)
* `TZ`: your timezone (days, habits and streaks use it)
* `COOKIE_SECURE=false` only if you reach Nocturne over plain HTTP inside a VPN
* Optional integration URLs/keys (`VAULT_PATH`, `DEV_PROJECTS_PATH`, `AI_GATEWAY_URL`, `OLLAMA_URL`, `PTERODACTYL_*`, `GITHUB_TOKEN`, `DISCORD_WEBHOOK_*`).

Edit `config.local.json` to customize your workspace names, portal gallery apps, terminal macros, and Discord briefing schedules.

---

## 2. Local Development

```bash
pnpm install
git config core.hooksPath .githooks   # privacy guard on every commit
pnpm dev
```

For local development without a password, set `NODE_ENV=development` and `AUTH_DISABLED=true` (ignored in production).

Run the server tests with `pnpm --filter @nocturne/server test`.

* Backend API: `http://localhost:4200/api/health`
* Frontend (Vite dev server with `/api` proxy): `http://localhost:4201`

---

## 3. Docker Compose Deployment

```bash
mkdir -p data   # create it yourself first, or Docker creates it owned by root and the app cannot write
docker compose up -d --build
```

Run Compose from the repository root: it reads `.env` there for `BIND_ADDR` and `PORT`.

If you want Nocturne to read/write your local Markdown vault or Git workspace from inside Docker, uncomment and configure the volume mounts in `compose.yml` using `HOST_VAULT_PATH` and `HOST_DEV_PATH` in `.env`.

---

## 4. Reverse Proxy & HTTPS (Recommended)

For PWA installation and browser Web Speech voice input, serve Nocturne over **HTTPS** behind a reverse proxy (e.g., Nginx Proxy Manager, Caddy, or Traefik) on a private VPN network (such as Tailscale):

* Forward `https://nocturne.your-domain` → `http://<server-ip>:4200`
* Enable **WebSockets Support** (required for the embedded terminal and live telemetry)
* Keep it on your private VPN interface: Nocturne has its own login, but it is a single-user hub that is never meant to face the public Internet.
* Set `TRUST_PROXY=true` so the login rate-limit sees real client IPs.

---

## 5. Backups

All persistent state lives in `./data/` (SQLite database in WAL mode). Back up `./data/` on a nightly schedule (e.g., via `sqlite3 .backup` or a systemd timer) to a separate disk or off-site storage.
