#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
type_text "# Analysis and test suite for DEMO-101, checked by a script"
run "node bin/qa.js validate project/testing/DEMO-101-analysis.md"
run "node bin/qa.js validate project/testing/DEMO-101-cases.md"
pause 1.5
type_text "# If coverage is inflated or a case loses its trace, the validator flags it"
run "sed -i 's/| rf_covered | 1 |/| rf_covered | 2 |/; s/| RF-002 | | SCN-002 |/| | | |/' project/testing/DEMO-101-cases.md"
run "node bin/qa.js validate project/testing/DEMO-101-cases.md"
pause 2.5
cp tests/fixtures/DEMO-101-cases.md project/testing/
