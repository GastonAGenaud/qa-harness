---
name: runbook
description: Find, follow and maintain runbooks, checklists and incident playbooks, that is, step-by-step operational procedures. Use before improvising a procedure (bringing up an environment, adding a device, unblocking a pipeline, preparing a regression, responding to an incident), when the person asks to follow a runbook or a checklist, and when a procedure repeats or gets corrected and should be written down.
---

# Runbook

Two scopes, each with its own `INDEX.md` to read first:

| Scope | Folder | What goes there | Versioned |
|---|---|---|---|
| `org` | `knowledge/runbooks/` | Generic procedures for the tools and the team, with nothing from a project | yes, goes in through a pull request with `sync` |
| `project` | `project/runbooks/` | Anything that names the project's systems, hosts, repos, paths or data | no |

Templates: `templates/runbook.md` (runbook or playbook) and `templates/checklist.md` (short variant).

## 1. Search before improvising

1. Before an operational procedure, run `node bin/qa.js runbook search <terms>` with the tool, the symptom or the task. `runbook list` shows them all and `runbook show <id>` one in full.
2. If there is one, check its "Last verified" and its "Unverified" section before following it: an old or never-executed runbook is followed with more checks.
3. If there is none, do the procedure with evidence like any investigation and, if it will be repeated, write it down at the end (section 3).

## 2. Follow it step by step

1. Confirm the preconditions and the access. If one is missing, stop and say which; do not look for another credential or another way in.
2. Run one step at a time and check its verification before moving to the next. Note in the ticket report what was run and what was seen.
3. If a verification does not give the expected result, go to "If it fails". If the symptom is not there, stop: diagnose with evidence and do not continue with the next step.
4. Any action with an effect on the project's systems (triggering or cancelling a job, writing to an environment, changing data, restarting a service) is confirmed with the person before running it, even if the runbook includes it. A runbook does not replace the approved-report rule for editing code in `repos/`.
5. Rollback is run only with the person's confirmation, unless it is purely local and reversible.

## 3. Write or update

Write one when a procedure has been done twice, when a step was corrected or when a deviation under "If it fails" was resolved.

1. **Choose the scope.** If it mentions anything about the project (repos, hosts, system names, tickets, paths, data), it goes in `project/runbooks/`. Only generic material goes in `knowledge/runbooks/`; whatever depends on the environment is marked "adjust to the project".
2. **Start from the template.** Each step with its command or action and its verification. Credentials are named by key and file or variable, never by value.
3. **Cite the source.** Each step comes from something checkable: `file:line`, official documentation, a report or a build. What was not checked goes under "Unverified"; it is not filled in.
4. **Date the verification.** "Last verified" states date, who and how: run end to end, partially, or built from the source without running. Do not write "verified" if it was not run.
5. **Update the index** of the same scope with one line per runbook, and the runbook's history with what changed and why.
6. When correcting an existing runbook, edit that file; do not create another one with the same purpose.

## Rules

- Nothing from the project in `knowledge/runbooks/`. When in doubt, it goes in `project/runbooks/`.
- A runbook authorizes nothing on its own: the confirmations and approvals in `AGENTS.md` still apply at every step.
- A reusable symptom that shows up while following a runbook is also recorded in the matching `gotchas.md`.
- Changes to `knowledge/runbooks/` go back upstream with `node bin/qa.js sync`, which the person confirms.
