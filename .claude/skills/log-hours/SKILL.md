---
name: log-hours
description: Review, propose or log worked hours in the configured timesheet provider (Jira worklogs or Redmine). Use when the person asks to log, complete, review or check their hours, worklogs or the timesheet of a period, or asks which issue to log against.
---

# Log hours

By default this skill **reviews and proposes**. It only writes when the person confirms a concrete proposal.

## Steps

1. **Rules.** `node bin/qa.js config`: the global provider (`timesheet.provider`: `jira`, `redmine` or `none`), the project's hours provider, hours per day, fixed tickets and holidays. "Hours" section of `project/PROJECT.md`.
2. **Period.** If the person does not say: the current month up to today.
3. **What is already logged.**
   - Jira: worklogs through the Atlassian MCP connector, with the person's session.
   - Redmine: `node bin/qa.js timesheet hours --since YYYY-MM-DD --until YYYY-MM-DD`.
4. **Proposal.** `node bin/qa.js hours --since ... --until ...` splits each working day according to that day's commits and reports.
5. **Difference.** Show only what is missing: day, destination, hours and entry text. Ask about days with no recorded activity.
6. **Write.** With the person's confirmation, entry by entry, then read the system again to verify the total.

## Redmine: which issue each hour goes to

The issue, project and activity change with the project, the role and the board. They are resolved in this order:

1. **Memory.** `node bin/qa.js memory search redmine issue`. If a choice is already recorded for this project or task type, use it and tell the person which one it is.
2. **Context.** `node bin/qa.js timesheet issues` (the ones assigned to the person) and, if needed, `--search <project or ticket keyword>`. Activities come from `node bin/qa.js timesheet activities [--project <id>]`.
3. **Ask.** If there is more than one candidate or none, show the options to the person and let them choose. Do not pick by similarity.
4. **Remember.** Record the choice so the question is not asked again:
   `node bin/qa.js memory add --scope project --type decision --title "Redmine: issue for <task type>" --source "chosen by the person on YYYY-MM-DD" --text "Issue #N, activity <id and name>, project <name>."`
5. **Log.** `node bin/qa.js timesheet log --issue N --date YYYY-MM-DD --hours H --activity ID --comment "..."` shows the proposal; with `--confirm` it records it.

If the answer is `no-key`, the person runs `node bin/qa.js timesheet connect` in their terminal. If it is `key-rejected`, the account may be locked: that is solved through the organization's IT support, not from the harness.

## Rules

- Always confirm with the person before writing: no entry is created, edited or deleted without an explicit yes on that exact proposal.
- The API key belongs to the person: the agent does not ask for it, read it or write it.
- Never duplicate an entry or log weekends or holidays.
- Never invent a day's task: it comes from real activity or the person says it.
- Every write asks for confirmation (the hook requires it).
- The result is reported with numbers: hours there were, hours logged and period total.
