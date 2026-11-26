// Memory in neutral Markdown files: any agent or person can read and write it, without depending on one tool.
const fs = require('fs');
const path = require('path');

const plain = (text) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const TYPES = ['finding', 'decision', 'fact', 'todo'];

function scopes(root, globalDir) {
  return {
    org: { dir: path.join(root, 'knowledge'), note: 'organization knowledge, versioned', writable: false },
    project: { dir: path.join(root, 'project', 'memory'), note: 'what was learned in this project, not versioned', writable: true },
    personal: { dir: path.join(globalDir, 'memory'), note: 'preferences and findings of the person, on their machine', writable: true },
  };
}

function files(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return files(full);
    return entry.name.endsWith('.md') && entry.name !== 'INDEX.md' ? [full] : [];
  });
}

function entries(root, globalDir, only) {
  const result = [];
  for (const [name, scope] of Object.entries(scopes(root, globalDir))) {
    if (only && only !== name) continue;
    for (const file of files(scope.dir)) {
      const text = fs.readFileSync(file, 'utf8');
      const field = (key) => ((text.match(new RegExp(`^- ${key}:\\s*(.+)$`, 'im')) || [])[1] || '').trim();
      result.push({ scope: name, file, title: ((text.match(/^# (.+)$/m) || [])[1] || path.basename(file, '.md')).trim(), type: field('Type'), date: field('Date'), ticket: field('Ticket'), source: field('Source'), text });
    }
  }
  return result.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

function search(root, globalDir, term) {
  const words = plain(term).split(/\s+/).filter(Boolean);
  return entries(root, globalDir).flatMap((entry) => {
    const lines = entry.text.split('\n');
    const hits = lines.filter((line) => words.some((word) => plain(line).includes(word)) && !line.startsWith('- '));
    if (!words.every((word) => plain(entry.text).includes(word))) return [];
    return [{ ...entry, text: undefined, fragment: (hits.find((line) => !line.startsWith('#')) || hits[0] || '').trim().slice(0, 200) }];
  });
}

function add(root, globalDir, flags) {
  const scopeName = flags.scope && flags.scope !== true ? flags.scope : 'project';
  const scope = scopes(root, globalDir)[scopeName];
  if (!scope || !scope.writable) return { ok: false, message: '--scope must be "project" or "personal". Organization knowledge is edited in knowledge/ and goes in through a pull request.' };
  for (const key of ['title', 'text', 'source']) if (!flags[key] || flags[key] === true) return { ok: false, message: `--${key} is missing.${key === 'source' ? ' Nothing is recorded without a source: file:line, build, link or who said it.' : ''}` };
  const type = flags.type && flags.type !== true ? flags.type : 'finding';
  if (!TYPES.includes(type)) return { ok: false, message: `--type: ${TYPES.join(', ')}.` };
  const day = ((d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)(new Date()); // local date: with UTC, at night it would be the next day
  const slug = plain(flags.title).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const file = path.join(scope.dir, `${day}-${slug}.md`);
  if (fs.existsSync(file)) return { ok: false, message: `${path.basename(file)} already exists. Update that file instead of duplicating.` };
  fs.mkdirSync(scope.dir, { recursive: true });
  const head = [`- Type: ${type}`, `- Date: ${day}`, flags.ticket && flags.ticket !== true ? `- Ticket: ${flags.ticket}` : null, `- Source: ${flags.source}`, `- Recorded by: ${flags.record && flags.record !== true ? flags.record : 'not stated'}`].filter(Boolean);
  fs.writeFileSync(file, `# ${flags.title}\n\n${head.join('\n')}\n\n${flags.text}\n`);
  const index = entries(root, globalDir, scopeName).map((entry) => `- ${entry.date} · ${entry.type} · [${entry.title}](${path.basename(entry.file)})${entry.ticket ? ` · ${entry.ticket}` : ''}`);
  fs.writeFileSync(path.join(scope.dir, 'INDEX.md'), `# Memory index\n\nOne line per entry, newest first. Regenerated on every add.\n\n${index.join('\n')}\n`);
  return { ok: true, message: `Recorded in ${file}`, file };
}

module.exports = { scopes, entries, search, add, TYPES };
