// Claude Code shell isolation (sandbox): reports whether this machine supports it and enables or disables it in the local settings.
const fs = require('fs');
const os = require('os');
const path = require('path');

const INSTALL = 'sudo apt-get install bubblewrap socat';
const SCOPE = 'Isolates files and network of Bash commands. It does not cover the edit and read tools, the MCP connectors or the hooks: the harness hook is still needed.';
const localFile = (root) => path.join(root, '.claude', 'settings.local.json');

function readJson(file) {
  if (!fs.existsSync(file)) return {};
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function platform(probe) {
  if (probe.platform === 'darwin') return { name: 'macOS', supported: true, requires: [] };
  if (probe.platform === 'win32') return { name: 'Windows without WSL', supported: false, requires: [], reason: 'On Windows without WSL Claude Code does not isolate the shell: commands run without a sandbox. There the guardrails are the hook and the git hooks.' };
  if (probe.platform !== 'linux') return { name: probe.platform, supported: false, requires: [], reason: 'Shell isolation works on macOS, Linux and WSL2.' };
  const wsl = /microsoft/i.test(probe.release);
  if (wsl && !/wsl2|microsoft-standard/i.test(probe.release)) return { name: 'WSL1', supported: false, requires: [], reason: 'Shell isolation does not work on WSL1: WSL2 is needed.' };
  return { name: wsl ? 'WSL2' : 'Linux', supported: true, requires: ['bwrap', 'socat'] };
}

function onPath(name, probe) {
  // PATH is split with the real machine's separator: a Windows path carries ':' in the drive letter.
  return String(probe.path || '').split(path.delimiter).filter(Boolean).some((dir) => {
    try {
      fs.accessSync(path.join(dir, name), fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

// The local settings win over the versioned ones; the harness never enables it in the versioned ones.
function enabled(root) {
  for (const name of ['settings.local.json', 'settings.json']) {
    const sandbox = (readJson(path.join(root, '.claude', name)) || {}).sandbox;
    if (sandbox && typeof sandbox.enabled === 'boolean') return { enabled: sandbox.enabled, source: `.claude/${name}` };
  }
  return { enabled: false, source: '' };
}

function status(root, probe = {}) {
  const env = { platform: process.platform, release: os.release(), path: process.env.PATH, ...probe };
  const { requires, ...host } = platform(env);
  const dependencies = requires.map((name) => ({ name, installed: onPath(name, env) }));
  const missing = dependencies.filter((item) => !item.installed).map((item) => item.name);
  return { ok: true, platform: host.name, supported: host.supported, reason: host.reason || '', dependencies, missing, install: missing.length ? INSTALL : '', ...enabled(root), covers: SCOPE };
}

function set(root, enable, probe = {}) {
  const current = status(root, probe);
  const action = enable ? 'enable' : 'disable';
  if (enable && !current.supported) return { ...current, ok: false, code: 'unsupported', message: current.reason };
  if (enable && current.missing.length) {
    return { ...current, ok: false, code: 'missing-dependencies', message: `Not enabled: ${current.missing.join(' and ')} missing. Install with "${INSTALL}" and run "node bin/qa.js sandbox enable" again.` };
  }
  if (current.enabled === enable && (enable || current.source)) return { ...current, code: 'no-changes', message: `Shell isolation was already ${enable ? 'enabled' : 'disabled'} (${current.source}).` };
  if (!enable && !current.source) return { ...current, code: 'no-changes', message: 'Shell isolation was not enabled.' };
  const settings = readJson(localFile(root));
  if (!settings) return { ...current, ok: false, code: 'invalid-settings', message: '.claude/settings.local.json is not valid JSON. Fix it before changing shell isolation.' };
  settings.sandbox = { ...(settings.sandbox || {}), enabled: enable };
  fs.mkdirSync(path.dirname(localFile(root)), { recursive: true });
  fs.writeFileSync(localFile(root), JSON.stringify(settings, null, 2) + '\n');
  require('../.claude/hooks/audit-log').append(root, { type: 'guardrail', rule: 'sandbox', action, tool: 'cli', detail: `shell isolation: ${action} in .claude/settings.local.json` });
  const message = enable
    ? 'Shell isolation enabled in .claude/settings.local.json. It applies from the next Claude Code session.'
    : 'Shell isolation disabled in .claude/settings.local.json. Bash commands run without a sandbox again.';
  return { ...status(root, probe), code: enable ? 'enabled' : 'disabled', message };
}

module.exports = { status, set, INSTALL };
