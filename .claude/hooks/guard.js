#!/usr/bin/env node
// PreToolUse guard for QA work: report before code, no silenced tests, read-only data, confirmed writes.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// A guard with missing parts must stop the work, not let it through.
let silenced, approvals;
try {
  ({ silenced } = require('./common'));
  approvals = require('./approvals');
} catch {
  process.stderr.write('Blocked: the harness hook is incomplete (files missing in .claude/hooks). Restore them from the harness repository.\n');
  process.exit(2);
}
let journal = null;
try {
  journal = require('./audit-log');
} catch {}

const ROOT = path.resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd());
const REPOS = path.join(ROOT, 'repos');
const REPORTS = path.join(ROOT, 'investigations');
const READY = /^Status:\s*ready\s*$/im;
const TEST_FILE = /(\.feature|Tests?\.(java|cs|kt)|\.(spec|test)\.[jt]sx?|_test\.(py|go)|test_\w+\.py|\.robot)(\s|$|["'])/;
const DB_CLIENT = /\b(sqlplus|psql|mysql|mariadb|sqlcmd|sqlite3|mongosh|snowsql|bq)\b/i;
const DB_WRITE = /\b(insert\s+into|update\s+\S+\s+set|delete\s+from|truncate\s+table|merge\s+into|drop\s+(table|database|schema|index|collection)|alter\s+table|deleteMany|updateMany|insertMany)\b/i;
const MCP_WRITE = /^(create|add|edit|update|delete|remove|transition|assign|move|upload|log|post|send|set)|worklog/i;
const CLI = String.raw`\bqa(\.js)?\s+`;
const CONFIG = readConfig();
const PROTECTED = CONFIG.protectedBranches || ['main', 'master', 'develop', 'dev'];
const GUARD_FILES = /(project[\\/]config\.json|\.claude[\\/]hooks[\\/]|\.claude[\\/]settings(\.local)?\.json)/i;
const GUARD_LOCKED = 'Blocked: the guardrail configuration is changed by the person, not by the agent (node bin/qa.js guardrails).';
const APPROVAL_FILE = /\.approvals\.json/i;
const APPROVAL_LOCKED = 'Blocked: approving a report belongs to the QA person. They record it in their terminal with "node bin/qa.js approve <TICKET>"; the agent checks the state with "node bin/qa.js status".';
const JOURNAL_FILE = /project[\\/]audit-log\.jsonl/i;
const JOURNAL_LOCKED = 'Blocked: the audit log is not edited or deleted from the agent. Read it with "node bin/qa.js log".';
let tool = '';
const off = (CONFIG.guardrails && Array.isArray(CONFIG.guardrails.off)) ? CONFIG.guardrails.off : [];
const on = (id) => !off.includes(id);
const cli = (rest) => new RegExp(CLI + rest);

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'project', 'config.json'), 'utf8'));
  } catch {
    return {};
  }
}

// The log is evidence, not a control: if it cannot be written the hook still decides.
function record(type, rule, detail, ticket) {
  try {
    if (journal) journal.append(ROOT, { type, rule, tool, ticket: ticket || null, detail });
  } catch {}
}

function block(rule, message, detail, ticket) {
  record('block', rule, detail, ticket);
  process.stderr.write(message + '\n');
  process.exit(2);
}

function ask(rule, reason, detail) {
  record('confirm', rule, detail);
  const output = { hookEventName: 'PreToolUse', permissionDecision: 'ask', permissionDecisionReason: reason };
  process.stdout.write(JSON.stringify({ hookSpecificOutput: output }));
  process.exit(0);
}

function isInside(dir, target) {
  const rel = path.relative(dir, target);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function existingDir(target) {
  let dir = target;
  while (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) dir = path.dirname(dir);
  return dir;
}

function branchOf(dir) {
  try {
    const options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] };
    return execFileSync('git', ['-C', dir, 'branch', '--show-current'], options).trim();
  } catch {
    return '';
  }
}

function ticketOf(dir) {
  const match = branchOf(dir).match(/[A-Z][A-Z0-9]+-\d+/);
  return match ? match[0] : null;
}

function requireReport(dir) {
  const ticket = ticketOf(dir);
  if (!ticket) {
    block('report-first', 'Blocked: the branch has no ticket (for example DEMO-123). Create the ticket branch before editing.', 'branch without ticket');
  }
  const state = approvals.check(ROOT, ticket);
  if (state.state !== 'approved') block('report-first', `Blocked: ${approvals.explain(ticket, state)}`, `report: ${state.state}`, ticket);
}

