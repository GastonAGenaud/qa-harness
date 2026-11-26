---
name: risk-matrix
description: Build or update the risk matrix of a project or a delivery, with treatment actions. Use when the person asks for risks, a risk analysis, the risk section of a test plan or to prepare a steering meeting.
---

# Risk matrix

Result: `project/management/risks-<project>.md`.

## Steps

1. Gather the context: what the business does, project scope and available documents (schedule, stories, meeting notes, QA analyses).
2. Run the tailoring questionnaire: team (complete, mixed, size), stakeholder availability, approval mechanisms, pending scope, optimistic estimates, test environments and data, external dependencies.
3. List the risks with cause, event and consequence. `RSK` risks from the QA analyses come in with their reference.
4. Rate probability and impact with the person and sort by exposure.
5. Define the action, owner and review date for each relevant risk.

## Rules

- Always as a table, with every column even if some stay empty.
- A risk without evidence in the context is proposed as a question, not as a fact.
- The values and owners are confirmed by the person.
