#!/usr/bin/env bash
# Creates an isolated demo instance of the harness. The logic lives in bin/demo.js so it works the same on Windows.
set -euo pipefail
exec node "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/qa.js" demo "$@"