function checkEdit(input, cwd) {
  const raw = input.file_path || input.notebook_path;
  if (!raw) return;
  const target = path.resolve(cwd, raw);
  const relative = path.relative(ROOT, target).split(path.sep).join('/');
  if (GUARD_FILES.test(relative)) block('protected-guardrails', GUARD_LOCKED, relative);
  if (APPROVAL_FILE.test(relative) && on('human-approval')) block('human-approval', APPROVAL_LOCKED, relative);
  if (JOURNAL_FILE.test(relative)) block('protected-audit-log', JOURNAL_LOCKED, relative);
  if (isInside(REPOS, target)) {
    if (on('report-first')) requireReport(existingDir(path.dirname(target)));
    if (on('tests-active')) forbidSilencedTests(input, target, relative);
  }
  if (isInside(REPORTS, target) && on('human-approval')) forbidSelfApproval(input, target, relative);
  custom('file', relative);
}

function forbidSilencedTests(input, target, relative) {
  const before = input.content !== undefined && fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : input.old_string;
  const after = input.content !== undefined ? input.content : input.new_string;
  if (silenced(after) > silenced(before)) {
    block('tests-active', 'Blocked: the change disables or isolates tests (@skip, @Ignore, .skip, .only). A failing test is classified and reported; disabling it is the QA person\'s decision.', relative);
  }
}

function forbidSelfApproval(input, target, relative) {
  const before = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  let after = input.content;
  if (after === undefined && input.old_string !== undefined) {
    after = input.replace_all
      ? before.split(input.old_string).join(input.new_string)
      : before.replace(input.old_string, () => input.new_string);
  }
  if (after !== undefined && READY.test(after) && !READY.test(before)) {
    block('human-approval', 'Blocked: the agent does not write "Status: ready". The QA person approves the report in their terminal: node bin/qa.js approve <TICKET>', relative, path.basename(target, '.md'));
  }
}

function checkBash(input, cwd) {
  const command = input.command || '';
  // Discarding output or merging streams writes nothing: "2>/dev/null" and "2>&1" are not a write to the protected files.
  const redirected = command.replace(/\d*>&\d+|[&\d]*>>?\s*\/dev\/null(?![\w./-])/g, ' ');
  const writes = /(>|\btee\b|\bsed\s+-i|\brm\b|\bmv\b|\bcp\b)/.test(redirected) && GUARD_FILES.test(command);
  if (writes || cli(String.raw`guardrails\s+(off|on|add|remove)\b`).test(command)) block('protected-guardrails', GUARD_LOCKED, 'command on the guardrail configuration');
  if (cli(String.raw`git-hooks\s+remove\b`).test(command)) block('protected-guardrails', 'Blocked: the harness git hooks are removed by the person in their terminal, not by the agent.', 'command to remove the git hooks');
  if (cli(String.raw`sandbox\s+disable\b`).test(command)) block('protected-guardrails', 'Blocked: shell isolation is disabled by the person in their terminal, not by the agent.', 'command to disable shell isolation');
  if (on('human-approval') && (cli(String.raw`(approve|unapprove)\b`).test(command) || APPROVAL_FILE.test(command))) block('human-approval', APPROVAL_LOCKED, 'command on a report approval');
  // The desktop layout can also turn guardrails on and off: driving it by command falls under the fixed rule, not a switchable one.
  if (/\b(herdr-app|herdr|hc)\b[^|;&]*\b(do|send|run|exec)\b/.test(command)) block('protected-guardrails', 'Blocked: the agent does not drive the desktop layout by command. Approving, syncing and changing guardrails from the layout is done by the person.', 'command on the desktop layout');
  if (/audit-log\.jsonl/i.test(command)) block('protected-audit-log', JOURNAL_LOCKED, 'command on the audit log file');
  if (/redmine\.key|REDMINE_API_KEY/.test(command) || cli(String.raw`timesheet\s+connect\b`).test(command)) {
    block('protected-secrets', 'Blocked: the timesheet API key belongs to the person. They enter it in their terminal with "node bin/qa.js timesheet connect".', 'command on the timesheet API key');
  }
  if (on('external-writes') && cli(String.raw`timesheet\s+log\b.*--confirm`).test(command)) ask('external-writes', 'Logs hours in the timesheet. Confirm the issue, the date and the hours with the person.', 'timesheet hours log');
  if (cli(String.raw`sync\b.*--confirm`).test(command)) ask('external-writes', 'sync publishes a branch and opens a pull request on the harness repository. Confirm with the person.', 'harness sync');
  if (on('clean-commits') && /\bgit\b[^|;&]*\badd\b[^|;&]*\s(\.|-A|--all)(\s|$)/.test(command)) {
    block('clean-commits', 'Blocked: bulk git add. Add the files by name.', 'bulk git add');
  }
  if (/\bgit\b[^|;&]*\bcommit\b/.test(command)) {
    if (on('clean-commits') && /claude|anthropic|co-authored-by|generated with/i.test(command)) {
      block('clean-commits', 'Blocked: the commit message does not carry tool attribution.', 'commit with tool attribution');
    }
    const dir = workDir(command, cwd);
    if (on('report-first') && (dir === REPOS || isInside(REPOS, dir))) requireReport(dir);
  }
  if (on('protected-branches')) checkPush(command, cwd);
  if (on('tests-active') && /\b(rm|git\s+rm)\b/.test(command) && TEST_FILE.test(command)) {
    block('tests-active', 'Blocked: tests are not deleted from the agent. If the case is obsolete, the QA person decides.', 'deletion of a test file');
  }
  if (on('read-only-data') && DB_CLIENT.test(command) && DB_WRITE.test(command)) {
    block('read-only-data', 'Blocked: the project databases are read-only. A write needs explicit authorization and is run by the person.', 'SQL write from a database client');
  }
  custom('command', command);
}

