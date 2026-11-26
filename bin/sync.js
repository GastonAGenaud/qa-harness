// Sync: publishes the local harness improvements on a branch and opens a pull request. Every failure has its code and message.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const PROJECT_PATHS = /^(project|repos|investigations)\/(?!\.gitkeep$)|^\.mcp\.json$/;
const MESSAGES = {
  'no-repo': 'This folder is not a git repository. The harness is obtained with git clone.',
  'no-remote': 'The harness has no remote repository configured yet. The changes stay saved on this machine. Once the upstream location is defined: git remote add origin <url> and sync again.',
  'no-changes': 'There are no changes to sync.',
  'project-content': 'There are project files among the changes. Nothing is synced until they are taken out.',
  'no-credentials': 'The server rejected the credentials or there is no session. Sign in to the git server and sync again.',
  network: 'Could not reach the server (network, VPN or server name). The changes were committed on the local branch.',
  'invalid-remote': 'The configured remote is not a valid repository. Check: git remote -v',
  rejected: 'The server rejected the branch or the pull request (permissions or repository rules).',
  error: 'Sync failed for an unexpected reason. The detail is below.',
};

function classify(stderr) {
  const text = stderr || '';
  if (/Authentication failed|could not read Username|Permission denied \(publickey\)|terminal prompts disabled|HTTP 40[13]|error: 40[13]|not logged in|gh auth login/i.test(text)) return 'no-credentials';
  if (/Could not resolve host|Connection timed out|Network is unreachable|Failed to connect|Connection refused|Operation timed out|ETIMEDOUT/i.test(text)) return 'network';
  if (/does not appear to be a git repository|Repository not found|not found/i.test(text)) return 'invalid-remote';
  if (/rejected|protected branch|pre-receive hook declined|denied|pull request already exists|No commits between/i.test(text)) return 'rejected';
  return 'error';
}

function prLink(remote, branch) {
  const clean = remote.replace(/\.git$/, '').replace(/^git@([^:]+):/, 'https://$1/').replace(/^ssh:\/\/git@/, 'https://');
  if (!/^https?:\/\//.test(clean)) return null;
  if (/github\.com/.test(clean)) return `${clean}/compare/${branch}?expand=1`;
  if (/gitlab/.test(clean)) return `${clean}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${branch}`;
  if (/dev\.azure\.com|visualstudio\.com/.test(clean)) return `${clean}/pullrequestcreate?sourceRef=${branch}`;
  const server = clean.match(/^(https?:\/\/[^/]+)\/scm\/([^/]+)\/(.+)$/);
  if (server) return `${server[1]}/projects/${server[2].toUpperCase()}/repos/${server[3]}/pull-requests?create&sourceBranch=refs/heads/${branch}`;
  return null;
}

function sync(root, options = {}) {
  const git = (...args) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 90000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  const result = (code, extra = {}) => ({ ok: ['ok', 'manual-pr', 'plan'].includes(code), code, message: MESSAGES[code] || extra.message, ...extra });

  // Git returns the path with forward slashes; on Windows it has to be normalized and compared case-insensitively.
  const same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
  const top = git('rev-parse', '--show-toplevel').stdout.trim();
  if (!top || !same(fs.realpathSync(path.resolve(top)), fs.realpathSync(path.resolve(root)))) return result('no-repo');
  const remote = git('remote', 'get-url', 'origin');
  if (remote.status !== 0) return result('no-remote');
  const url = remote.stdout.trim();

  const current = git('branch', '--show-current').stdout.trim();
  const pending = git('status', '--porcelain').stdout.split('\n').filter(Boolean).map((line) => line.slice(3).replace(/^"|"$/g, '').split(' -> ').pop());
  const base = git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').stdout.trim() || 'origin/main';
  const ahead = git('rev-list', '--count', `${base}..HEAD`);
  const commits = ahead.status === 0 ? Number(ahead.stdout.trim()) : git('rev-list', '--count', 'HEAD').status === 0 ? 1 : 0;
  if (!pending.length && !commits) return result('no-changes');
  const forbidden = [...pending, ...git('diff', '--name-only', '--cached').stdout.split('\n')].filter((file) => PROJECT_PATHS.test(file));
  if (forbidden.length) return result('project-content', { files: [...new Set(forbidden)] });

  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '-');
  const branch = current.startsWith('sync/') ? current : `sync/${(options.author || 'qa').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'qa'}-${stamp}`;
  if (!options.confirm) {
    return result('plan', { message: `Would publish branch ${branch} to ${url} and open a pull request. To run it: node bin/qa.js sync --confirm`, branch, remote: url, files: pending, localCommits: commits });
  }

  if (branch !== current && git('checkout', '-b', branch).status !== 0) return result('error', { detail: 'Could not create the local branch.' });
  if (pending.length) {
    const added = git('add', '--', ...pending);
    if (added.status !== 0) return result('error', { detail: added.stderr.trim() });
    const commit = git('commit', '-m', options.message || 'chore: sync harness improvements');
    if (commit.status !== 0) return result('error', { detail: (commit.stderr || commit.stdout).trim(), branch });
  }
  const push = git('push', '-u', 'origin', branch);
  if (push.status !== 0) {
    const code = push.error ? 'network' : classify(push.stderr);
    return result(code, { branch, detail: (push.stderr || String(push.error || '')).trim().split('\n').slice(-3).join(' '), retry: 'The changes were committed on the local branch. To retry: node bin/qa.js sync --confirm' });
  }

  if (/github\.com/.test(url) && spawnSync('gh', ['--version'], { stdio: 'ignore' }).status === 0) {
    const pr = spawnSync('gh', ['pr', 'create', '--fill', '--head', branch], { cwd: root, encoding: 'utf8', timeout: 60000 });
    if (pr.status === 0) return result('ok', { message: 'Pull request created.', branch, link: pr.stdout.trim().split('\n').pop() });
    return result(classify(pr.stderr), { branch, detail: pr.stderr.trim(), retry: 'The branch is already published. The pull request can be opened from the server.' });
  }
  const link = prLink(url, branch);
  return result('manual-pr', { message: link ? 'Branch published. Open the pull request from this link.' : 'Branch published. Open the pull request from the git server.', branch, link });
}

module.exports = { sync, classify, prLink, MESSAGES };
