---
name: quality-status
description: Build the quality status or the QA progress report of a project or a period. Use when the person asks for a QA report, test progress, regression metrics or a summary for a steering meeting or for the stakeholders.
---

# Quality status

Result: `project/management/status-YYYY-MM-DD.md`.

## Steps

1. Define the period, scope and audience (team, lead, stakeholders).
2. Gather the data and note its source: tracker tickets, CI runs, reports, `investigations/` and coverage sheets in `project/testing/`.
3. Build the sections: progress against the plan, coverage (covered, partial and uncovered RFs), run results, open failures by category (`test/framework`, `data`, `environment/backend`, `product`), risks and blockers, and next steps.
4. Separate the facts from the reading made of them.
5. Present the draft to the person. It is not sent or published.

## Rules

- No number without a source. If it could not be measured, say so.
- A trend needs at least two comparable measurements.
- The report is about deliverables and results, not about people.
