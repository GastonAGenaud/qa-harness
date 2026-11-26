#!/usr/bin/env node
// Harness git hooks: an optional second layer for whoever works with another agent tool. Installed per repo.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { silenced, ticketIn } = require('../.claude/hooks/common');
const approvals = require('../.claude/hooks/approvals');
const journal = require('../.claude/hooks/audit-log');

const EVENTS = ['commit-msg', 'pre-commit', 'pre-push'];
const MARK = '# qa-harness:';
const TOOLS = 'claude|anthropic|copilot|cursor|codex|openai|chatgpt|gemini|aider|devin|windsurf';
const ATTRIBUTION = new RegExp(`^\\s*[\\w-]*-by:.*\\b(${TOOLS})\\b|\\bgenerated (with|by)\\b.*\\b(${TOOLS})\\b|🤖`, 'im');
const IN_PROGRESS = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'];

const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8' });
const result = (ok, code, message, extra = {}) => ({ ok, code, message, ...extra });

function readConfig(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'project', 'config.json'), 'utf8'));
  } catch {
    return {};
  }
}

// Comment lines and whatever follows the scissors line are not part of the message git stores.
function attribution(message) {
  const kept = message.split(/^# -+ >8 -+.*$/m)[0].split(/\r?\n/).filter((line) => !line.startsWith('#')).join('\n');
  return ATTRIBUTION.test(kept);
}

// Files of the staged diff that add disabled or isolated tests: counts added against removed, like the hook.
function silencedFiles(diff) {
  const balance = {};
  let file = '';
  let inHunk = false;
  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith('diff --git ')) inHunk = false;
    else if (!inHunk && line.startsWith('+++ ')) file = line.slice(4).replace(/^b\//, '');
    else if (line.startsWith('@@')) inHunk = true;
    else if (inHunk && (line.startsWith('+') || line.startsWith('-'))) balance[file] = (balance[file] || 0) + (line.startsWith('+') ? 1 : -1) * silenced(line.slice(1));
  }
  return Object.keys(balance).filter((name) => balance[name] > 0);
}

