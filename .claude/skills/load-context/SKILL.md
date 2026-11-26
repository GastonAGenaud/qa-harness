---
name: load-context
description: Load the working context before starting. Use when starting a session, resuming a ticket, switching roles or after the conversation was compacted: avoids rediscovering what is already written down.
---

# Load context

## Steps

1. Run `node bin/qa.js context`: person, project, guardrails, reports, repos, recent memory and sync status.
2. Read `project/PROJECT.md` and, if there is a ticket, `investigations/<TICKET>.md` and whatever exists in `project/testing/`.
3. Search the memory for related entries: `node bin/qa.js memory search <module or symptom>`.
4. State in three lines what was understood: which project and ticket this is, what is already done and what the next step is.
5. If context only the person has is missing, ask one concrete question. Do not proceed on assumptions.

## Rules

- Anything learned during the session that will be useful later is recorded before finishing: in the ticket report or the memory, with its source.
- When delegating to another role, pass the context it needs in the request: it does not inherit the conversation.
