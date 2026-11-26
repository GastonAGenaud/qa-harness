#!/usr/bin/env node
// SessionStart: prints the compact context so that getting oriented does not depend on the agent remembering. It never fails the session.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

try {
  const root = path.resolve(__dirname, '..', '..');
  let event = {};
  try {
    event = JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch {}
  // The Stop hook validates what changed since this moment; a resumed or compacted session keeps its first mark.
  const mark = require('./common').sessionFile(process.env.CLAUDE_PROJECT_DIR || event.cwd || root, event.session_id);
  if (!fs.existsSync(mark)) {
    fs.mkdirSync(path.dirname(mark), { recursive: true });
    fs.writeFileSync(mark, JSON.stringify({ start: Date.now(), reported: {} }));
  }
  // "agent_type" arrives when the session was opened with --agent.
  const role = /^[\w-]{1,60}$/.test(event.agent_type || '') ? ['--role', event.agent_type] : [];
  const run = spawnSync(process.execPath, [path.join(root, 'bin', 'qa.js'), 'context', '--compact', ...role], { encoding: 'utf8', timeout: 5000, env: { ...process.env, FORCE_COLOR: '' } });
  if (run.status === 0 && run.stdout.trim()) process.stdout.write(run.stdout);
} catch {}
process.exitCode = 0;
