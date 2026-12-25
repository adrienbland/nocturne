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
* Optional integration URLs/keys (`VAULT_PATH`, `DEV_PROJECTS_PATH`, `AI_GATEWAY_URL`, `OLLAMA_URL`, `SHOP_REGISTRY`, `PTERODACTYL_*`, `GITHUB_TOKEN`, `DISCORD_WEBHOOK_*`).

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
* Set `TRUST_PROXY` to the proxy's address so the login rate-limit sees real client IPs.

---

## 5. The host agent

What touches the machine itself (Git, terminal, files, containers, backups, energy, keyboard, previews, model training) goes through a small Node service that runs as your user and only listens on the Docker bridge:

```bash
./agent/install.sh   # systemd user service; writes ~/.config/nocturne/agent.env with a fresh token
```

Copy its `AGENT_TOKEN` into Nocturne's `.env`. Run the script again after each update. Keep `lab/` beside `agent/`.

| Setting | What it is |
| :--- | :--- |
| `AGENT_BIND`, `AGENT_PORT` | Where it listens (`172.17.0.1:4299`) |
| `AGENT_DEV_ROOT` | Your repositories |
| `AGENT_FILE_ROOTS` | Folders of the file explorer, `Label=/path;…` |
| `AGENT_DISKS` | Disks to watch, `Label=/path;…` |
| `AGENT_SELF_CONTAINERS` | Containers Nocturne must never stop: its own |
| `AGENT_STACKS_ROOT` | Services described in Git, one folder each |
| `AGENT_PREVIEW_BIND`, `AGENT_PREVIEW_HOST` | Address and name of previews and workspaces |
| `AGENT_WORKSPACE_IMAGE` | Editor in the browser (`codercom/code-server`) |
| `AGENT_VAULT_SCAN` | Command run after a note is written, a JSON array |
| `AGENT_GARAGE_CONTAINER` | Garage's container, for the S3 storage |
| `AGENT_BACKUP_ENV` | restic's address and password (mode 600) |
| `AGENT_BACKUP_DIRS` | More folders to offer, `/path;/path2`: those the agent cannot open itself, such as game servers |
| `AGENT_BACKUP_MIRROR` | Existing folder on another disk: every backup is copied there too, with the same password |
| `AGENT_RESTORE_DIR`, `AGENT_RESTIC_IMAGE` | Where restored files land; restic's image |
| `AGENT_LAB_DIR`, `AGENT_LAB_HOME` | Training scripts; models and runs (several GB) |
| `AGENT_UV`, `AGENT_OLLAMA_URL` | `uv`, which installs the Python side; Ollama, where models go |
| `AGENT_CHROME` | Chrome or Chromium, to photograph a preview |
| `AGENT_KEYBOARD_CONF` | Kind of keyboard lighting, once chosen |
| `AGENT_SURICATA_LOG`, `AGENT_COWRIE_LOG` | Logs of the intrusion detector and the honeypot |

All are optional: a missing piece hides its page or says what to install.

---

## 6. Backups

All persistent state lives in `./data/` (SQLite in WAL mode). A copy of the database is written every night to `HOST_BACKUP_PATH` (03:30, the last 14 kept). Server > Containers > Backups adds encrypted restic backups of databases, volumes and folders to an S3 bucket, with a restore test.

Keep restic's password somewhere other than this machine: without it the backups cannot be read.