// The session cwd does not follow a leading "cd" or "git -C" inside the same command.
function workDir(command, cwd) {
  const cd = command.match(/^\s*cd\s+("[^"]+"|\S+)/);
  const dashC = command.match(/\bgit\s+-C\s+("[^"]+"|\S+)/);
  const clean = (m) => (m ? m[1].replace(/"/g, '') : '');
  return path.resolve(cwd, clean(cd), clean(dashC));
}

function checkPush(command, cwd) {
  const push = command.match(/\bgit\b[^|;&]*?\bpush\b([^|;&]*)/);
  if (!push) return;
  const dir = workDir(command, cwd);
  if (dir !== REPOS && !isInside(REPOS, dir)) return;
  const refs = push[1].trim().split(/\s+/).filter((word) => word && !word.startsWith('-')).slice(1);
  const targets = refs.length ? refs.map((ref) => ref.split(':').pop().replace(/^refs\/heads\//, '')) : [branchOf(dir)];
  const hit = targets.find((target) => PROTECTED.includes(target === 'HEAD' ? branchOf(dir) : target));
  if (hit) block('protected-branches', `Blocked: direct push to a protected branch (${hit}). The change goes in through a pull request from the ticket branch.`, `push to ${hit}`);
}

// Project-defined rules from project/config.json: a regex over the command or over the edited path.
function custom(kind, text) {
  for (const rule of (CONFIG.guardrails && CONFIG.guardrails.custom) || []) {
    if (rule.applies !== kind || !on(rule.id)) continue;
    let pattern;
    try {
      pattern = new RegExp(rule.pattern, 'i');
    } catch {
      continue;
    }
    if (!pattern.test(text)) continue;
    const message = `${rule.message || rule.id} (guardrail ${rule.id})`;
    const detail = kind === 'file' ? text : 'command';
    if (rule.effect === 'confirm') ask(rule.id, message, detail);
    block(rule.id, `Blocked: ${message}`, detail);
  }
}

function checkMcp(name) {
  const action = name.split('__').pop();
  if (on('external-writes') && MCP_WRITE.test(action)) ask('external-writes', `"${action}" writes to an external system (ticket, comment or hours). Confirm with the person before running it.`, action);
}

let data = '';
process.stdin.on('data', (chunk) => (data += chunk));
process.stdin.on('end', () => {
  let event;
  try {
    event = JSON.parse(data);
  } catch {
    process.exit(0);
  }
  const input = event.tool_input || {};
  const cwd = event.cwd || ROOT;
  const name = event.tool_name || '';
  tool = name;
  if (name === 'Read') {
    if (/redmine\.key$/.test(input.file_path || '')) block('protected-secrets', 'Blocked: the API key file is not read from the agent.', 'read of the API key file');
    process.exit(0);
  }
  if (name.startsWith('mcp__')) checkMcp(name);
  else if (name === 'Bash') checkBash(input, cwd);
  else checkEdit(input, cwd);
  process.exit(0);
});
