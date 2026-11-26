#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
type_text "# Two configuration levels: the person (global) and the project"
run "node bin/qa.js init global --name 'Jane Doe' --email jane@example.com --timesheet redmine"
run "node bin/qa.js init project 'Acme Shop' --tracker jira --prefix DEMO --hours jira --mcp atlassian --force"
pause 1.5; clear_screen
type_text "# doctor checks tools, guardrails, configuration and confidentiality"
run "node bin/qa.js doctor | grep -v -e bwrap -e socat -e Isolates"
pause 2.5; clear_screen
type_text "# Any agent loads the working context with one command"
run "node bin/qa.js context"
pause 2.5
