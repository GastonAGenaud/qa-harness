#!/usr/bin/env bash
# Installs (or updates) the "QA Harness" layout in a Herdr app home.
#
#   herdr/install.sh <herdr-app-home>      for example ~/.config/herdr-app
#   HERDR_APP_HOME=<home> herdr/install.sh
#
# QA_HARNESS_LAUNCHER: program each primary persona starts with, as `<launcher> --agent <id>`.
# Defaults to `claude`. Empty (QA_HARNESS_LAUNCHER=) opens a shell without an agent.
# QA_HARNESS_ANIMATION=0 turns off the brand animation when a terminal opens.
# QA_HARNESS_TITLE: system window title (defaults to Herdr's).
# Adds to keys.json the KEYS.json shortcuts that are missing, only in this layout's section.
#
# Without an explicit destination it installs nothing, so an installation is never overwritten by accident.
# It copies real files (Herdr does not load images or reload mods through symlinks)
# and writes into the layout the root of this harness, which is where the role terminals open.
set -euo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd "$HERE/.." && pwd)
DEST=${1:-${HERDR_APP_HOME:-}}
LAUNCHER=${QA_HARNESS_LAUNCHER-claude}
ANIMATION=${QA_HARNESS_ANIMATION-1}
TITLE=${QA_HARNESS_TITLE-}

if [ -z "$DEST" ]; then
  echo "Missing destination. Usage: herdr/install.sh <herdr-app-home> (or HERDR_APP_HOME=<home>)." >&2
  exit 2
fi
if [ ! -d "$DEST" ]; then
  echo "The Herdr home does not exist: $DEST (open the app once so it creates it)." >&2
  exit 1
fi
DEST=$(cd "$DEST" && pwd)

mkdir -p "$DEST/mods" "$DEST/layouts" "$DEST/themes"
rsync -a --delete --exclude '.gitkeep' "$HERE/mods/qa-harness/" "$DEST/mods/qa-harness/"
rsync -a "$HERE/themes/QA-Harness.json" "$DEST/themes/QA-Harness.json"
if [ -f "$HERE/layouts/QA-Harness.png" ]; then rsync -a "$HERE/layouts/QA-Harness.png" "$DEST/layouts/QA-Harness.png"; fi

# The layout is rewritten only if it changed, so Herdr does not reload it needlessly.
TMP=$(mktemp)
trap 'rm -f "$TMP"' EXIT
ROOT="$ROOT" LAUNCHER="$LAUNCHER" ANIMATION="$ANIMATION" TITLE="$TITLE" python3 - "$HERE/layouts/QA-Harness.json" > "$TMP" <<'PY'
import json, os, sys
text = open(sys.argv[1], encoding="utf-8").read()
for mark, key in (("__ROOT__", "ROOT"), ("__LAUNCHER__", "LAUNCHER"), ("__ANIMATION__", "ANIMATION"), ("__TITLE__", "TITLE")):
    text = text.replace(mark, json.dumps(os.environ[key])[1:-1])
print(text, end="")
PY
if ! cmp -s "$TMP" "$DEST/layouts/QA-Harness.json" 2>/dev/null; then
  cp "$TMP" "$DEST/layouts/QA-Harness.json"
fi

# Shortcuts: the missing ones are added to the layout section; the ones the person already defined are kept.
python3 - "$HERE/KEYS.json" "$DEST/keys.json" <<'PY'
import json, os, sys
new = json.load(open(sys.argv[1], encoding="utf-8"))
dest = sys.argv[2]
current = json.load(open(dest, encoding="utf-8")) if os.path.exists(dest) else {}
changed = False
for section, keys in new.items():
    own = current.setdefault(section, {})
    for key, command in keys.items():
        if key not in own and command not in own.values():
            own[key] = command
            changed = True
if changed:
    tmp = dest + ".tmp"
    json.dump(current, open(tmp, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    os.replace(tmp, dest)
PY

echo "QA Harness layout installed in $DEST (harness root: $ROOT; launcher: ${LAUNCHER:-shell without an agent})."
echo "To show it: herdr-app do layout.switch '{\"name\":\"QA-Harness\"}'"
