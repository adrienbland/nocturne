#!/usr/bin/env bash
# ==============================================================================
# Nocturne Privacy & Secret-Leak Guard
# Scans staged files (or all tracked files with --all) for personal data,
# private IPs, Discord webhooks, API tokens, or hardcoded home paths.
# ==============================================================================
set -euo pipefail

MODE="${1:---staged}"

if [[ "$MODE" == "--all" ]]; then
  FILES=$(git ls-files)
else
  FILES=$(git diff --cached --name-only --diff-filter=ACM)
fi

if [[ -z "$FILES" ]]; then
  echo "[privacy-guard] No files to check."
  exit 0
fi

# Regex patterns to block (excluding this script and docs/PRIVACY.md)
PATTERNS=(
  'https://discord(app)?\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+'
  'ghp_[A-Za-z0-9]{20,}'
  'github_pat_[A-Za-z0-9_]{20,}'
  'sk-[A-Za-z0-9]{20,}'
  'ptlc_[A-Za-z0-9]{20,}'
  '100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3}'
  '192\.168\.[0-9]{1,3}\.[0-9]{1,3}'
  '/home/[a-zA-Z0-9._-]+/'
)

FAILED=0

while IFS= read -r file; do
  [[ -z "$file" ]] && continue
  [[ ! -f "$file" ]] && continue
  [[ "$file" == "scripts/check-privacy.sh" ]] && continue
  [[ "$file" == "docs/PRIVACY.md" ]] && continue

  for pattern in "${PATTERNS[@]}"; do
    if grep -nE "$pattern" "$file" >/dev/null 2>&1; then
      echo "[privacy-guard] BLOCKED: Pattern '$pattern' matched in $file:"
      grep -nE "$pattern" "$file" | head -n 5
      FAILED=1
    fi
  done
done <<< "$FILES"

if [[ "$FAILED" -ne 0 ]]; then
  echo ""
  echo "[privacy-guard] Commit aborted. Move personal paths/IPs/secrets to .env or config.local.json."
  exit 1
fi

echo "[privacy-guard] OK — no secrets or personal info detected."
