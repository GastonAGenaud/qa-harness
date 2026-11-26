---
name: investigate-ticket
description: Investigate a story or a requested change before writing code in the project's repos. Use when the person names a ticket, asks to automate a test or asks for a change in a test framework, and there is no investigations/<TICKET>.md approved by the person yet.
---

# Investigate a ticket

Result: `investigations/<TICKET>.md` from `templates/report.md`, with `Type: ticket` and `Status: draft`.
Nothing in `repos/` is edited during this skill.

## Steps

1. **Read the project context.** `project/PROJECT.md`. If it does not exist, create it with the person from `templates/project.md` before continuing.
2. **Read the ticket.** Acceptance criteria, linked test cases, epic and comments. If there is no tracker access, ask for the text. Write the question in one sentence.
3. **Look for what is already solved.** `project/gotchas.md`, `knowledge/gotchas.md` and the reports in `investigations/` for the same module.
4. **Locate the code.** Tests, steps, page objects and queries of the module. For broad sweeps, delegate to the `investigator` agent, one per repo, in parallel.
5. **See what exists.** Reusable steps and locators, similar tests, tags, and whether the flow is already covered.
6. **Check the data.** Which user or data the test needs and how it is obtained. Queries are read-only.
7. **Check the environment.** Application version, device or browser, and dependencies that could block the test.
8. **Write the report.** Evidence with sources, scope, proposal with files to touch and how to validate, and what remained unverified.
9. **Stop.** Present a five-line summary and ask the person to review the report and approve it in their terminal: `node bin/qa.js approve <TICKET>`.

## Rules

- Do not write `Status: ready` or run `approve`: the person records the approval.
- If the report is corrected after approval, say so: the approval is no longer valid and the person has to approve again.
- If the ticket cannot be solved from automation (product, backend, data), say so in the conclusion and propose who to report it to.
