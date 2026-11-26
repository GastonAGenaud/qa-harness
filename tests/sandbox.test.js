#!/usr/bin/env node
// Shell isolation: platform and dependency detection with a simulated machine, and the local settings switch in a throwaway folder.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const api = require('../bin/sandbox');
const journal = require('../.claude/hooks/audit-log');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-sandbox-'));
const results = [];
const check = (name, actual, expected) => results.push([name, actual === expected, `${actual} (expected ${expected})`]);

function workspace(name) {
  const root = path.join(tmp, name);
  fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
  fs.mkdirSync(path.join(root, 'project'), { recursive: true });
  return root;
}
function tools(name, ...commands) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const command of commands) fs.writeFileSync(path.join(dir, command), '#!/bin/sh\n', { mode: 0o755 });
  return dir;
}
const complete = tools('everything', 'bwrap', 'socat');
const linux = { platform: 'linux', release: '6.8.0-48-generic', path: complete };
const wsl2 = { platform: 'linux', release: '6.6.87.2-microsoft-standard-WSL2', path: complete };
const wsl1 = { platform: 'linux', release: '4.4.0-19041-Microsoft', path: complete };
const windows = { platform: 'win32', release: '10.0.26100', path: 'C:\\Windows' };
const mac = { platform: 'darwin', release: '24.1.0', path: '/usr/bin' };
const bare = { ...wsl2, path: tools('no-socat', 'bwrap') };
const local = (root) => JSON.parse(fs.readFileSync(path.join(root, '.claude', 'settings.local.json'), 'utf8'));

const root = workspace('one');
check('Linux with dependencies', `${api.status(root, linux).platform}/${api.status(root, linux).supported}/${api.status(root, linux).missing.length}`, 'Linux/true/0');
check('WSL2 is a supported platform', `${api.status(root, wsl2).platform}/${api.status(root, wsl2).supported}`, 'WSL2/true');
check('WSL1 is not', `${api.status(root, wsl1).platform}/${api.status(root, wsl1).supported}`, 'WSL1/false');
check('Windows without WSL is not', `${api.status(root, windows).supported}/${/without a sandbox/.test(api.status(root, windows).reason)}`, 'false/true');
check('macOS needs no dependencies', `${api.status(root, mac).supported}/${api.status(root, mac).dependencies.length}`, 'true/0');
check('detects the missing dependency', api.status(root, bare).missing.join(','), 'socat');
check('and gives the command to install it', api.status(root, bare).install, 'sudo apt-get install bubblewrap socat');
check('off by default', `${api.status(root, linux).enabled}/${api.status(root, linux).source}`, 'false/');

check('not enabled on Windows without WSL', api.set(root, true, windows).code, 'unsupported');
check('not enabled on WSL1', api.set(root, true, wsl1).code, 'unsupported');
const missing = api.set(root, true, bare);
check('not enabled if dependencies are missing', `${missing.ok}/${missing.code}/${/sudo apt-get install bubblewrap socat/.test(missing.message)}`, 'false/missing-dependencies/true');
check('a refusal writes no settings', fs.existsSync(path.join(root, '.claude', 'settings.local.json')), false);
check('disabling what was not enabled', api.set(root, false, linux).code, 'no-changes');

fs.writeFileSync(path.join(root, '.claude', 'settings.json'), '{"permissions":{"ask":["Bash(git push *)"]}}\n');
fs.writeFileSync(path.join(root, '.claude', 'settings.local.json'), '{"permissions":{"allow":["Bash(ls *)"]},"sandbox":{"network":{"allowedDomains":["example.com"]}}}\n');
check('enable', api.set(root, true, wsl2).code, 'enabled');
check('it goes to the local settings', local(root).sandbox.enabled, true);
check('keeps the rest of the local settings', `${local(root).permissions.allow[0]}/${local(root).sandbox.network.allowedDomains[0]}`, 'Bash(ls *)/example.com');
check('does not touch the versioned settings', fs.readFileSync(path.join(root, '.claude', 'settings.json'), 'utf8'), '{"permissions":{"ask":["Bash(git push *)"]}}\n');
check('status says where it is enabled', `${api.status(root, wsl2).enabled}/${api.status(root, wsl2).source}`, 'true/.claude/settings.local.json');
check('enable twice', api.set(root, true, wsl2).code, 'no-changes');
check('disable', `${api.set(root, false, wsl2).code}/${local(root).sandbox.enabled}`, 'disabled/false');
const entries = journal.read(root).map((entry) => `${entry.type}:${entry.rule}:${entry.action}`).join(' ');
check('enabling and disabling go to the audit log', entries, 'guardrail:sandbox:enable guardrail:sandbox:disable');

const shared = workspace('versioned');
fs.writeFileSync(path.join(shared, '.claude', 'settings.json'), '{"sandbox":{"enabled":true}}\n');
check('reads the sandbox enabled in the versioned settings', `${api.status(shared, linux).enabled}/${api.status(shared, linux).source}`, 'true/.claude/settings.json');
check('disabling writes in the local settings, which win over the versioned ones', `${api.set(shared, false, linux).code}/${api.status(shared, linux).enabled}/${api.status(shared, linux).source}`, 'disabled/false/.claude/settings.local.json');

const broken = workspace('broken');
fs.writeFileSync(path.join(broken, '.claude', 'settings.local.json'), '{ not json');
check('invalid local settings are not overwritten', `${api.set(broken, true, linux).code}/${fs.readFileSync(path.join(broken, '.claude', 'settings.local.json'), 'utf8')}`, 'invalid-settings/{ not json');

const demo = require('../bin/demo').create(path.join(__dirname, '..'), path.join(tmp, 'demo'));
const person = { ...process.env, QA_HARNESS_HOME: demo.home };
delete person.CLAUDECODE;
const cli = (env, ...args) => spawnSync(process.execPath, [path.join(demo.destination, 'bin', 'qa.js'), ...args], { env, encoding: 'utf8' });
const state = JSON.parse(cli(person, 'sandbox', 'status', '--json').stdout || '{}');
check('console: status on this machine', `${typeof state.supported}/${typeof state.enabled}/${Array.isArray(state.dependencies)}`, 'boolean/boolean/true');
check('console: disabling from an agent session is refused', JSON.parse(cli({ ...person, CLAUDECODE: '1' }, 'sandbox', 'disable', '--json').stdout || '{}').code, 'agent-session');
const doctor = cli(person, 'doctor').stdout;
check('console: doctor reports shell isolation without failing because of it', /Shell isolation\n.+Platform: /.test(doctor) && !/Shell isolation\n[^\n]*✗/.test(doctor), true);

fs.rmSync(tmp, { recursive: true, force: true });
let bad = 0;
for (const [name, ok, detail] of results) {
  if (!ok) bad++;
  console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${detail}`}`);
}
console.log(bad ? `\n${bad} of ${results.length} cases failed` : `\n${results.length} cases, all passing`);
process.exitCode = bad ? 1 : 0;
