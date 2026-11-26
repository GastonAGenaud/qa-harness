<p align="center">
  <img src="brand/logo-mark-128.png" width="72" alt="The Virginia mark">
</p>

<h1 align="center">QA Harness</h1>

<p align="center">
  A guardrailed workspace for QA work with AI coding agents.<br>
  <strong>Investigate first, then change code</strong> — and every decision point belongs to a person.<br>
  <sub>by The Virginia · developed by Gaston Genaud</sub>
</p>

<p align="center">
  <img src="docs/img/herdr-layout.png" alt="QA Harness in the Herdr app: role selector, skills menu, terminals and persona card" width="900">
</p>

## What it is

QA Harness is a folder you clone once per project and open with [Claude Code](https://code.claude.com). It turns a
general-purpose coding agent into a QA team with roles, skills and rules:

- **11 roles (personas)** across QA, QA Lead, Management, HR, Admin and Architecture — an *orchestrator* delegates a ticket
  to an *investigator*, a *QA analyst*, a *test designer*, an *automation engineer* and *CI/CD*.
- **21 skills** for daily QA work: investigate a ticket, triage a failure, design test cases with an RTM, plan tests,
  automate a case, review a pipeline, write a bug report, quarantine flaky tests, run a runbook…
- **Guardrails as hooks.** A `PreToolUse` hook blocks code edits until the investigation report is approved, blocks disabled
  tests, SQL writes against project databases, pushes to protected branches and tool attribution in commits, and asks for
  confirmation before writing to Jira or logging hours. People can switch rules on and off and add their own.
- **Human gates with proof.** Approving a report stores its sha256, who and when. If the report changes afterwards, the
  approval no longer counts.
- **An audit log with a hash chain** of every block, confirmation, approval and guardrail change, plus metrics.
- **Portable memory** in plain Markdown, in three scopes (org, project, personal), and runbooks the agent follows step by step.
- **Three layouts:** a branded [Herdr](https://herdr.dev) desktop layout (role selector, skills search, ticket map, approval
  inbox, quality dashboard), a tmux layout, and Windows Terminal shortcuts.

## Why

Coding agents are fast and confident. In QA that is a risk: a plausible fix to the wrong cause, a test silently disabled to
make a build green, a comment posted to the client's tracker without anyone reading it. The harness keeps the speed and
moves the judgment back to people:

1. The agent investigates and writes a report with evidence (`file:line`, build, query, ticket quote). It stops.
2. A person reads and approves it from their own terminal. Only then can the agent touch code.
3. Every external write and every publish step is confirmed. Everything blocked or confirmed is logged.

## Architecture

<img src="docs/diagrams/architecture.svg" alt="Architecture: layouts open agent sessions; hooks inject context, guard tool calls and validate; the CLI manages catalog, memory, audit log, approvals and sync" width="100%">

## Ticket flow

The catalog map: three phases of agent work, each ending in a human gate.

<img src="docs/diagrams/ticket-flow.svg" alt="Ten steps from load context to close, with human gates at steps 3, 6 and 9" width="100%">

## Guardrail cycle

<img src="docs/diagrams/guardrail-cycle.svg" alt="The agent tries a tool call, guard.js allows, asks to confirm or blocks, and the audit log keeps the trace" width="100%">

## Quick start

Requirements: [Claude Code](https://code.claude.com), Git and Node.js 18+. No npm dependencies.

### Linux, macOS or WSL

```sh
git clone https://github.com/GastonAGenaud/qa-harness.git qa-acme
cd qa-acme
bin/install.sh                     # checks requirements, runs `init`, installs the Herdr layout if Herdr is present, ends with `doctor`
cd repos && git clone <your-project-repo> && cd ..
claude --agent orchestrator        # or open the layout: bin/terminal.sh (tmux)
```

### Windows with the native Herdr app

```powershell
powershell -c "irm https://releases.herdr.dev/app/install.ps1 | iex"   # Herdr's official installer, no admin rights
git clone https://github.com/GastonAGenaud/qa-harness.git qa-acme
cd qa-acme
windows\install.cmd                                                     # or: node bin\qa.js install
```

The installer puts the layout in its own Herdr home (`%LOCALAPPDATA%\qa-harness\herdr-app`), so your everyday Herdr setup
is untouched, and leaves two Desktop shortcuts: **QA Harness** (the Herdr app) and **QA Harness (terminal)** (Windows
Terminal).

### Try it without a project

```sh
node bin/qa.js demo ~/qa-harness-demo     # isolated instance with the fictional Acme Shop and ticket DEMO-101
```

## Everyday commands

```sh
node bin/qa.js context                 # project, reports and their approval state, guardrails, recent memory
node bin/qa.js status                  # each report: draft, approved, or modified after approval
node bin/qa.js approve DEMO-101        # a person runs this in their own terminal; the agent cannot
node bin/qa.js guardrails off protected-branches
node bin/qa.js guardrails add no-publish --applies command --pattern "npm\\s+publish" --effect block --message "No package publishing"
node bin/qa.js memory search lockout
node bin/qa.js runbook search flaky
node bin/qa.js log verify              # check the audit log hash chain
node bin/qa.js metrics --since 2026-11-01
node bin/qa.js sync --confirm          # harness improvements go back upstream as a pull request
```

The full guide is the **[User manual](docs/user-manual.md)**
([versión en español](docs/manual-de-usuario.md)).

## Screenshots

| | |
|---|---|
| <img src="docs/img/herdr-map.png" alt="Ticket map with gates"> | <img src="docs/img/herdr-inbox.png" alt="Approval inbox"> |
| Ticket map: where each ticket is and which gate it waits on | Approval inbox: read, approve or unapprove in two steps |
| <img src="docs/img/herdr-guardrails.png" alt="Guardrails view"> | <img src="docs/img/terminal-guardrails.png" alt="A blocked edit in the terminal"> |
| Guardrails: switch per project, add your own | A blocked edit: the hook explains why |

## What's in the repo

| Path | What |
|---|---|
| `AGENTS.md` | Rules for any agent tool (Claude Code reads it through `CLAUDE.md`; Codex, Cursor and Gemini CLI read it too) |
| `catalog.json` | Single source of truth: areas, personas, skills, ticket map and guardrails |
| `.claude/agents`, `.claude/skills` | The 11 personas and 21 skills |
| `.claude/hooks` | `guard.js` (PreToolUse), `session-start.js`, `end-of-turn.js`, approvals and audit log |
| `bin/qa.js` | The CLI |
| `templates/`, `knowledge/` | Report, analysis, test suite, plan, bug and runbook templates; generic gotchas and runbooks |
| `herdr/`, `bin/terminal.sh`, `windows/` | The three layouts |
| `examples/` | The fictional Acme Shop sample repo and ticket DEMO-101 |
| `tests/` | One suite per module: `for t in tests/*.test.js; do node $t; done` |
| `brand/` | The Virginia tokens, logo and the Manrope font |
| `project/`, `investigations/`, `repos/` | **Your project's** context, reports and code. Never versioned here |

## Status and limits

- The hook covers editing tools, the common shell commands and MCP connectors. It is not a sandbox: a shell command outside
  its patterns can still write files. Claude Code's own shell sandbox can be enabled on top (`node bin/qa.js sandbox enable`),
  and optional git hooks apply the same rules at commit and push time for any tool.
- Automatic guardrails exist only in Claude Code today. Other agent tools follow the same rules from `AGENTS.md`;
  see [other tools and licenses](docs/other-tools-and-licenses.md) and the [roadmap](docs/ROADMAP.md).

## License

[MIT](LICENSE) © Gaston Genaud. [Herdr](https://herdr.dev) is Apache-2.0 and is not bundled: the layout and mod here
contain no Herdr code. Manrope is under the SIL Open Font License 1.1. The Virginia name and logo are not covered by the
MIT license.

Developed by Gaston Genaud · [53972490+GastonAGenaud@users.noreply.github.com](mailto:53972490+GastonAGenaud@users.noreply.github.com) · [gastongenaud.com](https://gastongenaud.com)
