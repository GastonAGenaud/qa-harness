---
name: manage-harness
description: Change the harness itself: add or adjust a persona, a skill or an area, propose a guardrail, tidy the memory or publish improvements to the harness upstream repository. Use when the request is about the harness and not about a ticket.
---

# Manage the harness

## Adding or changing a persona or a skill

1. Check `node bin/qa.js catalog` so a responsibility that already exists is not duplicated.
2. Persona: a file at `.claude/agents/<id>.md` with name, a description of when to use it, what it does and its limits.
   Skill: a folder at `.claude/skills/<id>/SKILL.md` with numbered steps and rules.
3. Add the entry to `catalog.json` (area, type, purpose, useWhen, inputs, outputs, permissions, skills).
4. `node bin/qa.js doctor` has to confirm that the catalog is consistent.

## New guardrail

1. Describe what should be prevented and which concrete action detects it (a command or a file path).
2. Give the person the ready-made command: `node bin/qa.js guardrails add <id> --applies ... --pattern ... --effect ... --message "..."`.
3. If the rule is useful for every project, propose it as a base rule: a change in `guard.js` with its case in `tests/guard.test.js`.

## Publishing improvements

1. Every suite in `tests/` green (`node tests/<suite>.test.js`) and `node bin/qa.js doctor` without failures.
2. `node bin/qa.js sync` to see the plan and go through each file with the person.
3. With their go-ahead, `node bin/qa.js sync --confirm`. Report the result with its code and the link or the next step.

## Rules

- Nothing from the project in the harness upstream repository.
- The agent does not turn guardrails on or off: it prepares the change and the person applies it.
