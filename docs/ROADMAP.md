# Roadmap

## Done

- **Report first.** No code edits in `repos/` without an investigation report approved by the person; the approval stores the content hash, who and when, and expires if the report changes.
- **Guardrails.** `PreToolUse` hook with base rules (protected branches, tests stay active, read-only data, clean commits, confirmed external writes, protected audit log, secrets and guardrails), per-project custom rules and on/off from the CLI.
- **Git hooks.** The same rules on commit and push for tools that have no hook support.
- **Audit log.** Every block, confirmation, approval and guardrail change in a hash-chained `project/audit-log.jsonl`, with `log verify` and `metrics`.
- **Catalog.** Areas, personas, skills, presets and the orchestration map in `catalog.json`, checked by `doctor`.
- **Structured QA formats.** Analysis and test suite formats with a validator that runs at the end of every turn.
- **Memory.** Three Markdown scopes (org, project, personal) with indexes and `memory search|add`.
- **Runbooks.** Org and project runbooks, checklists and playbooks with `runbook list|show|search`.
- **Configuration.** Global and per-project config, interactive wizard, MCP connectors, timesheet providers (Jira, Redmine) and a configurable knowledge base connector.
- **Desktop layout.** Herdr layout and mod with role terminals, approval inbox and quality dashboard, on Linux, WSL and native Windows.
- **Sync.** Harness improvements go back to the upstream repository through a pull request confirmed by the person.
- **Demo.** A fictitious project to try the whole flow without real data.

## Pending

- **Plugin distribution.** Package roles, skills, hooks and CLI as a Claude Code plugin, separating the harness code from the project workspace.
- **Other agent tools.** Codex, Cursor and Gemini CLI read `AGENTS.md`, but the hooks and personas are untested there (see `docs/other-tools-and-licenses.md`).
- **Shell sandbox.** The `sandbox enable` option is untested end to end with bubblewrap on Linux and WSL2.
