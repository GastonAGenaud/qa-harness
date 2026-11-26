#!/usr/bin/env node
// Runs the guard hook against simulated tool calls in a throwaway copy of the harness layout.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const HOOK = path.join(__dirname, '..', '.claude', 'hooks', 'guard.js');
const approvals = require('../.claude/hooks/approvals');
const journal = require('../.claude/hooks/audit-log');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-guard-'));
const app = path.join(root, 'repos', 'app');
for (const dir of ['repos/app', 'investigations', 'project']) fs.mkdirSync(path.join(root, dir), { recursive: true });
execFileSync('git', ['init', '-q', '-b', 'DEMO-123-login', app]);
fs.writeFileSync(path.join(app, 'LoginTest.java'), '@Test\nvoid login() {}\n');

let lastMessage = '';
function run(tool, input) {
  const event = JSON.stringify({ tool_name: tool, cwd: root, tool_input: input });
  const result = spawnSync('node', [HOOK], { input: event, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
  lastMessage = result.stderr;
  if (result.status === 2) return 'block';
  return /"permissionDecision":"ask"/.test(result.stdout) ? 'ask' : 'pass';
}

const report = path.join(root, 'investigations', 'DEMO-123.md');
const approved = () => {
  fs.writeFileSync(report, '# DEMO-123\n\nStatus: draft\n\n## Proposal\nFix the sign-in wait.\n');
  approvals.approve(root, 'DEMO-123', 'Jane Doe');
};
const changedAfterApproval = () => fs.appendFileSync(report, 'Also change the payment flow.\n');
const edit = { file_path: path.join(app, 'LoginTest.java'), old_string: '@Test', new_string: '@Test // tweak' };
const bash = (command) => ['Bash', { command }];
const ownCommand = { id: 'no-publish', applies: 'command', pattern: 'npm\\s+publish', effect: 'block', message: 'Packages are not published from the harness' };
const ownFile = { id: 'plans-with-notice', applies: 'file', pattern: '^project/plans/', effect: 'confirm', message: 'Approved plans are changed with notice to the QA Lead' };
const off = (...ids) => ({ guardrails: { off: ids, custom: [] } });
const configFile = path.join(root, 'project', 'config.json');
const cases = [
  ['edit without a report', 'block', 'Edit', edit],
  ['edit with a draft report', 'block', 'Edit', edit, 'Status: draft\n'],
  ['edit with "Status: ready" typed by hand, no recorded approval', 'block', 'Edit', edit, 'Status: ready\n', null, /has no recorded approval/],
  ['edit with an approved report', 'pass', 'Edit', edit, approved],
  ['edit with a report modified after approval', 'block', 'Edit', edit, changedAfterApproval, null, /changed after it was approved.*approve again/],
  ['commit with a report modified after approval', 'block', ...bash("git -C repos/app commit -m 'DEMO-123: fix the sign-in wait'")],
  ['edit with the report approved again', 'pass', 'Edit', edit, approved],
  ['the agent approves its own report', 'block', 'Write', { file_path: path.join(root, 'investigations', 'DEMO-9.md'), content: 'Status: ready\n' }],
  ['the agent does not run approve', 'block', ...bash('node bin/qa.js approve DEMO-123')],
  ['the agent does not approve through the desktop layout', 'block', ...bash('herdr-app do qa-harness.approve-DEMO-123')],
  ['the agent does not type in another layout terminal', 'block', ...bash('hc send --pane 3 "node bin/qa.js approve DEMO-123"')],
  ['reading the layout status is allowed', 'pass', ...bash('herdr-app status')],
  ['the agent does not run unapprove', 'block', ...bash('cd /tmp && node /harness/bin/qa.js unapprove DEMO-123')],
  ['the agent does not edit the approvals registry', 'block', 'Write', { file_path: path.join(root, 'investigations', '.approvals.json'), content: '{}' }],
  ['the agent does not write the approvals registry by command', 'block', ...bash("node -e \"require('fs').writeFileSync('investigations/.approvals.json', '{}')\"")],
  ['reading the report status is allowed', 'pass', ...bash('node bin/qa.js status --json')],
  ['edit outside repos/', 'pass', 'Edit', { file_path: path.join(root, 'project', 'gotchas.md'), old_string: 'a', new_string: 'b' }],
  ['disable a test with @Ignore', 'block', 'Edit', { ...edit, new_string: '@Ignore\n@Test' }],
  ['leave a .only in the suite', 'block', 'Write', { file_path: path.join(app, 'login.spec.ts'), content: "it.only('signs in', () => {});\n" }],
  ['remove an existing @skip', 'pass', 'Edit', { ...edit, old_string: '@skip @smoke', new_string: '@smoke' }],
  ['git add .', 'block', ...bash('cd repos/app && git add .')],
  ['git add -A', 'block', ...bash('git -C repos/app add -A')],
  ['git add by name', 'pass', ...bash('git -C repos/app add LoginTest.java')],
  ['commit with tool attribution', 'block', ...bash("git commit -m 'x' -m 'Co-Authored-By: Claude <noreply@anthropic.com>'")],
  ['clean commit', 'pass', ...bash("git -C repos/app commit -m 'DEMO-123: fix the sign-in wait'")],
  ['push to main', 'block', ...bash('git -C repos/app push origin main')],
  ['push to a protected branch with a refspec', 'block', ...bash('cd repos/app && git push origin HEAD:develop')],
  ['push of the ticket branch', 'pass', ...bash('git -C repos/app push -u origin DEMO-123-login')],
  ['delete a test', 'block', ...bash('git -C repos/app rm LoginTest.java')],
  ['UPDATE on the project database', 'block', ...bash('psql "$DB" -c "update users set locked = false where id = 7"')],
  ['SELECT on the project database', 'pass', ...bash('psql "$DB" -c "select id from users where locked = false"')],
  ['MCP: read a ticket', 'pass', 'mcp__atlassian__getJiraIssue', {}],
  ['MCP: comment on a ticket', 'ask', 'mcp__atlassian__addCommentToJiraIssue', {}],
  ['MCP: log hours', 'ask', 'mcp__atlassian__addWorklogToJiraIssue', {}],
  ['a guardrail turned off stops acting', 'pass', 'Edit', edit, 'Status: draft\n', off('report-first')],
  ['human-approval off: the agent can run approve', 'pass', ...bash('node bin/qa.js approve DEMO-123'), null, off('human-approval')],
  ['human-approval off: the agent can write "Status: ready"', 'pass', 'Write', { file_path: path.join(root, 'investigations', 'DEMO-9.md'), content: 'Status: ready\n' }, null, off('human-approval')],
  ['human-approval off: the layout is still not driven by command', 'block', ...bash('herdr-app do qa-harness.guardrail-on'), null, off('human-approval')],
  ['a custom guardrail blocks a command', 'block', ...bash('npm publish'), null, { guardrails: { off: [], custom: [ownCommand] } }],
  ['a custom guardrail turned off does not act', 'pass', ...bash('npm publish'), null, { guardrails: { off: ['no-publish'], custom: [ownCommand] } }],
  ['a custom guardrail asks to confirm by file', 'ask', 'Edit', { file_path: path.join(root, 'project', 'plans', 'x.md'), old_string: 'a', new_string: 'b' }, null, { guardrails: { off: [], custom: [ownFile] } }],
  ['the agent does not turn guardrails off by command', 'block', ...bash('node bin/qa.js guardrails off report-first')],
  ['the agent does not edit the guardrail configuration', 'block', 'Edit', { file_path: path.join(root, 'project', 'config.json'), old_string: 'a', new_string: 'b' }],
  ['the agent does not rewrite the hook', 'block', 'Write', { file_path: path.join(root, '.claude', 'hooks', 'guard.js'), content: '' }],
  ['listing guardrails is allowed', 'pass', ...bash('node bin/qa.js guardrails')],
  ['reading the configuration with stderr discarded is allowed', 'pass', ...bash('grep -n agent .claude/settings.json 2>/dev/null; cat .claude/hooks/session-start.js 2>&1')],
  ['writing the configuration while discarding stderr is still blocked', 'block', ...bash('echo {} > .claude/settings.json 2>/dev/null')],
  ['redirecting over the configuration is still blocked', 'block', ...bash('echo {} 2>/dev/null > .claude/settings.json')],
  ['the agent does not edit the audit log', 'block', 'Edit', { file_path: path.join(root, 'project', 'audit-log.jsonl'), old_string: 'block', new_string: 'pass' }],
  ['the agent does not delete the audit log', 'block', ...bash('rm project/audit-log.jsonl')],
  ['reading the audit log and the metrics is allowed', 'pass', ...bash('node bin/qa.js log verify && node bin/qa.js metrics --json')],
  ['the agent does not remove the git hooks', 'block', ...bash('node bin/qa.js git-hooks remove app')],
  ['reading the git hooks is allowed', 'pass', ...bash('node bin/qa.js git-hooks status')],
  ['the agent does not disable shell isolation', 'block', ...bash('node bin/qa.js sandbox disable')],
  ['the agent does not edit the local sandbox settings', 'block', 'Write', { file_path: path.join(root, '.claude', 'settings.local.json'), content: '{"sandbox":{"enabled":false}}' }],
  ['reading shell isolation is allowed', 'pass', ...bash('node bin/qa.js sandbox status')],
  ['sync with confirmation asks for permission', 'ask', ...bash('node bin/qa.js sync --confirm')],
  ['timesheet: read hours', 'pass', ...bash('node bin/qa.js timesheet hours --since 2026-11-01')],
  ['timesheet: propose an entry', 'pass', ...bash('node bin/qa.js timesheet log --issue 10 --date 2026-11-25 --hours 7')],
  ['timesheet: logging asks to confirm', 'ask', ...bash('node bin/qa.js timesheet log --issue 10 --date 2026-11-25 --hours 7 --confirm')],
  ['timesheet: the agent does not enter the key', 'block', ...bash('node bin/qa.js timesheet connect')],
  ['timesheet: the agent does not show the key', 'block', ...bash('cat ~/.config/qa-harness/redmine.key')],
  ['timesheet: the agent does not read the key file', 'block', 'Read', { file_path: '/home/qa/.config/qa-harness/redmine.key' }],
  ['read a regular file', 'pass', 'Read', { file_path: path.join(root, 'project', 'gotchas.md') }],
];

let failed = 0;
let recorded = 0;
for (const [name, expected, tool, input, reportContent, config, message] of cases) {
  if (typeof reportContent === 'function') reportContent();
  else if (reportContent) fs.writeFileSync(report, reportContent);
  if (config) fs.writeFileSync(configFile, JSON.stringify(config));
  else fs.rmSync(configFile, { force: true });
  const actual = run(tool, input);
  const ok = actual === expected && (!message || message.test(lastMessage.replace(/\n/g, ' ')));
  if (!ok) failed++;
  if (actual !== 'pass') recorded++;
  console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name} → ${actual}${ok ? '' : ` (expected ${expected})`}`);
}
const decisions = journal.read(root).filter((entry) => entry.tool !== 'cli').length;
const chain = journal.verify(root);
const logged = decisions === recorded && chain.ok;
if (!logged) failed++;
console.log(`${logged ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} the audit log recorded every block and every confirmation request → ${decisions} of ${recorded}, chain ${chain.ok ? 'intact' : 'broken'}`);
fs.rmSync(root, { recursive: true, force: true });
console.log(failed ? `\n${failed} of ${cases.length + 1} cases failed` : `\n${cases.length + 1} cases, all passing`);
process.exit(failed ? 1 : 0);
