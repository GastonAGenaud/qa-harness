# Triage a broken CI pipeline

Type: runbook
Scope: org
Last verified: 2026-11-26 — harness agent — built from `AGENTS.md`, `.claude/agents/ci-cd.md`, the `triage-failure` skill and `knowledge/gotchas.md`; not run on a real build
Source: `AGENTS.md` (sections "How to investigate" and "Rules"); `.claude/agents/ci-cd.md` (section "Diagnosis"); `knowledge/gotchas.md` (section "Jenkins, Cucumber and reports")

## Purpose and when to use it
Go from "the pipeline is red" to a failure classified into a single category, with evidence and a clear destination.
Use it when a test job fails, does not start or finishes without a report. If the failure is in a single scenario and the pipeline is healthy, follow the `triage-failure` skill.

## Preconditions and access
- Read access to the CI server and the test report (Jenkins, GitHub Actions, GitLab CI, Azure DevOps or other): URL and VPN, adjust to the project (`project/PROJECT.md`, section "Tools").
- Read access to the automation repo in `repos/`.
- Rerunning, cancelling or changing a job's parameters is confirmed with the person before doing it.
- Credentials are named by their id in the CI server; they are never copied from the log.

## Steps
1. **Pin down the build.**
   - Action: write down number, branch, commit, parameters, agent or node, time and duration.
   - Verification: the data is in the report `investigations/<TICKET>.md` (or in the build's report if there is no ticket).
2. **Find the last green build of the same job and branch.**
   - Action: compare it with the current one: commits between the two, parameters, image or agent, version of the app under test.
   - Verification: the list of differences is written down, even if empty.
3. **Find the first error in the log.**
   - Action: look for the first error line, not the last; the following ones are usually consequences. Quote it with its line number.
   - Verification: the report has the quoted line and the stage where it happened.
4. **Separate the layer that failed.**
   - Action: decide whether the pipeline never got to run tests (checkout, dependencies, agent, credential), whether the tests ran and failed, or whether they ran and the report was not published.
   - Verification: exactly one of the three is marked, with the line from step 3 as evidence.
5. **Look for the known symptom.**
   - Action: search for the message in `project/gotchas.md`, `knowledge/gotchas.md` and `node bin/qa.js memory search <terms>`.
   - Verification: note whether there was a match and which one, or "no history".
6. **Measure whether it is intermittent.**
   - Action: review the job's last N runs (N according to the job's frequency; adjust to the project).
   - Verification: "failed X of N runs" and at which stage is written down.
7. **Classify and route.**
   - Action: a single category: `test/framework`, `data`, `environment/backend` or `product`. Only `test/framework` is fixed in the automation repos, with an approved report; the rest is reported (`bug-report` skill) to whoever `project/PROJECT.md` names.
   - Verification: the report has category, evidence and destination.

## If it fails
| Step | Symptom | What to do |
|---|---|---|
| 1 | No access to the CI server | Ask the person for the log and the build number; do not guess the state |
| 2 | There is no recent green build | Compare with the last known good run and leave the comparison as "unverified" |
| 4 | The job breaks after turning off the cron | Empty `triggers {}` in Jenkins: use `cron('')` |
| 4 | The first build after a merge ignores new parameters | Jenkins registers them only on that run: propose a rerun, with confirmation |
| 6 | Intermittent failure with no clear cause | Follow the `flaky-suite-in-red` playbook and the `quarantine-flaky` skill |
| 7 | The cause is outside QA and blocks the delivery | Tell the person and escalate according to the "Who to report to" table in `project/PROJECT.md` |

## Rollback
The triage is read-only: there is nothing to revert.
If the job was rerun or a parameter changed with confirmation, the report notes which new build was generated; that build does not replace the original as evidence.

## Unverified
- Stage names, build retention and report format change per project and per CI tool: adjust to the project.

## History
- 2026-11-26 — harness agent — initial version.
