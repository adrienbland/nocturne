#!/usr/bin/env bash
# Builds and restarts Nocturne from the current checkout, then checks it is healthy.
# Open apps see "New version ready" within 30 minutes (or when they come back to the foreground).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Uncommitted changes: commit them first so the running version matches a commit." >&2
  exit 1
fi

export APP_COMMIT
APP_COMMIT="$(git rev-parse --short HEAD)"
echo "Deploying $(git rev-parse --abbrev-ref HEAD) @ $APP_COMMIT"
docker compose up -d --build

for _ in $(seq 1 30); do
  state="$(docker inspect -f '{{.State.Health.Status}}' nocturne_server 2>/dev/null || echo starting)"
  if [ "$state" = "healthy" ]; then
    echo "Healthy: $APP_COMMIT is live."
    exit 0
  fi
  sleep 2
done
echo "Not healthy after 60 s. Last logs:" >&2
docker logs --tail 40 nocturne_server >&2
exit 1
