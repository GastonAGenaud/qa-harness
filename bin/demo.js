// Creates an isolated demo instance: fictional project, sample repo (examples/acme-shop) and its own global configuration.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SKIP = new Set(['.git', '.mcp.json', '.qa-harness-demo', '.qa-harness-home', 'node_modules', 'examples', '.engine-done']);

function create(root, target) {
  const dest = path.resolve(target || path.join(os.homedir(), 'qa-harness-demo'));
  const inside = path.relative(root, dest);
  if (!inside || (!inside.startsWith('..') && !path.isAbsolute(inside))) return { ok: false, message: 'The destination cannot be inside the harness.' };
  if (fs.existsSync(dest) && !fs.existsSync(path.join(dest, '.qa-harness-demo'))) return { ok: false, message: `${dest} already exists and is not a demo instance. Choose another destination.` };
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(root, dest, {
    recursive: true,
    filter: (source) => {
      const relative = path.relative(root, source).split(path.sep);
      if (SKIP.has(relative[0])) return false;
      return !(['repos', 'project', 'investigations'].includes(relative[0]) && relative.length > 1 && relative[1] !== '.gitkeep');
    },
  });
  for (const dir of ['repos', 'project', 'investigations']) fs.mkdirSync(path.join(dest, dir), { recursive: true });
  fs.writeFileSync(path.join(dest, '.qa-harness-demo'), '');
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, '-c', 'user.name=Jane Doe', '-c', 'user.email=jane@example.com', ...args], { stdio: 'ignore' });
  execFileSync('git', ['init', '-q', '-b', 'main', dest], { stdio: 'ignore' });

  const env = { ...process.env, QA_HARNESS_HOME: path.join(dest, '.qa-harness-home') };
  const cli = (...args) => execFileSync(process.execPath, [path.join(dest, 'bin', 'qa.js'), ...args], { env, stdio: 'ignore' });
  cli('init', 'global', '--name', 'Jane Doe', '--email', 'jane@example.com', '--timesheet', 'redmine');
  cli('init', 'project', 'Acme Shop', '--tracker', 'jira', '--site', 'https://example.atlassian.net', '--prefix', 'DEMO', '--hours', 'jira', '--fixed-ticket', 'DEMO-1:1', '--mcp', 'atlassian');

  const app = path.join(dest, 'repos', 'acme-shop');
  fs.cpSync(path.join(root, 'examples', 'acme-shop'), app, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main', app], { stdio: 'ignore' });
  git(app, 'add', '--', ...fs.readdirSync(app).filter((name) => name !== '.git'));
  git(app, 'commit', '-q', '-m', 'DEMO-100: sign in');
  git(app, 'checkout', '-q', '-b', 'DEMO-101-account-lockout');

  const today = ((d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)(new Date());
  const report = fs.readFileSync(path.join(dest, 'templates', 'report.md'), 'utf8').replace('<TICKET> — <short title>', 'DEMO-101 — Lock the account after 3 failed sign-in attempts').replace('Type: ticket | failure', 'Type: ticket').replace('Date: YYYY-MM-DD', `Date: ${today}`);
  fs.writeFileSync(path.join(dest, 'investigations', 'DEMO-101.md'), report);
  fs.mkdirSync(path.join(dest, 'project', 'testing'), { recursive: true });
  for (const file of ['DEMO-101-analysis.md', 'DEMO-101-cases.md']) fs.copyFileSync(path.join(dest, 'tests', 'fixtures', file), path.join(dest, 'project', 'testing', file));
  return { ok: true, message: `Demo instance in ${dest}`, destination: dest, home: env.QA_HARNESS_HOME };
}

module.exports = { create };
