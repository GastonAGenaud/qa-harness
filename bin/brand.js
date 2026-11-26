// Brand in the terminal: color per persona (editable by whoever uses the harness) and the opening animation with the QA Harness wordmark.
const fs = require('fs');
const path = require('path');

// The Virginia palette. brand/tokens.json (W3C design tokens) wins when present; these are the fallback.
const FALLBACK = {
  blue: '#0a84e8', violet: '#6c43b5', cyan: '#0fcad4', accent: '#5dc39b', ink: '#242424', bg: '#fffffa',
  tints: ['#5fb0f5', '#a283e0', '#7be6eb', '#0563b3', '#4b2c84', '#0a9aa2', '#e8b44a', '#d4d4cc'],
};

function tokens(root = path.resolve(__dirname, '..')) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'brand', 'tokens.json'), 'utf8'));
  } catch {
    return null;
  }
}

function hexes(node) {
  if (!node || typeof node !== 'object') return [];
  if (typeof node.$value === 'string' && /^#[0-9a-f]{6}$/i.test(node.$value)) return [node.$value.toUpperCase()];
  return Object.entries(node).filter(([key]) => !key.startsWith('$')).flatMap(([, value]) => hexes(value));
}

function palette(root) {
  const data = tokens(root);
  const value = (group, name, fallback) => (((data && data.color && data.color[group]) || {})[name] || {}).$value || fallback;
  const brand = { blue: value('brand', 'blue', FALLBACK.blue), violet: value('brand', 'violet', FALLBACK.violet), cyan: value('brand', 'cyan', FALLBACK.cyan) };
  const fromTokens = data ? hexes(data.color) : [];
  const all = fromTokens.length ? fromTokens : [FALLBACK.blue, FALLBACK.violet, FALLBACK.cyan, FALLBACK.accent, FALLBACK.ink, FALLBACK.bg, ...FALLBACK.tints].map((hex) => hex.toUpperCase());
  return { colors: [...new Set(all)], gradient: [brand.blue, brand.violet, brand.cyan] };
}

const { colors: PALETTE, gradient: GRADIENT } = palette();
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const fg = (hex) => `\x1b[38;2;${rgb(hex).join(';')}m`;
const RESET = '\x1b[0m';

function mix(t) {
  const scaled = Math.min(0.999, Math.max(0, t)) * (GRADIENT.length - 1);
  const [a, b] = [rgb(GRADIENT[Math.floor(scaled)]), rgb(GRADIENT[Math.floor(scaled) + 1])];
  return `\x1b[38;2;${a.map((v, i) => Math.round(v + (b[i] - v) * (scaled % 1))).join(';')}m`;
}

const ICONS = ['initials', 'compass', 'magnifier', 'list', 'gear', 'pipeline', 'shield', 'calendar', 'people', 'clock', 'blueprint'];
function initials(name) {
  const words = name.split(/[\s/]+/).filter((word) => /^[A-Za-z]/.test(word) && word.length > 2);
  return (words.length > 1 ? words.slice(0, 2).map((word) => word[0]).join('') : name.replace(/[^A-Za-z]/g, '').slice(0, 2)).toUpperCase();
}

// Customization of each persona (color, display name and icon): a preference of whoever uses the harness.
function colors(root, globalFile) {
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'catalog.json'), 'utf8'));
  let global = {};
  try {
    global = JSON.parse(fs.readFileSync(globalFile, 'utf8'));
  } catch {}
  const own = global.personas || {};
  const known = palette(root).colors;
  return catalog.personas.map((persona) => {
    const mine = own[persona.id] || {};
    const color = mine.color || persona.color;
    const name = mine.name || persona.name;
    return { id: persona.id, name, catalogName: persona.name, color, initials: mine.initials || initials(name), icon: mine.icon || 'initials', own: Object.keys(mine).length > 0, inPalette: known.includes(String(color).toUpperCase()) };
  });
}

