#!/usr/bin/env node
// Installer: detection with simulated machines, shortcuts generated with the real path and idempotent writes in a throwaway folder.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const api = require('../bin/install');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-install-'));
const results = [];
const check = (name, actual, expected) => results.push([name, actual === expected, `${actual} (expected ${expected})`]);

function tools(name, ...commands) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const command of commands) fs.writeFileSync(path.join(dir, command), '#!/bin/sh\n', { mode: 0o755 });
  return dir;
}
const full = tools('everything', 'git', 'claude', 'tmux');
const noTmux = tools('no-tmux', 'git', 'claude');
const bare = tools('empty');
const home = path.join(tmp, 'home');
fs.mkdirSync(home);
const wsl = { platform: 'linux', release: '6.6.87.2-microsoft-standard-WSL2', path: full, env: { WSL_DISTRO_NAME: 'Ubuntu-24.04' }, node: '22.1.0', home };
const linux = { ...wsl, release: '6.8.0-48-generic', env: {} };
const windows = { platform: 'win32', release: '10.0.26100', path: '', env: {}, node: '22.1.0', home };

check('system: WSL', api.system(wsl), 'wsl');
check('system: Linux', api.system(linux), 'linux');
check('system: Windows', api.system(windows), 'windows');

const reqs = (probe) => api.requirements(probe).map((r) => `${r.ok ? 'ok' : r.required ? 'missing' : 'optional'}`).join(',');
check('requirements: everything installed', reqs(wsl), 'ok,ok,ok,ok');
check('requirements: without tools, tmux stays optional', reqs({ ...wsl, path: bare }), 'ok,missing,missing,optional');
check('requirements: an old Node is required', reqs({ ...wsl, node: '16.20.0' }), 'missing,ok,ok,ok');
check('requirements: on Windows asks for Windows Terminal, not tmux', api.requirements(windows).pop().name, 'Windows Terminal');

