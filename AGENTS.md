# QA Harness

Workspace for a QA engineer working on a software project. This repository does not depend on any project:
the project's repos (`repos/`), context (`project/`) and reports (`investigations/`) are not versioned here.

These instructions apply to any agent (Claude Code, Codex, Cursor, Gemini CLI or another).
At the start, load context: `node bin/qa.js context` and read `project/PROJECT.md`, the current project's context.
In Claude Code a summary arrives on its own when the session starts, and at the end of each turn the validator checks the modified analyses and test suites.
The active role is given by the `Active role:` line of that summary. Without that line, the role is not inferred from the config file or from memory:
the desktop app opens roles with `claude --agent <id>`, which does not appear in `.claude/settings.json`.

## Main rule: investigate first

No code change without a report in `investigations/<TICKET>.md` approved by the QA person.
In Claude Code, the `.claude/hooks/guard.js` hook blocks edits in `repos/` until that is met.
Other tools have no such hook and the rule still applies; if the person installed the harness git hooks
(`node bin/qa.js git-hooks status`), commit and push are checked there. They are not skipped with `--no-verify`.
The person records the approval after reading the report, with `node bin/qa.js approve <TICKET>`: it stores the content
hash, who approved and when, and sets `Status: ready`. The agent does not run that command or write that line.
If the report changes after approval, the approval is no longer valid: work stops, the person reviews the change and approves again.
`node bin/qa.js status` shows each report as draft, approved or modified after approval.

- New story or requested change: follow `.claude/skills/investigate-ticket/SKILL.md`.
- Failing scenario or run: follow `.claude/skills/triage-failure/SKILL.md`.
- Test cases: `design-test-cases` skill (analysis, suite, RTM and coverage, with `node bin/qa.js validate`).
- Before forming hypotheses, search for the symptom in `project/gotchas.md` and in `knowledge/gotchas.md`.

## Areas and roles

`catalog.json` defines the areas, the personas (roles), their skills and the orchestration map.
`node bin/qa.js catalog` and `node bin/qa.js map` show it.

- QA: `orchestrator` coordinates and delegates to `investigator`, `qa-analyst`, `test-designer`, `automation-engineer` and `ci-cd`.
- Other areas: `qa-lead`, `project-manager`, `hr` and `admin`. They do not edit code in `repos/`.
- The harness itself (roles, skills, guardrails, memory, sync) is managed by `architect`.
- Organization information (processes, policies, templates, brand): `search-knowledge-base` skill.
- Configuration: `node bin/qa.js config` shows the effective one (global and project). If something is missing, `configure-project` skill.

## How to investigate

- Every claim carries evidence: `file:line`, build and number, screenshot, query run or quote from the ticket.
- What was not verified is marked "unverified". It is not filled in with assumptions.
- Every failure is classified into a single category: `test/framework`, `data`, `environment/backend` or `product`.
  Only `test/framework` is fixed in the automation repos; the rest is reported to whoever is responsible.
- For a UI failure, look at the screenshot and the page source in the report before reading the code.
- A reusable finding is recorded in the same piece of work: in `project/gotchas.md` if it depends on the project,
  in `knowledge/gotchas.md` if it belongs to the tool and reveals nothing about the project.

## Memory

The working memory is files in this workspace, not a tool's own memory:
whatever stays only in the chat or in an agent's memory is lost when switching session, machine or tool.

- Before looking something up, read `project/PROJECT.md`, both `gotchas.md` files and the reports in `investigations/` for the same module,
  and query the memory: `node bin/qa.js memory search <terms>`.
- What was found out is written in the ticket's report in the same piece of work, with its source.
- Before an operational procedure (bringing up an environment, adding a device, unblocking a pipeline, a regression or an incident),
  look for the runbook: `node bin/qa.js runbook search <terms>`, and follow it with the `runbook` skill. Generic ones go in
  `knowledge/runbooks/`; the project's ones in `project/runbooks/`.
- A fact that will be useful on another ticket is recorded in the memory, always with a source:
  `node bin/qa.js memory add --scope project --type finding --title "..." --source "..." --text "..."`.
- Three scopes, all Markdown files: `knowledge/` (org, versioned), `project/memory/` (this project, not versioned)
  and the person's memory in `QA_HARNESS_HOME/memory/`. Each scope has an `INDEX.md` to read first.
- When delegating to another agent, pass the rules and facts it needs in the request: it does not inherit the conversation.
- An instruction that has to last is written in this file or in `project/PROJECT.md`, not left in the chat.

## Rules

- Confidentiality: nothing from the project (code, data, system names, hosts, credentials) leaves
  `repos/`, `project/` and `investigations/`. It is not copied to `knowledge/` or to any other project.
- The project's databases and environments: read-only, unless explicitly authorized for the case.
- Never `git add .` or `git add -A`: files are added by name.
- Commit, push and PR are confirmed with the person before running them.
- Commits and PRs follow the project's convention and carry no tool attribution.
- Do not print or copy credentials in reports, commits or chat: name the key and the file.
- A test is not disabled, isolated or deleted to make the suite pass.
- Every write to an external system (tickets, comments, hours) is confirmed with the person.
- Management, testing and planning deliverables go in `project/`. They are not sent or published from the agent.
- Guardrails are turned on, off or added by the person (`node bin/qa.js guardrails`). The agent does not change their configuration.
- Blocks, confirmations and approvals are recorded in `project/audit-log.jsonl`. It is read with
  `node bin/qa.js log` and `metrics`; the agent does not edit or delete it.
- Harness improvements go back to the harness upstream repository with `node bin/qa.js sync`, which opens a pull request. The person confirms it.
