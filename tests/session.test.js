#!/usr/bin/env node
// Session hooks with simulated stdin: the context printed at session start and the validator run when the agent stops.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const HARNESS = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-harness-session-'));
const state = path.join(tmp, 'temp');
fs.mkdirSync(state);
const results = [];
const check = (name, actual, expected) => results.push([name, actual === expected, `${actual} (expected ${expected})`]);

const demo = require('../bin/demo').create(HARNESS, path.join(tmp, 'demo'));
const env = { ...process.env, QA_HARNESS_HOME: demo.home, CLAUDE_PROJECT_DIR: demo.destination, TMPDIR: state, TEMP: state, TMP: state };
delete env.CLAUDECODE;
const hookIn = (root, name, input, extra = {}) => spawnSync(process.execPath, [path.join(root, '.claude', 'hooks', name)], { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8', env: { ...env, ...extra } });
const start = (input) => hookIn(demo.destination, 'session-start.js', input);
const stop = (input) => hookIn(demo.destination, 'end-of-turn.js', { hook_event_name: 'Stop', cwd: demo.destination, ...input });
const cli = (...args) => spawnSync(process.execPath, [path.join(demo.destination, 'bin', 'qa.js'), ...args], { env, encoding: 'utf8' });
const notes = path.join(state, 'qa-harness-hooks');
const marks = () => fs.readdirSync(notes).flatMap((key) => fs.readdirSync(path.join(notes, key)).map((name) => JSON.parse(fs.readFileSync(path.join(notes, key, name), 'utf8'))));

const settings = JSON.parse(fs.readFileSync(path.join(HARNESS, '.claude', 'settings.json'), 'utf8')).hooks;
const commandOf = (event) => settings[event].flatMap((entry) => entry.hooks).map((hook) => `${hook.command} ${(hook.args || []).join(' ')}`).join();
check('settings: the three hooks in direct-exec form', [commandOf('PreToolUse'), commandOf('SessionStart'), commandOf('Stop')].join(' | '), 'node ${CLAUDE_PROJECT_DIR}/.claude/hooks/guard.js | node ${CLAUDE_PROJECT_DIR}/.claude/hooks/session-start.js | node ${CLAUDE_PROJECT_DIR}/.claude/hooks/end-of-turn.js');
check('settings: session start covers startup, resume, compact and clear', settings.SessionStart[0].matcher, 'startup|resume|compact|clear');

const first = start({ hook_event_name: 'SessionStart', session_id: 's1', source: 'startup', cwd: demo.destination });
check('start: exits with 0', first.status, 0);
check('start: project, draft report and guardrails', /Project: Acme Shop[\s\S]+Reports: DEMO-101 draft, not approved[\s\S]+Guardrails off: none[\s\S]+Recent memory/.test(first.stdout), true);
check('start: without --agent says there is no role', /Active role: none/.test(first.stdout), true);
check('start: with --agent says the role', /Active role: orchestrator \(claude --agent orchestrator\)/.test(start({ session_id: 's1', source: 'resume', agent_type: 'orchestrator' }).stdout), true);
check('start: it is short', first.stdout.trim().split('\n').length <= 12, true);
check('start: text without color codes', /\x1b\[/.test(first.stdout), false);
cli('approve', 'DEMO-101');
cli('guardrails', 'off', 'protected-branches');
cli('memory', 'add', '--scope', 'project', '--type', 'finding', '--title', 'Sign in is slow on the first attempt', '--source', 'e2e/sign-in.spec.ts:3', '--text', 'Wait for the heading.');
const resumed = start({ hook_event_name: 'SessionStart', session_id: 's1', source: 'resume', cwd: demo.destination });
check('start: approved report, guardrail off and recent memory', /DEMO-101 approved \(Jane Doe, \d{4}-\d\d-\d\d\)[\s\S]+Guardrails off: protected-branches[\s\S]+finding: Sign in is slow on the first attempt/.test(resumed.stdout), true);
fs.appendFileSync(path.join(demo.destination, 'investigations', 'DEMO-101.md'), '\nLater change.\n');
check('start: report modified after approval', /DEMO-101 approved, modified afterwards: does not enable code changes/.test(start({ session_id: 's1', source: 'compact' }).stdout), true);
check('start: resuming or compacting keeps the session start mark', marks().length, 1);
check('start: with input that is not JSON it prints anyway', `${start('not json').status}/${/Project: Acme Shop/.test(start('not json').stdout)}`, '0/true');

const loose = path.join(tmp, 'no-console');
fs.cpSync(path.join(HARNESS, '.claude', 'hooks'), path.join(loose, '.claude', 'hooks'), { recursive: true });
const silent = hookIn(loose, 'session-start.js', { session_id: 's9', source: 'startup' }, { CLAUDE_PROJECT_DIR: loose });
check('start: if the console fails it prints nothing and exits with 0', `${silent.status}/${silent.stdout}/${silent.stderr}`, '0//');

const tests = path.join(demo.destination, 'project', 'testing');
const suite = path.join(tests, 'DEMO-101-cases.md');
const analysis = path.join(tests, 'DEMO-101-analysis.md');
const [goodSuite, goodAnalysis] = [suite, analysis].map((file) => fs.readFileSync(file, 'utf8'));
const old = new Date(Date.now() - 3600000);
const age = (file) => fs.utimesSync(file, old, old);
const session = { session_id: 's2', stop_hook_active: false };
start({ session_id: 's2', source: 'startup' });

fs.writeFileSync(suite, goodSuite.replace('| rf_covered | 1 |', '| rf_covered | 2 |'));
[suite, analysis].forEach(age);
check('end of turn: what was not touched in the session is not checked', `${stop(session).status}/${stop(session).stderr}`, '0/');
fs.writeFileSync(suite, goodSuite);
fs.writeFileSync(analysis, goodAnalysis);
check('end of turn: modified and valid documents', `${stop(session).status}/${stop(session).stderr}`, '0/');
fs.writeFileSync(suite, goodSuite.replace('| rf_covered | 1 |', '| rf_covered | 2 |'));
const found = stop(session);
check('end of turn: a suite that does not pass goes back to the agent with code 2', found.status, 2);
check('end of turn: names the file and the finding', /project\/testing\/DEMO-101-cases\.md\n\s+- .*rf_covered says 2 and the RTM gives 1/.test(found.stderr), true);
check('end of turn: does not mention the document that passes', /DEMO-101-analysis\.md/.test(found.stderr), false);
check('end of turn: the same content is not reported twice', `${stop(session).status}/${stop(session).stderr}`, '0/');
fs.writeFileSync(suite, goodSuite.replace('| rf_covered | 1 |', '| rf_covered | 3 |'));
check('end of turn: if already continuing because of a Stop hook, exits with 0', stop({ ...session, stop_hook_active: true }).status, 0);
const again = stop(session);
check('end of turn: new content that still does not pass is reported', `${again.status}/${/rf_covered says 3/.test(again.stderr)}`, '2/true');
fs.writeFileSync(suite, goodSuite);
check('end of turn: once the document is fixed, it ends', stop(session).status, 0);
age(suite);
fs.writeFileSync(analysis, goodAnalysis.replace('| SCN-001 | RF-001 |', '| SCN-001 | RF-002 |'));
const viaAnalysis = stop(session);
check('end of turn: an analysis that does not pass is reported', `${viaAnalysis.status}/${/DEMO-101-analysis\.md\n\s+- .*RF-001 is MUST and has no scenario/.test(viaAnalysis.stderr)}`, '2/true');
fs.writeFileSync(analysis, goodAnalysis);

const unmarked = { session_id: 's3', stop_hook_active: false, transcript_path: path.join(tmp, 'missing.jsonl') };
fs.writeFileSync(suite, goodSuite.replace('| rf_covered | 1 |', '| rf_covered | 2 |'));
age(suite);
age(analysis);
check('end of turn: without a start mark it does not review what came before', stop(unmarked).status, 0);
fs.writeFileSync(suite, goodSuite.replace('| rf_covered | 1 |', '| rf_covered | 4 |'));
check('end of turn: and does review what changes from then on', stop(unmarked).status, 2);
fs.writeFileSync(suite, goodSuite);
check('end of turn: input that is not JSON does not fail', `${stop('x').status}/${hookIn(demo.destination, 'end-of-turn.js', 'not json').status}`, '0/0');
check('end of turn: without a testing folder it does not fail', hookIn(loose, 'end-of-turn.js', { session_id: 's4' }, { CLAUDE_PROJECT_DIR: loose }).status, 0);
check('the session notes stay in the temp folder, not in the repo', `${marks().length >= 3}/${cli('sync', '--json').stdout.includes('qa-harness-hooks')}`, 'true/false');

fs.rmSync(tmp, { recursive: true, force: true });
let bad = 0;
for (const [name, ok, detail] of results) {
  if (!ok) bad++;
  console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${detail}`}`);
}
console.log(bad ? `\n${bad} of ${results.length} cases failed` : `\n${results.length} cases, all passing`);
process.exitCode = bad ? 1 : 0;
