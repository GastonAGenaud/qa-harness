// Shared by the guard hook, the console and the git hooks. Kept in this folder because the agent cannot edit it.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SILENCED = /@(Ignore|Disabled|Skip|skip|wip)\b|\b(xit|xdescribe|xtest)\s*\(|\.(skip|only)\s*\(|enabled\s*=\s*false|pytest\.mark\.skip|\bt\.Skip\(/g;
const TICKET = /[A-Z][A-Z0-9]+-\d+/;

const sha256 = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
const silenced = (text) => ((text || '').match(SILENCED) || []).length;
const ticketIn = (text) => ((text || '').match(TICKET) || [])[0] || null;

// Local time with its offset: the day is the person's day and the instant stays unambiguous.
function stamp(date = new Date()) {
  const pad = (value) => String(Math.trunc(Math.abs(value))).padStart(2, '0');
  const offset = -date.getTimezoneOffset();
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return `${day}T${time}${offset < 0 ? '-' : '+'}${pad(offset / 60)}:${pad(offset % 60)}`;
}

// Per-session notes of the session hooks. They live in the system temporary folder, never in the repository.
function sessionFile(root, sessionId) {
  let real = root;
  try {
    real = fs.realpathSync(root);
  } catch {}
  const key = sha256(process.platform === 'win32' ? real.toLowerCase() : real).slice(0, 12);
  return path.join(os.tmpdir(), 'qa-harness-hooks', key, `${String(sessionId || 'no-session').replace(/[^\w.-]/g, '_').slice(0, 80)}.json`);
}

module.exports = { sha256, silenced, ticketIn, stamp, sessionFile };
