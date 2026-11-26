---
name: triage-failure
description: Classify why an automated test or a test run failed (CI, device farm or local) before touching code. Use when the person brings a red build, a report, a failing test or a drop in the regression pass rate.
---

# Triage a failure

Result: `investigations/<TICKET>.md` with `Type: failure`. If there is no ticket, use `investigations/triage-YYYY-MM-DD-<topic>.md`.
Nothing in `repos/` is edited during this skill.

## Steps

1. **Scope it.** Job and build number, branch, application version, device or browser, and the failing tests. A mass failure and an isolated one are investigated differently.
2. **Compare with the previous run.** What fails now and did not before. Compare persistent failures across two or more runs: a change in the percentage alone is not a regression.
3. **Look at the evidence first.** Screenshot, page source, video and log of the failing step, before reading the code.
4. **Search for the symptom** in `project/gotchas.md` and `knowledge/gotchas.md`. If it matches, confirm with this failure's evidence and do not assume.
5. **Mass failure:** first rule out the application being down, the backend unavailable, a locked user, a misconfigured device and a branch behind its base.
6. **Isolated failure:** read the step, the page object and the locator; check the file's `git log` and the PRs merged since the last green run.
7. **Form hypotheses** with evidence for and against, and check the cheapest one first.
8. **Classify** into a single category: `test/framework`, `data`, `environment/backend` or `product`.
9. **Write the report** and stop. If the cause is new and reusable, record it in the matching `gotchas.md`.

## Rules

- Do not propose raising timeouts or adding retries without evidence that the problem is timing.
- `data`, `environment/backend` and `product` are not fixed in the test: they are reported with the evidence.
- Do not write `Status: ready` or run `approve`: the person records the approval with `node bin/qa.js approve <TICKET>`.
