#!/usr/bin/env node
// Stop: validates the analysis and case files touched in this session and hands the findings back to the agent, once per content.
const fs = require('fs');
const path = require('path');

function main() {
  const event = JSON.parse(fs.readFileSync(0, 'utf8'));
  // Already continuing because of a Stop hook: answering again would loop.
  if (event.stop_hook_active) return;
  const { sha256, sessionFile } = require('./common');
  const root = path.resolve(process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd());
  const dir = path.join(root, 'project', 'testing');
  if (!fs.existsSync(dir)) return;

  const mark = sessionFile(root, event.session_id);
  let session = null;
  try {
    session = JSON.parse(fs.readFileSync(mark, 'utf8'));
  } catch {}
  if (!session || typeof session.start !== 'number') {
    // No start mark (the SessionStart hook did not run): the transcript is as old as the session.
    let since = 0;
    try {
      since = fs.statSync(event.transcript_path).birthtimeMs;
    } catch {}
    session = { start: since || Date.now(), reported: {} };
  }
  session.reported = session.reported || {};

  const { validate } = require(path.join(__dirname, '..', '..', 'bin', 'validate'));
  const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
  // File times come from a coarser clock than Date.now(): a second of margin avoids missing a change made right at the start.
  const touched = (file) => fs.existsSync(file) && fs.statSync(file).mtimeMs >= session.start - 1000;
  const findings = [];
  for (const name of fs.readdirSync(dir).filter((item) => /-(analysis|cases)\.md$/.test(item)).sort()) {
    const file = path.join(dir, name);
    // A suite is checked against its analysis, so a change in either one counts.
    const sibling = file.replace(/-cases\.md$/, '-analysis.md');
    if (!touched(file) && !touched(sibling)) continue;
    const errors = validate(file).errors;
    const digest = sha256(`${read(file)}\n${sibling === file ? '' : read(sibling)}`);
    if (!errors.length || session.reported[name] === digest) continue;
    session.reported[name] = digest;
    findings.push(`project/testing/${name}\n${errors.slice(0, 20).map((error) => `  - ${error}`).join('\n')}${errors.length > 20 ? `\n  - and ${errors.length - 20} more findings` : ''}`);
  }
  fs.mkdirSync(path.dirname(mark), { recursive: true });
  fs.writeFileSync(mark, JSON.stringify(session));
  if (!findings.length) return;
  process.stderr.write(`The validator found problems in test documents changed in this session. Fix them in the document before finishing; do not edit the result to make it pass.\n\n${findings.join('\n\n')}\n\nTo check again: node bin/qa.js validate project/testing/<file>\n`);
  process.exitCode = 2;
}

// Whatever goes wrong here must not stop the session from ending.
try {
  main();
} catch {}
