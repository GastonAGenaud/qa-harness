// Runbooks, checklists and playbooks in Markdown, in two scopes: org (versioned) and the project (not versioned).
const fs = require('fs');
const path = require('path');

const plain = (text) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const SECTIONS = {
  runbook: ['Purpose and when to use it', 'Preconditions and access', 'Steps', 'If it fails', 'Rollback'],
  playbook: ['Purpose and when to use it', 'Preconditions and access', 'Steps', 'If it fails', 'Rollback'],
  checklist: ['Purpose and when to use it', 'Preconditions and access', 'Items', 'If an item is not met', 'Rollback'],
};
const FIELDS = ['Type', 'Scope', 'Last verified', 'Source'];

function scopes(root) {
  return {
    org: { dir: path.join(root, 'knowledge', 'runbooks'), note: 'generic for the team and the tools, versioned' },
    project: { dir: path.join(root, 'project', 'runbooks'), note: 'specific to this project, not versioned' },
  };
}

function read(file, scope) {
  const text = fs.readFileSync(file, 'utf8');
  const field = (key) => ((text.match(new RegExp(`^${key}:\\s*(.+)$`, 'm')) || [])[1] || '').trim();
  const purpose = (text.split(/^## Purpose and when to use it\s*$/m)[1] || '').split(/^## /m)[0].trim().split('\n')[0] || '';
  return {
    id: path.basename(file, '.md'),
    scope,
    file,
    title: ((text.match(/^# (.+)$/m) || [])[1] || path.basename(file, '.md')).trim(),
    type: field('Type'),
    verified: field('Last verified'),
    source: field('Source'),
    purpose,
    text,
  };
}

function list(root, only) {
  const result = [];
  for (const [name, scope] of Object.entries(scopes(root))) {
    if (only && only !== name) continue;
    if (!fs.existsSync(scope.dir)) continue;
    for (const entry of fs.readdirSync(scope.dir).sort()) {
      if (entry.endsWith('.md') && entry !== 'INDEX.md') result.push(read(path.join(scope.dir, entry), name));
    }
  }
  return result;
}

// Accepts "id" or "scope:id". If the same id exists in both scopes, asks to choose.
function find(root, ref) {
  if (!ref || ref === true) return { ok: false, message: 'The id is missing: node bin/qa.js runbook show <id>. Ids come from "runbook list".' };
  const [scope, id] = ref.includes(':') ? ref.split(':', 2) : [null, ref];
  const hits = list(root, scope || undefined).filter((runbook) => runbook.id === id);
  if (!hits.length) return { ok: false, message: `There is no runbook "${ref}". See the list: node bin/qa.js runbook list` };
  if (hits.length > 1) return { ok: false, message: `"${id}" exists in ${hits.map((hit) => hit.scope).join(' and ')}. Choose one: ${hits.map((hit) => `${hit.scope}:${id}`).join(' or ')}` };
  return { ok: true, runbook: hits[0] };
}

function search(root, term) {
  const words = plain(term || '').split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return list(root).flatMap((runbook) => {
    if (!words.every((word) => plain(`${runbook.id}\n${runbook.text}`).includes(word))) return [];
    const header = new RegExp(`^(${FIELDS.join('|')}):`);
    const lines = runbook.text.split('\n').filter((line) => line.trim() && !line.startsWith('#') && !header.test(line) && words.some((word) => plain(line).includes(word)));
    return [{ ...runbook, text: undefined, fragment: (lines[0] || runbook.purpose).trim().slice(0, 200) }];
  });
}

// Shape problems of a runbook: header fields and required sections by type.
function problems(runbook) {
  const found = [];
  for (const key of FIELDS) if (!new RegExp(`^${key}:\\s*\\S`, 'm').test(runbook.text)) found.push(`missing "${key}:"`);
  const sections = SECTIONS[runbook.type];
  if (!sections) return [...found, `unknown type "${runbook.type}": runbook, checklist or playbook`];
  for (const section of sections) if (!new RegExp(`^## ${section}\\s*$`, 'm').test(runbook.text)) found.push(`missing section "${section}"`);
  const declared = ((runbook.text.match(/^Scope:\s*(\S+)/m) || [])[1] || '').trim();
  if (declared && declared !== runbook.scope) found.push(`declares scope "${declared}" but is in ${runbook.scope}`);
  return found;
}

module.exports = { scopes, list, find, search, problems, SECTIONS };
