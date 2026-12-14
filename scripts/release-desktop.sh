#!/usr/bin/env bash
# Publishes a new version of the Windows app: ./scripts/release-desktop.sh 0.2.0 ["What changed"]
# Bumps the version, commits, tags "desktop-v<version>" and pushes the tag; GitHub Actions builds
# the signed installer and installed apps offer the update within a few hours (or via the tray).
set -euo pipefail
cd "$(dirname "$0")/.."
v="${1:?usage: release-desktop.sh <version> [notes]}"
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "version must look like 1.2.3"; exit 1; }
git diff --quiet HEAD -- apps/desktop || { echo "commit your apps/desktop changes first"; exit 1; }
git rev-parse "desktop-v$v" >/dev/null 2>&1 && { echo "desktop-v$v already exists"; exit 1; }

python3 - "$v" <<'PY'
import json, re, sys
v = sys.argv[1]
p = "apps/desktop/src-tauri/tauri.conf.json"; d = json.load(open(p)); d["version"] = v; open(p, "w").write(json.dumps(d, indent=2, ensure_ascii=False) + "\n")
p = "apps/desktop/package.json"; d = json.load(open(p)); d["version"] = v; open(p, "w").write(json.dumps(d, indent=2) + "\n")
p = "apps/desktop/src-tauri/Cargo.toml"; s = open(p).read(); open(p, "w").write(re.sub(r'(?m)^version = ".*"$', f'version = "{v}"', s, count=1))
PY
(cd apps/desktop/src-tauri && cargo update -p nocturne-desktop --offline >/dev/null 2>&1 || true)
git add apps/desktop
git commit -m "desktop: v$v${2:+

$2}"
git tag -a "desktop-v$v" -m "${2:-Nocturne desktop $v}"
git push origin HEAD "desktop-v$v"
echo "Tag desktop-v$v pushed: the build runs in GitHub Actions (about 10 minutes)."
