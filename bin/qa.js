#!/usr/bin/env node
// Harness CLI: initialization (global and per project), diagnostics, report state, hours and connectors.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const GLOBAL_DIR = process.env.QA_HARNESS_HOME || path.join(os.homedir(), '.config', 'qa-harness');
const GLOBAL_FILE = path.join(GLOBAL_DIR, 'global.json');
const PROJECT_DIR = path.join(ROOT, 'project');
const PROJECT_FILE = path.join(PROJECT_DIR, 'config.json');
const ATLASSIAN_MCP = 'https://mcp.atlassian.com/v2/mcp';
const HOOKS_VERIFIED = '2.1.332';

const tty = process.stdout.isTTY || process.env.FORCE_COLOR;
const paint = (code) => (text) => (tty ? `\x1b[${code}m${text}\x1b[0m` : text);
const [green, red, yellow, cyan, bold, dim] = [32, 31, 33, 36, 1, 2].map(paint);

function parse(argv) {
  const flags = {};
  const words = [];
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) words.push(argv[i]);
    else if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) flags[argv[i].slice(2)] = true;
    else flags[argv[i].slice(2)] = argv[++i];
  }
  return { flags, words };
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

function fail(message) {
  console.error(red(message));
  process.exit(1);
}

const text = (value) => (value && value !== true ? String(value) : '');

function effectiveConfig() {
  const global = readJson(GLOBAL_FILE) || {};
  const project = readJson(PROJECT_FILE) || {};
  return {
    person: global.person || {},
    timesheet: global.timesheet || { provider: 'none' },
    links: global.links || { resources: [], calendar: [] },
    knowledgeBase: global.knowledgeBase || { connector: 'none', index: '' },
    project,
  };
}

function initGlobal(flags) {
  const current = readJson(GLOBAL_FILE) || {};
  const person = current.person || {};
  const timesheet = current.timesheet || {};
  const config = {
    ...current,
    person: {
      name: text(flags.name) || person.name || '',
      email: text(flags.email) || person.email || '',
    },
    timesheet: {
      provider: text(flags.timesheet) || timesheet.provider || 'none',
      site: text(flags['timesheet-site']) || timesheet.site || '',
      hoursPerDay: Number(flags['hours-per-day'] || timesheet.hoursPerDay || 8),
    },
    links: current.links || { resources: [], calendar: [] },
    knowledgeBase: current.knowledgeBase || { connector: 'none', index: '' },
    harness: ROOT,
  };
  if (!['none', 'jira', 'redmine'].includes(config.timesheet.provider)) fail('--timesheet must be none, jira or redmine.');
  writeJson(GLOBAL_FILE, config);
  console.log(green('✓') + ` Global configuration in ${GLOBAL_FILE}`);
  if (flags.roles) installRoles(flags['claude-dir']);
  else console.log(dim('  The roles are available only inside the harness. With --roles they are installed for every project.'));
}

