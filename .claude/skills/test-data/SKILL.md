---
name: test-data
description: Define and obtain the data a test case needs: which characteristics the data must have, where it comes from read-only and how it is recorded without real personal data. Use when a test case needs a user, an account or a record in a particular state, when a test fails because of data, or when the person asks to find or prepare test data.
---

# Test data

Result: `project/testing/<TICKET>-data.md`, with one row per data item: test case, characteristic, source, how it is obtained, whether using it consumes it and how it is replenished.
Nothing is written to any of the project's databases or environments during this skill.

## Steps

1. **Read the rules.** "Project rules" in `project/PROJECT.md`, `project/gotchas.md` and the memory: `node bin/qa.js memory search data <module>`.
2. **Define the data by its characteristics.** For each test case in `project/testing/<TICKET>-cases.md` (`test_data` and `placeholders` columns): which attributes it needs, in which environment, and whether the test only reads it or modifies it. Example: "active account with two failed attempts".
3. **Look for what already exists.** Fixtures, data factories, queries and utilities in `repos/`, and test users already documented. Reuse before creating.
4. **Choose the source, in this order.**
   1. Synthetic data the test itself creates and cleans up through the application or its API.
   2. Existing data in the test environment, located with a read-only query.
   3. A request to whoever manages the data: `data` category in the "Who to report to" table.
5. **Query read-only.** Write the `SELECT` filtering by characteristic and with a row limit, show it to the person before running it against a project database, and keep the query, not its result.
6. **Record.** In `<TICKET>-data.md`, without values: the data is referenced by its name (`{active_user}`), by the environment variable or secret store where it lives, or by the query that returns it.
7. **Verify.** Run the query or the test and confirm the data meets the characteristics. Say what was verified and what was not.
8. **If the data does not exist.** It is not fabricated by writing to the database. Ask whoever is responsible or report it as `data` with the `bug-report` skill.

## Rules

- Read-only on the project's databases and environments. A write is authorized and run by the person; the hook blocks the agent.
- No real personal data: no names, IDs, emails, phone numbers or account numbers in test cases, reports, commits or chat. If a query returns them, work with the internal identifier and mask the rest.
- Test user credentials are not written down: name the key and where it is.
- Data is named by characteristic, as in the test suite.
- Shared data that the test modifies is restored at the end, or the test uses its own.
