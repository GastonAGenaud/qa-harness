#!/usr/bin/env bash
# Installs the harness on Linux, macOS or WSL: requirements, configuration, Herdr layout, shortcuts and doctor. Safe to repeat.
set -euo pipefail
command -v node >/dev/null || { echo "Node.js 18 or later is missing: https://nodejs.org" >&2; exit 1; }
exec node "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/qa.js" install "$@"
