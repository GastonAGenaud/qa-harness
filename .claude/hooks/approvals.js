// Report approval bound to content: the record keeps who approved which text, and any later change voids it.
const fs = require('fs');
const path = require('path');
const { sha256, stamp } = require('./common');
const journal = require('./audit-log');

const STATE_LINE = /^Status:[^\r\n]*/im;
const NAME = /^[\w.-]+$/;
const LABELS = {
  draft: 'draft',
  approved: 'approved',
  modified: 'approved, modified afterwards',
  unregistered: 'ready without a recorded approval',
};

const reportFile = (root, ticket) => path.join(root, 'investigations', `${ticket}.md`);
const registryFile = (root) => path.join(root, 'investigations', '.approvals.json');
const result = (ok, code, message, extra = {}) => ({ ok, code, message, ...extra });

function stateOf(text) {
  const line = text.match(STATE_LINE);
  return line ? line[0].replace(/^Status:/i, '').trim().toLowerCase() : '';
}

// The state line is left out so that approving does not change what was approved.
function fingerprint(text) {
  return sha256(text.replace(/\r\n/g, '\n').replace(/^Status:[^\n]*\n?/im, ''));
}

function readRegistry(root) {
  const file = registryFile(root);
  if (!fs.existsSync(file)) return { version: 1, approvals: {} };
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && data.approvals && typeof data.approvals === 'object' ? data : null;
  } catch {
    return null;
  }
}

// Written through a temporary file so that an interrupted write cannot leave a truncated registry.
function writeRegistry(root, registry) {
  const file = registryFile(root);
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(registry, null, 2) + '\n');
  fs.renameSync(`${file}.tmp`, file);
}

function check(root, ticket) {
  const file = reportFile(root, ticket);
  if (!NAME.test(ticket || '') || !fs.existsSync(file)) return { state: 'no-report', record: null };
  const text = fs.readFileSync(file, 'utf8');
  const registry = readRegistry(root);
  const record = (registry && registry.approvals[ticket]) || null;
  if (stateOf(text) !== 'ready') return { state: 'draft', record };
  if (!record) return { state: 'unregistered', record: null };
  return { state: record.hash === fingerprint(text) ? 'approved' : 'modified', record };
}

// What a blocked agent or person reads: what happened and how it is solved.
function explain(ticket, state) {
  const report = `investigations/${ticket}.md`;
  const how = `The QA person approves it in their terminal: node bin/qa.js approve ${ticket}`;
  if (state.state === 'no-report') return `${report} is missing. Investigate first (skills investigate-ticket or triage-failure).`;
  if (state.state === 'unregistered') return `${report} says "Status: ready" but has no recorded approval: the line alone is not enough. ${how}`;
  if (state.state === 'modified') {
    return `the report ${report} changed after it was approved (${state.record.person}, ${state.record.date}). Review the changes and approve again. ${how}`;
  }
  return `${report} is not approved. The QA person reviews it and approves it in their terminal: node bin/qa.js approve ${ticket}`;
}

function open(root, ticket, usage) {
  if (!NAME.test(ticket || '')) return result(false, 'no-ticket', `The ticket is missing: node bin/qa.js ${usage} <TICKET>`);
  if (!fs.existsSync(reportFile(root, ticket))) return result(false, 'no-report', `investigations/${ticket}.md does not exist.`);
  const registry = readRegistry(root);
  if (!registry) return result(false, 'invalid-registry', 'investigations/.approvals.json cannot be read. Review it, or delete it and approve the reports again.');
  return { registry, text: fs.readFileSync(reportFile(root, ticket), 'utf8') };
}

function approve(root, ticket, person) {
  const context = open(root, ticket, 'approve');
  if (context.ok === false) return context;
  if (!person) return result(false, 'no-person', 'The approver name is missing. First: node bin/qa.js init global --name "First Last"');
  const previous = check(root, ticket);
  if (previous.state === 'approved') {
    return result(true, 'no-changes', `${ticket} was already approved by ${previous.record.person} (${previous.record.date}) and the report did not change.`, previous.record);
  }
  const eol = context.text.includes('\r\n') ? '\r\n' : '\n';
  const text = STATE_LINE.test(context.text)
    ? context.text.replace(STATE_LINE, 'Status: ready')
    : context.text.replace(/^(#[^\r\n]*\r?\n)?/, (title) => `${title}${title ? eol : ''}Status: ready${eol}`);
  const record = { ticket, hash: fingerprint(text), person, date: stamp() };
  if (text !== context.text) fs.writeFileSync(reportFile(root, ticket), text);
  context.registry.approvals[ticket] = record;
  writeRegistry(root, context.registry);
  journal.append(root, { type: 'approval', rule: 'human-approval', action: 'approve', tool: 'cli', ticket, person, detail: `sha256 ${record.hash.slice(0, 12)}; previous state: ${previous.state}` });
  const again = previous.state === 'modified' ? ' again, with the later changes' : '';
  return result(true, 'approved', `${ticket} approved${again} by ${person}. The approval covers this content: if the report changes, it has to be approved again.`, { ...record, previous: previous.state });
}

function revoke(root, ticket, person) {
  const context = open(root, ticket, 'unapprove');
  if (context.ok === false) return context;
  const previous = check(root, ticket);
  if (previous.state === 'draft' && !previous.record) return result(false, 'not-approved', `${ticket} was not approved.`);
  if (previous.state !== 'draft') fs.writeFileSync(reportFile(root, ticket), context.text.replace(STATE_LINE, 'Status: draft'));
  delete context.registry.approvals[ticket];
  writeRegistry(root, context.registry);
  journal.append(root, { type: 'approval', rule: 'human-approval', action: 'unapprove', tool: 'cli', ticket, person, detail: `previous state: ${previous.state}` });
  return result(true, 'unapproved', `${ticket} is back to draft. The hook blocks edits in repos/ until it is approved again.`, { ticket, previous: previous.state });
}

module.exports = { LABELS, stateOf, fingerprint, check, explain, approve, revoke, registryFile };