const root = '/home/qa/src/qa harness';
const [wslShortcut] = api.shortcuts(root, wsl);
check('WSL shortcut: uses the real distro and path', /wsl\.exe -d Ubuntu-24\.04 -- bash -lic "cd '\/home\/qa\/src\/qa harness' && bin\/terminal\.sh"/.test(wslShortcut.content), true);
check('WSL shortcut: without tmux opens the orchestrator', /claude --agent orchestrator/.test(api.shortcuts(root, { ...wsl, path: noTmux })[0].content), true);
check('WSL shortcut: Windows line endings', wslShortcut.content.includes('\r\n'), true);
check('WSL shortcut: without a distro name no shortcuts', api.shortcuts(root, { ...wsl, env: {} }).length, 0);
check('WSL shortcut: without WSL_DISTRO_NAME uses the detected distro', /wsl\.exe -d Ubuntu-22\.04 /.test((api.shortcuts(root, { ...wsl, env: {}, distro: 'Ubuntu-22.04' })[0] || {}).content), true);
check('Linux shortcut: none generated', api.shortcuts(root, linux).length, 0);
const launcher = path.join(tmp, 'qa-harness.sh');
fs.writeFileSync(launcher, '#!/bin/sh\n', { mode: 0o755 });
const withApp = api.shortcuts(root, { ...wsl, herdrApp: launcher });
check('WSL shortcut with Herdr: the main one and the terminal one', withApp.map((s) => s.file).join(' | '), 'QA Harness.cmd | QA Harness (terminal).cmd');
check('WSL shortcut with Herdr: the main one opens the app with this harness', withApp[0].content.includes(`bash -lc "QA_HARNESS_ROOT='${root}' '${launcher}'"`), true);
check('WSL shortcut with Herdr: the main one does not open the terminal', /terminal\.sh|wt\.exe/.test(withApp[0].content), false);
check('WSL shortcut with Herdr: keeps the session alive while the app is open', /start "QA Harness - Herdr \(do not close\)" \/min wsl\.exe -d Ubuntu-24\.04 -- bash -lc "while pgrep -x herdr-app/.test(withApp[0].content), true);
check('WSL shortcut with Herdr: on failure it stops and names the alternative', /if errorlevel 1 \([\s\S]+\(terminal\)\.cmd[\s\S]+exit \/b 1/.test(withApp[0].content), true);
check('WSL shortcut with Herdr: the terminal one is the same as without Herdr', withApp[1].content, wslShortcut.content);
check('WSL shortcut without Herdr: only the terminal one', api.shortcuts(root, wsl).length, 1);
check('Herdr: QA_HARNESS_HERDR_LAUNCHER wins if it exists', api.herdrLauncher({ QA_HARNESS_HERDR_LAUNCHER: launcher }, home), launcher);
check('Herdr: without launcher or sandbox there is no app', api.herdrLauncher({}, home), null);
check('Herdr: a launcher that does not exist does not count', api.herdrLauncher({ QA_HARNESS_HERDR_LAUNCHER: path.join(tmp, 'missing.sh') }, home), null);
const winApp = 'C:\\Users\\qa\\AppData\\Local\\Programs\\herdr-app\\herdr-app.exe';
const winHerdr = { ...windows, env: { LOCALAPPDATA: 'C:\\Users\\qa\\AppData\\Local' }, herdrApp: winApp };
const winShortcuts = api.shortcuts('C:\\qa', winHerdr);
check('Windows shortcut with Herdr: the main one and the terminal one', winShortcuts.map((s) => s.file).join(' | '), 'QA Harness.cmd | QA Harness (terminal).cmd');
check('Windows shortcut with Herdr: opens the native app', winShortcuts[0].content.includes(`start "" "${winApp}"`), true);
check('Windows shortcut with Herdr: in its own home', winShortcuts[0].content.includes('set "HERDR_APP_HOME=C:\\Users\\qa\\AppData\\Local\\qa-harness\\herdr-app"'), true);
check('Windows shortcut with Herdr: the main one opens neither WSL nor a terminal', /wsl\.exe|open-native/.test(winShortcuts[0].content), false);
check('Windows shortcut with Herdr: the terminal one calls the native layout', /call "C:\\qa\\windows\\open-native\.cmd"/.test(winShortcuts[1].content), true);
check('Herdr Windows: its own home is not the everyday one', api.herdrHome(winHerdr), 'C:\\Users\\qa\\AppData\\Local\\qa-harness\\herdr-app');
check('Herdr Windows: the app is looked up where the official installer leaves it', api.herdrLauncher({ LOCALAPPDATA: tmp }, home, 'win32'), null);
check('Windows shortcut: calls the native layout of the install', /call "C:\\qa\\windows\\open-native\.cmd"/.test(api.shortcuts('C:\\qa', windows)[0].content), true);

const desk = path.join(tmp, 'Desktop');
fs.mkdirSync(desk);
const write = () => api.writeShortcuts(desk, [wslShortcut]).map((r) => r.state).join();
check('shortcuts: created the first time', write(), 'created');
check('shortcuts: repeating does not rewrite', write(), 'unchanged');
fs.writeFileSync(path.join(desk, wslShortcut.file), 'old');
check('shortcuts: a different one is updated', write(), 'updated');

check('Herdr: without a home the layout is not installed', api.herdrHome(linux), null);
fs.mkdirSync(path.join(home, '.config', 'herdr-app'), { recursive: true });
check('Herdr: uses the default home if it exists', api.herdrHome(linux), path.join(home, '.config', 'herdr-app'));
check('Herdr: HERDR_APP_HOME wins', api.herdrHome({ ...linux, env: { HERDR_APP_HOME: desk } }), desk);
check('Herdr: not applicable on Windows without WSL', api.herdrHome(windows), null);

// The console end to end, on a demo instance: it does not touch the person's configuration or Desktop.
const demo = JSON.parse(spawnSync(process.execPath, [path.join(__dirname, '..', 'bin', 'qa.js'), 'demo', path.join(tmp, 'demo'), '--json'], { encoding: 'utf8' }).stdout || '{}');
if (demo.destination) {
  const env = { ...process.env, QA_HARNESS_HOME: demo.home, HERDR_APP_HOME: path.join(tmp, 'no-herdr') };
  const run = spawnSync(process.execPath, [path.join(demo.destination, 'bin', 'qa.js'), 'install', '--no-init', '--desktop', desk], { env, encoding: 'utf8' });
  check('console: goes through requirements, configuration and doctor', /Requirements[\s\S]+Configuration[\s\S]+Doctor/.test(run.stdout), true);
  check('console: says how to start', /claude --agent orchestrator/.test(run.stdout), true);
} else check('console: create the demo', false, true);

fs.rmSync(tmp, { recursive: true, force: true });
let bad = 0;
for (const [name, ok, detail] of results) {
  if (!ok) bad++;
  console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${detail}`}`);
}
console.log(bad ? `\n${bad} of ${results.length} cases failed` : `\n${results.length} cases, all passing`);
process.exitCode = bad ? 1 : 0;
