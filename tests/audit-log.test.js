#!/usr/bin/env node
// Audit log and metrics: chain integrity, tampering, concurrent writers, what the hook records and the console commands.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn, spawnSync } = require('child_process');
const journal = require('../.claude/hooks/audit-log');
const approvals = require('../.claude/hooks/approvals');
const guardrails = require('../bin/guardrails');
const { summarize } = require('../bin/metrics');

const HARNESS = path.join(__dirname, '..');
const HOOK = path.join(HARNESS, '.claude', 'hooks', 'guard.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-audit-log-'));
const results = [];
const check = (name, actual, expected) => results.push([name, actual === expected, `${actual} (expected ${expected})`]);

function workspace(name) {
  const root = path.join(tmp, name);
  for (const dir of ['project', 'investigations', 'repos']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  return root;
}
const raw = (root) => fs.readFileSync(journal.journalFile(root), 'utf8');
const rewrite = (root, change) => fs.writeFileSync(journal.journalFile(root), change(raw(root).trimEnd().split('\n')).join('\n') + '\n');
const entry = (detail) => ({ type: 'block', rule: 'clean-commits', tool: 'Bash', ticket: 'DEMO-1', detail });

async function main() {
  const chain = workspace('chain');
  check('a folder without an audit log verifies empty', `${journal.verify(chain).ok}/${journal.verify(chain).lines}`, 'true/0');
  check('append a record', journal.append(chain, entry('bulk git add')), true);
  journal.append(chain, entry('second   line\nwith a break and ' + 'x'.repeat(400)));
  journal.append(chain, { type: 'confirm', rule: 'external-writes', tool: 'mcp__tracker__addComment', detail: 'addComment' });
  const [first, second, third] = journal.read(chain);
  check('the first line starts from the chain origin', first.previous, '0'.repeat(64));
  check('each line carries the hash of the previous one', `${second.previous === first.hash}/${third.previous === second.hash}`, 'true/true');
  check('local date and time', /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/.test(first.date), true);
  check('type, rule, tool and ticket', `${first.type}/${first.rule}/${first.tool}/${first.ticket}`, 'block/clean-commits/Bash/DEMO-1');
  check('the detail stays on one line and bounded', `${/\n/.test(second.detail)}/${second.detail.length}`, 'false/200');
  check('without a ticket it is null', third.ticket, null);
  check('the intact chain verifies', `${journal.verify(chain).ok}/${journal.verify(chain).lines}`, 'true/3');
  check('--since filter with a future date', journal.read(chain, { since: '2999-01-01' }).length, 0);
  check('--since filter with a past date', journal.read(chain, { since: '2000-01-01' }).length, 3);

  const original = raw(chain);
  rewrite(chain, (lines) => lines.map((line, index) => (index === 1 ? line.replace('second', 'SECOND') : line)));
  check('editing a line is noticed', `${journal.verify(chain).ok}/${journal.verify(chain).errors[0].line}`, 'false/2');
  fs.writeFileSync(journal.journalFile(chain), original);
  rewrite(chain, (lines) => {
    const { hash, ...content } = { ...JSON.parse(lines[1]), detail: 'rewritten with its hash recomputed' };
    const forged = { ...content, hash: require('crypto').createHash('sha256').update(JSON.stringify(content)).digest('hex') };
    return [lines[0], JSON.stringify(forged), lines[2]];
  });
  check('editing a line and recomputing its hash breaks the link of the next one', `${journal.verify(chain).ok}/${journal.verify(chain).errors[0].line}`, 'false/3');
  fs.writeFileSync(journal.journalFile(chain), original);
  rewrite(chain, (lines) => [lines[0], lines[2]]);
  check('deleting a middle line is noticed', journal.verify(chain).ok, false);
  fs.writeFileSync(journal.journalFile(chain), original);
  rewrite(chain, (lines) => [lines[1], lines[0], lines[2]]);
  check('changing the order is noticed', journal.verify(chain).ok, false);
  fs.writeFileSync(journal.journalFile(chain), original);
  const lastHash = journal.verify(chain).lastHash;
  rewrite(chain, (lines) => lines.slice(0, 2));
  check('removing the end leaves a valid chain, but changes the last hash', `${journal.verify(chain).ok}/${journal.verify(chain).lastHash === lastHash}`, 'true/false');
  fs.writeFileSync(journal.journalFile(chain), original.trimEnd());
  journal.append(chain, entry('after a line without a line break'));
  check('a line without a final break does not stick to the next', `${journal.read(chain).length}/${journal.verify(chain).ok}`, '4/true');

  const busy = workspace('concurrent');
  const writer = `const j = require(${JSON.stringify(path.join(HARNESS, '.claude', 'hooks', 'audit-log.js'))}); for (let i = 0; i < 10; i++) j.append(${JSON.stringify(busy)}, { type: 'block', rule: 'tests-active', tool: 'Edit', detail: 'writer ' + process.pid });`;
  await Promise.all(Array.from({ length: 8 }, () => new Promise((resolve) => spawn(process.execPath, ['-e', writer], { stdio: 'ignore' }).on('exit', resolve))));
  check('eight processes at once do not break the chain', `${journal.verify(busy).ok}/${journal.verify(busy).lines}`, 'true/80');

  const blocked = workspace('no-write');
  fs.rmSync(path.join(blocked, 'project'), { recursive: true });
  fs.writeFileSync(path.join(blocked, 'project'), 'not a folder');
  check('if it cannot write, it returns false and does not throw', journal.append(blocked, entry('x')), false);

  const root = workspace('hook');
  const app = path.join(root, 'repos', 'app');
  execFileSync('git', ['init', '-q', '-b', 'DEMO-123-login', app]);
  fs.writeFileSync(path.join(app, 'LoginTest.java'), '@Test\nvoid login() {}\n');
  const hook = (tool, input, target = root) => spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ tool_name: tool, cwd: target, tool_input: input }), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: target } });
  const last = () => journal.read(root).pop() || {};
  hook('Read', { file_path: path.join(root, 'project', 'gotchas.md') });
  hook('Bash', { command: 'git -C repos/app add LoginTest.java' });
  check('what passes is not recorded', fs.existsSync(journal.journalFile(root)), false);
  hook('Bash', { command: 'cd repos/app && git add .' });
  check('a block is recorded with type, rule and tool', `${last().type}/${last().rule}/${last().tool}/${last().detail}`, 'block/clean-commits/Bash/bulk git add');
  hook('mcp__tracker__addCommentToIssue', {});
  check('a confirmation request is recorded', `${last().type}/${last().rule}/${last().tool}`, 'confirm/external-writes/mcp__tracker__addCommentToIssue');
  hook('Edit', { file_path: path.join(app, 'LoginTest.java'), old_string: '@Test', new_string: '@Test // tweak' });
  check('the block for a missing report carries the ticket and the reason', `${last().rule}/${last().ticket}/${last().detail}`, 'report-first/DEMO-123/report: no-report');
  hook('Edit', { file_path: path.join(app, 'LoginTest.java'), old_string: '@Test', new_string: '@Ignore\n@Test' });
  hook('Bash', { command: 'PGPASSWORD=secret-key-123 psql "$DB" -c "update users set locked = false where document = 30111222"' });
  check('the block of a SQL write is recorded', last().rule, 'read-only-data');
  check('the audit log does not keep the command or its values', /secret-key|30111222|users|@Ignore/.test(raw(root)), false);
  const before = journal.read(root).length;
  check('the agent does not edit the audit log', hook('Edit', { file_path: journal.journalFile(root), old_string: 'block', new_string: 'pass' }).status, 2);
  check('the agent does not delete the audit log', hook('Bash', { command: 'rm -f project/audit-log.jsonl' }).status, 2);
  check('the agent does not empty the audit log', hook('Bash', { command: ': > project/audit-log.jsonl' }).status, 2);
  check('those attempts are recorded too', `${journal.read(root).length - before}/${last().rule}`, '3/protected-audit-log');
  check('reading the audit log through the console is allowed', hook('Bash', { command: 'node bin/qa.js log --since 2026-11-01' }).status, 0);
  check('the audit log written by the hook verifies', journal.verify(root).ok, true);

  const stuck = workspace('hook-no-write');
  fs.mkdirSync(journal.journalFile(stuck));
  const decided = hook('Bash', { command: 'git add -A' }, stuck);
  check('if the audit log cannot be written, the hook blocks anyway', `${decided.status}/${/bulk git add/.test(decided.stderr)}`, '2/true');
  check('and asks anyway', /"permissionDecision":"ask"/.test(hook('mcp__tracker__addCommentToIssue', {}, stuck).stdout), true);

  fs.copyFileSync(path.join(HARNESS, 'catalog.json'), path.join(root, 'catalog.json'));
  fs.writeFileSync(path.join(root, 'project', 'config.json'), '{}');
  guardrails.toggle(root, 'protected-branches', false);
  check('turning a guardrail off is recorded', `${last().type}/${last().rule}/${last().action}/${last().tool}`, 'guardrail/protected-branches/off/cli');
  guardrails.toggle(root, 'protected-branches', true);
  guardrails.add(root, 'no-publish', { applies: 'command', pattern: 'npm\\s+publish', message: 'Packages are not published' });
  check('adding a custom guardrail is recorded', `${last().rule}/${last().action}`, 'no-publish/add');
  check('the plain-text guardrail log is kept', fs.readFileSync(path.join(root, 'project', 'guardrails.log'), 'utf8').trim().split('\n').length, 3);
  fs.writeFileSync(path.join(root, 'investigations', 'DEMO-123.md'), '# DEMO-123\n\nStatus: draft\n\nProposal.\n');
  approvals.approve(root, 'DEMO-123', 'Jane Doe');
  check('an approval is recorded with the person', `${last().type}/${last().action}/${last().ticket}/${last().person}`, 'approval/approve/DEMO-123/Jane Doe');
  fs.appendFileSync(path.join(root, 'investigations', 'DEMO-123.md'), 'Later change.\n');
  hook('Edit', { file_path: path.join(app, 'LoginTest.java'), old_string: '@Test', new_string: '@Test // tweak' });
  approvals.approve(root, 'DEMO-123', 'Jane Doe');
  approvals.revoke(root, 'DEMO-123', 'Jane Doe');
  check('an unapproval is recorded', `${last().type}/${last().action}`, 'approval/unapprove');
  check('the whole chain verifies', journal.verify(root).ok, true);

  const data = summarize(journal.read(root));
  check('metrics: total blocks', data.blocks.total, 8);
  check('metrics: blocks by rule', `${data.blocks.byRule['report-first']}/${data.blocks.byRule['protected-audit-log']}/${data.blocks.byRule['tests-active']}`, '3/3/undefined');
  check('metrics: blocks by day', Object.values(data.blocks.byDay).reduce((sum, count) => sum + count, 0), 8);
  check('metrics: blocks by tool', `${data.blocks.byTool.Bash}/${data.blocks.byTool.Edit}`, '4/4');
  check('metrics: report-first reasons', `${data.blocks.reportFirstByReason['no-report']}/${data.blocks.reportFirstByReason.modified}`, '2/1');
  check('metrics: confirmation requests', `${data.confirms.total}/${data.confirms.byRule['external-writes']}`, '1/1');
  check('metrics: approvals, re-approvals and unapprovals', `${data.approvals.approved}/${data.approvals.reports}/${data.approvals.reapprovals}/${data.approvals.unapproved}`, '2/1/1/1');
  check('metrics: reports changed after approval', data.approvals.reportsModifiedAfter, 1);
  check('metrics: approvals by person', data.approvals.byPerson['Jane Doe'], 2);
  check('metrics: guardrail changes', `${data.guardrails.changes}/${data.guardrails.byAction.off}/${data.guardrails.byAction.add}`, '3/1/1');
  check('metrics: no records invents nothing', `${summarize([]).events}/${summarize([]).blocks.total}/${summarize([]).since}`, '0/0/');

  const demo = require('../bin/demo').create(HARNESS, path.join(tmp, 'demo'));
  const person = { ...process.env, QA_HARNESS_HOME: demo.home };
  delete person.CLAUDECODE;
  const cli = (env, ...args) => spawnSync(process.execPath, [path.join(demo.destination, 'bin', 'qa.js'), ...args], { env, encoding: 'utf8' });
  const json = (run) => {
    try {
      return JSON.parse(run.stdout);
    } catch {
      return null;
    }
  };
  check('console: empty audit log', json(cli(person, 'log', '--json')).length, 0);
  cli({ ...person, CLAUDECODE: '1' }, 'approve', 'DEMO-101');
  cli(person, 'approve', 'DEMO-101');
  cli(person, 'guardrails', 'off', 'protected-branches');
  const listed = json(cli(person, 'log', '--json')) || [];
  check('console: the approval attempt from an agent, the approval and the guardrail', listed.map((record) => `${record.type}:${record.rule}`).join(' '), 'block:human-approval approval:human-approval guardrail:protected-branches');
  check('console: log as text', /approval.+DEMO-101.+Jane Doe/.test(cli(person, 'log').stdout), true);
  check('console: --since with an invalid format', cli(person, 'log', '--since', 'yesterday').status, 1);
  check('console: --since filters', json(cli(person, 'log', '--since', '2999-01-01', '--json')).length, 0);
  check('console: verify an intact chain', `${cli(person, 'log', 'verify').status}/${json(cli(person, 'log', 'verify', '--json')).lines}`, '0/3');
  const numbers = json(cli(person, 'metrics', '--json')) || { blocks: {}, approvals: {}, guardrails: {}, integrity: {} };
  check('console: metrics', `${numbers.events}/${numbers.blocks.total}/${numbers.approvals.approved}/${numbers.guardrails.changes}/${numbers.integrity.ok}`, '3/1/1/1/true');
  check('console: metrics as text', /Blocks.+1[\s\S]+Approvals.+1[\s\S]+Audit log intact/.test(cli(person, 'metrics').stdout), true);
  const file = journal.journalFile(demo.destination);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Jane Doe', 'John Roe'));
  const broken = cli(person, 'log', 'verify');
  check('console: verifying an altered audit log fails and names the line', `${broken.status}/${/line 2/.test(broken.stdout)}`, '1/true');
  check('console: the metrics warn that the audit log was altered', json(cli(person, 'metrics', '--json')).integrity.ok, false);

  fs.rmSync(tmp, { recursive: true, force: true });
  let bad = 0;
  for (const [name, ok, detail] of results) {
    if (!ok) bad++;
    console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${detail}`}`);
  }
  console.log(bad ? `\n${bad} of ${results.length} cases failed` : `\n${results.length} cases, all passing`);
  process.exitCode = bad ? 1 : 0;
}

main();
