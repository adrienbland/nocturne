#!/usr/bin/env bash
# ==============================================================================
# Nocturne Privacy & Secret-Leak Guard
# Scans the STAGED content (default) or every tracked file (--all) for secrets,
# private IPs, personal e-mails and home paths, plus the personal terms listed
# in the untracked file `.privacy-blocklist` (one term per line, case-insensitive,
# whole word; lines starting with # are ignored). That list stays local so the
# words it protects never reach the public repository.
# ==============================================================================
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

MODE="${1:---staged}"
if [[ "$MODE" == "--all" ]]; then
  FILES=$(git ls-files)
  read_file() { cat -- "$1"; }
else
  FILES=$(git diff --cached --name-only --diff-filter=ACMR)
  read_file() { git show ":$1"; }
fi
[[ -z "$FILES" ]] && { echo "[privacy-guard] No files to check."; exit 0; }

PATTERNS=(
  'https://discord(app)?\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+'
  'gh[pousr]_[A-Za-z0-9]{20,}'
  'github_pat_[A-Za-z0-9_]{20,}'
  'sk-[A-Za-z0-9_-]{20,}'
  'ptl[ac]_[A-Za-z0-9]{20,}'
  '-----BEGIN [A-Z ]*PRIVATE KEY-----'
  'scrypt[:$][0-9a-f]{32}[:$][0-9a-f]{64,}'
  '100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3}'
  '192\.168\.[0-9]{1,3}\.[0-9]{1,3}'
  '(^|[^0-9])10\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}'
  'fd7a:115c:a1e0'
  '/home/[a-zA-Z0-9._-]+/'
)
# E-mails, except GitHub noreply and example domains
EMAIL='[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
EMAIL_OK='@users\.noreply\.github\.com|@example\.(com|org)|@localhost'

BLOCKLIST=()
if [[ -f .privacy-blocklist ]]; then
  while IFS= read -r term; do
    [[ -z "${term// }" || "$term" == \#* ]] && continue
    BLOCKLIST+=("$term")
  done < .privacy-blocklist
fi

FAILED=0
report() { echo "[privacy-guard] BLOCKED ($2) in $1:"; echo "$3" | head -n 5; FAILED=1; }

while IFS= read -r file; do
  [[ -z "$file" ]] && continue
  case "$file" in scripts/check-privacy.sh|docs/PRIVACY.md|pnpm-lock.yaml|*.woff2|*.woff|*.png|*.jpg|*.jpeg|*.ico|*.webp) continue ;; esac
  content=$(read_file "$file" 2>/dev/null) || continue
  grep -Iq . <<< "$content" || continue  # skip binary

  for p in "${PATTERNS[@]}"; do
    if m=$(grep -nE -- "$p" <<< "$content"); then report "$file" "pattern $p" "$m"; fi
  done
  if m=$(grep -nE -- "$EMAIL" <<< "$content" | grep -vE -- "$EMAIL_OK"); then report "$file" "e-mail" "$m"; fi
  for t in "${BLOCKLIST[@]}"; do
    if m=$(grep -niwF -- "$t" <<< "$content"); then report "$file" "personal term from .privacy-blocklist" "$(sed -E 's/^([0-9]+):.*/line \1/' <<< "$m")"; fi
  done
done <<< "$FILES"

if [[ "$FAILED" -ne 0 ]]; then
  echo ""
  echo "[privacy-guard] Commit aborted. Move personal paths/IPs/secrets to .env or config.local.json."
  exit 1
fi
echo "[privacy-guard] OK — no secrets or personal info detected (${#BLOCKLIST[@]} personal terms checked)."
