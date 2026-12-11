# Installation & Deployment Guide

## Prerequisites

* **Node.js** `>= 20` and **pnpm** `9.x` (for local development)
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
* `JWT_SECRET` (strong random string)
* Optional integration URLs/keys (`VAULT_PATH`, `DEV_PROJECTS_PATH`, `AI_GATEWAY_URL`, `OLLAMA_URL`, `PTERODACTYL_*`, `GITHUB_TOKEN`, `DISCORD_WEBHOOK_*`).

Edit `config.local.json` to customize your workspace names, portal gallery apps, terminal macros, and Discord briefing schedules.

---

## 2. Local Development

```bash
pnpm install
pnpm dev
```

* Backend API: `http://localhost:4200/api/health`
* Frontend (Vite dev server with `/api` proxy): `http://localhost:4201`

---

## 3. Docker Compose Deployment

```bash
docker compose -f docker/docker-compose.yml up -d --build
```

If you want Nocturne to read/write your local Markdown vault or Git workspace from inside Docker, uncomment and configure the volume mounts in `docker/docker-compose.yml` using `HOST_VAULT_PATH` and `HOST_DEV_PATH` in `.env`.

---

## 4. Reverse Proxy & HTTPS (Recommended)

For PWA installation and browser Web Speech voice input, serve Nocturne over **HTTPS** behind a reverse proxy (e.g., Nginx Proxy Manager, Caddy, or Traefik) on a private VPN network (such as Tailscale):

* Forward `https://nocturne.your-domain` → `http://<server-ip>:4200`
* Enable **WebSockets Support** (required for the embedded terminal and live telemetry)
* Restrict access to your private VPN/Tailscale interface unless you explicitly add authentication in front of it.

---

## 5. Backups

All persistent state lives in `./data/` (SQLite database in WAL mode). Back up `./data/` on a nightly schedule (e.g., via `sqlite3 .backup` or a systemd timer) to a separate disk or off-site storage.
