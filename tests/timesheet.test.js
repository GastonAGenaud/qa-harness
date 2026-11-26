#!/usr/bin/env node
// Runs the Redmine client against a local fake server: auth, listing, proposal, duplicates, real post and network failure.
const http = require('http');
const api = require('../bin/redmine');

const KEY = 'test-key';
const posted = [];
const entries = [{ id: 1, spent_on: '2026-11-24', hours: 7, issue: { id: 501 }, project: { name: 'Acme Shop' }, activity: { name: 'Testing' }, comments: 'regression' }];
const server = http.createServer((req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  if (req.headers['x-redmine-api-key'] !== KEY) return send(401);
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/users/current.json') return send(200, { user: { id: 7, login: 'jane.doe', firstname: 'Jane', lastname: 'Doe' } });
  if (url.pathname === '/issues.json') return send(200, { issues: [{ id: 501, subject: 'Acme Shop - Automation', project: { id: 3, name: 'Acme Shop' }, tracker: { name: 'Task' }, status: { name: 'In progress' } }].filter((issue) => !url.searchParams.get('subject') || issue.subject.toLowerCase().includes(url.searchParams.get('subject').slice(1).toLowerCase())) });
  if (url.pathname === '/enumerations/time_entry_activities.json') return send(200, { time_entry_activities: [{ id: 9, name: 'Testing', is_default: true }, { id: 10, name: 'Meetings' }] });
  if (url.pathname === '/projects/99.json') return send(403);
  if (url.pathname === '/time_entries.json' && req.method === 'GET') {
    const list = entries.filter((entry) => entry.spent_on >= url.searchParams.get('from') && entry.spent_on <= url.searchParams.get('to'));
    return send(200, { time_entries: list, total_count: list.length });
  }
  if (url.pathname === '/time_entries.json' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    return req.on('end', () => {
      const entry = JSON.parse(body).time_entry;
      if (entry.issue_id === 404) return send(422, { errors: ['Issue is invalid'] });
      posted.push(entry);
      entries.push({ id: 2, spent_on: entry.spent_on, hours: entry.hours, issue: { id: entry.issue_id }, project: { name: 'Acme Shop' }, activity: { name: 'Testing' }, comments: entry.comments });
      send(201, { time_entry: { id: 2 } });
    });
  }
  send(404);
});

server.listen(0, '127.0.0.1', async () => {
  const site = `http://127.0.0.1:${server.address().port}`;
  const cfg = { site, key: KEY };
  const results = [];
  const check = (name, actual, expected) => results.push([name, actual === expected, `${actual} (expected ${expected})`]);

  check('no site configured', (await api.status({ site: '', key: KEY })).code, 'no-site');
  check('no key', (await api.status({ site, key: '' })).code, 'no-key');
  check('key rejected', (await api.status({ site, key: 'other' })).code, 'key-rejected');
  check('connection works', (await api.status(cfg)).user.login, 'jane.doe');
  check('assigned issues', (await api.issues(cfg)).issues[0].id, 501);
  check('search without results', (await api.issues(cfg, { search: 'missing' })).issues.length, 0);
  check('activities', (await api.activities(cfg)).activities.length, 2);
  check('activities of a project without permission fall back to the general ones', (await api.activities(cfg, { project: '99' })).activities.length, 2);
  check('hours of the period', (await api.hours(cfg, '2026-11-01', '2026-11-30')).total, 7);
  const draft = { issue: '501', date: '2026-11-25', hours: '7', activity: '9', comment: 'sign-in automation' };
  check('without --confirm it only proposes', (await api.logTime(cfg, draft)).code, 'proposal');
  check('the proposal does not write', posted.length, 0);
  check('with --confirm it logs', (await api.logTime(cfg, { ...draft, confirm: true })).code, 'logged');
  check('the entry arrived with its data', posted[0] && `${posted[0].issue_id}/${posted[0].spent_on}/${posted[0].hours}/${posted[0].activity_id}`, '501/2026-11-25/7/9');
  check('an identical entry is not duplicated', (await api.logTime(cfg, { ...draft, confirm: true })).code, 'duplicate');
  check('missing data', (await api.logTime(cfg, { issue: '501', hours: '7' })).code, 'validation');
  check('Redmine rejects the issue', (await api.logTime(cfg, { ...draft, issue: '404', confirm: true })).code, 'validation');
  server.close();
  check('server down', (await api.status(cfg)).code, 'network');

  let bad = 0;
  for (const [name, ok, detail] of results) {
    if (!ok) bad++;
    console.log(`${ok ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m'} ${name}${ok ? '' : ` → ${detail}`}`);
  }
  console.log(bad ? `\n${bad} of ${results.length} cases failed` : `\n${results.length} cases, all passing`);
  process.exitCode = bad ? 1 : 0;
});
