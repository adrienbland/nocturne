#!/usr/bin/env bash
# Runs this checkout on its own ports, on its own copy of the data: safe next to the live app.
#   scripts/dev-worktree.sh <n> [folder holding nocturne.db to copy]     API :42<n>0, web :42<n>1
# Restart it to load server changes (WATCH=1 reloads by itself).
# No login (AUTH_DISABLED), no mail, no Discord, no AI unless the variables are given.
set -euo pipefail
cd "$(dirname "$0")/.."
N="${1:?a digit from 1 to 9}"
API="42${N}0"
WEB="42${N}1"
DATA="$PWD/.dev-data/$N"
mkdir -p "$DATA"
if [ -n "${2:-}" ] && [ ! -f "$DATA/nocturne.db" ]; then
  (cd apps/server && node -e 'const D=require("better-sqlite3");new D(process.argv[1],{readonly:true}).backup(process.argv[2]).then(()=>process.exit(0))' "$2/nocturne.db" "$DATA/nocturne.db")
fi
trap 'kill 0' EXIT
(cd apps/server && env NODE_ENV=development AUTH_DISABLED=true PORT="$API" HOST=127.0.0.1 DATA_DIR="$DATA" COOKIE_SECURE=false \
  MAIL_IMAP_USER= DISCORD_WEBHOOK_URL= DISCORD_WEBHOOK_DEFAULT= npx tsx ${WATCH:+watch} src/index.ts) &
(cd apps/web && WEB_PORT="$WEB" NOCTURNE_API="http://127.0.0.1:$API" npx vite --host 127.0.0.1 --port "$WEB" --strictPort) &
wait
