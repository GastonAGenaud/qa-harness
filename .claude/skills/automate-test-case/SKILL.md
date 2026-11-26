---
name: automate-test-case
description: Implement or fix an automated test in the project's repos. Use when the ticket report is already approved and the person asks to automate, implement or fix a test.
---

# Automate a test case

Requirement: `investigations/<TICKET>.md` approved by the person (`node bin/qa.js approve <TICKET>`, in their terminal) and unchanged since. Without that, the hook blocks the edit and `investigate-ticket` applies.

## Steps

1. Read the report (proposal and files to touch) and the test cases in `project/testing/<TICKET>-cases.md` if they exist.
2. Create the ticket branch from the base branch, with the format in `project/PROJECT.md`.
3. Delegate the implementation to the `automation-engineer` agent, with the report, the test cases and the exact scope.
4. Run the test and its neighbors in the module. Keep the command and the result.
5. Review the diff: only the planned files, no disabled tests, no fixed waits, no credentials.
6. Present: files touched, how to run it, result and pending items. Propose the commit and wait for confirmation.

## Rules

- If something the report did not foresee shows up while implementing, stop and update the report. Scope is not widened on your own.
- "Implemented" and "run" are reported separately.