function customize(root, globalFile, id, flags) {
  if (!colors(root, globalFile).some((persona) => persona.id === id)) return { ok: false, message: `Persona "${id}" does not exist. See: node bin/qa.js persona` };
  const text = (key) => (flags[key] && flags[key] !== true ? String(flags[key]).trim() : null);
  const change = {};
  if (text('color')) {
    if (!/^#[0-9a-f]{6}$/i.test(text('color'))) return { ok: false, message: 'The color is a six-digit hex value, for example #0A84E8.' };
    change.color = text('color').toUpperCase();
  }
  if (text('name')) {
    if (text('name').length > 28) return { ok: false, message: 'The display name allows up to 28 characters.' };
    change.name = text('name');
  }
  if (text('initials')) {
    if (!/^[A-Za-z0-9]{1,3}$/.test(text('initials'))) return { ok: false, message: 'Initials are one to three letters or digits.' };
    change.initials = text('initials').toUpperCase();
  }
  if (text('icon')) {
    if (!ICONS.includes(text('icon'))) return { ok: false, message: `Unknown icon. Available: ${ICONS.join(', ')}` };
    change.icon = text('icon');
  }
  if (!flags.reset && !Object.keys(change).length) return { ok: false, message: 'Say what to change: --color, --name, --initials, --icon or --reset.' };
  let config = {};
  try {
    config = JSON.parse(fs.readFileSync(globalFile, 'utf8'));
  } catch {}
  config.personas = { ...(config.personas || {}) };
  if (flags.reset) delete config.personas[id];
  else config.personas[id] = { ...(config.personas[id] || {}), ...change };
  fs.mkdirSync(path.dirname(globalFile), { recursive: true });
  fs.writeFileSync(globalFile, JSON.stringify(config, null, 2) + '\n');
  const outside = change.color && !palette(root).colors.includes(change.color);
  return { ok: true, message: flags.reset ? `${id} is back to the catalog definition` : `${id} updated: ${Object.entries(change).map(([key, value]) => `${key} ${value}`).join(', ')}${outside ? ' (color outside the brand palette)' : ''}`, persona: colors(root, globalFile).find((persona) => persona.id === id) };
}

function setColor(root, globalFile, id, hex) {
  return customize(root, globalFile, id, hex === null ? { reset: true } : { color: hex || 'x' });
}

// Five-row block font, only the letters the wordmark needs.
const GLYPHS = {
  Q: [' ███ ', '█   █', '█   █', '█  █ ', ' ██ █'],
  A: [' ███ ', '█   █', '█████', '█   █', '█   █'],
  H: ['█   █', '█   █', '█████', '█   █', '█   █'],
  R: ['████ ', '█   █', '████ ', '█  █ ', '█   █'],
  N: ['█   █', '██  █', '█ █ █', '█  ██', '█   █'],
  E: ['█████', '█    ', '████ ', '█    ', '█████'],
  S: [' ████', '█    ', ' ███ ', '    █', '████ '],
  ' ': ['   ', '   ', '   ', '   ', '   '],
};
const LOGO = [0, 1, 2, 3, 4].map((row) => [...'QA HARNESS'].map((letter) => GLYPHS[letter][row]).join(' '));
const BYLINE = 'QA Harness · The Virginia';

function paint(line, reveal) {
  return [...line].map((char, column) => (char === ' ' || column > reveal ? ' ' : `${mix(column / line.length)}${char}`)).join('') + RESET;
}

async function welcome(root, globalFile, id, options = {}) {
  const persona = colors(root, globalFile).find((item) => item.id === id);
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'catalog.json'), 'utf8'));
  const detail = catalog.personas.find((item) => item.id === id);
  const width = LOGO[0].length;
  const animate = process.stdout.isTTY && !options.noAnimation && !process.env.NO_MOTION;
  const out = process.stdout;
  if (animate) {
    out.write('\x1b[?25l');
    for (let reveal = 0; reveal <= width; reveal += 3) {
      out.write(LOGO.map((line) => paint(line, reveal)).join('\n') + `\x1b[${LOGO.length - 1}A\r`);
      await new Promise((resolve) => setTimeout(resolve, 28));
    }
    out.write('\x1b[?25h');
  }
  out.write(LOGO.map((line) => paint(line, width)).join('\n') + '\n');
  out.write(paint(BYLINE.padStart(width), width) + '\n\n');
  const accent = persona ? fg(persona.color) : mix(0.5);
  out.write(` ${accent}\x1b[1m■ ${persona ? persona.name : 'QA Harness'}${RESET}\x1b[2m  ·  ${BYLINE}${RESET}\n`);
  if (detail) out.write(` \x1b[2m${detail.purpose}${RESET}\n`);
  out.write('\n');
}

module.exports = { colors, setColor, customize, welcome, palette, PALETTE, GRADIENT, ICONS };
