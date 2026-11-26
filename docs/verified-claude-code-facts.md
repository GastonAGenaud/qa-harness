# Verified Claude Code facts

Checked against the official documentation (code.claude.com/docs) on 2026-11-25, with version 2.1.332 installed.
They are the basis for the roadmap. Anything not listed here is unverified.

## Shell sandbox

- Isolates files and network for Bash commands and the processes they start. Off by default.
- Enabled with `"sandbox": {"enabled": true}` in the settings or with `/sandbox`.
- Works on macOS, Linux and WSL2. It does not work on WSL1 or on Windows without WSL: there, commands run without isolation.
- On Linux and WSL2 it needs `bubblewrap` and `socat`.
- It does not cover the edit and read tools, MCP connectors or hooks. That is why the harness hook is still needed.
- Source: https://code.claude.com/docs/en/sandboxing.md

## Hooks

- Besides `PreToolUse` there are, among others, `SessionStart`, `Stop`, `SubagentStop`, `PreCompact` and `UserPromptSubmit`.
- `SessionStart` (startup, resume, clear or compact): whatever the hook prints is added to the agent's context.
- `Stop`: can give the agent a reason to keep working (exit code 2 with the reason, or a block decision).
- Hooks run on Windows; by default with Git Bash. `${CLAUDE_PROJECT_DIR}` is substituted in the command and its arguments.
- Command hooks run with the person's full permissions: the sandbox does not contain them.
- Source: https://code.claude.com/docs/en/hooks.md

## Plugins

- A plugin has `.claude-plugin/plugin.json` and, at its root, `skills/`, `agents/`, `commands/`, `hooks/hooks.json` and `.mcp.json`.
- A plugin hook references its location with `${CLAUDE_PLUGIN_ROOT}`. It can be a `PreToolUse` hook in Node.
- Installed from a marketplace: `claude plugin marketplace add <source>` and `claude plugin install <plugin>@<marketplace>`.
  For development, `claude --plugin-dir <folder>`. Installing from a repository without a marketplace is not documented.
- Sources: https://code.claude.com/docs/en/plugins/overview.md and https://code.claude.com/docs/en/plugins/manifest-reference

## Managed settings

- `managed-settings.json` file: `C:\Program Files\ClaudeCode\` on Windows, `/etc/claude-code/` on Linux and WSL,
  `/Library/Application Support/ClaudeCode/` on macOS.
- `extraKnownMarketplaces` registers a marketplace and `enabledPlugins` forces a plugin to be installed.
- `allowManagedHooksOnly` exists under that name and keeps only the hooks the organization deploys active.
  Its full description and the version it is available from could not be read.
- Source: https://code.claude.com/docs/en/managed-settings.md

## Agent memory

- An agent can declare `memory: project`, `user` or `local` in its frontmatter. With `project` it writes to
  `.claude/agent-memory/<agent>/`, which can be versioned. It is specific to Claude Code: other tools do not read it.
- Source: https://code.claude.com/docs/en/sub-agents.md

## What it changes in the design

- Packaging the harness as a plugin requires separating two things that share a folder today: the code (roles, skills, hook and CLI)
  and the project workspace (`repos/`, `project/`, `investigations/`). Left for a later stage.
- On Windows without WSL there is no shell sandbox: there, the guardrails are the hook and the git hooks.
