#!/usr/bin/env node
// Approval bound to content: the library against a throwaway folder, then the console and the hook inside a demo instance.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const api = require('../.claude/hooks/approvals');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-approvals-'));
const results = [];
const check = (name, actual, expected) => results.push([name, actual === expected, `${actual} (expected ${expected})`]);

const root = path.join(tmp, 'loose');
fs.mkdirSync(path.join(root, 'investigations'), { recursive: true });
const file = (ticket) => path.join(root, 'investigations', `${ticket}.md`);
const registry = () => JSON.parse(fs.readFileSync(api.registryFile(root), 'utf8')).approvals;
const body = '# DEMO-1 — Sign in\n\nStatus: draft\nType: ticket\n\n## Proposal\nFix the wait.\n';

check('no report', api.check(root, 'DEMO-1').state, 'no-report');
check('approving a report that does not exist', api.approve(root, 'DEMO-1', 'Jane Doe').code, 'no-report');
fs.writeFileSync(file('DEMO-1'), body);
check('draft report', api.check(root, 'DEMO-1').state, 'draft');
fs.writeFileSync(file('DEMO-1'), body.replace('draft', 'ready'));
check('"Status: ready" by hand is not an approval', api.check(root, 'DEMO-1').state, 'unregistered');
fs.writeFileSync(file('DEMO-1'), body);
check('approving without a configured person', api.approve(root, 'DEMO-1', '').code, 'no-person');
check('a ticket with a path is not accepted', api.approve(root, '../DEMO-1', 'Jane Doe').code, 'no-ticket');

const first = api.approve(root, 'DEMO-1', 'Jane Doe');
check('approve', first.code, 'approved');
check('the report is left at "Status: ready"', api.stateOf(fs.readFileSync(file('DEMO-1'), 'utf8')), 'ready');
check('the registry keeps ticket, hash and person', `${registry()['DEMO-1'].ticket}/${registry()['DEMO-1'].hash.length}/${registry()['DEMO-1'].person}`, 'DEMO-1/64/Jane Doe');
check('the date is local, with its offset', /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/.test(registry()['DEMO-1'].date), true);
check('approved report', api.check(root, 'DEMO-1').state, 'approved');
check('approving twice does not change the registry', api.approve(root, 'DEMO-1', 'John Roe').code, 'no-changes');
check('the registry keeps who approved', registry()['DEMO-1'].person, 'Jane Doe');

