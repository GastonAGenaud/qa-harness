const test = require('node:test');
const assert = require('node:assert');
const { signIn, MAX_ATTEMPTS } = require('../src/auth');

const accounts = () => new Map([['jane@example.com', { password: 'correct-horse' }]]);

test('valid credentials sign in', () => {
  assert.deepStrictEqual(signIn(accounts(), 'jane@example.com', 'correct-horse'), { ok: true });
});

test('wrong password reports attempts left', () => {
  const result = signIn(accounts(), 'jane@example.com', 'nope');
  assert.strictEqual(result.reason, 'invalid-credentials');
  assert.strictEqual(result.attemptsLeft, MAX_ATTEMPTS - 1);
});

test('the account locks after the maximum number of failed attempts', () => {
  const store = accounts();
  let result;
  for (let i = 0; i < MAX_ATTEMPTS; i++) result = signIn(store, 'jane@example.com', 'nope');
  assert.strictEqual(result.reason, 'locked');
  assert.strictEqual(signIn(store, 'jane@example.com', 'correct-horse').reason, 'locked');
});
