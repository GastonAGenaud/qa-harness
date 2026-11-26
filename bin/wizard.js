// "init" assistant: the questions, their defaults and their validation, separate from keyboard input so they can be tested.
const readline = require('readline');

const WEB = /^https?:\/\/[^\s/]+\S*$/i;
const yes = (value) => /^(y|yes)$/i.test(value);
const oneOf = (options) => (value) => (options.includes(value) ? null : `Options: ${options.join(', ')}.`);
const yesNo = (value) => (/^(y|yes|n|no)$/i.test(value) ? null : 'Answer y or n.');
const optional = (check) => (value) => (value ? check(value) : null);
const lower = (value) => value.toLowerCase();
const webAddress = optional((value) => (WEB.test(value) ? null : 'The address starts with http:// or https://.'));

// "state" is what already exists: { global, project, hasDocument }. The global configuration is only asked when missing.
function questions(state = {}) {
  const person = (state.global || {}).person || {};
  const timesheet = (state.global || {}).timesheet || {};
  const project = state.project || {};
  const tracker = project.tracker || {};
  const hours = project.hours || {};
  const needsGlobal = !person.name;
  const fresh = (answers) => !state.hasDocument || yes(answers.regenerate || '');
  const global = [
    { id: 'name', text: 'First and last name', default: person.name, validate: (value) => (/^[^-\s]/.test(value) ? null : 'The name cannot be empty: it signs the approvals.') },
    { id: 'email', text: 'Email', default: person.email, validate: (value) => (/^[^\s@-][^\s@]*@[^\s@]+\.[^\s@]+$/.test(value) ? null : 'That does not look like an email: name@domain.') },
    { id: 'timesheet', text: 'Timesheet provider', options: ['none', 'jira', 'redmine'], default: timesheet.provider || 'none', normalize: lower },
    { id: 'timesheetSite', text: 'Timesheet address (empty if not known yet)', default: timesheet.site, when: (answers) => answers.timesheet !== 'none', validate: webAddress },
    { id: 'roles', text: 'Install the roles and skills for every project on this machine? (y/n)', default: 'n', validate: yesNo, normalize: lower },
  ].map((question) => ({ ...question, scope: 'global', when: question.when || (() => true) }));
  const perProject = [
    { id: 'regenerate', text: `project/PROJECT.md already exists${project.name ? ` (${project.name})` : ''}. Regenerate it? What was filled in by hand is lost (y/n)`, default: 'n', when: () => Boolean(state.hasDocument), validate: yesNo, normalize: lower },
    { id: 'project', text: 'Project name', default: project.name, validate: (value) => (/^[^-\s]/.test(value) ? null : 'The project name cannot be empty.') },
    { id: 'tracker', text: 'Ticket tracker', options: ['jira', 'redmine', 'azure'], default: tracker.type || 'jira', normalize: lower },
    { id: 'site', text: 'Tracker address (empty if not known yet)', default: tracker.site, validate: webAddress },
    { id: 'prefix', text: 'Ticket prefix, for example DEMO (empty if none)', default: tracker.prefix, normalize: (value) => value.toUpperCase(), validate: optional((value) => (/^[A-Z][A-Z0-9]+$/.test(value) ? null : 'The prefix has letters and digits, no dashes or spaces: DEMO.')) },
    { id: 'hours', text: 'Project hours system', options: ['jira', 'redmine', 'sheet', 'none'], default: (answers) => hours.provider || (answers.tracker === 'jira' ? 'jira' : 'none'), normalize: lower },
    { id: 'hoursPerDay', text: 'Hours per working day', default: String(hours.hoursPerDay || 8), normalize: (value) => value.replace(',', '.'), validate: (value) => (Number(value) > 0 && Number(value) <= 24 ? null : 'A number between 1 and 24.') },
    { id: 'fixedTicket', text: 'Fixed ticket for meetings and its hours, for example DEMO-1:1 (empty if none)', default: (hours.fixedTickets || [])[0], normalize: (value) => value.toUpperCase(), validate: optional((value) => (/^[A-Z][A-Z0-9]+-\d+(:\d+([.,]\d+)?)?$/.test(value) ? null : 'Format: DEMO-1:1 (ticket, colon and hours per day).')) },
    { id: 'protected', text: 'Protected branches, comma separated', default: (project.protectedBranches || ['main', 'master', 'develop', 'dev']).join(','), normalize: (value) => value.split(',').map((branch) => branch.trim()).filter(Boolean).join(','), validate: (value) => (value && value.split(',').every((branch) => /^[\w./-]+$/.test(branch)) ? null : 'At least one branch; names without spaces, comma separated.') },
    { id: 'connector', text: 'Add the Jira and Confluence (Atlassian) connector? (y/n)', default: 'y', validate: yesNo, normalize: lower },
  ].map((question) => {
    const when = question.when || ((answers) => fresh(answers) && (question.id !== 'connector' || answers.tracker === 'jira'));
    return { ...question, scope: 'project', when };
  });
  return [...(needsGlobal ? global : []), ...perProject];
}

