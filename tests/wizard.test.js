#!/usr/bin/env node
// Init assistant: the questions, defaults and validation with scripted answers, the keyboard layer with a fake stream, and the result applied by the console.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PassThrough } = require('stream');
const { spawnSync } = require('child_process');
const assistant = require('../bin/wizard');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-wizard-'));
const results = [];
const check = (name, actual, expected) => results.push([name, actual === expected, `${actual} (expected ${expected})`]);

// Answers one question at a time and keeps what was asked, with its default and the error of the previous attempt.
function scripted(answers) {
  const asked = [];
  const ask = async (question, fallback, error) => {
    asked.push({ id: question.id, fallback, error });
    return answers.length ? answers.shift() : null;
  };
  return { ask, asked };
}
const ids = (list) => list.map((question) => question.id).join(',');
const existing = { global: { person: { name: 'Jane Doe', email: 'jane@example.com' }, timesheet: { provider: 'redmine' } }, project: { name: 'Acme', tracker: { type: 'jira', site: 'https://example.atlassian.net', prefix: 'DEMO' }, hours: { provider: 'jira', hoursPerDay: 6 }, protectedBranches: ['main'] }, hasDocument: true };

async function main() {
  check('with nothing configured it asks the global part first and then the project', ids(assistant.questions({})), 'name,email,timesheet,timesheetSite,roles,regenerate,project,tracker,site,prefix,hours,hoursPerDay,fixedTicket,protected,connector');
  check('with the global configuration done it does not ask it again', ids(assistant.questions({ global: existing.global })).startsWith('regenerate,project'), true);

  const fresh = scripted(['Jane Doe', 'jane@example.com', 'redmine', 'https://redmine.example.com', '', 'Acme Shop', '', 'https://example.atlassian.net', 'demo', '', '', 'demo-1:1', '', '']);
  const answers = await assistant.interview(assistant.questions({}), fresh.ask);
  check('the timesheet provider defaults to none', fresh.asked.find((item) => item.id === 'timesheet').fallback, 'none');
  check('Enter accepts the default value', `${answers.roles}/${answers.tracker}/${answers.hoursPerDay}/${answers.protected}/${answers.connector}`, 'n/jira/8/main,master,develop,dev/y');
  check('without PROJECT.md it does not ask whether to regenerate', fresh.asked.some((item) => item.id === 'regenerate'), false);
  check('the prefix and the fixed ticket are upper case', `${answers.prefix}/${answers.fixedTicket}`, 'DEMO/DEMO-1:1');
  check('the project hours system follows the tracker', fresh.asked.find((item) => item.id === 'hours').fallback, 'jira');
  const steps = assistant.plan(answers);
  check('plan: init global', steps[0].join(' '), 'init global --name Jane Doe --email jane@example.com --timesheet redmine --timesheet-site https://redmine.example.com');
  check('plan: init project', steps[1].join(' '), 'init project Acme Shop --tracker jira --site https://example.atlassian.net --prefix DEMO --hours jira --hours-per-day 8 --fixed-ticket DEMO-1:1 --protected main,master,develop,dev --mcp atlassian');

  const picky = scripted(['', 'Jane Doe', 'jane-no-at', 'jane@example.com', 'excel', 'none', 'y', 'Acme', 'trello', 'redmine', 'redmine.internal', '', 'pr-1', '', '', '30', '7,5', 'x', '', 'main, release/1.x']);
  const strict = await assistant.interview(assistant.questions({}), picky.ask);
  const errorsOf = (id) => picky.asked.filter((item) => item.id === id && item.error).length;
  check('an empty name is asked again', errorsOf('name'), 1);
  check('an invalid email is asked again, with the reason', `${errorsOf('email')}/${/email/.test(picky.asked.filter((item) => item.id === 'email')[1].error)}`, '1/true');
  check('an option that does not exist is asked again', `${errorsOf('timesheet')}/${errorsOf('tracker')}`, '1/1');
  check('without a timesheet provider it does not ask its address', picky.asked.some((item) => item.id === 'timesheetSite'), false);
  check('an address without http is rejected and empty is accepted', `${errorsOf('site')}/${strict.site}`, '1/');
  check('a prefix with a dash is rejected and empty is accepted', `${errorsOf('prefix')}/${strict.prefix}`, '1/');
  check('hours per day are validated and accept a decimal comma', `${errorsOf('hoursPerDay')}/${strict.hoursPerDay}`, '1/7.5');
  check('a mistyped fixed ticket is rejected', errorsOf('fixedTicket'), 1);
  check('protected branches are tidied without spaces', strict.protected, 'main,release/1.x');
  check('the Atlassian connector is only offered with Jira', picky.asked.some((item) => item.id === 'connector'), false);
  check('plan: roles for every project and no connector', `${assistant.plan(strict)[0].includes('--roles')}/${assistant.plan(strict)[1].includes('--mcp')}`, 'true/false');

  const keep = scripted(['']);
  const kept = await assistant.interview(assistant.questions(existing), keep.ask);
  check('with an existing PROJECT.md, by default it is not regenerated', `${kept.regenerate}/${keep.asked.length}/${assistant.plan(kept).length}`, 'n/1/0');
  const redo = scripted(['y', '', '', '', '', '', '', '', '', '']);
  const redone = await assistant.interview(assistant.questions(existing), redo.ask);
  check('when regenerating, the current values are the defaults', `${redone.project}/${redone.prefix}/${redone.hoursPerDay}/${redone.protected}`, 'Acme/DEMO/6/main');
  check('plan: regenerating uses --force', assistant.plan(redone)[0].slice(-1)[0], '--force');
  check('if the input is cut it returns no partial answers', await assistant.interview(assistant.questions({}), scripted(['Jane Doe']).ask), null);
  check('the question shows options and default value', assistant.prompt({ text: 'Ticket tracker', options: ['jira', 'redmine'] }, 'jira'), 'Ticket tracker (jira, redmine) [jira]: ');

  const input = new PassThrough();
  const output = new PassThrough();
  let shown = '';
  output.on('data', (chunk) => (shown += chunk));
  const keys = assistant.keyboard(input, output);
  const typed = keys.ask({ text: 'First and last name' }, '', 'The name cannot be empty.');
  input.write('Jane Doe\n');
  check('keyboard: returns what is typed', await typed, 'Jane Doe');
  check('keyboard: shows the previous error and the question', /The name cannot be empty\.\nFirst and last name: /.test(shown), true);
  input.write('jane@example.com\nredmine\n');
  await new Promise((resolve) => setImmediate(resolve));
  const pasted = [await keys.ask({ text: 'Email' }, ''), await keys.ask({ text: 'Timesheet provider' }, 'redmine')];
  check('keyboard: several answers pasted together are not lost', pasted.join(), 'jane@example.com,redmine');
  const cut = keys.ask({ text: 'Redmine address' }, '');
  input.end();
  check('keyboard: if the input is cut it answers null', await cut, null);
  check('keyboard: and keeps answering null afterwards', await keys.ask({ text: 'Other' }, ''), null);
  keys.close();

  const demo = require('../bin/demo').create(path.join(__dirname, '..'), path.join(tmp, 'demo'));
  for (const name of ['PROJECT.md', 'config.json', 'gotchas.md']) fs.rmSync(path.join(demo.destination, 'project', name));
  fs.rmSync(path.join(demo.destination, '.mcp.json'), { force: true });
  const env = { ...process.env, QA_HARNESS_HOME: path.join(tmp, 'new-person') };
  const cli = (...args) => spawnSync(process.execPath, [path.join(demo.destination, 'bin', 'qa.js'), ...args], { env, encoding: 'utf8', input: '' });
  const blind = cli('init');
  check('without an interactive terminal, init shows the help', `${blind.status}/${/node bin\/qa\.js init global/.test(blind.stdout)}`, '0/true');
  check('and creates nothing', fs.existsSync(path.join(env.QA_HARNESS_HOME, 'global.json')) || fs.existsSync(path.join(demo.destination, 'project', 'config.json')), false);
  check('the assistant steps are applied with the usual parameters', steps.map((step) => cli(...step).status).join(), '0,0');
  const global = JSON.parse(fs.readFileSync(path.join(env.QA_HARNESS_HOME, 'global.json'), 'utf8'));
  const project = JSON.parse(fs.readFileSync(path.join(demo.destination, 'project', 'config.json'), 'utf8'));
  check('global configuration created', `${global.person.name}/${global.person.email}/${global.timesheet.provider}/${global.timesheet.site}`, 'Jane Doe/jane@example.com/redmine/https://redmine.example.com');
  check('global configuration has empty links and no knowledge base index', `${global.links.resources.length}/${global.links.calendar.length}/${global.knowledgeBase.connector}`, '0/0/none');
  check('project configuration created', `${project.name}/${project.tracker.type}/${project.tracker.prefix}/${project.hours.provider}/${project.hours.fixedTickets[0]}/${project.protectedBranches.length}/${project.connectors.join()}`, 'Acme Shop/jira/DEMO/jira/DEMO-1:1/4/atlassian');
  check('PROJECT.md, gotchas and connector created', ['project/PROJECT.md', 'project/gotchas.md', '.mcp.json'].every((file) => fs.existsSync(path.join(demo.destination, file))), true);
  check('repeating init project without --force still protects PROJECT.md', cli(...steps[1]).status, 1);

  fs.rmSync(tmp, { recursive: true, force: true });
  let bad = 0;
  for (const [name, ok, detail] of results) {
    if (!ok) bad++;
    console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${detail}`}`);
  }
  console.log(bad ? `\n${bad} of ${results.length} cases failed` : `\n${results.length} cases, all passing`);
  process.exitCode = bad ? 1 : 0;
}

main();
