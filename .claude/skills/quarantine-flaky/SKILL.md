---
name: quarantine-flaky
description: Handle a flaky test without disabling it on your own: measure how often it fails, look for the cause and propose a quarantine with ticket, owner and review date, for the person to apply. Use when a test fails intermittently, when the regression loses trust because of failures that do not repeat, or when the person asks to quarantine a test or review the ones already quarantined.
---

# Quarantine flaky tests

Result: a row in `project/testing/quarantine.md` and the change prepared as a proposal. The agent does not apply it.

| Test | Ticket | Owner | Added | Review | Failure rate | Probable cause | Status |
|---|---|---|---|---|---|---|---|
| file and scenario | DEMO-101 | who follows it | YYYY-MM-DD | YYYY-MM-DD | N of M runs | or "undetermined" | proposed, applied, resolved |

## Steps

1. **Scope it.** Which test (file, scenario and tag), in which job and since when.
2. **Measure.** Results of the latest runs of the same code: how many failed out of how many, at which step and with which message. Fewer than ten runs is reported as a small sample. A test that always fails is not flaky: `triage-failure` applies.
3. **Look for the cause.** `project/gotchas.md`, `knowledge/gotchas.md` and the evidence of the failed runs. Classify the probable cause into one category, or leave it as "undetermined".
4. **Fix before setting aside.** If the cause is in the test (waits, execution order, shared data) and the fix is small, propose fixing it with `automate-test-case` and there is no quarantine.
5. **Build the proposal.** Measured failure rate, probable cause, tracking ticket, owner, review date, and which coverage is lost meanwhile and how it is covered.
6. **Prepare the change without applying it.** The exact diff, as text. A quarantine tag that the project's pipeline excludes from the gating run and runs separately is preferred over `@Ignore` or `.skip`, which stop running the test.
7. **Stop.** The person decides and applies. With their decision, record the row in `project/testing/quarantine.md`.
8. **Review the expired ones.** List the quarantines whose review date has passed and propose for each: measure again, fix, extend with its reason or retire the test case.

## Rules

- The agent does not disable, isolate or delete tests: the `tests-active` guardrail blocks it. It proposes, and the person applies.
- No measurement, no quarantine. "Sometimes it fails" is not enough: the number is required.
- Every quarantine has a ticket, an owner and a review date. If any of the three is missing, it is not proposed.
- Automatic retries do not replace quarantine or hide the cause. If the job uses them, the proposal says so.
- A quarantined test is coverage that is not being validated: it is reported that way in the quality status.
- Creating or updating the tracking ticket is confirmed with the person, like every external write.
