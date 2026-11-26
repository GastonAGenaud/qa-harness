# Regression before a release

Type: checklist
Scope: org
Last verified: 2026-11-26 — harness agent — built from the `test-plan`, `quality-status`, `quarantine-flaky` and `bug-report` skills; not yet applied to a real release
Source: `.claude/skills/test-plan/SKILL.md`; `.claude/skills/quality-status/SKILL.md`; `.claude/skills/quarantine-flaky/SKILL.md`; `AGENTS.md` (section "Rules")

## Purpose and when to use it
Check that a delivery's regression is complete and that its result can be defended with evidence before QA signs off.
Use it on every release or delivery that goes through QA. Scope and exit criteria come from the delivery's test plan (`test-plan` skill); if there is no plan, build it first.

## Preconditions and access
- Test plan for the delivery in `project/plans/`, with scope and exit criteria.
- Read access to the CI, the test report and the ticket tracker: URLs and access, adjust to the project.
- Nothing is loaded into external systems without the person's confirmation.

## Items
- [ ] Candidate version or build identified — verified with: build number and commit written in the plan or the quality status.
- [ ] Test environment on the candidate version — verified with: version shown in the app or in the version endpoint, adjust to the project.
- [ ] Regression scope closed — verified with: list of suites or tags from the plan, plus the delivery's tickets.
- [ ] Test data available for every critical flow — verified with: `project/testing/<TICKET>-data.md` or the read-only query that gets it.
- [ ] Full automated run on the candidate build — verified with: link to the build and the report, with passed, failed and skipped totals.
- [ ] Every failure classified into a single category — verified with: a report or a line per failure with `test/framework`, `data`, `environment/backend` or `product`.
- [ ] Product defects reported — verified with: the identifier of each report (`bug-report` skill).
- [ ] Quarantined tests reviewed — verified with: `project/testing/quarantine.md` with no expired rows, or with their review noted.
- [ ] No test disabled, isolated or deleted to make the suite pass — verified with: diff of the suite against the previous run.
- [ ] Manual tests in the plan executed — verified with: result per test case in the test management tool, adjust to the project.
- [ ] Exit criteria in the plan evaluated one by one — verified with: each criterion with its measured value and its source.
- [ ] Quality status issued — verified with: the `quality-status` skill document in `project/management/`, reviewed by the person.

## If an item is not met
It is not ticked. Write down the reason, the risk it leaves open and who decides whether the delivery goes ahead anyway. The decision to release with risks is made by the person responsible on the project, not by the agent.

## Rollback
Not applicable: the list only checks. If a job was rerun or a piece of data changed along the way, it is noted in the quality status.

## History
- 2026-11-26 — harness agent — initial version.
