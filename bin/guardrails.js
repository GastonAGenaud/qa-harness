// Guardrails configurable per project: turned on, off, and custom ones added. The state lives in project/config.json
// as "guardrails": { "off": [ids], "custom": [{ id, applies, pattern, effect, message }] }.
const fs = require('fs');
const path = require('path');

function load(root) {
  const file = path.join(root, 'project', 'config.json');
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'catalog.json'), 'utf8'));
  let config = null;
  try {
    config = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}
  return { file, catalog, config };
}

const state = (config) => {
  const value = (config && config.guardrails) || {};
  return { off: Array.isArray(value.off) ? value.off : [], custom: Array.isArray(value.custom) ? value.custom : [] };
};

function list(root) {
  const { catalog, config } = load(root);
  const { off, custom } = state(config);
  const base = catalog.guardrails.map((rule) => ({ id: rule.id, rule: rule.rule, detail: rule.detail, effect: rule.applies, source: 'base', fixed: Boolean(rule.fixed), active: rule.fixed ? true : !off.includes(rule.id) }));
  const own = custom.map((rule) => ({ id: rule.id, rule: rule.message, detail: `${rule.applies}: /${rule.pattern}/`, effect: rule.effect === 'confirm' ? 'confirm' : 'block', source: 'custom', fixed: false, active: !off.includes(rule.id) }));
  return [...base, ...own];
}

function save(root, change, record, action, id) {
  const { file, config } = load(root);
  if (!config) return { ok: false, message: 'The project configuration is missing. First: node bin/qa.js init project <name>' };
  config.guardrails = state(config);
  const result = change(config);
  if (result && result.ok === false) return result;
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
  fs.appendFileSync(path.join(root, 'project', 'guardrails.log'), `${new Date().toISOString()} ${record}\n`);
  require('../.claude/hooks/audit-log').append(root, { type: 'guardrail', rule: id, action, tool: 'cli', detail: record });
  return { ok: true, message: record };
}

function toggle(root, id, active) {
  const rule = list(root).find((item) => item.id === id);
  if (!rule) return { ok: false, message: `Guardrail "${id}" does not exist. See: node bin/qa.js guardrails` };
  if (rule.fixed) return { ok: false, message: `"${id}" is fixed: it protects the rest and cannot be turned off.` };
  return save(root, (config) => {
    const off = config.guardrails.off.filter((item) => item !== id);
    config.guardrails.off = active ? off : [...off, id];
  }, `${active ? 'turned on' : 'turned off'} ${id}`, active ? 'on' : 'off', id);
}

function add(root, id, flags) {
  if (!/^[a-z0-9-]{3,40}$/.test(id || '')) return { ok: false, message: 'The id is lowercase, with digits or dashes (3 to 40 characters).' };
  if (list(root).some((rule) => rule.id === id)) return { ok: false, message: `A guardrail "${id}" already exists.` };
  if (!['command', 'file'].includes(flags.applies)) return { ok: false, message: '--applies must be "command" or "file".' };
  if (!['block', 'confirm'].includes(flags.effect || 'block')) return { ok: false, message: '--effect must be "block" or "confirm".' };
  if (!flags.message || flags.message === true) return { ok: false, message: '--message is missing: it is what the person reads when the guardrail acts.' };
  try {
    new RegExp(flags.pattern, 'i');
  } catch (error) {
    return { ok: false, message: `The pattern is not a valid regular expression: ${error.message}` };
  }
  if (!flags.pattern || flags.pattern === true) return { ok: false, message: '--pattern is missing.' };
  return save(root, (config) => {
    config.guardrails.custom = [...config.guardrails.custom, { id, applies: flags.applies, pattern: flags.pattern, effect: flags.effect || 'block', message: flags.message }];
  }, `added ${id}`, 'add', id);
}

function remove(root, id) {
  const rule = list(root).find((item) => item.id === id);
  if (!rule || rule.source !== 'custom') return { ok: false, message: `Only custom guardrails can be removed. "${id}" is not one: it can be turned off.` };
  return save(root, (config) => {
    config.guardrails.custom = config.guardrails.custom.filter((item) => item.id !== id);
    config.guardrails.off = config.guardrails.off.filter((item) => item !== id);
  }, `removed ${id}`, 'remove', id);
}

module.exports = { list, toggle, add, remove };
