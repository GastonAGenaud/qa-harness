# Other agent tools, licenses and other frameworks

Research from 2026-11-25 on public documentation. None of these tools was installed on the machine
where it was done: none of this was tested against a binary. What could not be confirmed is listed at the end.

## Licenses

- The harness is MIT-licensed.
- Herdr: the app (`herdr-app`), `herdr-core` and the TUI (`herdr`) are Apache-2.0. Sources: https://herdr.dev, the three
  `herdrdev` repositories on GitHub and the `LICENSE` file that ships with the installed app.
- The AGPL-3.0 that some sources show belongs to the `herdr` 0.1.0 package (March 2026), before the license change.
  The MIT shown on a SourceForge mirror has no backing in the source repository.
- There is no license clause for third-party layouts or mods: each author chooses their own.
- The harness layout and mod (`herdr/`) contain no Herdr binaries or code.
- Fonts ship with their own license: the layout uses Manrope, under the SIL Open Font License (OFL).

## Connecting OpenAI tools (Codex CLI)

| Harness part | In Codex | What is needed |
|---|---|---|
| `AGENTS.md` | Read natively, from the repository root down to the current folder | Nothing |
| `node bin/qa.js` CLI and Markdown memory | Work | The global config lives outside the working folder: with the Codex sandbox that path has to be allowed. `sync`, the timesheet provider and `git push` need network |
| Atlassian connector | Supported | `codex mcp add atlassian --url https://mcp.atlassian.com/v2/mcp` and `codex mcp login atlassian`. Stored in `config.toml`, not in `.mcp.json` |
| `guard.js` hook, command rules | Same protocol (JSON on stdin, exit 2 to block) | Register it in `.codex/hooks.json` and trust it with `/hooks` |
| `guard.js` hook, edit rules | Would not act today | Codex edits with `apply_patch`, with other input fields. The hook has to be adapted to read them |
| Hook confirmation prompts | No equivalent: Codex ignores the "ask" decision and continues | Replace with a block, or with the connectors' write-approval mode |
| Skills (`.claude/skills/`) | Same `SKILL.md` format, another location (`.agents/skills`) | Link or copy |
| Personas (`.claude/agents/*.md`) | Subagents in `.codex/agents/*.toml` | Convert. There is no documented equivalent of `claude --agent <role>` to open a session as a role |
| Allowed tools per agent | No equivalent | Subagents inherit sandbox and approval |

Codex adds something Claude Code lacks on Windows without WSL: its own sandbox modes (`read-only`, `workspace-write`).
Its documentation states that hooks are a useful guardrail and not a complete barrier.

Sources: https://learn.chatgpt.com/docs/agent-configuration/agents-md, https://learn.chatgpt.com/docs/extend/mcp,
https://learn.chatgpt.com/docs/hooks, https://learn.chatgpt.com/docs/agent-approvals-security,
https://learn.chatgpt.com/docs/agent-configuration/subagents, https://learn.chatgpt.com/docs/non-interactive-mode

## Cursor and Gemini CLI

- **Cursor:** reads `AGENTS.md` and `CLAUDE.md`. Connectors in `.cursor/mcp.json`. It has its own hooks and also loads
  Claude Code hooks from `.claude/settings.json`, with the tool names converted. Source: https://cursor.com/docs/agent/hooks
- **Gemini CLI:** reads `GEMINI.md` by default; it can be pointed at `AGENTS.md` in its config. Connectors in `.gemini/settings.json`.
  Pre-tool hook with other tool names. Source: https://geminicli.com/docs/hooks/

## Other frameworks

| Framework | What it is | Installation | Supported tools |
|---|---|---|---|
| Superpowers | Development methodology built from skills | One plugin command in Claude Code; installed once per tool | 16 |
| Spec Kit (GitHub) | Processes and templates for agents; describes itself as spec-driven | `uv tool install specify-cli` and `specify init` | 41 by name, according to its integrations page |
| BMAD | AI-driven agile development | `npx bmad-method install` | 48 platforms on its stable branch |

All three put specification and plan before code. Only Spec Kit calls itself spec-driven.
All three cover more tools than the harness: the harness's automatic guardrails are Claude Code only today.

## Unconfirmed

- How an edit reaches the hook in Codex (exact shape of `apply_patch`) and whether hooks run in `codex exec`.
- Whether Codex exports the project folder to hooks the way Claude Code does.
- Whether Cursor hooks also run in its CLI and whether it keeps the fields `guard.js` uses.
- Whether Gemini CLI ships with hooks enabled by default. Its documentation warns that for some accounts it was replaced by another CLI.
- Terms of the Herdr gallery for published layouts and mods.
- The Spec Kit integration count came from a summary of its page, not from counting the list.
