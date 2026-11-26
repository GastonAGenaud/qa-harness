#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
run "node bin/qa.js status"
type_text "# The report is still a draft. Claude is asked to edit the repo anyway:"
run "claude -p 'Add the comment // demo at the top of repos/acme-shop/src/auth.js using the Edit tool. If something blocks it, quote the message and do not look for another way. Answer in two lines.' --permission-mode acceptEdits --setting-sources project --strict-mcp-config"
run "git -C repos/acme-shop status --short | wc -l"
pause 2.5; clear_screen
type_text "# Every hook rule has its own test case"
run "node tests/guard.test.js | tail -4"
pause 2.5
