---
name: configure-project
description: Initialize or complete the harness configuration for a project or for the person. Use the first time the harness is opened, when project/PROJECT.md is missing, when "doctor" flags empty fields or when Jira, Confluence or another connector has to be connected.
---

# Configure the harness

Two levels: **global** (the person, once per machine) and **project** (one harness clone per project).

## Steps

1. Run `node bin/qa.js doctor` and read what is missing. If the person prefers to be asked, `node bin/qa.js init` with no arguments opens a wizard in their terminal.
2. Global, if missing: `node bin/qa.js init global --name "..." --email ... --timesheet <provider>`.
3. Project, if missing: ask for the name, ticket tracker, site, project prefix and hours provider, and run
   `node bin/qa.js init project <name> --tracker ... --site ... --prefix ... --hours ... --mcp atlassian`.
4. Fill in the empty fields of `project/PROJECT.md` with the person: repos, CI, conventions, rules and who to report to.
5. Connectors: `node bin/qa.js mcp atlassian` adds Jira and Confluence. The person authenticates inside Claude Code with `/mcp`.
6. Clone the project's repos inside `repos/`.
7. Run `doctor` again until no required check is red.

## Rules

- No credential is stored in harness files: each person authenticates with their own session.
- Everything about the project stays in `project/`, `repos/` and `investigations/`, which are not versioned.
- What the person does not know stays empty. It is not filled in with assumptions.
