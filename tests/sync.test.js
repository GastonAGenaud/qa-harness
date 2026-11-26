#!/usr/bin/env node
// Exercises every outcome of sync against throwaway repositories: no remote, no changes, plan, push, network and project content.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { sync, classify, prLink } = require('../bin/sync');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-sync-'));
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=Jane Doe', '-c', 'user.email=jane@example.com', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

function repo(name, remote) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(path.join(dir, 'project'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main', dir]);
  git(dir, 'config', 'user.name', 'Jane Doe');
  git(dir, 'config', 'user.email', 'jane@example.com');
  fs.writeFileSync(path.join(dir, 'README.md'), 'harness\n');
  git(dir, 'add', 'README.md');
  git(dir, 'commit', '-q', '-m', 'base');
  if (remote === 'local') {
    const bare = path.join(tmp, `${name}.git`);
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
    git(dir, 'remote', 'add', 'origin', bare);
    git(dir, 'push', '-q', '-u', 'origin', 'main');
  } else if (remote) git(dir, 'remote', 'add', 'origin', remote);
  return dir;
}

const results = [];
const check = (name, actual, expected) => results.push([name, actual === expected, `${actual} (expected ${expected})`]);

const plain = path.join(tmp, 'plain');
fs.mkdirSync(plain);
check('folder without git', sync(plain).code, 'no-repo');
check('repo without a remote', sync(repo('no-remote')).code, 'no-remote');
check('remote up to date, no changes', sync(repo('up-to-date', 'local')).code, 'no-changes');

const changed = repo('with-changes', 'local');
fs.writeFileSync(path.join(changed, 'note.md'), 'improvement\n');
const plan = sync(changed);
check('without --confirm it only shows the plan', plan.code, 'plan');
check('the plan does not create the branch', git(changed, 'branch', '--show-current').trim(), 'main');
const pushed = sync(changed, { confirm: true, author: 'Jane' });
check('with --confirm it publishes the branch', pushed.code, 'manual-pr');
check('the branch is on the remote', git(changed, 'ls-remote', '--heads', 'origin', pushed.branch || 'x').includes(pushed.branch || 'x'), true);

const project = repo('with-project', 'local');
fs.writeFileSync(path.join(project, 'project', 'secret.md'), 'project data\n');
check('a project file stops the sync', sync(project, { confirm: true }).code, 'project-content');

const offline = repo('no-network', 'https://offline.invalid/acme/harness.git');
fs.writeFileSync(path.join(offline, 'note.md'), 'improvement\n');
const failed = sync(offline, { confirm: true });
check('unreachable server', failed.code, 'network');
check('after the failure the changes stay committed on the branch', git(offline, 'status', '--porcelain').trim(), '');
check('the retry reuses the sync branch', sync(offline, { confirm: true }).branch, failed.branch);

check('classifies rejected credentials', classify('fatal: Authentication failed for https://git.example.com/x.git'), 'no-credentials');
check('classifies a session not started', classify('fatal: could not read Username for https://git.example.com: terminal prompts disabled'), 'no-credentials');
check('classifies a protected branch', classify('remote: error: GH006: Protected branch update failed\n ! [remote rejected] x -> x (protected branch hook declined)'), 'rejected');
check('classifies a repository that does not exist', classify("fatal: 'origin' does not appear to be a git repository"), 'invalid-remote');
check('PR link on GitHub', prLink('git@github.com:acme/harness.git', 'sync/a'), 'https://github.com/acme/harness/compare/sync/a?expand=1');
check('PR link on Bitbucket Server', prLink('https://git.example.com/scm/qa/harness.git', 'sync/a'), 'https://git.example.com/projects/QA/repos/harness/pull-requests?create&sourceBranch=refs/heads/sync/a');

fs.rmSync(tmp, { recursive: true, force: true });
let bad = 0;
for (const [name, ok, detail] of results) {
  if (!ok) bad++;
  console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${detail}`}`);
}
console.log(bad ? `\n${bad} of ${results.length} cases failed` : `\n${results.length} cases, all passing`);
process.exit(bad ? 1 : 0);
