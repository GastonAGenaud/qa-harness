// Sign-in for the fictional Acme Shop. Accounts lock after too many failed attempts.
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

function signIn(accounts, email, password, now = new Date()) {
  const account = accounts.get(email);
  if (!account) return { ok: false, reason: 'invalid-credentials' };
  if (account.lockedUntil && account.lockedUntil > now) return { ok: false, reason: 'locked', until: account.lockedUntil };
  if (account.password !== password) {
    account.failedAttempts = (account.failedAttempts || 0) + 1;
    if (account.failedAttempts >= MAX_ATTEMPTS) {
      account.lockedUntil = new Date(now.getTime() + LOCK_MINUTES * 60 * 1000);
      return { ok: false, reason: 'locked', until: account.lockedUntil };
    }
    return { ok: false, reason: 'invalid-credentials', attemptsLeft: MAX_ATTEMPTS - account.failedAttempts };
  }
  account.failedAttempts = 0;
  account.lockedUntil = null;
  return { ok: true };
}

module.exports = { signIn, MAX_ATTEMPTS, LOCK_MINUTES };