// pre-push input: "<local ref> <local sha> <remote ref> <remote sha>" per line.
function protectedTarget(input, protectedBranches) {
  for (const line of input.split(/\r?\n/)) {
    const remote = (line.trim().split(/\s+/)[2] || '').replace(/^refs\/heads\//, '');
    if (protectedBranches.includes(remote)) return remote;
  }
  return null;
}

function run(event, args, context) {
  const { root, cwd } = context;
  const config = readConfig(root);
  const off = (config.guardrails && Array.isArray(config.guardrails.off)) ? config.guardrails.off : [];
  const on = (id) => !off.includes(id);
  const branch = git(cwd, 'branch', '--show-current').stdout.trim();
  const stop = (rule, message, detail, ticket) => {
    journal.append(root, { type: 'block', rule, tool: `git:${event}`, ticket, detail });
    return result(false, rule, `Blocked by the QA harness (${event}): ${message}`);
  };

  if (event === 'commit-msg' && on('clean-commits')) {
    let message = '';
    try {
      message = fs.readFileSync(path.resolve(cwd, args[0]), 'utf8');
    } catch {}
    if (attribution(message)) return stop('clean-commits', 'the commit message does not carry tool attribution. Remove those lines and commit again.', 'commit with tool attribution', ticketIn(branch));
  }

  if (event === 'pre-commit') {
    const gitDir = path.resolve(cwd, git(cwd, 'rev-parse', '--git-dir').stdout.trim() || '.git');
    // A merge, rebase or cherry-pick brings changes already reviewed on another branch: they are not judged as new.
    const replaying = IN_PROGRESS.some((name) => fs.existsSync(path.join(gitDir, name)));
    if (on('report-first') && !(replaying && !branch)) {
      const ticket = ticketIn(branch);
      if (!ticket) return stop('report-first', 'the branch has no ticket (for example DEMO-123). Create the ticket branch before committing.', 'branch without ticket');
      const state = approvals.check(root, ticket);
      if (state.state !== 'approved') return stop('report-first', approvals.explain(ticket, state), `report: ${state.state}`, ticket);
    }
    if (on('tests-active') && !replaying) {
      const files = silencedFiles(git(cwd, 'diff', '--cached', '-U0', '--no-color', '--no-ext-diff').stdout);
      if (files.length) {
        return stop('tests-active', `the commit disables or isolates tests (@skip, @Ignore, .skip, .only) in ${files.join(', ')}. A failing test is classified and reported; disabling it is the QA person's decision.`, files.join(', ').slice(0, 180), ticketIn(branch));
      }
    }
  }

  if (event === 'pre-push' && on('protected-branches')) {
    const hit = protectedTarget(context.stdin || '', config.protectedBranches || ['main', 'master', 'develop', 'dev']);
    if (hit) return stop('protected-branches', `direct push to a protected branch (${hit}). The change goes in through a pull request from the ticket branch.`, `push to ${hit}`, ticketIn(branch));
  }
  return result(true, 'pass', '');
}

function script(event, root) {
  const target = path.join(root, 'bin', 'git-hook.js').split(path.sep).join('/').replace(/'/g, "'\\''");
  return [
    '#!/bin/sh',
    `${MARK} hook created by "node bin/qa.js git-hooks install". Removed with "git-hooks remove". Do not edit by hand.`,
    `HOOK='${target}'`,
    'if ! command -v node >/dev/null 2>&1 || [ ! -f "$HOOK" ]; then',
    `  echo "qa-harness: Node.js or the harness ($HOOK) was not found. The ${event} check was not applied." >&2`,
    '  exit 0',
    'fi',
    `exec node "$HOOK" ${event} "$@"`,
    '',
  ].join('\n');
}

// "chained": a hook from another source to which the person added the call to the harness.
function owner(file) {
  if (!fs.existsSync(file)) return 'absent';
  const text = fs.readFileSync(file, 'utf8');
  return text.includes(MARK) ? 'harness' : /bin\/git-hook\.js/.test(text) ? 'chained' : 'foreign';
}
const repoNames = (root) => fs.readdirSync(path.join(root, 'repos')).filter((name) => fs.existsSync(path.join(root, 'repos', name, '.git'))).sort();

function locate(root, name) {
  const link = path.join(root, 'repos', String(name || ''));
  if (!/^[\w.-]+$/.test(name || '') || !fs.existsSync(path.join(link, '.git'))) {
    return result(false, 'no-repo', `There is no git repo in repos/${name || '<repo>'}. Available: ${repoNames(root).join(', ') || 'none'}.`);
  }
  // repos/<repo> can be a link to the working clone: the hooks go to the real repo.
  const repo = fs.realpathSync(link);
  const foreign = git(repo, 'config', '--get', 'core.hooksPath').stdout.trim();
  if (foreign) return result(false, 'hooks-path', `${name} uses core.hooksPath (${foreign}): its hooks are managed by another tool and the harness does not touch them.`, { repo: name });
  const dir = git(repo, 'rev-parse', '--git-path', 'hooks').stdout.trim();
  if (!dir) return result(false, 'no-repo', `Could not locate the hooks folder of ${name}.`, { repo: name });
  const hooks = path.resolve(repo, dir);
  return { repo: name, folder: hooks, hooks: Object.fromEntries(EVENTS.map((event) => [event, owner(path.join(hooks, event))])) };
}

function install(root, name) {
  const place = locate(root, name);
  if (place.ok === false) return place;
  const foreign = EVENTS.filter((event) => place.hooks[event] === 'foreign');
  const mine = EVENTS.filter((event) => ['absent', 'harness'].includes(place.hooks[event]));
  const line = `node "${path.join(root, 'bin', 'git-hook.js').split(path.sep).join('/')}" <event> "$@" || exit 1`;
  const kept = `${foreign.join(', ')} already exists and was not created by the harness: it is not overwritten, and that check is not active. To add it, append this line to that hook: ${line}`;
  if (!mine.length) return result(false, 'foreign-hook', `Nothing was installed in ${name}. ${kept}`, { ...place, foreign });
  fs.mkdirSync(place.folder, { recursive: true });
  for (const event of mine) {
    fs.writeFileSync(path.join(place.folder, event), script(event, root));
    fs.chmodSync(path.join(place.folder, event), 0o755);
  }
  journal.append(root, { type: 'guardrail', rule: 'git-hooks', action: 'install', tool: 'cli', detail: `git hooks in ${name}: ${mine.join(', ')}` });
  if (foreign.length) return result(true, 'partial', `Partial install in ${name}: ${mine.join(', ')}. ${kept}`, { ...locate(root, name), foreign });
  return result(true, 'installed', `Git hooks installed in ${name}. They apply to any tool that commits or pushes in that repo.`, locate(root, name));
}

function remove(root, name) {
  const place = locate(root, name);
  if (place.ok === false) return place;
  const mine = EVENTS.filter((event) => place.hooks[event] === 'harness');
  if (!mine.length) return result(true, 'no-changes', `${name} has no harness hooks.`, place);
  for (const event of mine) fs.rmSync(path.join(place.folder, event), { force: true });
  journal.append(root, { type: 'guardrail', rule: 'git-hooks', action: 'remove', tool: 'cli', detail: `git hooks in ${name}` });
  return result(true, 'removed', `Harness hooks removed from ${name}: ${mine.join(', ')}.`, locate(root, name));
}

function status(root, name) {
  return (name ? [name] : repoNames(root)).map((repo) => {
    const place = locate(root, repo);
    if (place.ok === false) return { repo, state: place.code, detail: place.message };
    const covered = EVENTS.filter((event) => ['harness', 'chained'].includes(place.hooks[event])).length;
    return { ...place, state: covered === EVENTS.length ? 'installed' : covered ? 'partial' : 'absent' };
  });
}

module.exports = { EVENTS, attribution, silencedFiles, protectedTarget, run, install, remove, status };

if (require.main === module) {
  const [event, ...args] = process.argv.slice(2);
  let stdin = '';
  if (event === 'pre-push') {
    try {
      stdin = fs.readFileSync(0, 'utf8');
    } catch {}
  }
  const outcome = run(event, args, { root: path.resolve(__dirname, '..'), cwd: process.cwd(), stdin });
  if (!outcome.ok) {
    process.stderr.write(outcome.message + '\n');
    process.exitCode = 1;
  }
}
