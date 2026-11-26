---
name: test-plan
description: Build or update a test plan for a release, an epic or a project. Use when the person asks for a test plan, a testing strategy, the scope of a regression or the exit criteria of a delivery.
---

# Test plan

Result: `project/plans/<name>.md` from `templates/test-plan.md`, at `Status: draft`.

## Steps

1. Define the scope with the person: which delivery, which tickets it includes and its date.
2. Read the tickets in scope and the reports and test cases that already exist in `investigations/` and `project/testing/`.
3. List the risks and order them by probability and impact. The testing order comes from there.
4. Define the strategy per level (smoke, regression, new functionality, non-functional): what is automated, what is manual and where it runs.
5. Write down environments, versions and data needed, with what is still missing.
6. Write measurable entry, exit and suspension criteria.
7. Leave blank and marked what the person has to confirm (dates, owners).

## Rules

- Detailed work is delegated to the `test-designer` agent.
- The plan's metrics come from existing data (runs, reports). No percentages are estimated without a source.
