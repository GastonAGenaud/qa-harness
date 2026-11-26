#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
type_text "# The catalog organizes the harness into areas, personas and skills"
run "node bin/qa.js catalog qa-lead"
run "node bin/qa.js catalog architecture"
pause 2; clear_screen
type_text "# Skill finder: what each one does and how to ask for it"
run "node bin/qa.js skills test plan | head -12"
pause 2; clear_screen
type_text "# Orchestration map: who does each step and where a person decides"
run "node bin/qa.js map | head -24"
pause 3
