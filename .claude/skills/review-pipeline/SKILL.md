---
name: review-pipeline
description: Analyze or tune test execution in CI/CD. Use when the person brings a red build, a slow or flaky regression, or asks to integrate a suite into the pipeline, add a job or publish reports.
---

# Review a pipeline

## Steps

1. Identify the build: job, number, parameters, commit and agent. Without CI access, ask for the log or the link.
2. Search for the symptom in `project/gotchas.md` and `knowledge/gotchas.md`.
3. Delegate the analysis to the `ci-cd` agent.
4. Classify the origin: pipeline or infrastructure, test or framework, data, environment, or product. If it is a failing test, continue with `triage-failure`.
5. If the pipeline has to change: report in `investigations/<TICKET>.md`, the person's approval, branch and pull request.
6. Validate with a run and cite the build that proves it.

## Rules

- No job is triggered, cancelled or deleted without confirmation.
- Secrets are named by their credential identifier. They are not printed.
