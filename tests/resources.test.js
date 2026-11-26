#!/usr/bin/env node
// Links and knowledge base from the global configuration, the timesheet provider switch and the JSON reads of the console.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const HARNESS = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-resources-'));
const results = [];
const check = (name, actual, expected) => results.push([name, actual === expected, `${actual} (expected ${expected})`]);

const demo = require('../bin/demo').create(HARNESS, path.join(tmp, 'demo'));
const env = { ...process.env, QA_HARNESS_HOME: demo.home, BROWSER: 'true' };
delete env.CLAUDECODE;
const cli = (...args) => spawnSync(process.execPath, [path.join(demo.destination, 'bin', 'qa.js'), ...args], { env, encoding: 'utf8' });
const json = (...args) => {
  try {
    return JSON.parse(cli(...args, '--json').stdout);
  } catch {
    return null;
  }
};
const globalFile = path.join(demo.home, 'global.json');
const editGlobal = (change) => fs.writeFileSync(globalFile, JSON.stringify(change(JSON.parse(fs.readFileSync(globalFile, 'utf8'))), null, 2));

check('kb: without an index it says so plainly', /No knowledge base index is configured/.test(cli('kb', 'onboarding').stdout), true);
check('kb: without an index, JSON says no-index', json('kb', 'onboarding').code, 'no-index');
check('kb: without terms it fails', cli('kb').status, 1);
const index = [
  { title: 'Onboarding checklist', url: 'https://kb.example.com/onboarding', tags: ['people', 'process'], summary: 'First week steps for a new hire.' },
  { title: 'Brand guidelines', url: 'https://kb.example.com/brand', tags: ['brand'], summary: 'Logo, colors and typography.' },
  { title: 'Vacation policy', url: 'https://kb.example.com/vacation', tags: ['policy', 'people'], summary: 'How to request days off.' },
];
fs.writeFileSync(path.join(demo.home, 'kb.json'), JSON.stringify(index));
editGlobal((config) => ({ ...config, knowledgeBase: { connector: 'none', index: 'kb.json' } }));
check('kb: every word must match title, tags or summary', json('kb', 'people', 'policy').results.map((entry) => entry.title).join(), 'Vacation policy');
check('kb: matching ignores case and accents', json('kb', 'TYPOGRAPHÝ').results.map((entry) => entry.title).join(), 'Brand guidelines');
check('kb: matching ignores case', json('kb', 'LOGO').results.map((entry) => entry.title).join(), 'Brand guidelines');
check('kb: text output shows the link', /Onboarding checklist[\s\S]+https:\/\/kb\.example\.com\/onboarding/.test(cli('kb', 'new', 'hire').stdout), true);
check('kb: no results says so', /No results in the knowledge base index/.test(cli('kb', 'payroll').stdout), true);
editGlobal((config) => ({ ...config, knowledgeBase: { connector: 'confluence', index: 'missing.json' } }));
check('kb: an index that cannot be read fails', cli('kb', 'brand').status, 1);

check('resources: empty by default', `${json('resources').resources.length}/${json('resources').calendar.length}`, '0/0');
check('resources: empty says how to add them', /No resources configured/.test(cli('resources').stdout), true);
editGlobal((config) => ({ ...config, links: { resources: [{ id: 'ci', name: 'CI dashboard', group: 'Engineering', url: 'https://ci.example.com' }], calendar: [{ id: 'team', name: 'Team', url: 'https://calendar.example.com/team' }] } }));
check('resources: lists resources and calendar', /CI dashboard[\s\S]+Calendar: Team/.test(cli('resources').stdout), true);
check('resources: JSON keeps both lists', `${json('resources').resources[0].id}/${json('resources').calendar[0].id}`, 'ci/team');
check('resources: opening an unknown id fails', `${cli('resources', 'open', 'nope').status}/${json('resources', 'open', 'nope').code}`, '1/no-resource');

editGlobal((config) => ({ ...config, timesheet: { provider: 'none' } }));
check('timesheet: without a provider it says how to set one', json('timesheet').code, 'no-provider');
editGlobal((config) => ({ ...config, timesheet: { provider: 'jira' } }));
check('timesheet: with Jira it points to the connector', `${json('timesheet').code}/${/log-hours skill/.test(json('timesheet').message)}`, 'use-connector/true');
editGlobal((config) => ({ ...config, timesheet: { provider: 'redmine', site: '' } }));
check('timesheet: Redmine without a site', json('timesheet').code, 'no-site');

const catalog = json('catalog');
check('catalog: JSON has areas, personas, skills and map', ['areas', 'personas', 'skills', 'map'].every((key) => Array.isArray(catalog[key])), true);
const map = json('map');
check('map: JSON has purpose, phases and tickets', `${typeof map.purpose}/${Array.isArray(map.phases)}/${map.tickets[0].ticket}`, 'string/true/DEMO-101');
const skills = json('skills', 'runbook');
check('skills: search returns the skill with its personas', `${skills[0].id}/${skills[0].personas.length > 0}`, 'runbook/true');
const persona = json('persona');
check('persona: personas, palette and icons', `${Array.isArray(persona.personas)}/${Array.isArray(persona.palette)}/${persona.icons.includes('compass')}`, 'true/true/true');
const batch = json('batch', 'persona', 'preset', 'skills', 'memory', 'status', 'catalog');
check('batch: each read answers like its --json', `${Array.isArray(batch.persona.personas)}/${Array.isArray(batch.preset)}/${Array.isArray(batch.status)}/${batch.catalog.code}`, 'true/true/true/not-batchable');
const context = json('context');
check('context: JSON keys', Object.keys(context).join(), 'person,project,guardrails,reports,repos,memory,sync');
check('context: the demo repo is on the ticket branch', context.repos.map((repo) => `${repo.repo}:${repo.branch}`).join(), 'acme-shop:DEMO-101-account-lockout');
check('config: effective keys', Object.keys(json('config') || {}).join(), 'person,timesheet,links,knowledgeBase,project');

fs.rmSync(tmp, { recursive: true, force: true });
let bad = 0;
for (const [name, ok, detail] of results) {
  if (!ok) bad++;
  console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${detail}`}`);
}
console.log(bad ? `\n${bad} of ${results.length} cases failed` : `\n${results.length} cases, all passing`);
process.exitCode = bad ? 1 : 0;
