---
name: sync-test-cases
description: Push the suite in project/testing/<TICKET>-cases.md to the project's test management tool (Xray, Zephyr, TestRail or another), without duplicates and with confirmation before every write. Use when the person has already reviewed the test cases and they have to be loaded or updated in the tool, or when checking whether the tool and the suite say the same thing.
---

# Sync test cases with the test management tool

Result: the test cases in the project's tool and `project/testing/<TICKET>-sync.md`, with one row per test case: `tc_id`, identifier in the tool, action and date.

## Steps

1. **Check the prerequisites.** `node bin/qa.js validate project/testing/<TICKET>-cases.md` passes and the person approved the test cases. If not, `design-test-cases` applies.
2. **Read how the project works.** `project/PROJECT.md`: test management tool, project, test type, folders, labels and required fields. Anything missing is asked and written down there with the person.
3. **Read what is already loaded.** Read-only: the test cases linked to the ticket, found by the identifier recorded in `<TICKET>-sync.md` and, if there is no record, by title.
4. **Build the field map.** Each suite column with its tool field: title, preconditions, steps with action and expected result, priority, type and link to the ticket or the requirement. A pending placeholder is loaded as a visible pending item, not as data.
5. **Present the plan.** For each `tc_id`: create, update (with the fields that change) or unchanged. Test cases in the tool that are not in the suite are reported; they are not touched.
6. **Write one test case at a time.** Before each write, show what will be created or changed and wait for confirmation. If the person authorizes a batch, confirm the batch with its exact list.
7. **Record each write.** In `<TICKET>-sync.md`, as soon as the tool returns the identifier. That record is what prevents duplicates on the next sync.
8. **Verify.** Read back from the tool and compare with the suite: number of test cases, steps per test case and links. Report with numbers.
9. **No connector or no write permission.** Generate in `project/testing/` the import file the tool accepts and hand it over: the person does the import.

## Rules

- The harness suite is the source: a change is made in `<TICKET>-cases.md`, validated and then synced.
- If a test case changed in the tool and not in the suite, show the difference and let the person decide which one wins. Nothing is overwritten.
- A test case in the tool is never deleted or archived from the agent.
- Every write is confirmed: the hook asks on every connector call. If one fails, stop and report; do not retry in a loop.
- No real personal data or credentials in what is loaded.
- This skill loads test case definitions. It does not record executions or results.
