# <Title: what is achieved when done>

Type: runbook | playbook
Scope: org | project
Last verified: YYYY-MM-DD — <who> — <how: run end to end, run partially or built from the source without running>
Source: <where each step comes from: file:line, official documentation, ticket or report>

Copy to `knowledge/runbooks/<id>.md` if it is generic to the team or a tool, or to `project/runbooks/<id>.md` if it depends on the project. Add the line to the `INDEX.md` of the same scope and delete this line.

## Purpose and when to use it
What it solves and in which situation it is followed. When it does not apply and what to follow instead.

## Preconditions and access
- Tools and minimum versions:
- Access (VPN, permissions, accounts): name the key and the file or variable where it lives, never its value.
- Expected initial state:
- Approvals needed (approved report, the person's confirmation before touching a project system):

## Steps
1. **<Action>.**
   - Command or action: `<command>`
   - Verification: what has to be seen to consider the step good (output, state or screen).
2. **<Action>.**
   - Command or action:
   - Verification:

## If it fails
| Step | Symptom | What to do |
|---|---|---|
| N | what is seen | diagnosis or detour; if it is not solved, who to escalate to |

## Rollback
How to return to the initial state, step by step, and how to verify it was reached. If a step cannot be undone, say which one and confirm with the person before running it.

## Unverified
What the procedure assumes and nobody has checked yet. Remove it from here when someone verifies it and update "Last verified".

## History
- YYYY-MM-DD — <who> — <what changed and why>
