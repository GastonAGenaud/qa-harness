// Subagent team and presets of each primary role. The catalog brings the defaults; each person can adjust their own.
// A project can add its own in project/config.json ("presets": { "<role>": [ ... ] }), which is not versioned.
const fs = require('fs');
const path = require('path');

const read = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
};

function teams(root, globalFile) {
  const catalog = read(path.join(root, 'catalog.json'));
  const own = read(globalFile).personas || {};
  const project = read(path.join(root, 'project', 'config.json')).presets || {};
  const names = Object.fromEntries(catalog.personas.map((persona) => [persona.id, persona.name]));
  return catalog.personas.filter((persona) => persona.type === 'primary').map((persona) => {
    const mine = own[persona.id] || {};
    const base = (persona.presets || []).map((preset) => ({ ...preset, source: 'catalog' }));
    const fromProject = (Array.isArray(project[persona.id]) ? project[persona.id] : [])
      .filter((preset) => preset && preset.id && preset.name && preset.prompt)
      .map((preset) => ({ subagents: [], ...preset, source: 'project' }));
    const extra = (mine.presets || []).map((preset) => ({ ...preset, source: 'own' }));
    return { id: persona.id, name: mine.name || persona.name, subagents: mine.subagents || persona.subagents || [], ownTeam: Boolean(mine.subagents), presets: [...base, ...fromProject, ...extra].map((preset) => ({ ...preset, subagentNames: preset.subagents.map((id) => names[id] || id) })) };
  });
}

function save(globalFile, id, change) {
  const config = read(globalFile);
  config.personas = { ...(config.personas || {}) };
  config.personas[id] = change({ ...(config.personas[id] || {}) });
  fs.mkdirSync(path.dirname(globalFile), { recursive: true });
  fs.writeFileSync(globalFile, JSON.stringify(config, null, 2) + '\n');
}

function check(root, globalFile, id, subagents) {
  const catalog = read(path.join(root, 'catalog.json'));
  if (!teams(root, globalFile).some((team) => team.id === id)) return `"${id}" is not a primary role. Primary roles: ${teams(root, globalFile).map((team) => team.id).join(', ')}`;
  const valid = catalog.personas.filter((persona) => persona.type === 'subagent').map((persona) => persona.id);
  const unknown = subagents.filter((item) => !valid.includes(item));
  return unknown.length ? `Not catalog subagents: ${unknown.join(', ')}. Available: ${valid.join(', ')}` : null;
}

const split = (value) => (value && value !== true ? String(value).split(',').map((item) => item.trim()).filter(Boolean) : []);

function setTeam(root, globalFile, id, flags) {
  const subagents = split(flags.subagents);
  const problem = check(root, globalFile, id, subagents);
  if (problem) return { ok: false, message: problem };
  save(globalFile, id, (mine) => {
    if (flags['reset-team']) delete mine.subagents;
    else mine.subagents = subagents;
    return mine;
  });
  return { ok: true, message: flags['reset-team'] ? `${id} is back to the catalog team` : `Team of ${id}: ${subagents.join(', ') || 'no subagents'}` };
}

function addPreset(root, globalFile, id, presetId, flags) {
  const subagents = split(flags.subagents);
  const problem = check(root, globalFile, id, subagents);
  if (problem) return { ok: false, message: problem };
  if (!/^[a-z0-9-]{3,40}$/.test(presetId || '')) return { ok: false, message: 'The preset id is lowercase, with digits or dashes.' };
  const team = teams(root, globalFile).find((item) => item.id === id);
  if (team.presets.some((preset) => preset.id === presetId)) return { ok: false, message: `Preset "${presetId}" already exists in ${id}.` };
  for (const key of ['name', 'prompt']) if (!flags[key] || flags[key] === true) return { ok: false, message: `--${key} is missing.` };
  save(globalFile, id, (mine) => ({ ...mine, presets: [...(mine.presets || []), { id: presetId, name: flags.name, subagents, prompt: flags.prompt }] }));
  return { ok: true, message: `Preset "${flags.name}" added to ${id}` };
}

function removePreset(root, globalFile, id, presetId) {
  const team = teams(root, globalFile).find((item) => item.id === id);
  const preset = team && team.presets.find((item) => item.id === presetId);
  if (!preset || preset.source !== 'own') return { ok: false, message: preset && preset.source === 'project' ? 'Project presets are changed in project/config.json.' : 'Only your own presets can be removed. Catalog presets are changed by the architect through a pull request.' };
  save(globalFile, id, (mine) => ({ ...mine, presets: mine.presets.filter((item) => item.id !== presetId) }));
  return { ok: true, message: `Preset "${presetId}" removed from ${id}` };
}

// Builds the prompt ready for the primary role: which preset, with which subagents and on which ticket.
function invoke(root, globalFile, id, presetId, flags) {
  const team = teams(root, globalFile).find((item) => item.id === id);
  const preset = team && team.presets.find((item) => item.id === presetId);
  if (!preset) return { ok: false, message: `Preset "${presetId}" does not exist in "${id}". See: node bin/qa.js preset` };
  const ticket = flags.ticket && flags.ticket !== true ? flags.ticket : null;
  if (/\{ticket\}/.test(preset.prompt) && !ticket) return { ok: false, code: 'missing-ticket', message: `Preset "${preset.name}" needs a ticket: add --ticket DEMO-123` };
  const outside = preset.subagents.filter((item) => !team.subagents.includes(item));
  const who = preset.subagents.length ? ` Delegate to: ${preset.subagents.join(', ')}.` : '';
  const prompt = `Preset "${preset.name}". ${preset.prompt.replace(/\{ticket\}/g, ticket || '')}${who} Load the context before starting.`;
  return { ok: true, message: prompt, prompt, command: `claude --agent ${id} ${JSON.stringify(prompt)}`, warning: outside.length ? `Outside the current team of ${id}: ${outside.join(', ')}` : undefined };
}

module.exports = { teams, setTeam, addPreset, removePreset, invoke };