const approved = fs.readFileSync(file('DEMO-1'), 'utf8');
fs.writeFileSync(file('DEMO-1'), approved.replace(/\n/g, '\r\n'));
check('changing line endings does not void the approval', api.check(root, 'DEMO-1').state, 'approved');
fs.writeFileSync(file('DEMO-1'), approved.replace('Fix the wait.', 'Fix the wait and the payment flow.'));
check('the report changed after approval', api.check(root, 'DEMO-1').state, 'modified');
check('the message says what happened and how to solve it', /changed after it was approved \(Jane Doe, .+approve again.+approve DEMO-1/.test(api.explain('DEMO-1', api.check(root, 'DEMO-1'))), true);
fs.writeFileSync(file('DEMO-1'), approved);
check('back to the approved content, the approval is valid', api.check(root, 'DEMO-1').state, 'approved');
fs.writeFileSync(file('DEMO-1'), approved.replace('Fix the wait.', 'Fix the wait and the payment flow.'));
check('approving again after a change', api.approve(root, 'DEMO-1', 'Jane Doe').previous, 'modified');
check('the new approval covers the new content', api.check(root, 'DEMO-1').state, 'approved');

fs.writeFileSync(file('DEMO-2'), '# DEMO-2 — No status line\n\n## Proposal\nNothing.\n');
check('approving a report without a status line adds it', api.approve(root, 'DEMO-2', 'Jane Doe').code, 'approved');
check('the line goes under the title', fs.readFileSync(file('DEMO-2'), 'utf8').startsWith('# DEMO-2 — No status line\n\nStatus: ready\n'), true);
check('approving another report keeps the previous ones', Object.keys(registry()).sort().join(','), 'DEMO-1,DEMO-2');

check('unapprove', api.revoke(root, 'DEMO-1').code, 'unapproved');
check('the report goes back to draft', api.check(root, 'DEMO-1').state, 'draft');
check('the registry no longer has the approval', registry()['DEMO-1'], undefined);
check('unapproving what was not approved', api.revoke(root, 'DEMO-1').code, 'not-approved');

fs.writeFileSync(api.registryFile(root), '{ broken');
check('with a broken registry no report counts as approved', api.check(root, 'DEMO-2').state, 'unregistered');
check('with a broken registry nothing is approved on top', api.approve(root, 'DEMO-2', 'Jane Doe').code, 'invalid-registry');

const demo = require('../bin/demo').create(path.join(__dirname, '..'), path.join(tmp, 'demo'));
const person = { ...process.env, QA_HARNESS_HOME: demo.home };
delete person.CLAUDECODE;
const cli = (env, ...args) => spawnSync(process.execPath, [path.join(demo.destination, 'bin', 'qa.js'), ...args, '--json'], { env, encoding: 'utf8' });
const json = (run) => {
  try {
    return JSON.parse(run.stdout);
  } catch {
    return {};
  }
};
const hook = (input) => spawnSync(process.execPath, [path.join(demo.destination, '.claude', 'hooks', 'guard.js')], {
  input: JSON.stringify({ tool_name: 'Edit', cwd: demo.destination, tool_input: input }),
  encoding: 'utf8',
  env: { ...person, CLAUDE_PROJECT_DIR: demo.destination },
});
const edit = { file_path: path.join(demo.destination, 'repos', 'acme-shop', 'e2e', 'sign-in.spec.ts'), old_string: "'Sign in'", new_string: "'Log in'" };
const demoReport = path.join(demo.destination, 'investigations', 'DEMO-101.md');
const stateOf = () => json(cli(person, 'status'))[0] || {};

check('demo: the hook blocks with a draft report', hook(edit).status, 2);
check('demo: approving from an agent session is refused', json(cli({ ...person, CLAUDECODE: '1' }, 'approve', 'DEMO-101')).code, 'agent-session');
check('demo: the refusal does not change the report', stateOf().approval, 'draft');
const run = cli(person, 'approve', 'DEMO-101');
check('demo: approving from the person terminal', `${run.status}/${json(run).code}/${json(run).person}`, '0/approved/Jane Doe');
check('demo: status shows approved and who approved', `${stateOf().approval}/${stateOf().approvedBy}`, 'approved/Jane Doe');
check('demo: the hook allows editing with an approved report', hook(edit).status, 0);
fs.appendFileSync(demoReport, '\nNew scope, added later.\n');
check('demo: status tells approved from modified afterwards', stateOf().approval, 'modified');
check('demo: the status line warns', /1 to approve again/.test(spawnSync(process.execPath, [path.join(demo.destination, 'bin', 'qa.js'), 'status', '--line'], { env: person, encoding: 'utf8' }).stdout), true);
check('demo: context tells approved from modified afterwards', (json(cli(person, 'context')).reports || [{}])[0].approval, 'modified');
check('demo: the hook blocks again and explains', /changed after it was approved/.test(hook(edit).stderr), true);
check('demo: approve again', json(cli(person, 'approve', 'DEMO-101')).previous, 'modified');
check('demo: unapprove', `${json(cli(person, 'unapprove', 'DEMO-101')).code}/${stateOf().approval}`, 'unapproved/draft');
check('demo: approving a ticket without a report fails', cli(person, 'approve', 'DEMO-999').status, 1);

fs.rmSync(tmp, { recursive: true, force: true });
let bad = 0;
for (const [name, ok, detail] of results) {
  if (!ok) bad++;
  console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${detail}`}`);
}
console.log(bad ? `\n${bad} of ${results.length} cases failed` : `\n${results.length} cases, all passing`);
process.exitCode = bad ? 1 : 0;
