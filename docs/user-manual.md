# QA Harness · User manual

QA Harness turns Claude Code into a QA team with roles, skills and rules, inside a folder you clone once per project.
This manual covers installation, configuration and everyday use. The [README](../README.md) is the short version.

**Contents**

1. [Concepts](#1-concepts)
2. [Installation](#2-installation)
3. [Initialization: global and per project](#3-initialization-global-and-per-project)
4. [Opening the harness](#4-opening-the-harness)
5. [Areas and roles](#5-areas-and-roles)
6. [Skills](#6-skills)
7. [Presets and teams](#7-presets-and-teams)
8. [The ticket flow](#8-the-ticket-flow)
9. [Approving reports](#9-approving-reports)
10. [Guardrails](#10-guardrails)
11. [Git hooks and the shell sandbox](#11-git-hooks-and-the-shell-sandbox)
12. [Approval inbox and quality dashboard](#12-approval-inbox-and-quality-dashboard)
13. [Audit log and metrics](#13-audit-log-and-metrics)
14. [Memory](#14-memory)
15. [Runbooks](#15-runbooks)
16. [Hours and the knowledge base](#16-hours-and-the-knowledge-base)
17. [Sync by pull request](#17-sync-by-pull-request)
18. [Layouts: Herdr, tmux and Windows Terminal](#18-layouts-herdr-tmux-and-windows-terminal)
19. [The demo instance](#19-the-demo-instance)
20. [FAQ](#20-faq)

---

## 1. Concepts

| Term | Meaning |
|---|---|
| **Harness** | This repository. It holds roles, skills, hooks, templates and the CLI. It never holds project data. |
| **Project** | The product you test. Its context lives in `project/`, its code in `repos/`, its reports in `investigations/`. None of these folders is versioned in the harness. |
| **Persona (role)** | A file in `.claude/agents/` with one responsibility: when to use it, what it receives, what it delivers, what it may not do. *Primary* personas open a session; *subagents* are invoked by the orchestrator. |
| **Skill** | A step-by-step procedure in `.claude/skills/<id>/SKILL.md` that a persona follows. |
| **Report** | `investigations/<TICKET>.md`: the investigation with evidence. No code changes until a person approves it. |
| **Gate** | A step only a person can complete: approve the report, approve the cases, confirm commit/push/PR. |
| **Guardrail** | A rule enforced by the `PreToolUse` hook: it allows, blocks, or asks for confirmation. |
| **Audit log** | `project/audit-log.jsonl`: one JSON line per block, confirmation, approval and guardrail change, chained by hash. |

`catalog.json` is the single source of truth for areas, personas, skills, the ticket map and guardrails. The CLI, the hooks
and the layouts all read it.

<img src="diagrams/architecture.svg" alt="QA Harness architecture" width="100%">

## 2. Installation

### Requirements

- [Claude Code](https://code.claude.com) (hooks verified with the version `doctor` reports; it warns if yours is older)
- Git
- Node.js 18 or later. There are no npm dependencies.
- Optional: [Herdr](https://herdr.dev) for the desktop layout, tmux for the terminal layout, `bubblewrap` and `socat` for
  Claude Code's shell sandbox on Linux/WSL2.

### Linux, macOS and WSL

```sh
git clone https://github.com/GastonAGenaud/qa-harness.git qa-<project>
cd qa-<project>
bin/install.sh
```

`bin/install.sh` runs `node bin/qa.js install`, which:

1. checks the requirements (Node, Git, Claude Code; Herdr and tmux if present);
2. runs `init` if the person or the project is not configured yet;
3. installs the Herdr layout if it finds the app;
4. on WSL or Windows, creates the Desktop shortcuts with this installation's path and distribution;
5. ends with `doctor`.

It is idempotent: what is already in place is left alone. Flags: `--no-init`, `--no-shortcuts`, `--desktop <folder>`.

Then clone the project's repositories into `repos/`:

```sh
cd repos && git clone <project-repo> && cd ..
```

### Windows (native, no WSL)

1. Install Node.js, Git and Claude Code for Windows.
2. Optional, for the desktop layout: install the Herdr app with its official script (no admin rights):
   `powershell -c "irm https://releases.herdr.dev/app/install.ps1 | iex"`.
3. Clone the harness and double-click `windows\install.cmd` (or run `node bin\qa.js install`).

The Herdr layout is installed with `herdr\install.ps1` into its own home, `%LOCALAPPDATA%\qa-harness\herdr-app`, so your
everyday Herdr configuration does not change. Two shortcuts appear on the Desktop (with OneDrive, in `OneDrive\Desktop`):

| Shortcut | Opens |
|---|---|
| `QA Harness.cmd` | The Herdr app with the QA Harness layout |
| `QA Harness (terminal).cmd` | Windows Terminal with one tab per primary role (tmux on WSL) |

Step-by-step verification and rollback: `knowledge/runbooks/install-harness-windows-herdr.md`.

### Checking the installation

```sh
node bin/qa.js doctor
```

`doctor` reports requirements, configuration, hooks, Claude Code version, shell sandbox support, git hooks installed per repo
and the Herdr layout. It never fails on optional pieces.

## 3. Initialization: global and per project

There are two configuration levels.

| Level | Stores | File |
|---|---|---|
| Global | The person, the timesheet provider, personal links, knowledge base, persona preferences | `~/.config/qa-harness/global.json` (or `$QA_HARNESS_HOME/global.json`) |
| Project | Tracker, ticket prefix, hours, protected branches, connectors, project presets, guardrail switches | `project/config.json` and `project/PROJECT.md` |

### The wizard

```sh
node bin/qa.js init
```

In an interactive terminal, `init` asks for what is missing — the person only if not configured yet, then the project — with
defaults and validation, and at the end shows what it created and the next step. Without a terminal it prints help.

### With flags (automation)

```sh
node bin/qa.js init global --name "Jane Doe" --email jane@example.com --timesheet jira
node bin/qa.js init project "Acme Shop" --tracker jira --site https://example.atlassian.net --prefix DEMO \
  --hours jira --hours-per-day 8 --protected main,develop --mcp atlassian
```

- `--roles` on `init global` copies the personas and skills to `~/.claude` with a `qa-` prefix so they are available in any
  folder. The guardrails only apply when Claude Code is opened at the harness root.
- `--mcp atlassian` registers the Atlassian connector in `.mcp.json` (not versioned).
- `project/PROJECT.md` is the project context every session reads first: repositories, tools, conventions and rules.
  Fill it in with the `configure-project` skill or from `templates/project.md`.

`node bin/qa.js config` prints the effective configuration (global plus project).

## 4. Opening the harness

| Way | Command |
|---|---|
| Claude Code as the orchestrator | `claude --agent orchestrator` from the harness root |
| Another primary role | `claude --agent qa-lead`, `project-manager`, `hr`, `admin` or `architect` |
| Terminal layout | `bin/terminal.sh` (its own tmux server; `bin/terminal.sh close` to leave) |
| Herdr layout | Desktop shortcut, or `herdr/install.sh <home>` then switch to the `QA-Harness` layout |

When a session starts, the `SessionStart` hook adds a compact context to the agent: project, reports and their approval
state, guardrails switched off, recent memory, and the active role (`Active role:`). Every primary role starts with the
`load-context` skill; `node bin/qa.js context` prints the same summary for people.

## 5. Areas and roles

| Area | Personas | What they do |
|---|---|---|
| QA | orchestrator, investigator, qa-analyst, test-designer, automation-engineer, ci-cd | Take a ticket from investigation to a validated build |
| QA Lead | qa-lead | Review deliverables, quality status, estimates, test plans, risks |
| Management | project-manager | Meeting notes, progress reports, risk matrix, estimates |
| HR | hr | Policies, training and onboarding from the organization's knowledge base |
| Admin | admin | Hours and internal requests |
| Architecture | architect | The harness itself: catalog, guardrails, memory, sync |

```sh
node bin/qa.js catalog            # areas, personas, skills
node bin/qa.js catalog <persona>  # one persona's card
node bin/qa.js map                # the ticket map with its gates
```

Only the QA personas touch `repos/`, and only through the ticket flow. The other areas never edit project code.

### Personalizing a persona

Each person can change the visible name, color and logo (initials or an icon) of any persona without touching the catalog:

```sh
node bin/qa.js persona orchestrator --name "Lead QA" --color "#0a84e8"
node bin/qa.js persona orchestrator --reset
```

These preferences live in the global config, so they follow the person across projects. In the Herdr layout, the persona
card's **Edit** tab does the same.

## 6. Skills

| Skill | Leaves | Used by |
|---|---|---|
| `load-context` | Context of project, ticket and memory | all primary roles |
| `investigate-ticket` | `investigations/<TICKET>.md`, then stops | orchestrator, investigator |
| `triage-failure` | A report classifying the failure as `test/framework`, `data`, `environment/backend` or `product` | orchestrator, investigator, ci-cd |
| `design-test-cases` | `project/testing/<TICKET>-analysis.md` and `<TICKET>-cases.md`, validated | qa-analyst, test-designer |
| `test-plan` | A test plan for a release, epic or project | qa-lead |
| `automate-test-case` | The automated case on the ticket branch, run locally | automation-engineer |
| `review-pipeline` | The validation build and its reading | ci-cd |
| `bug-report` | `project/bugs/<TICKET>-<topic>.md` with evidence, steps, expected vs actual and category | orchestrator, qa-analyst, qa-lead |
| `test-data` | Which data each case needs and how to get it read-only, with no real personal data | QA roles |
| `quarantine-flaky` | A measured quarantine proposal with ticket, owner and review date | automation-engineer, ci-cd, qa-lead |
| `sync-test-cases` | The cases in the project's tracker, confirming every write | orchestrator, test-designer |
| `runbook` | Finds and follows a runbook, or writes one | QA roles, qa-lead, architect |
| `quality-status` | A quality status report | qa-lead, project-manager |
| `estimate-effort`, `risk-matrix`, `meeting-notes` | Estimates, risk matrix, notes with decisions and actions | qa-lead, project-manager |
| `search-knowledge-base` | Answers from the organization's knowledge base, with links | hr, admin |
| `onboarding` | An onboarding plan for a new team member | hr |
| `log-hours` | A proposal of hours per ticket; logs only after confirmation | admin |
| `configure-project` | `project/config.json` and `PROJECT.md` | orchestrator, architect |
| `manage-harness` | Changes to personas, skills, guardrails and catalog | architect |

You don't need to name the skill. Ask naturally — "investigate DEMO-101", "why did nightly build #120 fail?" — and the
persona picks it. `node bin/qa.js skills <words>` searches skills by name, summary, example phrase and persona.

### The QA document formats

The analysis and the test suite follow two formats of this project, `QA_ANALYSIS_MD_v1` and `QA_TESTSUITE_SHEETS_MD_v1`
(templates in `templates/qa-analysis.md` and `templates/test-suite.md`). The validator checks identifiers, evidence,
traceability, the RTM and coverage sums:

```sh
node bin/qa.js validate project/testing/DEMO-101-cases.md
```

The `Stop` hook runs the same validator on any analysis or suite changed during the turn and hands the findings back to the
agent before it finishes.

## 7. Presets and teams

Each primary persona has a **team** (its subagents) and **presets**: a named request with the subagents it involves.
Examples for the orchestrator:

| Preset | Request |
|---|---|
| `full-ticket` | Take `{ticket}` end to end following the map and stop at every gate |
| `investigation-only` | Investigate `{ticket}` and leave the report as a draft |
| `test-cases` | Analysis and test suite for `{ticket}` |
| `red-build` | Triage a failing build |
| `automate` | Automate the approved cases |

```sh
node bin/qa.js preset orchestrator                                  # list
node bin/qa.js preset orchestrator add smoke-only --subagents investigator,ci-cd --prompt "Run the smoke suite for {ticket} and report"
node bin/qa.js preset orchestrator remove smoke-only
```

Personal presets live in the global config. A project can add its own in `project/config.json` under
`"presets": { "<persona>": [ ... ] }`; those are not removable from the CLI. In the Herdr layout, the **Team** tab of the
persona card lists the team, invokes a preset (it types the request in the persona's terminal, or opens it) and adds new ones.

## 8. The ticket flow

<img src="diagrams/ticket-flow.svg" alt="Ticket flow with three human gates" width="100%">

1. **Ask for the investigation**: "investigate DEMO-101".
2. The investigator writes `investigations/DEMO-101.md` from `templates/report.md` — every claim with evidence
   (`file:line`, build number, screenshot, query, ticket quote), anything unverified marked *unverified* — and stops.
3. **Gate 1** — you read the report and approve it (next section).
4. The QA analyst writes the analysis; the test designer writes the suite with traceability and coverage. Both pass the validator.
5. **Gate 2** — you review coverage and gaps.
6. The automation engineer works on the ticket branch (the branch name must contain the ticket key, e.g.
   `DEMO-101-account-lockout`, so the hook finds the report). CI/CD runs and reads the validation build.
7. **Gate 3** — commit, push and PR, each confirmed by you.
8. Close: ticket summary and an hours proposal.

`node bin/qa.js status --json` and `map --json` give each ticket's current step; the layouts draw it on the map.

## 9. Approving reports

Approval is bound to the content of the report.

```sh
node bin/qa.js status                # draft, approved, or modified after approval
node bin/qa.js approve DEMO-101      # run by the person, in their own terminal
node bin/qa.js unapprove DEMO-101    # back to draft
```

`approve` computes the sha256 of the report (without its `Status:` line), stores it in `investigations/.approvals.json` with the
ticket, the person from the global config and the local date and time, and sets `Status: ready` in the report.

- Writing `Status: ready` by hand is not enough: the hook requires the record.
- If the report changes afterwards, the hook blocks with *"the report changed after approval; review the changes and approve
  again"*.
- `approve` and `unapprove` refuse to run inside an agent session, and the hook prevents the agent from running them or
  editing the record.

## 10. Guardrails

<img src="diagrams/guardrail-cycle.svg" alt="Guardrail cycle" width="100%">

`.claude/hooks/guard.js` runs before every edit, command and connector call.

| Guardrail | Rule | Effect |
|---|---|---|
| `report-first` | Editing `repos/` without an approved report, or with one that changed after approval | block |
| `human-approval` | The agent approving: writing `Status: ready`, running `approve`, touching the approvals record | block |
| `tests-active` | Disabling, isolating or deleting tests (`@skip`, `@Ignore`, `.skip`, `.only`) | block |
| `read-only-data` | SQL writes against a project database | block |
| `protected-branches` | Direct push to a protected branch | block |
| `clean-commits` | Bulk `git add` or commits with tool attribution | block |
| `external-writes` | Creating or editing tickets, commenting or logging hours through a connector | confirm |
| `confidentiality` | Copying project data out of `repos/`, `project/` and `investigations/` | block |
| `protected-audit-log` | Editing or deleting the audit log | block |
| `protected-secrets` | Reading API keys stored by the harness | block |
| `protected-guardrails` | Changing guardrail configuration, removing git hooks, disabling the shell sandbox or the layout's controls | block |

### Switch, add, remove

Only people do this; the agent cannot change guardrail configuration.

```sh
node bin/qa.js guardrails                                    # list with on/off state and custom rules
node bin/qa.js guardrails off protected-branches
node bin/qa.js guardrails on protected-branches
node bin/qa.js guardrails add no-publish --applies command --pattern "npm\\s+publish" --effect block --message "No package publishing"
node bin/qa.js guardrails add no-env --applies file --pattern "\\.env$" --effect confirm --message "Touching .env"
node bin/qa.js guardrails remove no-publish
```

A custom guardrail is a regular expression over the command (`--applies command`) or over the file path (`--applies file`),
with effect `block` or `confirm`. Switches and custom rules are per project (`project/config.json`). Every change is written
to `project/guardrails.log` and to the audit log.

Tests: `node tests/guard.test.js` has a case for every rule.

> The hook is not a sandbox. It covers editing tools, the common shell commands and MCP connectors; a shell command outside
> its patterns could still write into `repos/`. That is what the optional layers below are for.

## 11. Git hooks and the shell sandbox

### Git hooks (second layer, optional)

Other agent tools don't run Claude Code hooks. Git hooks apply the same rules at commit and push time, whoever runs `git`:

```sh
node bin/qa.js git-hooks install <repo>   # in repos/<repo>/.git/hooks (follows a symlinked repo)
node bin/qa.js git-hooks status
node bin/qa.js git-hooks remove <repo>    # people only
```

| Hook | Rule | Guardrail |
|---|---|---|
| `commit-msg` | No tool attribution in the message | `clean-commits` |
| `pre-commit` | The branch has a ticket and its report is approved and unchanged | `report-first` |
| `pre-commit` | No newly disabled or isolated tests | `tests-active` |
| `pre-push` | No direct push to a protected branch | `protected-branches` |

They respect guardrails switched off and the project's protected branches, and log blocks to the audit log
(`git:pre-commit`, etc.). A hook not created by the harness is never overwritten: `status` reports it as partial and tells you
the line to add to chain it. If Node.js is missing or the harness moved, the hook warns and lets the operation through.

### Claude Code's shell sandbox (optional)

| Layer | Covers | Doesn't cover |
|---|---|---|
| `guard.js` hook | Edits and reads, MCP connectors, recognized Bash commands | A shell command outside its patterns |
| Claude Code sandbox | Files and network of every Bash command and its children | Editing tools, MCP connectors and hooks |

```sh
node bin/qa.js sandbox            # platform, dependencies, state
node bin/qa.js sandbox enable     # writes .claude/settings.local.json (not versioned)
node bin/qa.js sandbox disable    # people only
```

Works on macOS, Linux and WSL2 (needs `bubblewrap` and `socat` on Linux/WSL2). On WSL1 and Windows without WSL it is not
available and `enable` says so.

## 12. Approval inbox and quality dashboard

In the Herdr layout:

- **Approval inbox** (top bar, with a counter when something waits): reports waiting for a decision (drafts and those modified
  after approval) and the approved ones with who and when. Each has **Read**, **Approve** and **Unapprove**. Approving asks for a
  second confirmation showing the ticket and title, warns if you haven't opened the report from the layout in this session,
  runs the CLI and shows its answer. The latest audit log entries are listed at the bottom.
- **Dashboard**: reports by state, agents working, blocks by rule and by day, confirmations, approvals and the audit log
  integrity check, read from `metrics --json` only while the view is open.

Approve, unapprove, sync, guardrail switches, persona edits and preset invocations are triggered only by a click: none of
them exists as a mod command, so an agent cannot fire them with `herdr-app do` from a terminal.

## 13. Audit log and metrics

Every hook block and confirmation request, every approval and unapproval and every guardrail change is appended as one JSON
line to `project/audit-log.jsonl`: local time, type (`block`, `confirm`, `approval`, `guardrail`), rule id, tool, ticket if
known and a short detail. It never stores commands, file contents or values.

```sh
node bin/qa.js log --since 2026-11-01
node bin/qa.js log verify
node bin/qa.js metrics --since 2026-11-01 --json
```

Each line carries the hash of the previous one. `log verify` detects an edited, inserted, moved or deleted line and says
which. It cannot detect the last lines being dropped or a full rewrite; keep the last hash it prints somewhere outside the
harness if you need that. Metrics count blocks by rule, day, tool and ticket, confirmation requests, approvals,
re-approvals and reports modified after approval.

## 14. Memory

Work memory is files in the workspace, not a tool's private memory: what stays only in a chat is lost when you change
session, machine or tool.

| Scope | Folder | Versioned | For |
|---|---|---|---|
| `org` | `knowledge/` | yes | Tool gotchas and generic runbooks, valid for any project |
| `project` | `project/memory/` | no | Facts about this project |
| `personal` | `$QA_HARNESS_HOME/memory/` | no | The person's own notes |

Each scope has an `INDEX.md` to read first. Every entry has a type, date, ticket and source.

```sh
node bin/qa.js memory search lockout attempts
node bin/qa.js memory add --scope project --type finding --title "Lockout counter is per device" \
  --source "src/auth.js:9" --text "failedAttempts is stored on the account object"
```

Rules the agent follows: read `project/PROJECT.md`, both `gotchas.md` and related reports before searching; write what it
learns into the ticket report with its source; record facts useful for other tickets in memory; never copy project data
into `knowledge/`.

## 15. Runbooks

Runbooks, checklists and playbooks are Markdown procedures with a source and a last-verified date
(`templates/runbook.md`, `templates/checklist.md`). Generic ones live in `knowledge/runbooks/`, project ones in
`project/runbooks/`.

```sh
node bin/qa.js runbook list
node bin/qa.js runbook search flaky red
node bin/qa.js runbook show triage-broken-pipeline
```

Before an operational procedure — bringing up an environment, adding a device, unblocking a pipeline, a regression, an
incident — the agent searches for a runbook and follows it with the `runbook` skill, step by step, stopping where the
runbook says a person decides. `memory search` also returns runbooks.

## 16. Hours and the knowledge base

### Hours

The timesheet provider is part of the global config: `none`, `jira` (worklogs through the Atlassian MCP connector) or
`redmine` (through its REST API).

```sh
node bin/qa.js init global --timesheet redmine --timesheet-site https://redmine.example.com
node bin/qa.js timesheet connect          # asks for the API key without echoing it; stored for that user only
node bin/qa.js timesheet issues --search "Acme"
node bin/qa.js timesheet hours --since 2026-11-01
node bin/qa.js timesheet log --issue 501 --date 2026-11-25 --hours 7 --activity 9 --comment "DEMO-101"   # proposes
node bin/qa.js timesheet log ... --confirm                                                              # logs
```

The agent cannot read or ask for the API key; the hook blocks it. The `log-hours` skill resolves the target issue from
memory, context or by asking, remembers the choice and always confirms before writing. Project hours (fixed tickets,
holidays, hours per day) are in `project/config.json`.

### Knowledge base

The `search-knowledge-base` skill answers from the organization's documentation. Configure it in the global config:

```json
"knowledgeBase": { "connector": "confluence", "index": "~/kb/index.json" }
```

`connector` is the MCP connector to use (for example `confluence` or `notion`), or `local` to search only a JSON index of
`{ "title", "url", "tags", "summary" }` entries with `node bin/qa.js kb <terms>`.

### Header links

The Herdr top bar can show personal links (intranet, calendar views, courses). They come from the global config and are
empty by default:

```json
"links": {
  "resources": [{ "id": "wiki", "name": "Wiki", "group": "Daily", "url": "https://wiki.example.com" }],
  "calendar": [{ "id": "today", "name": "Today", "url": "https://calendar.example.com/day" }]
}
```

`node bin/qa.js resources` lists them and `resources open <id>` opens one in your browser.

## 17. Sync by pull request

Improvements to the harness (a new skill, a fixed rule, a better runbook) go back to the upstream harness repository as a
pull request. Project files never do.

```sh
node bin/qa.js sync              # shows what would be published
node bin/qa.js sync --confirm    # creates sync/<person>-<date>, pushes it and opens the PR
```

With `gh` on GitHub it opens the PR; for GitLab, Bitbucket Server or Azure DevOps it returns the link. Each failure has a code:
`no-remote`, `no-changes`, `no-credentials`, `network`, `rejected`, `invalid-remote` and `project-content`.

## 18. Layouts: Herdr, tmux and Windows Terminal

### Herdr

<img src="img/herdr-layout.png" alt="Herdr layout" width="100%">

- **Top bar:** The Virginia mark and the QA Harness wordmark, role selector, personal links (if configured), agents working,
  approval inbox, sync, and toggles for the menu and the card.
- **Side menu:** skills search (always on top; filters as you type, accent- and case-insensitive; **Use** types the phrase into
  the active role's terminal without sending it, **Copy** puts it on the clipboard), areas and personas, the selected persona's
  skills, reports with their real approval state, memory, and shortcuts to the map and guardrails.
- **Card (right):** Definition, Edit (color, name, logo) and Team (subagents and presets).
- **Center:** the terminals, or a view: ticket map, approval inbox, guardrails, dashboard or sync.

Install into a Herdr home (the installer writes this harness's root into the layout and adds missing shortcuts to
`keys.json`; run it again after moving the harness or updating `herdr/`):

```sh
herdr/install.sh <herdr-home>          # Linux, WSL
herdr\install.ps1 <herdr-home>         # Windows
```

`ctrl-shift-s` focuses the skills search. Environment variables: `QA_HARNESS_LAUNCHER` (program each primary persona
starts, default `claude`; empty for a plain shell), `QA_HARNESS_ANIMATION=0` (no opening animation), `QA_HARNESS_TITLE`.

### tmux

```sh
bin/terminal.sh          # own tmux server, one window per primary role, branded status line
bin/terminal.sh close
```

### Windows Terminal

`windows/open-native.cmd` opens one tab per primary role from the harness folder; the Desktop shortcut
`QA Harness (terminal).cmd` does the same. See `windows/README.md` for the other `.cmd` files.

## 19. The demo instance

```sh
node bin/qa.js demo ~/qa-harness-demo
```

Creates an isolated copy of the harness with its own global config and the fictional **Acme Shop** project
(`examples/acme-shop`) in `repos/acme-shop`, on branch `DEMO-101-account-lockout`, plus a draft report for
**DEMO-101 — Lock the account after 3 failed sign-in attempts** (`examples/tickets/DEMO-101.md`) and a sample analysis and test
suite. Use it to try the flow, record videos or take screenshots without any real data.

## 20. FAQ

**Does it work with tools other than Claude Code?**
Codex, Cursor and Gemini CLI read `AGENTS.md`, so the rules and the CLI apply. The automatic hook exists only in Claude Code;
install the git hooks to enforce the main rules at commit and push time. Details in
[other tools and licenses](other-tools-and-licenses.md).

**Can the agent approve its own report?**
No. The `human-approval` guardrail blocks writing `Status: ready`, running `approve` and touching the approvals record, and
`approve` itself refuses to run inside an agent session.

**I edited the report after approving it. Now everything is blocked.**
That is intended. Review the change and run `node bin/qa.js approve <TICKET>` again.

**The hook doesn't find my report.**
The branch name must contain the ticket key (`DEMO-101-...`).

**A guardrail gets in my way for this project.**
Switch it off for this project: `node bin/qa.js guardrails off <id>`. The change is logged.

**Where is my project data?**
In `project/`, `investigations/` and `repos/` of your clone. They are in `.gitignore` and `sync` refuses to publish them.

**Can I use it in several projects?**
Yes: one clone per project. Your global config (person, preferences, personal presets) is shared; `init global --roles`
also makes the personas available in any folder.

**How do I run the tests?**
`for t in tests/*.test.js; do node $t; done`. No dependencies.

**Is it a sandbox?**
No. It is a set of guardrails that make the safe path the default and leave a trace. Combine it with Claude Code's shell sandbox
and git hooks for stronger guarantees.
