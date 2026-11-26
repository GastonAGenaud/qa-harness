// Redmine timesheet provider over the REST API: issues, activities and hours. The API key belongs to each person and never goes through the agent.
const fs = require('fs');
const path = require('path');

const MESSAGES = {
  'no-site': 'The Redmine address is missing. Configure it with: node bin/qa.js init global --timesheet redmine --timesheet-site https://<redmine>',
  'no-key': 'The Redmine API key is missing. The person enters it in their terminal: node bin/qa.js timesheet connect',
  'key-rejected': 'Redmine rejected the API key (expired, mistyped or user locked). Generate a new one in "My account" and connect again.',
  forbidden: 'The user has no permission for that operation in Redmine (project, issue or time logging).',
  'not-found': 'Redmine did not find the requested resource (issue, project or site address).',
  network: 'Could not reach Redmine (network, VPN or site address).',
  duplicate: 'An identical entry already exists (same issue, date and hours). It is not duplicated.',
};
const fail = (code, extra = {}) => ({ ok: false, code, message: MESSAGES[code] || extra.message || 'Redmine answered with an error.', ...extra });

function settings(globalDir, globalConfig) {
  const keyFile = path.join(globalDir, 'redmine.key');
  const key = process.env.REDMINE_API_KEY || (fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : '');
  return { site: ((globalConfig.timesheet || {}).site || '').replace(/\/+$/, ''), key, keyFile };
}

