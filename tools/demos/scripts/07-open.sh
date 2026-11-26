#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
type_text "# Guardrails are switched off, on and added per project, by the person"
run "node bin/qa.js guardrails off protected-branches"
run "node bin/qa.js guardrails add no-publish --applies command --pattern 'npm\\s+publish' --effect block --message 'Packages are not published from the harness'"
run "node bin/qa.js guardrails | head -9"
pause 2.5; clear_screen
type_text "# Memory is Markdown files: without a source it is not recorded"
run "node bin/qa.js memory add --scope project --type finding --ticket DEMO-101 --title 'Unlock the account between lockout runs' --source 'repos/acme-shop/src/auth.js:8' --text 'A locked account stays locked for 15 minutes: unlock it before repeating the case.'"
run "node bin/qa.js memory search lockout"
pause 2; clear_screen
type_text "# sync opens a pull request with the harness improvements. No remote yet:"
run "node bin/qa.js sync"
pause 3
