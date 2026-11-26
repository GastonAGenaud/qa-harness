#!/usr/bin/env node
// Runbooks: reading both scopes, search, required shape, confidentiality of knowledge/ and the console runbook command.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const api = require('../bin/runbooks');

const HARNESS = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-runbooks-'));
const results = [];
const check = (name, actual, expected) => results.push([name, actual === expected, `${actual} (expected ${expected})`]);

const body = (title, type, scope, extra = '') => {
  const sections = api.SECTIONS[type] || api.SECTIONS.runbook;
  return `# ${title}\n\nType: ${type}\nScope: ${scope}\nLast verified: 2026-11-26 — Jane Doe — run end to end\nSource: official documentation\n\n${sections.map((section, i) => `## ${section}\n${i === 0 ? `Purpose of ${title}.` : 'Text.'}\n`).join('\n')}${extra}`;
};
function workspace(name) {
  const root = path.join(tmp, name);
  for (const dir of ['knowledge/runbooks', 'project/runbooks']) fs.mkdirSync(path.join(root, dir), { recursive: true });
  return root;
}
const write = (root, scope, id, text) => fs.writeFileSync(path.join(root, scope === 'org' ? 'knowledge' : 'project', 'runbooks', `${id}.md`), text);

const root = workspace('one');
write(root, 'org', 'emulator', body('Bring up the emulator', 'runbook', 'org', '\nUse `adb devices` to see the session.\n'));
write(root, 'org', 'regression', body('Regression before a release', 'checklist', 'org'));
write(root, 'project', 'device-farm', body('Add a phone to the device farm', 'runbook', 'project', '\nThe profile carries udid and alias.\n'));
fs.writeFileSync(path.join(root, 'knowledge', 'runbooks', 'INDEX.md'), '# Index\n\nemulator device-farm\n');
fs.writeFileSync(path.join(root, 'knowledge', 'runbooks', 'notes.txt'), 'emulator');

const all = api.list(root);
check('lists both scopes', all.map((runbook) => `${runbook.scope}:${runbook.id}`).join(','), 'org:emulator,org:regression,project:device-farm');
check('ignores INDEX.md and what is not Markdown', all.some((runbook) => runbook.id === 'INDEX' || runbook.id === 'notes'), false);
check('reads the header', `${all[0].type}/${all[0].verified.slice(0, 10)}/${all[0].source}`, 'runbook/2026-11-26/official documentation');
check('reads the purpose', all[0].purpose, 'Purpose of Bring up the emulator.');
check('filters by scope', api.list(root, 'project').map((runbook) => runbook.id).join(','), 'device-farm');
check('without folders it does not fail', api.list(path.join(tmp, 'empty')).length, 0);

check('show by id', api.find(root, 'device-farm').runbook.scope, 'project');
check('show an id that does not exist', api.find(root, 'nothing').ok, false);
check('show without an id', api.find(root, undefined).ok, false);
write(root, 'project', 'emulator', body('Bring up the project emulator', 'runbook', 'project'));
const twice = api.find(root, 'emulator');
check('an id in both scopes asks to choose', `${twice.ok}/${/org:emulator or project:emulator/.test(twice.message)}`, 'false/true');
check('scope:id picks one', api.find(root, 'project:emulator').runbook.title, 'Bring up the project emulator');

check('search requires every word', api.search(root, 'udid alias').map((hit) => hit.id).join(','), 'device-farm');
check('search ignores accents', api.search(root, 'r\u00e9gression').map((hit) => hit.id).join(','), 'regression');
check('search says the scope', api.search(root, 'farm')[0].scope, 'project');
check('the fragment is not the header', api.search(root, 'adb')[0].fragment, 'Use `adb devices` to see the session.');
check('search without terms returns nothing', api.search(root, '  ').length, 0);
check('search does not return the full text', api.search(root, 'farm')[0].text, undefined);

