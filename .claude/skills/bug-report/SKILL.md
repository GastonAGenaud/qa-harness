---
name: bug-report
description: Write a defect report with evidence, steps to reproduce, expected and actual result, and classification. Use when a triage or a test ends in something that is not fixed in the test (product, environment or data), or when the person asks to report a bug, a defect or an incident found while testing.
---

# Bug report

Result: `project/bugs/<TICKET>-<topic>.md` from `templates/bug-report.md`.
The report is left ready to file. Filing it in the ticket tracker happens with the person's confirmation.

## Steps

1. **Confirm it should be reported.** Start from `investigations/<TICKET>.md` and its category. `test/framework` is not reported: it is fixed with `automate-test-case`. `product`, `environment/backend` and `data` are.
2. **Look for duplicates.** In the ticket tracker (by component, screen and error message) and in `project/gotchas.md`. If the defect is already reported, the new evidence is added to that ticket and no new one is opened.
3. **Reproduce.** Repeat the failure with the same data and note how many times it failed out of how many attempts. If it could not be reproduced, write exactly that: "seen N times, not reproduced".
4. **Gather the evidence.** Screenshot or video of the moment of failure, log or service response with its time, build or application version, environment, device or browser, and the data used, named by characteristic.
5. **Write the steps.** Numbered, from a known initial state, one action per step and with the data for each one. Someone who did not see the failure has to be able to follow them.
6. **Separate expected and actual.** The expected result cites its source: acceptance criterion, business rule or specification. The actual result describes what is seen, without interpreting it.
7. **Classify.** Category (`product`, `environment/backend` or `data`), severity with its reason, proposed priority and scope: which test cases and flows are affected or blocked.
8. **Name the destination.** Who it is reported to, according to the "Who to report to" table in `project/PROJECT.md`.
9. **Present and stop.** Show the report to the person. With their confirmation it is filed in the tracker, and the identifier it returns is noted in the report and in the ticket's report.

## Rules

- One defect per report. Two symptoms go together only if it is proven they have the same cause.
- Every claim carries evidence. What was not verified goes under "Unverified"; the cause is written only if it is proven.
- No credentials, tokens or real personal data, in the text or in screenshots: they are masked before attaching.
- Severity describes the impact on the people who use the system. Priority is proposed: whoever receives the report decides it.
- The test that found the defect is not disabled because of it. If it has to be excluded from the run while the fix happens, the person decides and applies that, with the defect ticket as reference.
