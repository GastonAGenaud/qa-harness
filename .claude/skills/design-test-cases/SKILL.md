---
name: design-test-cases
description: Derive test cases from a story: Structured QA Analysis, test suite, traceability matrix and coverage. Use when the person asks for test cases, Gherkin scenarios, an RTM, a coverage review of a ticket or the test cases before automating.
---

# Design test cases

Two stages, each with its own check. Formats `QA_ANALYSIS_MD_v1` and `QA_TESTSUITE_SHEETS_MD_v1`.

## Stage 1: analysis

1. Gather the sources: the ticket with its comments and attachments, and `investigations/<TICKET>.md` if it exists.
2. Delegate to the `qa-analyst` agent. Result: `project/testing/<TICKET>-analysis.md`.
3. Validate: `node bin/qa.js validate project/testing/<TICKET>-analysis.md`.
4. If `final_status` is `BLOCKED_BY_GAPS`: present the `BLOCKER` questions to the person and stop. Resume when there is an answer.

## Stage 2: test cases

5. Delegate to the `test-designer` agent. Result: `project/testing/<TICKET>-cases.md`.
6. Validate: `node bin/qa.js validate project/testing/<TICKET>-cases.md`.
7. Present the coverage summary: covered, partial and uncovered RFs, test cases by type, placeholders and pending gaps.
8. Wait for the person's review before loading test cases into the test management tool or automating.

## Rules

- Stage 1 is not skipped: without an analysis, coverage cannot be demonstrated.
- What the validator flags is fixed in the document. The result is not edited to make it pass.
- No real personal data: data is named by characteristic.