check('a complete runbook has no problems', api.problems(api.find(root, 'device-farm').runbook).length, 0);
check('a checklist uses its own sections', api.problems(api.find(root, 'regression').runbook).length, 0);
write(root, 'org', 'broken', '# Broken\n\nType: runbook\nScope: project\n\n## Steps\n1. something\n');
const broken = api.problems(api.find(root, 'broken').runbook);
check('detects the incomplete header', broken.includes('missing "Last verified:"') && broken.includes('missing "Source:"'), true);
check('detects the missing sections', broken.includes('missing section "Rollback"') && broken.includes('missing section "If it fails"'), true);
check('detects the wrong scope', broken.some((problem) => /declares scope "project" but is in org/.test(problem)), true);
write(root, 'org', 'odd', body('Odd', 'manual', 'org'));
check('detects an unknown type', api.problems(api.find(root, 'odd').runbook).some((problem) => /unknown type "manual"/.test(problem)), true);

// Real content of the harness.
const real = api.list(HARNESS, 'org');
check('there are generic org runbooks', real.length >= 3, true);
for (const runbook of real) check(`knowledge/runbooks/${runbook.id}.md has the required shape`, api.problems(runbook).join('; '), '');
const index = fs.readFileSync(path.join(HARNESS, 'knowledge', 'runbooks', 'INDEX.md'), 'utf8');
for (const runbook of real) check(`the org index lists ${runbook.id}`, index.includes(`(${runbook.id}.md)`), true);
for (const link of index.match(/\(([^)]+\.md)\)/g) || []) check(`the org index points to a file that exists: ${link}`, fs.existsSync(path.join(HARNESS, 'knowledge', 'runbooks', link.slice(1, -1))), true);
const config = fs.existsSync(path.join(HARNESS, 'project', 'config.json')) ? JSON.parse(fs.readFileSync(path.join(HARNESS, 'project', 'config.json'), 'utf8')) : {};
const tracker = config.tracker || {};
const projectTerms = [...(config.name || '').split(/[()]/), tracker.prefix, (String(tracker.site || '').match(/\/\/([^/]+)/) || [])[1]].map((term) => (term || '').trim()).filter((term) => term.length > 2);
const escape = (term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const forbidden = (text) => (text.match(/\b[A-Z]{3,}-\d{2,}\b|\.local\b|https?:\/\/(?!127\.0\.0\.1|localhost)\S+/) || (projectTerms.length && text.match(new RegExp(projectTerms.map(escape).join('|'), 'i'))) || [''])[0];
check('the confidentiality rule detects tickets, hosts and links', [forbidden('see DEMO-123'), forbidden('srv.internal.local'), forbidden('at https://example.com/x'), forbidden('http://127.0.0.1:4723/status')].join('|'), 'DEMO-123|.local|https://example.com/x|');
for (const runbook of real) check(`knowledge/runbooks/${runbook.id}.md has no tickets, hosts or project names`, forbidden(runbook.text), '');
for (const runbook of api.list(HARNESS, 'project')) check(`project/runbooks/${runbook.id}.md has the required shape`, api.problems(runbook).join('; '), '');

for (const [file, sections] of [['runbook.md', api.SECTIONS.runbook], ['checklist.md', api.SECTIONS.checklist]]) {
  const text = fs.readFileSync(path.join(HARNESS, 'templates', file), 'utf8');
  check(`templates/${file} has the required sections`, sections.filter((section) => !text.includes(`## ${section}`)).join(', '), '');
  check(`templates/${file} asks for last verified and source`, /^Last verified: YYYY-MM-DD/m.test(text) && /^Source:/m.test(text), true);
}
const ignored = spawnSync('git', ['-C', HARNESS, 'check-ignore', '-q', 'project/runbooks/example.md']);
const tracked = spawnSync('git', ['-C', HARNESS, 'check-ignore', '-q', 'knowledge/runbooks/example.md']);
check('project/runbooks is not versioned', ignored.status, 0);
check('knowledge/runbooks is versioned', tracked.status, 1);

const catalog = JSON.parse(fs.readFileSync(path.join(HARNESS, 'catalog.json'), 'utf8'));
const skill = catalog.skills.find((entry) => entry.id === 'runbook') || {};
check('the skill is in the catalog with askLike', Boolean(skill.askLike), true);
for (const persona of ['orchestrator', 'automation-engineer', 'ci-cd', 'qa-lead']) check(`${persona} has the runbook skill`, ((catalog.personas.find((entry) => entry.id === persona) || {}).skills || []).includes('runbook'), true);
check('the skill has frontmatter with its name', /^---\nname: runbook\ndescription: .+\n---/.test(fs.readFileSync(path.join(HARNESS, '.claude', 'skills', 'runbook', 'SKILL.md'), 'utf8')), true);

// Console, on an isolated instance.
const demo = require('../bin/demo').create(HARNESS, path.join(tmp, 'demo'));
const env = { ...process.env, QA_HARNESS_HOME: demo.home };
const cli = (...args) => spawnSync(process.execPath, [path.join(demo.destination, 'bin', 'qa.js'), ...args], { env, encoding: 'utf8' });
const json = (...args) => JSON.parse(cli(...args, '--json').stdout || 'null');
fs.mkdirSync(path.join(demo.destination, 'project', 'runbooks'), { recursive: true });
fs.writeFileSync(path.join(demo.destination, 'project', 'runbooks', 'restart-environment.md'), body('Restart the test environment', 'runbook', 'project', '\nAsk infrastructure for the restart.\n'));
const listed = json('runbook', 'list');
check('console: list goes through both scopes', `${listed.some((runbook) => runbook.scope === 'org')}/${listed.some((runbook) => runbook.scope === 'project' && runbook.id === 'restart-environment')}`, 'true/true');
check('console: list without the full text', listed.every((runbook) => runbook.text === undefined), true);
check('console: list by default shows the scopes', /^org .*knowledge\/runbooks\/$/m.test(cli('runbook').stdout) && /^project .*project\/runbooks\/$/m.test(cli('runbook').stdout), true);
check('console: search says which scope it comes from', json('runbook', 'search', 'restart', 'infrastructure').map((hit) => `${hit.scope}:${hit.id}`).join(','), 'project:restart-environment');
check('console: show prints the runbook and its scope', /^project \(not versioned\) · project\/runbooks\/restart-environment\.md\n# Restart the test environment/.test(cli('runbook', 'show', 'restart-environment').stdout), true);
const missing = cli('runbook', 'show', 'does-not-exist');
check('console: showing an id that does not exist exits with an error', `${missing.status}/${/There is no runbook/.test(missing.stdout)}`, '1/true');
check('console: an unknown action exits with an error', cli('runbook', 'delete').status, 1);
check('console: the help mentions runbook', /runbook \[list \| show <id> \| search <terms>\]/.test(cli('help').stdout), true);
const memory = json('memory', 'search', 'restart');
check('console: memory search includes the runbooks', memory.some((hit) => hit.scope === 'runbook' && hit.origin === 'project'), true);
const appium = json('memory', 'search', 'uiautomator2', 'emulator');
check('console: memory search does not duplicate the org runbooks', appium.filter((hit) => /appium-local-emulator\.md$/.test(hit.file)).map((hit) => hit.scope).join(','), 'runbook');
check('console: doctor accepts the catalog with the skill', /Catalog consistent with roles and skills\n/.test(cli('doctor').stdout), true);

fs.rmSync(tmp, { recursive: true, force: true });
let bad = 0;
for (const [name, ok, detail] of results) {
  if (!ok) bad++;
  console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${detail}`}`);
}
console.log(bad ? `\n${bad} of ${results.length} cases failed` : `\n${results.length} cases, all passing`);
process.exitCode = bad ? 1 : 0;