// "ask" receives the question, its default and the error of the previous attempt, and returns the text or null if input was cut.
async function interview(list, ask) {
  const answers = {};
  for (const question of list) {
    if (!question.when(answers)) continue;
    const fallback = String((typeof question.default === 'function' ? question.default(answers) : question.default) || '');
    let error = null;
    for (;;) {
      const typed = await ask(question, fallback, error);
      if (typed === null || typed === undefined) return null;
      const value = (question.normalize || ((text) => text))(typed.trim() || fallback);
      error = question.options ? oneOf(question.options)(value) : question.validate ? question.validate(value, answers) : null;
      if (!error) {
        answers[question.id] = value;
        break;
      }
    }
  }
  return answers;
}

// The answers become the same arguments "init global" and "init project" accept: a single path to apply them.
function plan(answers) {
  const pairs = (map) => Object.entries(map).flatMap(([flag, value]) => (value ? [`--${flag}`, String(value)] : []));
  const steps = [];
  if (answers.name) {
    steps.push(['init', 'global', ...pairs({ name: answers.name, email: answers.email, timesheet: answers.timesheet, 'timesheet-site': answers.timesheetSite }), ...(yes(answers.roles || '') ? ['--roles'] : [])]);
  }
  if (answers.project) {
    const flags = { tracker: answers.tracker, site: answers.site, prefix: answers.prefix, hours: answers.hours, 'hours-per-day': answers.hoursPerDay, 'fixed-ticket': (answers.fixedTicket || '').replace(',', '.'), protected: answers.protected, mcp: yes(answers.connector || '') ? 'atlassian' : '' };
    steps.push(['init', 'project', answers.project, ...pairs(flags), ...(yes(answers.regenerate || '') ? ['--force'] : [])]);
  }
  return steps;
}

function prompt(question, fallback) {
  return `${question.text}${question.options ? ` (${question.options.join(', ')})` : ''}${fallback ? ` [${fallback}]` : ''}: `;
}

// The only part that touches the keyboard. Lines are queued: pasting several answers loses none.
// If the input is cut (Ctrl+D), it answers null and the assistant changes nothing.
function keyboard(input = process.stdin, output = process.stdout) {
  const reader = readline.createInterface({ input, output });
  const lines = [];
  const waiting = [];
  let closed = false;
  reader.on('line', (line) => (waiting.length ? waiting.shift()(line) : lines.push(line)));
  reader.on('close', () => {
    closed = true;
    while (waiting.length) waiting.shift()(null);
  });
  const ask = (question, fallback, error) => new Promise((resolve) => {
    if (error) output.write(`  ${error}\n`);
    if (lines.length || closed) {
      output.write(`${prompt(question, fallback)}${lines.length ? lines[0] : ''}\n`);
      return resolve(lines.length ? lines.shift() : null);
    }
    waiting.push(resolve);
    reader.setPrompt(prompt(question, fallback));
    reader.prompt();
  });
  return { ask, close: () => reader.close() };
}

module.exports = { questions, interview, plan, prompt, keyboard };
