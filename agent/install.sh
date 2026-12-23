#!/usr/bin/env bash
# Installs the host agent as a systemd user service (runs as you, starts with the session/linger).
# Settings live in ~/.config/nocturne/agent.env (created here with a fresh token, never committed).
set -euo pipefail
cd "$(dirname "$0")"
NODE="$(command -v node)"
npm install --omit=dev --no-audit --no-fund --silent
CONF="$HOME/.config/nocturne/agent.env"
mkdir -p "$(dirname "$CONF")"
if [ ! -f "$CONF" ]; then
  umask 077
  cat > "$CONF" <<CONF
AGENT_TOKEN=$(head -c 36 /dev/urandom | base64 | tr -d '=+/')
# The address Nocturne's container reaches (the Docker bridge), and the port.
AGENT_BIND=172.17.0.1
AGENT_PORT=4299
AGENT_DEV_ROOT=$HOME/dev
# File explorer roots, "Label=/path;…", and the disks of the server's pulse.
AGENT_FILE_ROOTS=Dev=$HOME/dev
AGENT_DISKS=Système=/
# Services described in Git, one folder each (compose.yaml, nocturne.json).
AGENT_STACKS_ROOT=$HOME/dev/homelab-stacks
# Previews and workspaces: the address they listen on (your VPN's to open them elsewhere) and the name shown in links.
AGENT_PREVIEW_BIND=127.0.0.1
#AGENT_PREVIEW_HOST=
#AGENT_WORKSPACE_IMAGE=codercom/code-server:latest
# A command run after a note is written in the vault, as a JSON array.
#AGENT_VAULT_SCAN=["docker","exec","nextcloud","php","occ","files:scan","--all"]
CONF
  echo "Wrote $CONF: add the same AGENT_TOKEN to Nocturne's .env."
fi
mkdir -p "$HOME/.config/systemd/user"
cat > "$HOME/.config/systemd/user/nocturne-agent.service" <<UNIT
[Unit]
Description=Nocturne host agent (Git, GitHub, files, terminal)
After=network-online.target

[Service]
EnvironmentFile=$CONF
Environment=PATH=$(dirname "$NODE"):/usr/local/bin:/usr/bin:/bin:/snap/bin
WorkingDirectory=$(pwd)
ExecStart=$NODE $(pwd)/agent.mjs
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable nocturne-agent.service
systemctl --user restart nocturne-agent.service
systemctl --user --no-pager status nocturne-agent.service | head -5
