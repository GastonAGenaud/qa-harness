# Incident: flaky or red suite

Type: playbook
Scope: org
Last verified: 2026-11-26 — harness agent — built from `AGENTS.md`, the `triage-failure` and `quarantine-flaky` skills and the `triage-broken-pipeline` runbook; not yet applied to a real incident
Source: `AGENTS.md` (sections "How to investigate" and "Rules"); `.claude/skills/quarantine-flaky/SKILL.md`; `.claude/agents/ci-cd.md`

## Purpose and when to use it
Respond when a suite that used to be reliable starts failing often or goes red, and the team can no longer use its result to make decisions.
Use it when most of the suite fails at once, when several tests fail intermittently within a few days or when the suite blocks a delivery.
For a single failure, follow the `triage-failure` skill.

## Preconditions and access
- Read access to the CI, the report and the run history: adjust to the project.
- Read access to the automation repos in `repos/`.
- Any change to the suite (quarantine, retries, code) needs an approved report and is applied or confirmed by the person.

## Steps
1. **Declare the incident and notify.**
   - Action: notify the QA person and, through them, the team that uses the suite: which suite, since which build, which delivery is at stake.
   - Verification: the person confirmed they notified and who decides while the incident lasts.
2. **Contain without hiding.**
   - Action: while investigating, the suite result is reported as "not reliable" with the link to the incident. No test is disabled, isolated or deleted to make it pass, and no automatic retries are added to hide the failure.
   - Verification: the suite status and the reason are written in the report.
3. **Separate a general outage from noise.**
   - Action: if most of it fails at once, follow `knowledge/runbooks/triage-broken-pipeline.md`: it is usually environment, data, app version or infrastructure. If it is a few intermittent tests, continue with step 4.
   - Verification: which of the two cases it is gets written down, with the evidence.
4. **Measure each flaky test.**
   - Action: per test, how many times it failed in the last N runs, at which step and with which message.
   - Verification: one row per test with "failed X of N", step and message.
5. **Look for the common pattern.**
   - Action: group by device or browser, agent, time, data used and execution order. Check `project/gotchas.md` and `knowledge/gotchas.md`.
   - Verification: pattern found with its evidence, or "no pattern" written down.
6. **Classify and act per category.**
   - Action: `test/framework` is fixed with an approved report; `data`, `environment/backend` and `product` are reported. If a test cannot be fixed soon, propose its quarantine with the `quarantine-flaky` skill: ticket, owner and review date. The person applies it.
   - Verification: every test has a category and an action with an owner.
7. **Close.**
   - Action: close the incident when the suite is reliable again according to the criterion the person set (for example, a number of consecutive runs without unexplained failures).
   - Verification: the report has the cause, the actions, what stayed in quarantine and the reusable finding recorded in the matching `gotchas.md`.

## If it fails
| Step | Symptom | What to do |
|---|---|---|
| 3 | It cannot be told whether it is the environment or the tests | Run a known simple test (a smoke test) on the same environment: if it also fails, it is environment or data |
| 4 | There is not enough history | Propose, with confirmation, repeated runs of the suspect tests; meanwhile the measurement stays "unverified" |
| 6 | The cause belongs to another team and there is no fix date | Escalate according to `project/PROJECT.md` and keep the suite marked as not reliable for that part |
| 7 | The suite fails again after closing | Reopen the same incident with the new evidence; do not open another one |

## Rollback
- An applied quarantine is reverted by removing the exclusion and deleting the row in `project/testing/quarantine.md` (or marking it resolved). Verify with a run that includes the test.
- A code or pipeline change is reverted with a pull request that undoes it, with the same approval as the original.

## Unverified
- The number N of runs and the closing criterion depend on the suite's frequency: adjust to the project.

## History
- 2026-11-26 — harness agent — initial version.
