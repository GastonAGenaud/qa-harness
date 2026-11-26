#!/usr/bin/env node
// Presets of the primary roles: catalog, project (project/config.json) and the person's own.
const fs = require('fs');
const os = require('os');
const path = require('path');
const api = require('../bin/teams');

let failures = 0;
let total = 0;
function check(name, actual, expected) {
  total += 1;
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;
  console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${JSON.stringify(actual)} (expected ${JSON.stringify(expected)})`}`);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-teams-'));
const globalFile = path.join(root, 'global.json');
fs.writeFileSync(path.join(root, 'catalog.json'), JSON.stringify({ personas: [
  { id: 'orchestrator', name: 'Orchestrator', type: 'primary', subagents: ['investigator'], presets: [{ id: 'base', name: 'Base', subagents: ['investigator'], prompt: 'Investigate {ticket}.' }] },
  { id: 'investigator', name: 'Investigator', type: 'subagent' },
] }));
const ids = () => api.teams(root, globalFile)[0].presets.map((preset) => `${preset.id}:${preset.source}`);

check('without project/config.json only the catalog presets remain', ids(), ['base:catalog']);
fs.mkdirSync(path.join(root, 'project'));
fs.writeFileSync(path.join(root, 'project', 'config.json'), JSON.stringify({ presets: { orchestrator: [
  { id: 'demo', name: 'Demo', subagents: ['investigator'], prompt: 'Investigate DEMO-1 and stop before writing to the tracker.' },
  { id: 'broken', name: 'No prompt' },
] } }));
check('adds the valid project presets and drops the incomplete ones', ids(), ['base:catalog', 'demo:project']);
check('the project preset is invoked without a ticket', api.invoke(root, globalFile, 'orchestrator', 'demo', {}).prompt, 'Preset "Demo". Investigate DEMO-1 and stop before writing to the tracker. Delegate to: investigator. Load the context before starting.');
check('a catalog preset with {ticket} asks for one', api.invoke(root, globalFile, 'orchestrator', 'base', {}).code, 'missing-ticket');
check('a project preset is not removed from the console', api.removePreset(root, globalFile, 'orchestrator', 'demo').message, 'Project presets are changed in project/config.json.');
check('an own preset with the same id cannot be added', api.addPreset(root, globalFile, 'orchestrator', 'demo', { name: 'X', prompt: 'Y' }).ok, false);
check('an own preset is added and removed', [api.addPreset(root, globalFile, 'orchestrator', 'mine', { name: 'Mine', prompt: 'Review {ticket}.' }).ok, ids().includes('mine:own'), api.removePreset(root, globalFile, 'orchestrator', 'mine').ok], [true, true, true]);
fs.writeFileSync(path.join(root, 'project', 'config.json'), '{ broken');
check('an invalid project/config.json does not break the presets', ids(), ['base:catalog']);

fs.rmSync(root, { recursive: true, force: true });
console.log(`\n${failures ? `${failures} of ${total} cases failed` : `${total} cases, all passing`}`);
process.exit(failures ? 1 : 0);