function installRoles(target) {
  const claudeDir = path.resolve(target || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'));
  const copies = [];
  for (const file of fs.readdirSync(path.join(ROOT, '.claude', 'agents'))) {
    copies.push([path.join(ROOT, '.claude', 'agents', file), path.join(claudeDir, 'agents', `qa-${file}`)]);
  }
  for (const skill of fs.readdirSync(path.join(ROOT, '.claude', 'skills'))) {
    copies.push([path.join(ROOT, '.claude', 'skills', skill, 'SKILL.md'), path.join(claudeDir, 'skills', `qa-${skill}`, 'SKILL.md')]);
  }
  for (const [from, to] of copies) {
    fs.mkdirSync(path.dirname(to), { recursive: true });
    const name = path.basename(to) === 'SKILL.md' ? path.basename(path.dirname(to)) : path.basename(to, '.md');
    fs.writeFileSync(to, fs.readFileSync(from, 'utf8').replace(/^name: .*$/m, `name: ${name}`));
  }
  console.log(green('✓') + ` ${copies.length} roles and skills installed in ${claudeDir} with the qa- prefix`);
  console.log(dim('  The guardrails (hook) only apply when Claude Code is opened from the harness root.'));
}

function initProject(name, flags) {
  if (!name) fail('The name is missing: node bin/qa.js init project <name>');
  const doc = path.join(PROJECT_DIR, 'PROJECT.md');
  if (fs.existsSync(doc) && !flags.force) fail(`${path.relative(ROOT, doc)} already exists. Use --force to regenerate it.`);
  const config = {
    name,
    tracker: { type: text(flags.tracker) || 'jira', site: text(flags.site), prefix: text(flags.prefix) },
    hours: {
      provider: text(flags.hours) || 'none',
      hoursPerDay: Number(flags['hours-per-day'] || 8),
      fixedTickets: text(flags['fixed-ticket']) ? text(flags['fixed-ticket']).split(',').map((item) => item.trim()).filter(Boolean) : [],
      holidays: [],
    },
    protectedBranches: (text(flags.protected) || 'main,master,develop,dev').split(','),
    connectors: text(flags.mcp) ? text(flags.mcp).split(',') : [],
  };
  const previous = readJson(PROJECT_FILE) || {};
  for (const key of ['guardrails', 'presets']) if (previous[key]) config[key] = previous[key];
  writeJson(PROJECT_FILE, config);
  const fill = [
    [/^- Ticket tracker and project prefix:/, [config.tracker.type, config.tracker.site, config.tracker.prefix].filter(Boolean).join(' · ')],
    [/^- Where hours are logged:/, config.hours.provider],
    [/^- Hours per working day:/, String(config.hours.hoursPerDay)],
    [/^- Fixed ticket .*:/, config.hours.fixedTickets.join(', ')],
    [/^- Protected branches:/, config.protectedBranches.join(', ')],
    [/^- Connectors \(MCP\):/, config.connectors.join(', ')],
  ];
  const template = fs.readFileSync(path.join(ROOT, 'templates', 'project.md'), 'utf8');
  const lines = template.split('\n').filter((line) => !line.startsWith('Copy to `project/PROJECT.md`'));
  const filled = lines.map((line) => {
    const hit = fill.find(([pattern, value]) => value && pattern.test(line.trim()) && /:\s*$/.test(line));
    return hit ? `${line.trimEnd()} ${hit[1]}` : line;
  });
  fs.writeFileSync(doc, filled.join('\n').replace('<name>', name));
  const gotchas = path.join(PROJECT_DIR, 'gotchas.md');
  if (!fs.existsSync(gotchas)) fs.writeFileSync(gotchas, `# Known symptoms: ${name}\n\nOne symptom per entry: what is seen, cause, how it is confirmed and how it is solved.\n`);
  for (const dir of ['testing', 'plans', 'bugs']) fs.mkdirSync(path.join(PROJECT_DIR, dir), { recursive: true });
  console.log(green('✓') + ` Project "${name}" initialized: project/PROJECT.md, project/config.json, project/gotchas.md`);
  for (const connector of config.connectors) addMcp(connector);
  console.log(dim('  Next step: fill in project/PROJECT.md, clone the repos into repos/ and run "node bin/qa.js doctor".'));
}

async function wizard() {
  const assistant = require('./wizard');
  const state = { global: readJson(GLOBAL_FILE), project: readJson(PROJECT_FILE), hasDocument: fs.existsSync(path.join(PROJECT_DIR, 'PROJECT.md')) };
  const person = ((state.global || {}).person || {}).name;
  console.log(bold('Harness setup') + dim('  Enter accepts the value in brackets. Ctrl+C exits without changing anything.'));
  if (person) console.log(dim(`Global configuration: already done (${person}). Change it with: node bin/qa.js init global --name "..."`));
  const titles = { global: 'The person (once per machine)', project: 'The project (this harness clone)' };
  const keys = assistant.keyboard();
  let scope = '';
  const answers = await assistant.interview(assistant.questions(state), (question, fallback, error) => {
    if (question.scope !== scope) console.log(`\n${bold(titles[(scope = question.scope)])}`);
    return keys.ask(question, fallback, error ? red(error) : null);
  });
  keys.close();
  if (!answers) {
    console.log(yellow('\nInput interrupted: nothing was changed.'));
    process.exitCode = 1;
    return;
  }
  const steps = assistant.plan(answers);
  console.log('');
  for (const step of steps) {
    const { flags, words } = parse(step.slice(1));
    if (words[0] === 'global') initGlobal(flags);
    else initProject(words[1], flags);
  }
  const created = [];
  if (steps.some((step) => step[1] === 'global')) created.push([GLOBAL_FILE, 'the person and the timesheet provider']);
  if (steps.some((step) => step[1] === 'project')) {
    created.push(['project/config.json', 'tracker, hours and protected branches'], ['project/PROJECT.md', 'project context, with fields to fill in'], ['project/gotchas.md', 'known symptoms of the project']);
    if (steps.some((step) => step.includes('--mcp'))) created.push(['.mcp.json', 'Jira and Confluence connector; authenticate inside Claude Code with /mcp']);
  }
  console.log(`\n${bold(created.length ? 'What was created' : 'Nothing changed: the configuration was already there.')}`);
  for (const [file, what] of created) console.log(`  ${cyan(file)}  ${dim(what)}`);
  console.log(`\n${bold('Next step')}`);
  console.log('  1. Fill in project/PROJECT.md: repos, CI, conventions and who to report to.\n  2. Clone the project repos into repos/.\n  3. node bin/qa.js doctor\n  4. claude --agent orchestrator' + dim('   (or another role: qa-lead, project-manager, hr, admin)'));
}

function addMcp(name) {
  if (name !== 'atlassian') fail(`Unknown connector: ${name}. Available: atlassian`);
  const file = path.join(ROOT, '.mcp.json');
  const config = readJson(file) || { mcpServers: {} };
  config.mcpServers.atlassian = { type: 'http', url: ATLASSIAN_MCP };
  writeJson(file, config);
  console.log(green('✓') + ' Atlassian connector (Jira and Confluence) in .mcp.json');
  console.log(dim('  Authenticate inside Claude Code with /mcp. The session belongs to each person: no credential is stored in the harness.'));
}

// "status" is the report's line; "approval" says whether that line is backed by the registry and by the current content.
function reports() {
  const dir = path.join(ROOT, 'investigations');
  const approvals = require('../.claude/hooks/approvals');
  return fs.readdirSync(dir).filter((file) => file.endsWith('.md')).map((file) => {
    const content = fs.readFileSync(path.join(dir, file), 'utf8');
    const field = (name) => ((content.match(new RegExp(`^${name}:\\s*(.+)$`, 'im')) || [])[1] || '').trim();
    const ticket = file.replace(/\.md$/, '');
    const approval = approvals.check(ROOT, ticket);
    const signed = approval.state === 'approved' || approval.state === 'modified' ? approval.record : null;
    return { ticket, step: ticketStep(ticket, approval.state), status: field('Status') || 'no status', approval: approval.state, approvedBy: signed ? signed.person : '', approvedAt: signed ? signed.date : '', type: field('Type'), date: field('Date'), title: ((content.match(/^# (.+)$/m) || [])[1] || '').replace(/^\S+\s+—\s+/, '') };
  });
}

// Map step where the ticket is, deduced from what exists: the report and its approval, and the analysis and test cases.
function ticketStep(ticket, approval) {
  if (approval !== 'approved') return 3;
  const tests = path.join(ROOT, 'project', 'testing');
  if (fs.existsSync(path.join(tests, `${ticket}-cases.md`))) return 6;
  return fs.existsSync(path.join(tests, `${ticket}-analysis.md`)) ? 5 : 4;
}

// Some decisions are valid only when a person takes them: inside an agent session they are refused even if the hook did not see them.
function personOnly(action, rule, ticket) {
  if (!process.env.CLAUDECODE) return null;
  require('../.claude/hooks/audit-log').append(ROOT, { type: 'block', rule, tool: 'cli', ticket, detail: `${action} from an agent session` });
  return { ok: false, code: 'agent-session', message: `"${action}" is run by the person in their own terminal, outside the agent session.` };
}

function approval(action, ticket, flags) {
  const api = require('../.claude/hooks/approvals');
  const refused = personOnly(action, 'human-approval', ticket);
  if (refused) return report(refused, flags);
  const person = effectiveConfig().person.name;
  const result = action === 'approve' ? api.approve(ROOT, ticket, person) : api.revoke(ROOT, ticket, person);
  if (result.hash) result.detail = `sha256 ${result.hash.slice(0, 12)}… · ${result.date}`;
  report(result, flags);
}

function status(flags) {
  const list = reports();
  const count = (...states) => list.filter((item) => states.includes(item.approval)).length;
  const stale = count('modified', 'unregistered');
  if (flags.json) return console.log(JSON.stringify(list, null, 2));
  if (flags.line) {
    return console.log(`reports: ${count('approved')} approved · ${count('draft')} draft${stale ? ` · ${stale} to approve again` : ''}`);
  }
  if (flags.follow) {
    process.stdout.write('\x1b[2J\x1b[H');
    setTimeout(() => status(flags), 3000);
  }
  if (!list.length) return console.log(dim('There are no reports in investigations/. Ask for one with: "investigate DEMO-123".'));
  console.log(bold('Reports'));
  const marks = { approved: green('● approved    '), draft: yellow('○ draft       '), modified: red('▲ modified    '), unregistered: red('▲ unregistered') };
  for (const item of list) {
    console.log(`${marks[item.approval]}  ${cyan(item.ticket.padEnd(14))} ${(item.type || '').padEnd(7)} ${item.date.padEnd(11)} ${item.title}`);
    if (item.approval === 'approved') console.log(dim(`${' '.repeat(16)}approved by ${item.approvedBy} · ${item.approvedAt}`));
    if (item.approval === 'modified') console.log(red(`${' '.repeat(16)}changed after ${item.approvedBy} approved it (${item.approvedAt}): review and approve again`));
    if (item.approval === 'unregistered') console.log(red(`${' '.repeat(16)}says "Status: ready" but has no recorded approval: it does not enable code changes`));
  }
  console.log(dim(`\n${count('approved')} approved, ${count('draft')} waiting for the QA person's review${stale ? `, ${stale} to approve again` : ''}`));
  console.log(dim('Approve: node bin/qa.js approve <TICKET>   ·   back to draft: unapprove <TICKET>   (run by the person in their terminal)'));
}

const normalize = (value) => String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Org knowledge base: a JSON index [{ title, url, tags, summary }] configured in the global knowledgeBase.index.
function searchKnowledgeBase(term, flags) {
  if (!term) fail('The terms are missing: node bin/qa.js kb <terms>');
  const kb = effectiveConfig().knowledgeBase;
  if (!kb.index) {
    if (flags.json) return console.log(JSON.stringify({ ok: false, code: 'no-index', message: 'No knowledge base index configured.', results: [] }, null, 2));
    return console.log(dim(`No knowledge base index is configured. Set "knowledgeBase.index" in ${GLOBAL_FILE} to a JSON file with [{ "title", "url", "tags", "summary" }]${kb.connector && kb.connector !== 'none' ? `, or search through the ${kb.connector} connector` : ''}.`));
  }
  const file = path.resolve(path.dirname(GLOBAL_FILE), kb.index);
  const data = readJson(file);
  const entries = Array.isArray(data) ? data : data && Array.isArray(data.entries) ? data.entries : null;
  if (!entries) fail(`The knowledge base index cannot be read: ${file}`);
  const words = normalize(term).split(/\s+/).filter(Boolean);
  const plain = (entry) => normalize(`${entry.title} ${(entry.tags || []).join(' ')} ${entry.summary || ''}`);
  const hits = entries.filter((entry) => words.every((word) => plain(entry).includes(word)));
  if (flags.json) return console.log(JSON.stringify({ ok: true, index: file, results: hits }, null, 2));
  if (!hits.length) return console.log(dim(`No results in the knowledge base index (${file}).${kb.connector && kb.connector !== 'none' ? ` Try the ${kb.connector} connector.` : ''}`));
  for (const entry of hits) console.log(`${cyan(String((entry.tags || []).join(', ')).padEnd(22))} ${bold(entry.title)}\n${' '.repeat(23)}${dim(entry.url || '')}${entry.summary ? `\n${' '.repeat(23)}${entry.summary}` : ''}`);
  console.log(dim(`\n${hits.length} results.`));
}

function validateFile(file) {
  if (!file || !fs.existsSync(file)) fail('The file is missing: node bin/qa.js validate project/testing/<TICKET>-analysis.md');
  const result = require('./validate').validate(path.resolve(file));
  console.log(bold(`Validation of ${result.kind}: ${path.basename(file)}`));
  for (const error of result.errors) console.log(`${red('✗')} ${error}`);
  if (result.summary) console.log(dim(result.summary));
  console.log(result.errors.length ? red(`\n${result.errors.length} findings: fix them in the document`) : green('\n✓ Passes the check'));
  process.exit(result.errors.length ? 1 : 0);
}

function catalog() {
  return readJson(path.join(ROOT, 'catalog.json')) || fail('catalog.json is missing');
}

function showCatalog(only, flags = {}) {
  const data = catalog();
  if (flags.json) return console.log(JSON.stringify(data, null, 2));
  const skillName = Object.fromEntries(data.skills.map((skill) => [skill.id, skill.name]));
  if (only && !data.areas.some((area) => area.id === only)) fail(`Unknown area: ${only}. Available: ${data.areas.map((area) => area.id).join(', ')}`);
  for (const area of data.areas.filter((item) => !only || item.id === only)) {
    console.log(`\n${bold(area.name)}  ${dim(area.description)}`);
    for (const persona of data.personas.filter((item) => item.area === area.id)) {
      const kind = persona.type === 'primary' ? green('● primary ') : cyan('○ subagent');
      console.log(`  ${kind}  ${bold(persona.name)} ${dim(`(${persona.id})`)}`);
      console.log(`      ${persona.purpose}`);
      console.log(`      ${dim('Use when:')} ${persona.useWhen}`);
      console.log(`      ${dim('Permissions:')} ${persona.permissions}`);
      console.log(`      ${dim('Skills:')} ${persona.skills.map((id) => skillName[id] || id).join(' · ')}`);
    }
  }
  console.log(dim('\nA primary role is opened with: claude --agent <id>. Subagents are invoked by the orchestrator.'));
}

// The map phases end at a gate: each one is a stretch the agent covers alone until the person decides.
function mapPhases(steps) {
  const phases = [[]];
  for (const step of steps) {
    phases[phases.length - 1].push(step);
    if (step.persona === 'human') phases.push([]);
  }
  return phases.filter((phase) => phase.length);
}

function showMap(flags) {
  const data = catalog();
  const tickets = reports();
  const phases = mapPhases(data.map);
  if (flags.json) return console.log(JSON.stringify({ purpose: data.mapPurpose, phases, tickets: tickets.map(({ ticket, step, approval, title }) => ({ ticket, step, approval, title })) }, null, 2));
  const name = Object.fromEntries(data.personas.map((persona) => [persona.id, persona.name]));
  const here = (step) => tickets.filter((item) => item.step === step.step).map((item) => item.ticket);
  console.log(bold('Orchestration map of a ticket'));
  console.log(dim(`${data.mapPurpose}\n`));
  phases.forEach((phase, index) => {
    console.log(dim(`Phase ${index + 1}`));
    for (const step of phase) {
      const human = step.persona === 'human';
      const active = here(step);
      const mark = active.length ? green(`  ◀ ${active.join(', ')}`) : '';
      if (human) {
        console.log(`  ${yellow('◆')} ${String(step.step).padStart(2)}  ${yellow(bold(step.name))}  ${yellow('— stops: the QA person decides')}${mark}`);
        if (step.control) console.log(dim(`         ${step.control}`));
      } else {
        console.log(`  ${cyan('●')} ${String(step.step).padStart(2)}  ${bold(step.name.padEnd(18))} ${cyan((name[step.persona] || step.persona).padEnd(22))}${dim(step.skill ? `/${step.skill}` : '')}${mark}`);
        if (step.produces) console.log(dim(`         produces: ${step.produces}`));
        if (step.control) console.log(dim(`         control: ${step.control}`));
      }
      if (step !== phase[phase.length - 1]) console.log(dim('  │'));
    }
    if (index < phases.length - 1) console.log(yellow('  ╰─▶ if approved, continues\n'));
  });
  console.log(dim(`\n● harness role (claude --agent <role>)   ◆ gate: the agent waits   ◀ tickets at that step (node bin/qa.js status)`));
}

function catalogProblems() {
  const data = catalog();
  const files = (dir, clean) => fs.readdirSync(path.join(ROOT, '.claude', dir)).map(clean).sort();
  const agents = files('agents', (file) => file.replace(/\.md$/, ''));
  const skills = files('skills', (dir) => dir);
  const problems = [];
  for (const id of agents) if (!data.personas.some((persona) => persona.id === id)) problems.push(`agent ${id} is not in the catalog`);
  for (const persona of data.personas) {
    if (!agents.includes(persona.id)) problems.push(`persona ${persona.id} has no file in .claude/agents`);
    if (!data.areas.some((area) => area.id === persona.area)) problems.push(`persona ${persona.id} has an unknown area`);
    for (const id of persona.skills) if (!skills.includes(id)) problems.push(`${persona.id} uses skill ${id}, which does not exist`);
  }
  for (const id of skills) if (!data.skills.some((skill) => skill.id === id)) problems.push(`skill ${id} is not in the catalog`);
  for (const step of data.map) if (step.persona !== 'human' && !agents.includes(step.persona)) problems.push(`map step ${step.step} uses an unknown role`);
  const subagents = data.personas.filter((persona) => persona.type === 'subagent').map((persona) => persona.id);
  for (const persona of data.personas) for (const id of [...(persona.subagents || []), ...(persona.presets || []).flatMap((preset) => preset.subagents)]) if (!subagents.includes(id)) problems.push(`${persona.id} references subagent ${id}, which does not exist`);
  return problems;
}

function report(result, flags) {
  if (flags.json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(`${result.ok ? green('✓') : red('✗')} ${result.message}`);
    for (const key of ['branch', 'remote', 'link', 'detail', 'retry']) if (result[key]) console.log(dim(`  ${key}: ${result[key]}`));
    if (result.files && result.files.length) console.log(dim(`  files: ${result.files.join(', ')}`));
  }
  // No process.exit: on Windows it cuts the process badly if a network connection is still open.
  process.exitCode = result.ok ? 0 : result.code === 'no-remote' || result.code === 'no-changes' ? 3 : 1;
}

function guardrails(action, id, flags) {
  const api = require('./guardrails');
  if (action === 'off' || action === 'on') return report(api.toggle(ROOT, id, action === 'on'), flags);
  if (action === 'add') return report(api.add(ROOT, id, flags), flags);
  if (action === 'remove') return report(api.remove(ROOT, id), flags);
  const rules = api.list(ROOT);
  if (flags.json) return console.log(JSON.stringify(rules, null, 2));
  console.log(bold('Guardrails'));
  for (const rule of rules) {
    const state = rule.active ? green('● on ') : yellow('○ off');
    const kind = rule.fixed ? dim('fixed ') : rule.source === 'custom' ? cyan('custom') : dim('base  ');
    console.log(`${state}  ${kind}  ${bold(rule.id.padEnd(22))} ${String(rule.effect).padEnd(13)} ${rule.rule}`);
  }
  console.log(dim('\non | off <id>   ·   add <id> --applies command|file --pattern REGEX --effect block|confirm --message "..."   ·   remove <id>'));
  console.log(dim('Changed by the person from their terminal or from the layout. The agent cannot: the hook blocks it.'));
}

function gitHooks(action, repo, flags) {
  const api = require('./git-hook');
  if (action === 'install') return report(api.install(ROOT, repo), flags);
  if (action === 'remove') return report(personOnly('git-hooks remove', 'protected-guardrails') || api.remove(ROOT, repo), flags);
  const list = api.status(ROOT, action === 'status' ? repo : undefined);
  if (flags.json) return console.log(JSON.stringify(list, null, 2));
  console.log(bold('Git hooks') + dim('  optional second layer: applies to any tool that commits or pushes in the repo'));
  if (!list.length) console.log(dim('There are no repos in repos/.'));
  const marks = { installed: green('● installed'), partial: yellow('◐ partial  '), absent: dim('○ absent   ') };
  for (const item of list) {
    const hooks = item.hooks ? Object.entries(item.hooks).map(([event, owner]) => `${event} ${owner === 'harness' ? green('✓') : owner === 'chained' ? green('✓ chained') : owner === 'foreign' ? yellow('foreign, without the check') : dim('—')}`).join(dim(' · ')) : dim(item.detail);
    console.log(`${marks[item.state] || red('✗ no hooks ')}  ${cyan(item.repo.padEnd(30))} ${hooks}`);
  }
  console.log(dim('\ngit-hooks install <repo>   ·   remove <repo>   ·   status [repo]'));
  console.log(dim('commit-msg: no tool attribution · pre-commit: ticket branch, approved report and no disabled tests · pre-push: protected branches'));
}

function sandboxLines(state, check) {
  check(state.supported, `Platform: ${state.platform}`, state.reason);
  for (const item of state.dependencies) check(item.installed, item.name, `missing; install with: ${state.install}`);
  const how = !state.supported ? 'not available on this platform' : state.missing.length ? 'optional; first install what is missing' : 'optional: node bin/qa.js sandbox enable';
  check(state.enabled, state.enabled ? `Enabled in ${state.source}` : 'Off', how);
  console.log(dim(`  ${state.covers}`));
}

function sandbox(action, flags) {
  const api = require('./sandbox');
  if (action === 'enable' || action === 'disable') {
    const refused = action === 'disable' ? personOnly('sandbox disable', 'protected-guardrails') : null;
    return report(refused || api.set(ROOT, action === 'enable'), flags);
  }
  const state = api.status(ROOT);
  if (flags.json) return console.log(JSON.stringify(state, null, 2));
  console.log(bold('Shell isolation') + dim('  Claude Code sandbox'));
  sandboxLines(state, (ok, line, hint) => console.log(`${ok ? green('✓') : yellow('!')} ${line}${ok || !hint ? '' : dim(` — ${hint}`)}`));
  console.log(dim('\nsandbox enable | disable   ·   saved in .claude/settings.local.json, which is not versioned. Disabling it is the person\'s decision.'));
}

function since(flags) {
  if (flags.since === undefined) return undefined;
  if (!/^\d{4}-\d\d-\d\d$/.test(flags.since)) fail('--since takes a date in the format YYYY-MM-DD.');
  return flags.since;
}

function journal(action, flags) {
  const api = require('../.claude/hooks/audit-log');
  if (action === 'verify') {
    const result = api.verify(ROOT);
    if (flags.json) console.log(JSON.stringify(result, null, 2));
    else if (!result.lines) console.log(dim('The audit log is empty: there were no blocks, confirmations or approvals yet.'));
    else {
      console.log(`${result.ok ? green('✓') : red('✗')} ${result.ok ? `Chain intact: ${result.lines} lines` : `The audit log was altered: ${result.errors.length} of ${result.lines} lines do not verify`}`);
      for (const error of result.errors) console.log(`  ${red(`line ${error.line}`)} ${error.reason}`);
      console.log(dim(`  last hash: ${result.lastHash}\n  The chain does not detect removal of the last lines: keep this hash outside the harness to compare it later.`));
    }
    process.exitCode = result.ok ? 0 : 1;
    return;
  }
  const from = since(flags);
  const records = api.read(ROOT, { since: from });
  if (flags.json) return console.log(JSON.stringify(records, null, 2));
  if (!records.length) return console.log(dim(`No records in the audit log${from ? ` since ${from}` : ''}.`));
  const shown = from ? records : records.slice(-50);
  console.log(bold('Audit log') + dim(`  project/audit-log.jsonl${shown.length < records.length ? ` · last ${shown.length} of ${records.length}; with --since YYYY-MM-DD the full period is shown` : ''}`));
  const kinds = { block: red('block       '), confirm: yellow('confirm     '), approval: green('approval    '), guardrail: cyan('guardrail   ') };
  for (const record of shown) {
    const what = [record.action, record.ticket, record.person].filter(Boolean).join(' · ');
    console.log(`${dim(String(record.date).slice(0, 19).replace('T', ' '))}  ${kinds[record.type] || String(record.type).padEnd(12)}  ${bold(String(record.rule).padEnd(22))} ${String(record.tool).padEnd(14)} ${what ? `${what} · ` : ''}${dim(record.detail || '')}`);
  }
  console.log(dim('\nlog [--since YYYY-MM-DD] [--json]   ·   log verify   ·   metrics [--since YYYY-MM-DD] [--json]'));
}

function metrics(flags) {
  const api = require('../.claude/hooks/audit-log');
  const from = since(flags);
  const data = { ...require('./metrics').summarize(api.read(ROOT, { since: from })), integrity: (({ ok, lines }) => ({ ok, lines }))(api.verify(ROOT)) };
  if (flags.json) return console.log(JSON.stringify(data, null, 2));
  if (!data.events) return console.log(dim(`No records in the audit log${from ? ` since ${from}` : ''}: nothing to measure.`));
  const row = (label, counts) => {
    if (Object.keys(counts).length) console.log(`  ${dim(label.padEnd(28))} ${Object.entries(counts).map(([key, count]) => `${key} ${bold(count)}`).join(dim(' · '))}`);
  };
  console.log(bold('Harness metrics') + dim(`  ${data.since} → ${data.until} · ${data.events} audit log records`));
  console.log(`\n${bold('Blocks')} ${data.blocks.total}`);
  row('by rule', data.blocks.byRule);
  row('by day', data.blocks.byDay);
  row('by tool', data.blocks.byTool);
  row('by ticket', data.blocks.byTicket);
  row('report-first, by reason', data.blocks.reportFirstByReason);
  console.log(`\n${bold('Confirmation requests')} ${data.confirms.total}${dim('  the person\'s answer is not recorded')}`);
  row('by rule', data.confirms.byRule);
  row('by day', data.confirms.byDay);
  console.log(`\n${bold('Approvals')} ${data.approvals.approved}${dim(`  ${data.approvals.reports} reports · ${data.approvals.reapprovals} re-approvals · ${data.approvals.unapproved} unapprovals · ${data.approvals.reportsModifiedAfter} reports blocked for changing after approval`)}`);
  row('by person', data.approvals.byPerson);
  console.log(`\n${bold('Guardrail changes')} ${data.guardrails.changes}`);
  row('by action', data.guardrails.byAction);
  row('by rule', data.guardrails.byRule);
  console.log(`\n${data.integrity.ok ? green('✓') : red('✗')} ${data.integrity.ok ? 'Audit log intact' : 'The audit log was altered: run "node bin/qa.js log verify"'}`);
}

function runSync(flags) {
  const author = (effectiveConfig().person.name || '').split(' ')[0];
  report(require('./sync').sync(ROOT, { confirm: Boolean(flags.confirm), message: flags.message === true ? undefined : flags.message, author }), flags);
}

function memory(action, flags, words) {
  const api = require('./memory');
  if (action === 'add') return report(api.add(ROOT, GLOBAL_DIR, flags), flags);
  if (action === 'search') {
    const runbookDir = require('./runbooks').scopes(ROOT).org.dir + path.sep;
    const hits = api.search(ROOT, GLOBAL_DIR, words.join(' ')).filter((hit) => !hit.file.startsWith(runbookDir));
    const procedures = require('./runbooks').search(ROOT, words.join(' ')).map((hit) => ({ scope: 'runbook', origin: hit.scope, file: hit.file, title: hit.title, type: `${hit.type} · ${hit.scope}`, date: '', ticket: '', source: hit.source, fragment: hit.fragment }));
    if (flags.json) return console.log(JSON.stringify([...hits, ...procedures], null, 2));
    if (!hits.length && !procedures.length) return console.log(dim('No results in the memory. If you find it out, record it with: node bin/qa.js memory add ...'));
    for (const hit of [...hits, ...procedures]) console.log(`${cyan(hit.scope.padEnd(8))} ${bold(hit.title)} ${dim([hit.date, hit.type, hit.ticket].filter(Boolean).join(' · '))}\n${' '.repeat(9)}${hit.fragment}\n${' '.repeat(9)}${dim(`${hit.source ? `source: ${hit.source} · ` : ''}${path.relative(ROOT, hit.file)}`)}`);
    return;
  }
  const scopes = api.scopes(ROOT, GLOBAL_DIR);
  if (flags.json) return console.log(JSON.stringify(api.entries(ROOT, GLOBAL_DIR).map(({ text: body, ...entry }) => entry), null, 2));
  console.log(bold('Memory') + dim('  Markdown files any agent can read'));
  for (const [name, scope] of Object.entries(scopes)) console.log(`${cyan(name.padEnd(8))} ${String(api.entries(ROOT, GLOBAL_DIR, name).length).padStart(3)} entries  ${dim(`${scope.note} · ${scope.dir}`)}`);
  console.log(dim(`\nsearch <terms>   ·   add --scope project|personal --type ${api.TYPES.join('|')} --title "..." --source "..." --text "..." [--ticket DEMO-1]`));
}

function runbook(action, words, flags) {
  const api = require('./runbooks');
  const where = (item) => `${item.scope}${item.scope === 'project' ? ' (not versioned)' : ''}`;
  if (action === 'show') {
    const found = api.find(ROOT, words[0]);
    if (!found.ok) return report(found, flags);
    if (flags.json) return console.log(JSON.stringify(found.runbook, null, 2));
    console.log(dim(`${where(found.runbook)} · ${path.relative(ROOT, found.runbook.file)}\n`) + found.runbook.text);
    return;
  }
  if (action === 'search') {
    const hits = api.search(ROOT, words.join(' '));
    if (flags.json) return console.log(JSON.stringify(hits, null, 2));
    if (!hits.length) return console.log(dim('No runbook matches. If the procedure will repeat, write it with templates/runbook.md (runbook skill).'));
    for (const hit of hits) console.log(`${cyan(hit.scope.padEnd(8))} ${bold(hit.id)} ${dim(hit.type)}  ${hit.title}\n${' '.repeat(9)}${hit.fragment}\n${' '.repeat(9)}${dim(`${path.relative(ROOT, hit.file)} · last verified: ${hit.verified || 'no date'}`)}`);
    return;
  }
  if (action && action !== 'list') fail('Usage: node bin/qa.js runbook [list | show <id> | search <terms>] [--json]');
  const all = api.list(ROOT);
  if (flags.json) return console.log(JSON.stringify(all.map(({ text: body, ...item }) => item), null, 2));
  console.log(bold('Runbooks') + dim('  step-by-step procedures, checklists and playbooks'));
  for (const [name, scope] of Object.entries(api.scopes(ROOT))) {
    const own = all.filter((item) => item.scope === name);
    console.log(`\n${cyan(name)} ${dim(`${scope.note} · ${path.relative(ROOT, scope.dir)}/`)}`);
    if (!own.length) console.log(dim('  (none)'));
    for (const item of own) console.log(`  ${bold(item.id.padEnd(30))} ${dim((item.type || '?').padEnd(9))} ${item.title}`);
  }
  console.log(dim('\nshow <id> (or scope:id)   ·   search <terms>   ·   templates: templates/runbook.md, templates/checklist.md'));
}

const describeProject = (project) => `${project.name} · ${[(project.tracker || {}).type, (project.tracker || {}).prefix].filter(Boolean).join(' ')} · hours in ${(project.hours || {}).provider || 'none'}`;

// Short version for the session start hook: no git or sync, so it is fast and fits in a few lines.
function compactContext(role) {
  const project = effectiveConfig().project;
  const labels = require('../.claude/hooks/approvals').LABELS;
  const off = require('./guardrails').list(ROOT).filter((rule) => !rule.active).map((rule) => rule.id);
  const list = reports();
  const memory = require('./memory').entries(ROOT, GLOBAL_DIR).filter((entry) => entry.scope !== 'org').slice(0, 5);
  const describe = (item) => {
    if (item.approval === 'approved') return `${item.ticket} approved (${item.approvedBy}, ${item.approvedAt.slice(0, 10)})`;
    if (item.approval === 'draft') return `${item.ticket} draft, not approved`;
    return `${item.ticket} ${labels[item.approval]}: does not enable code changes until the person approves again`;
  };
  const lines = [
    'QA harness context at session start (detail: node bin/qa.js context)',
    `Active role: ${role ? `${role} (claude --agent ${role})` : 'none; a primary role is opened with claude --agent <role>'}`,
    `Project: ${project.name ? describeProject(project) : 'not initialized (node bin/qa.js init)'}`,
    `Reports: ${list.length ? list.slice(0, 15).map(describe).join(' · ') : 'none'}${list.length > 15 ? ` · and ${list.length - 15} more (node bin/qa.js status)` : ''}`,
    `Guardrails off: ${off.length ? off.join(', ') : 'none'}`,
    `Recent memory:${memory.length ? '' : ' no project or personal entries'}`,
    ...memory.map((entry) => `- ${entry.date} ${entry.type}: ${entry.title}${entry.ticket ? ` (${entry.ticket})` : ''}`),
    'Without an approved report nothing is edited in repos/. The person records the approval: node bin/qa.js approve <TICKET>.',
  ];
  console.log(lines.join('\n'));
}

function context(flags) {
  if (flags.compact) return compactContext(typeof flags.role === 'string' ? flags.role : '');
  const config = effectiveConfig();
  const project = config.project;
  const rules = require('./guardrails').list(ROOT);
  const approvalLabels = require('../.claude/hooks/approvals').LABELS;
  const off = rules.filter((rule) => !rule.active).map((rule) => rule.id);
  const own = rules.filter((rule) => rule.source === 'custom').map((rule) => rule.id);
  const reposDir = path.join(ROOT, 'repos');
  const repos = fs.readdirSync(reposDir).filter((name) => fs.existsSync(path.join(reposDir, name, '.git'))).map((name) => {
    const branch = spawnSync('git', ['-C', path.join(reposDir, name), 'branch', '--show-current'], { encoding: 'utf8' }).stdout.trim();
    return { repo: name, branch };
  });
  const memoryApi = require('./memory');
  const memory = memoryApi.entries(ROOT, GLOBAL_DIR).filter((entry) => entry.scope !== 'org').slice(0, 5).map(({ text: body, file, ...entry }) => ({ ...entry, file: path.relative(ROOT, file) }));
  const plan = require('./sync').sync(ROOT, {});
  const data = {
    person: config.person.name || 'not configured',
    project: project.name ? { name: project.name, tracker: project.tracker, hours: project.hours } : null,
    guardrails: { active: rules.length - off.length, off, custom: own },
    reports: reports().map(({ ticket, status: line, approval: state, approvedBy, approvedAt, title }) => ({ ticket, status: line, approval: state, approvedBy, approvedAt, title })),
    repos,
    memory,
    sync: { code: plan.code, pending: (plan.files || []).length },
  };
  if (flags.json) return console.log(JSON.stringify(data, null, 2));
  console.log(bold('Working context'));
  console.log(`${dim('Person    ')} ${data.person}`);
  console.log(`${dim('Project   ')} ${data.project ? describeProject(project) : red('not initialized: node bin/qa.js init project <name>')}`);
  console.log(`${dim('Guardrails')} ${data.guardrails.active} on${off.length ? yellow(` · off: ${off.join(', ')}`) : ''}${own.length ? ` · custom: ${own.join(', ')}` : ''}`);
  console.log(`${dim('Reports   ')} ${data.reports.length ? data.reports.map((item) => `${cyan(item.ticket)} ${['modified', 'unregistered'].includes(item.approval) ? red(approvalLabels[item.approval]) : approvalLabels[item.approval]}`).join(' · ') : 'none'}`);
  console.log(`${dim('Repos     ')} ${repos.length ? repos.map((item) => `${item.repo} ${dim(`(${item.branch})`)}`).join(' · ') : 'none cloned'}`);
  console.log(`${dim('Sync      ')} ${{ 'no-remote': 'no remote repository yet', 'no-changes': 'up to date', plan: `${data.sync.pending} files to publish` }[plan.code] || plan.code}`);
  console.log(`${dim('Memory    ')} ${memory.length ? '' : 'no project or personal entries'}`);
  for (const entry of memory) console.log(`  ${dim(entry.date)} ${entry.type.padEnd(9)} ${entry.title}${entry.ticket ? dim(` · ${entry.ticket}`) : ''}`);
  console.log(dim('\nMore: memory search <terms> · status · guardrails · catalog'));
}

function swatch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `\x1b[48;2;${r};${g};${b}m`;
}

function color(id, hex, flags) {
  const api = require('./brand');
  if (id && (hex || flags.reset)) return report(api.setColor(ROOT, GLOBAL_FILE, id, flags.reset ? null : hex), flags);
  const list = api.colors(ROOT, GLOBAL_FILE);
  if (id && !flags.json) return console.log((list.find((persona) => persona.id === id) || {}).color || '');
  if (flags.json) return console.log(JSON.stringify(list, null, 2));
  console.log(bold('Color per persona') + dim('  used in the layout and in the terminal'));
  for (const persona of list) {
    console.log(`${swatch(persona.color)}    \x1b[0m ${persona.color}  ${persona.name.padEnd(22)} ${dim(persona.id)}${persona.own ? cyan('  chosen by the person') : ''}${persona.inPalette ? '' : yellow('  outside the brand palette')}`);
  }
  console.log(dim('\nChange: node bin/qa.js color <persona> #RRGGBB   ·   back to the catalog one: color <persona> --reset'));
}

// Timesheet: Redmine through its API; Jira worklogs go through the Atlassian MCP connector (log-hours skill).
async function timesheet(action, flags) {
  const global = readJson(GLOBAL_FILE) || {};
  const provider = (global.timesheet || {}).provider || 'none';
  if (provider === 'none') return report({ ok: false, code: 'no-provider', message: 'No timesheet provider configured. Set one with: node bin/qa.js init global --timesheet jira|redmine [--timesheet-site URL]' }, flags);
  if (provider === 'jira') return report({ ok: true, code: 'use-connector', message: 'The timesheet provider is Jira: worklogs are read and logged through the Atlassian MCP connector with the log-hours skill, not from this CLI.' }, flags);
  const api = require('./redmine');
  const cfg = api.settings(GLOBAL_DIR, global);
  const today = new Date();
  const from = flags.since || isoDay(new Date(today.getFullYear(), today.getMonth(), 1));
  const to = flags.until || isoDay(today);
  const result = action === 'connect' ? await api.connect(cfg)
    : action === 'issues' ? await api.issues(cfg, flags)
    : action === 'activities' ? await api.activities(cfg, flags)
    : action === 'hours' ? await api.hours(cfg, from, to)
    : action === 'log' ? await api.logTime(cfg, flags)
    : await api.status(cfg);
  if (flags.json || !result.ok || result.message) return report(result, flags);
  if (result.issues) {
    console.log(bold('Redmine issues') + dim(flags.all ? '' : '  assigned to the person'));
    for (const issue of result.issues) console.log(`${cyan(`#${issue.id}`.padEnd(8))} ${issue.subject}  ${dim(`${issue.project} · ${issue.tracker || ''} · ${issue.status || ''}`)}`);
    if (!result.issues.length) console.log(dim('None. Try --search <text>, --project <id> or --all.'));
  } else if (result.activities) {
    console.log(bold('Activities for time logging'));
    for (const item of result.activities) console.log(`${cyan(String(item.id).padEnd(5))} ${item.name}${item.is_default ? dim('  (default)') : ''}`);
  } else if (result.byDay) {
    console.log(bold(`Hours in Redmine ${from} → ${to}`));
    for (const [day, total] of Object.entries(result.byDay).sort()) console.log(`${day}  ${String(total).padStart(5)} h  ${dim(result.entries.filter((entry) => entry.date === day).map((entry) => `${entry.issue ? `#${entry.issue}` : entry.project} ${entry.hours}`).join(' · '))}`);
    console.log(dim(`\nTotal: ${result.total} h in ${result.entries.length} entries${result.incomplete ? ' (there are more entries: narrow the period)' : ''}`));
  }
}

function personaPrefs(id, flags) {
  const api = require('./brand');
  if (id && (flags.subagents !== undefined || flags['reset-team'])) return report(require('./teams').setTeam(ROOT, GLOBAL_FILE, id, flags), flags);
  if (id) return report(api.customize(ROOT, GLOBAL_FILE, id, flags), flags);
  const list = api.colors(ROOT, GLOBAL_FILE);
  if (flags.json) return console.log(JSON.stringify({ personas: list, palette: api.PALETTE, icons: api.ICONS }, null, 2));
  console.log(bold('Persona customization') + dim('  preference of whoever uses the harness; does not change the catalog'));
  for (const persona of list) {
    console.log(`${swatch(persona.color)}\x1b[30m ${persona.initials.padEnd(3)}\x1b[0m ${persona.color}  ${persona.name.padEnd(24)} ${dim(persona.id)}${persona.own ? cyan('  customized') : ''}`);
  }
  console.log(dim('\nnode bin/qa.js persona <id> [--color #RRGGBB] [--name "..."] [--initials XX] [--icon <name>] [--reset]'));
}

function presets(action, words, flags) {
  const api = require('./teams');
  // Both orders work: "preset add <role> <id>" and "preset <role> add <id>".
  if (['add', 'remove', 'invoke'].includes(words[0]) && !['add', 'remove', 'invoke'].includes(action)) [action, words] = [words[0], [action, ...words.slice(1)]];
  if (action === 'add') return report(api.addPreset(ROOT, GLOBAL_FILE, words[0], words[1], flags), flags);
  if (action === 'remove') return report(api.removePreset(ROOT, GLOBAL_FILE, words[0], words[1]), flags);
  if (action === 'invoke') {
    const result = api.invoke(ROOT, GLOBAL_FILE, words[0], words[1], flags);
    if (flags.json || !result.ok) return report(result, flags);
    console.log(result.prompt);
    if (result.warning) console.error(yellow(result.warning));
    return;
  }
  const list = api.teams(ROOT, GLOBAL_FILE).filter((team) => !action || team.id === action);
  if (flags.json) return console.log(JSON.stringify(list, null, 2));
  for (const team of list) {
    console.log(`\n${bold(team.name)} ${dim(`(${team.id})`)}  ${dim('team:')} ${team.subagents.join(', ') || 'no subagents'}${team.ownTeam ? cyan('  adjusted by the person') : ''}`);
    for (const preset of team.presets) console.log(`  ${cyan(preset.id.padEnd(22))} ${preset.name}${preset.source === 'own' ? cyan('  own') : preset.source === 'project' ? cyan('  project') : ''}\n  ${' '.repeat(22)} ${dim(`${preset.subagents.join(' + ') || 'no subagents'} · ${preset.prompt}`)}`);
  }
  console.log(dim('\ninvoke <role> <preset> [--ticket DEMO-1]   ·   add <role> <id> --name "..." --subagents a,b --prompt "..."   ·   remove <role> <id>'));
  console.log(dim('Team of a role: node bin/qa.js persona <role> --subagents a,b,c   (or --reset-team)'));
}

function skills(words, flags) {
  const data = catalog();
  const terms = words.map(normalize);
  const list = data.skills.map((skill) => ({ ...skill, personas: data.personas.filter((persona) => persona.skills.includes(skill.id)).map((persona) => persona.name) }))
    .filter((skill) => terms.every((term) => normalize(`${skill.id} ${skill.name} ${skill.summary} ${skill.askLike} ${skill.personas.join(' ')}`).includes(term)));
  if (flags.json) return console.log(JSON.stringify(list, null, 2));
  if (!list.length) return console.log(dim('No skill matches. See all: node bin/qa.js skills'));
  for (const skill of list) console.log(`${bold(skill.name)} ${dim(`/${skill.id}`)}\n  ${skill.summary}\n  ${dim('Ask like:')} ${cyan(`"${skill.askLike}"`)}\n  ${dim(`Used by: ${skill.personas.join(', ')}`)}`);
}

// Links come from the global configuration: links.resources [{ id, name, group, url, note }] and links.calendar [{ id, name, url }].
function resources(action, id, flags) {
  const links = effectiveConfig().links;
  const own = Array.isArray(links.resources) ? links.resources : [];
  const calendar = Array.isArray(links.calendar) ? links.calendar : [];
  const all = [...own, ...calendar.map((view) => ({ ...view, id: `calendar-${view.id}`, name: `Calendar: ${view.name}`, group: 'Calendar' }))];
  if (flags.json && action !== 'open') return console.log(JSON.stringify({ resources: own, calendar }, null, 2));
  if (action === 'open') {
    const item = all.find((entry) => entry.id === id);
    if (!item) return report({ ok: false, code: 'no-resource', message: `Resource "${id}" does not exist. See: node bin/qa.js resources` }, flags);
    return report({ ...require('./open-url').openUrl(item.url), resource: item.name }, flags);
  }
  if (!all.length) return console.log(dim(`No resources configured. Add them to ${GLOBAL_FILE} as "links": { "resources": [{ "id", "name", "group", "url", "note" }], "calendar": [{ "id", "name", "url" }] }.`));
  console.log(bold('Resources'));
  let group = '';
  for (const item of all) {
    if ((item.group || '') !== group) console.log(`\n${dim(item.group || 'Other')}`);
    group = item.group || '';
    console.log(`  ${cyan(String(item.id).padEnd(20))} ${String(item.name).padEnd(26)} ${dim(item.url)}`);
  }
  console.log(dim('\nOpen in the browser: node bin/qa.js resources open <id>'));
}

function demo(target, flags) {
  const result = require('./demo').create(ROOT, target);
  if (flags.json || !result.ok) return report(result, flags);
  const win = process.platform === 'win32';
  const setHome = win ? `set QA_HARNESS_HOME=${result.home}` : `export QA_HARNESS_HOME=${result.home}`;
  console.log(`${green('✓')} ${result.message}\n\n  cd ${result.destination}\n  ${setHome}     ${dim('own global configuration for the demo')}\n  node bin/qa.js doctor\n  node bin/qa.js catalog\n  node bin/qa.js status\n  node bin/qa.js approve DEMO-101     ${dim('approves the sample report; until then the hook blocks code')}\n  ${win ? 'windows\\open-native.cmd' : 'QA_HARNESS_TMUX_SOCKET=qa-harness-demo bin/terminal.sh'}     ${dim('terminal layout')}\n  claude --agent orchestrator\n\n${dim(`To delete it, remove the folder ${result.destination}`)}`);
}

function isoDay(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function hours(flags) {
  const config = effectiveConfig();
  const rules = config.project.hours || {};
  const perDay = rules.hoursPerDay || 8;
  const fixedList = (rules.fixedTickets || []).map((entry) => {
    const [ticket, amount] = String(entry).split(':');
    return { ticket, hours: Number(amount || 1) };
  }).filter((entry) => entry.ticket);
  const fixed = fixedList.reduce((sum, entry) => sum + entry.hours, 0);
  const today = new Date();
  const from = flags.since || isoDay(new Date(today.getFullYear(), today.getMonth(), 1));
  const to = flags.until || isoDay(today);
  const author = text(flags.author) || config.person.email || config.person.name || '';
  const activity = {};
  const note = (day, ticket) => ((activity[day] = activity[day] || {})[ticket] = (activity[day][ticket] || 0) + 1);
  const reposDir = path.join(ROOT, 'repos');
  for (const repo of fs.readdirSync(reposDir)) {
    if (!fs.existsSync(path.join(reposDir, repo, '.git'))) continue;
    const args = ['-C', path.join(reposDir, repo), 'log', '--all', '--no-merges', `--since=${from} 00:00`, `--until=${to} 23:59`, '--date=short', '--format=%ad|%s|%D'];
    if (author) args.push(`--author=${author}`);
    let log = '';
    try {
      log = execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {
      continue;
    }
    for (const line of log.split('\n').filter(Boolean)) {
      const [day, ...rest] = line.split('|');
      const ticket = (rest.join(' ').match(/[A-Z][A-Z0-9]+-\d+/) || [])[0];
      if (ticket) note(day, ticket);
    }
  }
  for (const item of reports()) if (item.date >= from && item.date <= to) note(item.date, item.ticket);

  console.log(bold(`Hours proposal ${from} → ${to}`) + dim(`  (${perDay} h per working day${fixed ? `, ${fixed} h fixed in ${fixedList.map((entry) => entry.ticket).join(', ')}` : ''})`));
  let total = 0;
  const gaps = [];
  for (let date = new Date(`${from}T12:00:00`); isoDay(date) <= to; date.setDate(date.getDate() + 1)) {
    const day = isoDay(date);
    if ([0, 6].includes(date.getDay()) || (rules.holidays || []).includes(day)) continue;
    const tickets = Object.entries(activity[day] || {}).sort((a, b) => b[1] - a[1]);
    if (!tickets.length) {
      gaps.push(day);
      console.log(`${day}  ${yellow('no recorded activity')}`);
      continue;
    }
    const weight = tickets.reduce((sum, [, n]) => sum + n, 0);
    const available = perDay - fixed;
    const split = tickets.map(([ticket, n]) => `${cyan(ticket)} ${(Math.round((available * n * 2) / weight) / 2).toFixed(1)} h`);
    for (const entry of fixedList) split.push(`${cyan(entry.ticket)} ${entry.hours.toFixed(1)} h`);
    total += perDay;
    console.log(`${day}  ${split.join(dim(' · '))}`);
  }
  console.log(dim(`\nProposed total: ${total} h. Days without activity: ${gaps.length}. This is a proposal: nothing was logged.`));
  console.log(dim(`Project hours system: ${rules.provider || 'not defined'}. Logging is done by the log-hours skill, with confirmation.`));
}

function doctor() {
  let failed = 0;
  const check = (ok, line, hint, required = true) => {
    if (!ok && required) failed++;
    console.log(`${ok ? green('✓') : required ? red('✗') : yellow('!')} ${line}${ok || !hint ? '' : dim(` — ${hint}`)}`);
  };
  const has = (command, flag = '--version') => spawnSync(command, [flag], { stdio: 'ignore', shell: process.platform === 'win32' }).status === 0;
  console.log(bold('Tools'));
  check(Number(process.versions.node.split('.')[0]) >= 18, `Node.js ${process.versions.node}`, 'version 18 or later is needed');
  check(has('git'), 'Git');
  const claude = ((spawnSync('claude', ['--version'], { encoding: 'utf8', shell: process.platform === 'win32' }).stdout || '').match(/\d+\.\d+\.\d+/) || [])[0];
  check(Boolean(claude), `Claude Code${claude ? ` ${claude}` : ''}`, 'install Claude Code and run again', false);
  const older = claude && claude.localeCompare(HOOKS_VERIFIED, undefined, { numeric: true }) < 0;
  if (older) check(false, `The hooks are registered in direct-exec form, verified with Claude Code ${HOOKS_VERIFIED}`, 'update Claude Code, or check that the hook blocks an edit in repos/ without an approved report', false);
  check(has('tmux', '-V'), 'tmux (terminal layout)', 'optional: only for bin/terminal.sh', false);

  console.log(bold('\nGuardrails'));
  const settings = readJson(path.join(ROOT, '.claude', 'settings.json')) || {};
  const registered = (event, file) => JSON.stringify((settings.hooks || {})[event] || []).includes(file);
  check(registered('PreToolUse', 'guard.js'), 'guard.js hook registered in .claude/settings.json');
  check(registered('SessionStart', 'session-start.js'), 'Session start hook: compact context on start, resume or compact', 'session-start.js missing in SessionStart of .claude/settings.json', false);
  check(registered('Stop', 'end-of-turn.js'), 'End of turn hook: validator over the modified analyses and test cases', 'end-of-turn.js missing in Stop of .claude/settings.json', false);
  const selfTest = spawnSync('node', [path.join(ROOT, 'tests', 'guard.test.js')], { encoding: 'utf8' });
  const gitHooked = require('./git-hook').status(ROOT);
  const hooked = gitHooked.filter((item) => item.state === 'installed').length;
  const partial = gitHooked.filter((item) => item.state === 'partial').length;
  if (gitHooked.length) check(hooked > 0, `Git hooks (optional second layer): installed in ${hooked} of ${gitHooked.length} repos${partial ? `, partial in ${partial}` : ''}`, 'node bin/qa.js git-hooks install <repo>', false);
  check(selfTest.status === 0, `Hook self-test: ${(selfTest.stdout.trim().split('\n').pop() || '').trim()}`, 'run node tests/guard.test.js');

  const problems = catalogProblems();
  check(problems.length === 0, `Catalog consistent with roles and skills${problems.length ? `: ${problems[0]}` : ''}`, 'fix catalog.json');

  console.log(bold('\nConfiguration'));
  const global = readJson(GLOBAL_FILE);
  check(Boolean(global && global.person && global.person.name), `Global (${GLOBAL_FILE})`, 'node bin/qa.js init global --name "..." --email ...', false);
  const project = readJson(PROJECT_FILE);
  check(Boolean(project), `Project${project ? `: ${project.name}` : ''}`, 'node bin/qa.js init project <name>');
  const doc = path.join(PROJECT_DIR, 'PROJECT.md');
  const empty = fs.existsSync(doc) ? fs.readFileSync(doc, 'utf8').split('\n').filter((line) => /^- .+:\s*$/.test(line)).length : -1;
  check(empty === 0, empty < 0 ? 'project/PROJECT.md' : `project/PROJECT.md${empty ? `: ${empty} fields not filled in` : ' complete'}`, 'fill in the empty fields', false);
  const repos = fs.readdirSync(path.join(ROOT, 'repos')).filter((name) => fs.existsSync(path.join(ROOT, 'repos', name, '.git')));
  check(repos.length > 0, `Project repos in repos/: ${repos.length}`, 'clone at least one repo into repos/', false);
  const mcp = readJson(path.join(ROOT, '.mcp.json'));
  check(Boolean(mcp && Object.keys(mcp.mcpServers || {}).length), `MCP connectors: ${mcp ? Object.keys(mcp.mcpServers).join(', ') : 'none'}`, 'node bin/qa.js mcp atlassian', false);

  console.log(bold('\nShell isolation'));
  sandboxLines(require('./sandbox').status(ROOT), (ok, line, hint) => check(ok, line, hint, false));

  console.log(bold('\nConfidentiality'));
  const tracked = spawnSync('git', ['-C', ROOT, 'ls-files', 'project', 'repos', 'investigations'], { encoding: 'utf8' }).stdout.split('\n').filter((file) => file && !file.endsWith('.gitkeep'));
  check(tracked.length === 0, 'Nothing from the project is versioned in the harness repository', `remove from the index: ${tracked.join(', ')}`);
  console.log(failed ? red(`\n${failed} required checks failed`) : green('\nReady to work'));
  process.exit(failed ? 1 : 0);
}

function help() {
  console.log(`${bold('QA Harness')}

  node bin/qa.js init                 interactive assistant (in an interactive terminal): person and project
  node bin/qa.js init global  [--name "N"] [--email E] [--timesheet none|jira|redmine] [--timesheet-site URL] [--hours-per-day 8] [--roles] [--claude-dir DIR]
  node bin/qa.js init project <name> [--tracker jira|redmine|azure] [--site URL] [--prefix DEMO]
                                  [--hours jira|redmine|sheet|none] [--hours-per-day 8] [--fixed-ticket DEMO-1:1]
                                  [--protected main,dev] [--mcp atlassian] [--force]
  node bin/qa.js mcp atlassian        adds the Jira and Confluence connector to .mcp.json
  node bin/qa.js context [--compact]  summary to start: project, guardrails, reports, repos and memory
  node bin/qa.js install [--desktop DIR] [--no-shortcuts] [--no-init]   requirements, configuration, Herdr, shortcuts and doctor in one step
  node bin/qa.js doctor               checks tools, guardrails and configuration
  node bin/qa.js demo [folder]        creates an isolated demo instance
  node bin/qa.js catalog [area]       areas, personas (roles) and skills
  node bin/qa.js skills [words]       skill finder: what each one does and how to ask for it
  node bin/qa.js map                  orchestration map of a ticket
  node bin/qa.js validate <file>      checks an analysis or a test suite
  node bin/qa.js persona [id] [--color --name --initials --icon --subagents --reset --reset-team]
  node bin/qa.js preset [role | invoke <role> <preset> --ticket T | add | remove]   subagent presets per role
  node bin/qa.js welcome --role <id>  opening animation with the QA Harness wordmark
  node bin/qa.js color [persona] [#RRGGBB | --reset]   color per persona
  node bin/qa.js guardrails [list|on|off|add|remove]   project guardrails
  node bin/qa.js git-hooks [install|remove|status] <repo>   optional git hooks in a repo of repos/
  node bin/qa.js sandbox [enable|disable]   Claude Code shell isolation: requirements and state
  node bin/qa.js log [--since YYYY-MM-DD]   blocks, confirmations, approvals and guardrail changes
  node bin/qa.js log verify           checks that nobody altered the audit log
  node bin/qa.js metrics [--since YYYY-MM-DD]   blocks by rule and by day, approvals and guardrail changes
  node bin/qa.js memory [search|add]  portable memory: search, add, list
  node bin/qa.js runbook [list | show <id> | search <terms>]   org and project runbooks, checklists and playbooks
  node bin/qa.js sync [--confirm]     publishes the harness improvements and opens a pull request
  node bin/qa.js status [--follow]    reports and their state: draft, approved or modified after approval
  node bin/qa.js approve <TICKET>     approves the report as it is (hash, person and date); run by the person
  node bin/qa.js unapprove <TICKET>   removes the approval and returns the report to draft
  node bin/qa.js kb <terms>           searches the org knowledge base index (global knowledgeBase.index)
  node bin/qa.js resources [open <id>]   links from the global configuration (links.resources, links.calendar)
  node bin/qa.js hours [--since YYYY-MM-DD] [--until YYYY-MM-DD] [--author A]   hours proposal from git activity
  node bin/qa.js timesheet [connect|issues|activities|hours|log]   timesheet provider (Redmine API; Jira through the connector)
  node bin/qa.js batch <cmd...>       several --json reads in one process (persona preset skills memory status)
  node bin/qa.js config               effective configuration (global + project)

  The global configuration is stored in QA_HARNESS_HOME (default ~/.config/qa-harness).`);
}

const { flags, words } = parse(process.argv.slice(2));
// Several reads in a single process: the Herdr layout refreshes personas, teams, skills and memory together.
// Read commands only; each one answers the same as with --json on its own.
const BATCHABLE = {
  persona: (f) => personaPrefs(undefined, f),
  preset: (f) => presets(undefined, [], f),
  skills: (f) => skills([], f),
  memory: (f) => memory(undefined, f, []),
  status: (f) => status(f),
};

function batch(names, options) {
  const result = {};
  const print = console.log;
  for (const name of names) {
    if (!BATCHABLE[name]) { result[name] = { ok: false, code: 'not-batchable', message: `"${name}" cannot be requested in a batch` }; continue; }
    let out = '';
    console.log = (...args) => { out += `${args.join(' ')}\n`; };
    try {
      BATCHABLE[name]({ ...options, json: true });
    } catch (error) {
      out = JSON.stringify({ ok: false, code: 'error', message: String((error && error.message) || error) });
    } finally {
      console.log = print;
    }
    try { result[name] = JSON.parse(out); } catch { result[name] = { ok: false, code: 'invalid-output', message: out.slice(0, 300) }; }
  }
  console.log(JSON.stringify(result));
}

const [command, target, name] = words;
if (command === 'init' && !target && process.stdin.isTTY && process.stdout.isTTY) wizard();
else if (command === 'init' && target === 'global') initGlobal(flags);
else if (command === 'init' && target === 'project') initProject(name, flags);
else if (command === 'mcp') addMcp(target);
else if (command === 'doctor') doctor();
else if (command === 'install') process.exitCode = require('./install').install(ROOT, { global: GLOBAL_FILE, project: PROJECT_FILE }, flags);
else if (command === 'status') status(flags);
else if (command === 'approve' || command === 'unapprove') approval(command, target, flags);
else if (command === 'kb') searchKnowledgeBase(words.slice(1).join(' '), flags);
else if (command === 'hours') hours(flags);
else if (command === 'validate') validateFile(target);
else if (command === 'catalog') showCatalog(target, flags);
else if (command === 'map') showMap(flags);
else if (command === 'batch') batch(words.slice(1), flags);
else if (command === 'guardrails') guardrails(target, name, flags);
else if (command === 'git-hooks') gitHooks(target, name, flags);
else if (command === 'sandbox') sandbox(target, flags);
else if (command === 'log') journal(target, flags);
else if (command === 'metrics') metrics(flags);
else if (command === 'sync') runSync(flags);
else if (command === 'context') context(flags);
else if (command === 'timesheet') timesheet(target, flags);
else if (command === 'color') color(target, name, flags);
else if (command === 'persona') personaPrefs(target, flags);
else if (command === 'preset') presets(target, words.slice(2), flags);
else if (command === 'skills') skills(words.slice(1), flags);
else if (command === 'resources') resources(target, name, flags);
else if (command === 'demo') demo(target, flags);
else if (command === 'welcome') require('./brand').welcome(ROOT, GLOBAL_FILE, flags.role === true ? '' : flags.role, { noAnimation: Boolean(flags['no-animation']) || process.env.QA_HARNESS_ANIMATION === '0' });
else if (command === 'memory') memory(target, flags, words.slice(2));
else if (command === 'runbook' || command === 'runbooks') runbook(target, words.slice(2), flags);
else if (command === 'config') console.log(JSON.stringify(effectiveConfig(), null, 2));
else help();
