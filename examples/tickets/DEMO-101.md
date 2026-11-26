# DEMO-101 · Lock the account after 3 failed sign-in attempts

Type: story · Project: Acme Shop (fictional) · Reporter: Jane Doe

## Story
As a customer, I want my account to lock after 3 failed sign-in attempts,
so that nobody can guess my password by trying many times.

## Acceptance criteria
1. After the 3rd consecutive wrong password, the account is locked for 15 minutes.
2. While locked, even the correct password is rejected and the message says when it unlocks.
3. A successful sign-in before the 3rd failure resets the counter.
4. The lock is per account, not per device.

## Notes
- Today the limit is 5 (`src/auth.js`, `MAX_ATTEMPTS`).
- The smoke scenario "Successful sign in" must keep passing.
