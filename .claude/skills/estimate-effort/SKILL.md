---
name: estimate-effort
description: Estimate the testing or automation effort for a given scope. Use when the person asks for an estimate, QA hours for a proposal or an enhancement, or sizing the automation of a module.
---

# Estimate effort

Result: `project/management/estimate-<scope>.md`.

## Steps

1. Gather the requirements. If there is a Structured QA Analysis, start from its RFs and SCNs.
2. Break it down into atomic tasks per requirement: analysis, test case design, data and environments, manual execution, automation, pipeline integration, reporting.
3. Ask what is included: initial framework setup, regression, non-functional testing.
4. Ask whether quantity, complexity and hours should be filled in, or only the structure.
5. List the assumptions and what is left out of the estimate.

## Rules

- No table with hours is delivered unless the person explicitly asks for it.
- Every value has a basis: a similar task already done, data from `repos/` or the criterion the person gave. Without a basis, the cell stays empty.
- Open `GAP`s from the analysis are listed as estimate risks.
