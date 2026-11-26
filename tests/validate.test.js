#!/usr/bin/env node
// Checks the validator against the worked example and against broken variants of it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { validate } = require('../bin/validate');

const examples = path.join(__dirname, 'fixtures');
const read = (name) => fs.readFileSync(path.join(examples, name), 'utf8');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-validate-'));

function errorsOf(kind, mutate) {
  const analysis = kind === 'analysis' ? mutate(read('DEMO-101-analysis.md')) : read('DEMO-101-analysis.md');
  const suite = kind === 'cases' ? mutate(read('DEMO-101-cases.md')) : read('DEMO-101-cases.md');
  fs.writeFileSync(path.join(dir, 'X-1-analysis.md'), analysis);
  fs.writeFileSync(path.join(dir, 'X-1-cases.md'), suite);
  return validate(path.join(dir, `X-1-${kind}.md`)).errors;
}

const same = (text) => text;
const cases = [
  ['the sample analysis passes', 'analysis', same, null],
  ['the sample suite passes', 'cases', same, null],
  ['requirement without evidence', 'analysis', (t) => t.replace(/\| MUST \| \[DEMO-101 \| confidence=0\.95[^\n]+/, '| MUST | |'), /RF-001 has no evidence/],
  ['identifier with a gap', 'analysis', (t) => t.replace('| SCN-003 |', '| SCN-005 |'), /SCN-005 \(expected SCN-003\)/],
  ['required RF without scenario', 'analysis', (t) => t.replace('| SCN-001 | RF-001 |', '| SCN-001 | RF-002 |'), /RF-001 is MUST and has no scenario/],
  ['invalid final status', 'analysis', (t) => t.replace('| final_status | ANALYZED |', '| final_status | OK |'), /invalid final_status/],
  ['test case without trace', 'cases', (t) => t.replace(/\| RF-002 \| \| SCN-002 \|/, '| | | |'), /TC-002 does not trace/],
  ['trace to a requirement that does not exist', 'cases', (t) => t.replace(/\| RF-002 \| \| SCN-002 \|/, '| RF-009 | | SCN-002 |'), /RF-009, which is not in the analysis/],
  ['incomplete RTM', 'cases', (t) => t.replace(/\| RF-002 \| Lockout[^\n]+\n/, ''), /RTM: RF-002 is missing/],
  ['inflated coverage', 'cases', (t) => t.replace('| rf_covered | 1 |', '| rf_covered | 2 |'), /rf_covered says 2 and the RTM gives 1/],
  ['step without expected result', 'cases', (t) => t.replace('| The account home is shown | RF-001', '| | RF-001'), /the expected result is missing/],
  ['action that is not an imperative', 'cases', (t) => t.replace('| Confirm the sign in |', '| The user confirms the sign in |'), /must start with an imperative verb/],
  ['action in a conjugated form', 'cases', (t) => t.replace('| Confirm the sign in |', '| Confirmed the sign in |'), /must start with an imperative verb/],
];

let failed = 0;
for (const [name, kind, mutate, expected] of cases) {
  const errors = errorsOf(kind, mutate);
  const ok = expected ? errors.some((error) => expected.test(error)) : errors.length === 0;
  if (!ok) failed++;
  console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${errors.join(' | ') || 'no errors'}`}`);
}
fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${cases.length} cases failed` : `\n${cases.length} cases, all passing`);
process.exit(failed ? 1 : 0);