async function call(cfg, method, pathname, body) {
  if (!cfg.site) return fail('no-site');
  if (!cfg.key) return fail('no-key');
  let response;
  try {
    response = await fetch(cfg.site + pathname, { method, headers: { 'X-Redmine-API-Key': cfg.key, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
  } catch (error) {
    return fail('network', { detail: String(error.cause ? error.cause.code || error.cause.message : error.message) });
  }
  if (response.status === 401) return fail('key-rejected');
  if (response.status === 403) return fail('forbidden');
  if (response.status === 404) return fail('not-found');
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    return fail('error', { message: 'The configured address did not answer like the Redmine API.', detail: `HTTP ${response.status}` });
  }
  if (response.status === 422) return fail('validation', { message: `Redmine did not accept the data: ${(data.errors || []).join('; ')}` });
  if (!response.ok) return fail('error', { detail: `HTTP ${response.status}` });
  return { ok: true, data };
}

async function status(cfg) {
  const result = await call(cfg, 'GET', '/users/current.json');
  if (!result.ok) return result;
  const user = result.data.user;
  return { ok: true, message: `Connected to ${cfg.site} as ${user.firstname} ${user.lastname} (${user.login})`, user: { id: user.id, login: user.login } };
}

async function issues(cfg, flags = {}) {
  const query = new URLSearchParams({ limit: '50', sort: 'updated_on:desc' });
  if (!flags.all) query.set('assigned_to_id', 'me');
  if (flags.search && flags.search !== true) query.set('subject', `~${flags.search}`);
  if (flags.project && flags.project !== true) query.set('project_id', flags.project);
  if (flags.closed) query.set('status_id', '*');
  const result = await call(cfg, 'GET', `/issues.json?${query}`);
  if (!result.ok) return result;
  return { ok: true, issues: result.data.issues.map((issue) => ({ id: issue.id, subject: issue.subject, project: issue.project.name, projectId: issue.project.id, tracker: (issue.tracker || {}).name, status: (issue.status || {}).name })) };
}

async function activities(cfg, flags = {}) {
  const project = flags.project && flags.project !== true ? await call(cfg, 'GET', `/projects/${flags.project}.json?include=time_entry_activities`) : null;
  if (project && project.ok && (project.data.project.time_entry_activities || []).length) return { ok: true, activities: project.data.project.time_entry_activities };
  const result = await call(cfg, 'GET', '/enumerations/time_entry_activities.json');
  if (!result.ok) return result;
  return { ok: true, activities: result.data.time_entry_activities.filter((item) => item.active !== false).map(({ id, name, is_default }) => ({ id, name, is_default })) };
}

async function hours(cfg, from, to) {
  const result = await call(cfg, 'GET', `/time_entries.json?user_id=me&from=${from}&to=${to}&limit=100`);
  if (!result.ok) return result;
  const entries = result.data.time_entries.map((entry) => ({ id: entry.id, date: entry.spent_on, hours: entry.hours, issue: (entry.issue || {}).id || null, project: entry.project.name, activity: (entry.activity || {}).name, comment: entry.comments || '' }));
  const byDay = {};
  for (const entry of entries) byDay[entry.date] = Math.round(((byDay[entry.date] || 0) + entry.hours) * 100) / 100;
  return { ok: true, entries, byDay, total: Math.round(entries.reduce((sum, entry) => sum + entry.hours, 0) * 100) / 100, incomplete: result.data.total_count > entries.length };
}

async function logTime(cfg, flags) {
  const entry = { issue_id: Number(flags.issue), spent_on: flags.date, hours: Number(flags.hours), activity_id: flags.activity && flags.activity !== true ? Number(flags.activity) : undefined, comments: flags.comment && flags.comment !== true ? flags.comment : '' };
  if (!entry.issue_id) return fail('validation', { message: '--issue is missing (Redmine issue number).' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.spent_on || '')) return fail('validation', { message: '--date is missing, format YYYY-MM-DD.' });
  if (!(entry.hours > 0 && entry.hours <= 24)) return fail('validation', { message: '--hours is missing (greater than 0).' });
  const existing = await hours(cfg, entry.spent_on, entry.spent_on);
  if (!existing.ok) return existing;
  if (existing.entries.some((item) => item.issue === entry.issue_id && item.hours === entry.hours)) return fail('duplicate', { existing: existing.entries });
  const summary = `${entry.hours} h on ${entry.spent_on} on issue #${entry.issue_id}${entry.comments ? ` ("${entry.comments}")` : ''}`;
  if (!flags.confirm) return { ok: true, code: 'proposal', message: `Would log ${summary}. That day already has ${existing.byDay[entry.spent_on] || 0} h. To log it: repeat the command with --confirm`, entry };
  const result = await call(cfg, 'POST', '/time_entries.json', { time_entry: entry });
  if (!result.ok) return result;
  const after = await hours(cfg, entry.spent_on, entry.spent_on);
  return { ok: true, code: 'logged', message: `Logged ${summary}. Day total: ${after.ok ? after.byDay[entry.spent_on] : 'not verified'} h`, id: (result.data.time_entry || {}).id };
}

function connect(cfg) {
  if (!process.stdin.isTTY) return Promise.resolve(fail('no-key', { message: 'The key is typed by hand in a terminal. This command does not work without a person at the keyboard.' }));
  if (!cfg.site) return Promise.resolve(fail('no-site'));
  return new Promise((resolve) => {
    process.stdout.write(`Redmine API key (${cfg.site} → My account → API access key). It is not shown while typing:\n> `);
    let key = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', async (chunk) => {
      for (const char of chunk.toString('utf8')) {
        if (char === '\r' || char === '\n') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdout.write('\n');
          const check = await status({ ...cfg, key: key.trim() });
          if (!check.ok) return resolve(check);
          fs.mkdirSync(path.dirname(cfg.keyFile), { recursive: true });
          fs.writeFileSync(cfg.keyFile, key.trim() + '\n', { mode: 0o600 });
          return resolve({ ok: true, message: `${check.message}. The key was saved in ${cfg.keyFile}, for this user only.` });
        }
        if (char === '\u0003') process.exit(130);
        if (char === '\u007f') key = key.slice(0, -1);
        else key += char;
      }
    });
  });
}

module.exports = { settings, status, issues, activities, hours, logTime, connect, MESSAGES };
