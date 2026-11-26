// Append-only audit log of what the harness blocked, asked to confirm and approved. Each line carries the hash of the previous one.
const fs = require('fs');
const path = require('path');
const { sha256, stamp } = require('./common');

const GENESIS = '0'.repeat(64);
const journalFile = (root) => path.join(root, 'project', 'audit-log.jsonl');
const clean = (value) => String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, 200);
const linkOf = (line) => {
  try {
    return JSON.parse(line).hash || sha256(line);
  } catch {
    return sha256(line);
  }
};

function wait(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Two hooks can run at the same time: without the lock both would chain to the same line.
function lock(file) {
  for (let attempt = 0; attempt < 200; attempt++) {
    try {
      fs.closeSync(fs.openSync(file, 'wx'));
      return true;
    } catch (error) {
      // On Windows, creating the file while another process deletes it gives EPERM or EBUSY, not EEXIST: retry those too.
      if (!['EEXIST', 'EPERM', 'EBUSY', 'EACCES'].includes(error.code)) return false;
      try {
        if (Date.now() - fs.statSync(file).mtimeMs > 5000) fs.rmSync(file, { force: true });
      } catch {}
      wait(10);
    }
  }
  return false;
}

function tail(file) {
  if (!fs.existsSync(file)) return { line: '', open: false };
  const size = fs.statSync(file).size;
  const length = Math.min(size, 65536);
  const buffer = Buffer.alloc(length);
  const fd = fs.openSync(file, 'r');
  try {
    fs.readSync(fd, buffer, 0, length, size - length);
  } finally {
    fs.closeSync(fd);
  }
  const text = buffer.toString('utf8');
  const lines = text.split('\n').filter((line) => line.trim());
  return { line: lines.length ? lines[lines.length - 1].replace(/\r$/, '') : '', open: length > 0 && !text.endsWith('\n') };
}

// Never throws: the log is evidence, and whoever calls it has to decide anyway.
function append(root, entry) {
  try {
    const file = journalFile(root);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const locked = lock(`${file}.lock`);
    try {
      const last = tail(file);
      const record = { date: stamp(), type: clean(entry.type), rule: clean(entry.rule), tool: clean(entry.tool), ticket: entry.ticket ? clean(entry.ticket) : null };
      for (const key of ['action', 'person']) if (entry[key]) record[key] = clean(entry[key]);
      record.detail = clean(entry.detail);
      record.previous = last.line ? linkOf(last.line) : GENESIS;
      record.hash = sha256(JSON.stringify(record));
      fs.appendFileSync(file, `${last.open ? '\n' : ''}${JSON.stringify(record)}\n`);
    } finally {
      if (locked) fs.rmSync(`${file}.lock`, { force: true });
    }
    return true;
  } catch {
    return false;
  }
}

function lines(root) {
  try {
    return fs.readFileSync(journalFile(root), 'utf8').split('\n').map((line) => line.replace(/\r$/, '')).filter((line) => line.trim());
  } catch {
    return [];
  }
}

function read(root, options = {}) {
  const records = [];
  for (const line of lines(root)) {
    try {
      const record = JSON.parse(line);
      if (!options.since || String(record.date).slice(0, 10) >= options.since) records.push(record);
    } catch {}
  }
  return records;
}

// Detects edited, inserted, reordered or removed lines. Removing the last lines leaves a valid chain: compare "lastHash" with a copy kept elsewhere.
function verify(root) {
  const errors = [];
  let expected = GENESIS;
  const all = lines(root);
  all.forEach((line, index) => {
    let record = null;
    try {
      record = JSON.parse(line);
    } catch {}
    if (!record || typeof record !== 'object') errors.push({ line: index + 1, reason: 'not a valid record' });
    else {
      const { hash, ...content } = record;
      if (hash !== sha256(JSON.stringify(content))) errors.push({ line: index + 1, reason: 'the content does not match its hash: the line was modified' });
      else if (record.previous !== expected) errors.push({ line: index + 1, reason: 'does not chain to the previous line: a line is missing, extra or out of place' });
    }
    expected = linkOf(line);
  });
  return { ok: errors.length === 0, lines: all.length, lastHash: all.length ? expected : '', errors };
}

module.exports = { append, read, verify, journalFile };
