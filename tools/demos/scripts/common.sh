# Shared by the scripts: they run from the root of a demo instance (node bin/qa.js demo <dir>).
source "$(dirname "${BASH_SOURCE[0]}")/../demo-lib.sh"
export QA_HARNESS_HOME=.qa-harness-home FORCE_COLOR=1
export DEMO_STRIP="$PWD/"
