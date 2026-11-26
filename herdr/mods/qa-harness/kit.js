// Shared pieces of the QA Harness layout: brand, catalog reading, CLI calls and actions.
// Areas, personas, skills, the map and the guardrails come from the harness catalog.json: nothing is duplicated here.

import { div, svg, PathBuilder, Background } from "gpui-kit";
import { spaces, panes, run, exec, hc, readTextFile, checking, shared, setShared, openOverlay, setWindowTitle, notify, window as appWindow } from "herdr";

export const MOD = "mods/qa-harness";
export const MOD_ID = "qa-harness";

// The Virginia palette (brand/tokens.json): brand colors, their tints and the dark UI surfaces.
export const C = {
  blue: "#0A84E8", violet: "#6C43B5", cyan: "#0FCAD4",
  blueLight: "#5FB0F5", violetLight: "#A283E0", cyanLight: "#7BE6EB",
  blueDark: "#0563B3", violetDark: "#4B2C84", cyanDark: "#0A9AA2",
  green: "#5DC39B", amber: "#E8B44A",
  white: "#FFFFFA", muted: "#D4D4CC", dim: "#8D8D96",
  canvas: "#141416", background: "#1A1A1D", panel: "#1F1F23", card: "#242428", popover: "#2A2A2F",
  raised: "#313137", hover: "#3A3A41", selected: "#33285A", border: "#3D3D44",
  error: "#D9443F", // only for failures, like the red of the theme ANSI palette
};

/** Colors offered by the persona color editor: brand colors, their tints, green, amber and neutrals. */
export const PALETTE = [C.blue, C.violet, C.cyan, C.blueLight, C.violetLight, C.cyanLight, C.blueDark, C.violetDark, C.cyanDark,
  C.green, C.amber, "#ECECE4", C.muted, C.dim, "#616161"];

export const SPACE = "QA Harness";

export const STATUS = {
  working: { text: "Working", color: C.cyan },
  blocked: { text: "Needs attention", color: C.amber },
  done: { text: "Done", color: C.green },
  idle: { text: "Idle", color: C.dim },
};

const AREA_COLORS = [C.blue, C.violetLight, C.cyan, C.green, C.amber, C.blueLight];

// ------------------------------------------------------------------ elements

const RECT = () => PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();

/** Layer with a linear gradient that covers its relative container. */
export function gradient(from, to, angle = 90) {
  return globalThis.window.paint_path(RECT(), Background.linear_gradient(angle, from, to)).absolute().top(0).left(0).size_full();
}

export const text = (t, size, color, weight = 400) => div().text_size(size).text_color(color).font_weight(weight).child(String(t));

export const icon = (name, size, color) => svg(`${MOD}/icons/${name}.svg`).size(size).flex_none().text_color(color);

/** Rounded tag: translucent, or solid with dark text. */
export function tag(t, color, solid = false) {
  return div().flex_none().h(20).px(8).flex().items_center().rounded(10)
    .bg(solid ? color : color + "26")
    .child(text(t, 11, solid ? C.canvas : color, 600));
}

export function heading(t, extra) {
  return div().flex_none().h(28).px(4).flex().items_center().justify_between()
    .child(text(t.toUpperCase(), 11, C.dim, 700))
    .when(Boolean(extra), (el) => el.child(text(extra, 11, C.dim, 400)));
}

export const divider = () => div().flex_none().h(1).my(6).bg(C.border);

export function folder(cwd, home) {
  if (!cwd) return "";
  return cwd === home ? "~" : cwd.startsWith(home + "/") ? "~" + cwd.slice(home.length) : cwd;
}

export const capitalize = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");

/** Two letters for a persona badge: "QA Lead" is QL, "Orchestrator" is OR. */
export function initials(name) {
  const words = String(name).split(/\s+/).filter((w) => w.length > 2 || w === w.toUpperCase());
  const s = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2);
  return s.toUpperCase();
}

/** Readable text over a color: dark over light colors, white over dark ones. */
export function onColor(color) {
  const n = parseInt(String(color).replace("#", "").slice(0, 6), 16);
  if (Number.isNaN(n)) return C.canvas;
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.55 ? C.canvas : C.white;
}

/** Persona badge: filled for a primary persona, outlined for a subagent. Shows its initials or
 *  the icon it picked (a glyph from icons/p-<name>.svg). */
export function badge(p, color, size = 28, filled = p.type === "primary") {
  const a = shared("qaharness.personas")?.[p.id];
  const ink = filled ? onColor(color) : color;
  const glyph = a?.icon && a.icon !== "initials" ? a.icon : null;
  return div().flex_none().size(size).rounded(size / 4).flex().items_center().justify_center()
    .bg(filled ? color : "#00000000").border(1).border_color(color)
    .child(glyph ? icon(`p-${glyph}`, Math.round(size * 0.62), ink)
      : text(a?.initials || initials(p.name), size > 30 ? 13 : 10, ink, 700));
}

// ------------------------------------------------------------------ catalog

/** Windows has no sh, cat, sleep or less: the mod uses PowerShell or the Herdr APIs. */
export const onWindows = () => appWindow()?.platform === "windows";

/** Command that reads a text file in a terminal, with paging. */
export function reader(file) {
  if (!onWindows()) return ["env", "LESSCHARSET=utf-8", "less", file];
  return ["powershell.exe", "-NoLogo", "-NoProfile", "-NoExit", "-Command", "& { param($f) Get-Content -Encoding UTF8 -LiteralPath $f | Out-Host -Paging }", file];
}

// Several views follow the catalog (top bar, menu, card, center view and one panel per terminal):
// a single read serves every view that asks within the same time window.
const CATALOG_FRESH_MS = 5000;
let catalogRead = null; // { root, at, promise }

function sharedCatalog(root) {
  const now = Date.now();
  if (catalogRead && catalogRead.root === root && now - catalogRead.at < CATALOG_FRESH_MS) return catalogRead.promise;
  catalogRead = { root, at: now, promise: readCatalog(root) };
  return catalogRead.promise;
}

async function readCatalog(root) {
  if (!root) return null;
  try {
    let t = await readTextFile(`${root}/catalog.json`);
    if (t == null && !checking() && !onWindows()) {
      const r = await exec("cat", ["catalog.json"], { cwd: root, timeout: 5000 });
      t = r.code === 0 ? r.stdout : null;
    }
    return t;
  } catch {
    return null;
  }
}

/** Loads catalog.json and reads it again every 10 s while the window is visible. */
export function follow(view, pr, cx) {
  view.catalog = null;
  let raw = null;
  const load = (cx) => cx.spawn(async (cx) => {
    const t = await sharedCatalog(pr.root);
    if (t === raw) return;
    raw = t;
    try { view.catalog = t ? JSON.parse(t) : null; } catch { view.catalog = null; }
    cx.notify();
  });
  load(cx);
  cx.timer.every(10_000, (cx) => { if (appWindow()?.visible !== false) load(cx); });
}

export const personas = (cat) => cat?.personas ?? [];
export const primaries = (cat) => personas(cat).filter((p) => p.type === "primary");
export const personaById = (cat, id) => personas(cat).find((p) => p.id === id) ?? null;
export const skillById = (cat, id) => (cat?.skills ?? []).find((s) => s.id === id) ?? { id, name: id, summary: "" };
export const areaById = (cat, id) => (cat?.areas ?? []).find((a) => a.id === id) ?? { id, name: id, description: "" };
export function areaColor(cat, id) {
  const i = (cat?.areas ?? []).findIndex((a) => a.id === id);
  return AREA_COLORS[(i < 0 ? 0 : i) % AREA_COLORS.length];
}

// ------------------------------------------------------------------ personas, teams and presets

// How each persona looks (name, color, initials, icon), the teams and the presets are resolved by
// the CLI: catalog plus what the user picked. They are shared between the copies of the mod.
export const looks = () => shared("qaharness.personas") ?? {};
export const brand = () => shared("qaharness.brand") ?? { palette: PALETTE, icons: [] };
export const teams = () => shared("qaharness.teams") ?? [];
export const teamOf = (id) => teams().find((e) => e.id === id) ?? null;

const put = (key, value) => { if (JSON.stringify(value) !== JSON.stringify(shared(key))) setShared(key, value); };

function putPersonas(data) {
  if (!Array.isArray(data?.personas)) return;
  put("qaharness.personas", Object.fromEntries(data.personas.map((p) => [p.id, p])));
  // The CLI palette lists every token color (surfaces included); the editor offers the curated brand subset.
  put("qaharness.brand", { palette: PALETTE, icons: data.icons ?? [] });
}

export async function loadPersonas(pr) {
  if (checking()) return;
  const r = await cli(pr, ["persona"]);
  if (r.answered) putPersonas(r.data);
  const e = await cli(pr, ["preset"]);
  if (e.answered && Array.isArray(e.data)) put("qaharness.teams", e.data);
}

const memoryOf = (r) => (r.answered && Array.isArray(r.data) ? r.data : { failure: r.answered ? "The CLI returned the memory in another format." : r.reason });
const skillsOf = (r) => (r.answered && Array.isArray(r.data) ? r.data : { failure: r.answered ? "The CLI returned the skills in another format." : r.reason });

/** Periodic menu refresh in a single CLI process: personas, teams, skills and memory.
 *  If the CLI does not know "batch" (an old copy of the harness), it makes the four separate calls. */
export async function loadMenu(pr) {
  if (checking()) return { skills: null, memory: null };
  const r = await cli(pr, ["batch", "persona", "preset", "skills", "memory"]);
  const d = r.answered ? r.data : null;
  if (!d || !d.persona || ["not-batchable", "unknown-command"].includes(d.persona.code)) {
    await loadPersonas(pr);
    return { skills: skillsOf(await cli(pr, ["skills"])), memory: await readMemory(pr) };
  }
  putPersonas(d.persona);
  if (Array.isArray(d.preset)) put("qaharness.teams", d.preset);
  const as = (data) => ({ answered: true, data });
  return { skills: skillsOf(as(d.skills)), memory: memoryOf(as(d.memory)) };
}

/** A persona's color: the CLI one; if it has not loaded yet, the catalog one or its area color. */
export const colorOf = (cat, p) => (p && (looks()[p.id]?.color ?? p.color)) || areaColor(cat, p?.area);
/** The display name. Tabs keep the catalog name, so they are not lost on rename. */
export const nameOf = (p) => (p ? looks()[p.id]?.name ?? p.name : "");

// Last CLI message per card zone: "persona", "team" or "preset".
export const noticeOf = (zone, id) => { const a = shared("qaharness.notice"); return a && a.zone === zone && a.id === id ? a : null; };

function outcome(zone, id, r) {
  const d = r.data ?? {};
  const a = r.answered
    ? { ok: Boolean(d.ok), text: String(d.message ?? (d.ok ? "Done." : "The CLI did not give a reason.")), code: d.code ?? null }
    : { ok: false, text: `${r.reason} ${r.detail ?? ""}`.trim(), code: null };
  setShared("qaharness.notice", { zone, id, ...a });
  return a.ok;
}

/** Changes a persona's look or team with `persona <id> ...` and reloads what is shown. */
export async function editPersona(pr, id, args, zone = "persona") {
  const r = await cli(pr, ["persona", id, ...args]);
  const ok = outcome(zone, id, r);
  await loadPersonas(pr);
  return ok;
}

export async function editPreset(pr, role, args) {
  const r = await cli(pr, ["preset", ...args]);
  const ok = outcome("preset", role, r);
  await loadPersonas(pr);
  return ok;
}

/** Invokes a preset: asks the CLI for the prompt and takes it to the role's terminal. If an agent is
 *  already there, it types the prompt in that terminal; if there is a shell, it types the command; if
 *  there is no terminal, it opens one with the agent and the prompt. */
export async function invokePreset(pr, cat, role, preset, ticket) {
  const r = await cli(pr, ["preset", "invoke", role, preset, ...(ticket ? ["--ticket", ticket] : [])]);
  if (!outcome("preset", role, r)) return false;
  const p = personaById(cat, role);
  if (!p) return false;
  const { prompt, command } = r.data;
  const tab = tabOf(space(), p);
  const pane = tab ? panes().find((x) => x.tab === tab.id && x.terminal) : null;
  select(p);
  if (!pane) { openPersona(p, pr, prompt); return true; }
  openPersona(p, pr);
  const agent = Boolean(pane.status) || Boolean(pane.program?.agent);
  try {
    await hc(["send", pane.terminal, agent ? prompt : command]);
  } catch (e) {
    setShared("qaharness.notice", { zone: "preset", id: role, ok: false, code: null,
      text: `Could not type in the terminal of ${nameOf(p)}: ${String(e?.message ?? e).slice(0, 160)}. Command: ${command}` });
    return false;
  }
  return true;
}

// ------------------------------------------------------------------ selection and actions

export const space = () => spaces().find((s) => s.name === SPACE) ?? null;
export const tabOf = (sp, p) => sp?.tabs.find((t) => t.name === p.name) ?? null;

/** The persona whose card is shown (shared between the top bar, the menu and the card). */
export const selected = (cat) => personaById(cat, shared("qaharness.persona")) ?? primaries(cat)[0] ?? null;

export function select(p) {
  setShared("qaharness.persona", p.id);
  run("layout.show", { id: "detail" });
}

export function showTerminals() {
  if (shared("qaharness.view")) setShared("qaharness.view", null);
  run("layout.select", { stack: "center", child: "main" });
}

export function showView(name) {
  setShared("qaharness.view", name);
  run("layout.select", { stack: "center", child: "view" });
}

/** The primary persona that owns a tab of the workspace, or null. */
export function personaOfTab(cat, tabId) {
  const tab = space()?.tabs.find((t) => t.id === tabId);
  return (tab && personas(cat).find((p) => p.type === "primary" && p.name === tab.name)) || null;
}

export const OPENING = { width: 400, height: 200, ms: 1300 };

/** Brand animation when a terminal opens: a frameless window that does not take the keyboard and closes itself. */
function playOpening(p, pr) {
  if (pr.animation === "0" || pr.animation === false || checking()) return;
  openOverlay({ mod: MOD_ID, kind: "window", frame: "none", width: OPENING.width, height: OPENING.height,
    props: { role: "opening", persona: nameOf(p) } });
}

/** Goes to a primary persona's terminal or creates it at the harness root. A new terminal shows the
 *  CLI welcome and then starts the agent (`<launcher> --agent <id>`); without a launcher it stays in a shell. */
export function openPersona(p, pr, prompt = "") {
  showTerminals();
  const sp = space();
  const tab = tabOf(sp, p);
  if (sp && tab) {
    if (!sp.active) run("space.select", { id: sp.id });
    return run("tab.select", { id: tab.id });
  }
  const start = {};
  if (pr.root) {
    start.folder = pr.root;
    // $1 persona, $2 launcher, $3 initial prompt (from a preset); without a prompt the agent starts idle.
    if (onWindows()) {
      const then = pr.launcher ? 'if ($q) { & $l --agent $r $q } else { & $l --agent $r }' : '';
      start.argv = ["powershell.exe", "-NoLogo", "-NoProfile", ...(pr.launcher ? [] : ["-NoExit"]), "-Command",
        `& { param($r, $l, $q) node bin/qa.js welcome --role $r; ${then} }`, p.id, pr.launcher || "", prompt];
    } else {
      const then = pr.launcher ? 'if [ -n "$3" ]; then exec "$2" --agent "$1" "$3"; else exec "$2" --agent "$1"; fi' : 'exec "${SHELL:-sh}"';
      start.argv = ["sh", "-c", `node bin/qa.js welcome --role "$1"; ${then}`, "sh", p.id, pr.launcher || "", prompt];
    }
  } else if (pr.launcher) {
    start.argv = prompt ? [pr.launcher, "--agent", p.id, prompt] : [pr.launcher, "--agent", p.id];
  }
  playOpening(p, pr);
  if (!sp) return run("space.new", { name: SPACE, tab: p.name, ...start });
  run("tab.new", { name: p.name, space: sp.id, ...start });
}

/** System window title, if the layout sets one (useful with several copies open). */
export function setTitle(pr) {
  if (pr.title && !checking()) setWindowTitle(String(pr.title));
}

// ------------------------------------------------------------------ harness CLI

/** Runs `node bin/qa.js <args> --json` at the harness root. The logic lives in the CLI: this only
 *  shows what it answers. Returns { answered, data } or { answered: false, reason, detail }. */
export async function cli(pr, args, timeout = 20_000) {
  if (!pr.root) return { answered: false, reason: "The layout has no harness root configured.", detail: "Run herdr/install.sh." };
  let r;
  try {
    r = await exec("node", ["bin/qa.js", ...args, "--json"], { cwd: pr.root, timeout });
  } catch (e) {
    return { answered: false, reason: "Could not run the harness CLI, or it did not answer in time.", detail: String(e?.message ?? e).slice(0, 300) };
  }
  try {
    return { answered: true, exit: r.code, data: JSON.parse(r.stdout) };
  } catch {
    return { answered: false, reason: "The harness CLI did not return a valid answer.", detail: (r.stderr || r.stdout || `exit code ${r.code}`).trim().slice(0, 300) };
  }
}

// Guardrails: the list and the last CLI message are shared between the copies of the mod.
export const guardrails = () => shared("qaharness.guardrails") ?? null;

export async function loadGuardrails(pr, message) {
  const prev = guardrails() ?? {};
  const r = await cli(pr, ["guardrails"]);
  const next = r.answered && Array.isArray(r.data)
    ? { list: r.data, failure: null }
    : { list: prev.list ?? null, failure: r.answered ? { reason: "The CLI returned the guardrail list in another format.", detail: "" } : r };
  next.message = message === undefined ? prev.message ?? null : message;
  if (JSON.stringify(next) !== JSON.stringify(prev)) setShared("qaharness.guardrails", next);
}

/** on, off, add or remove: shows the CLI message, success or not, and reloads the list. */
export async function guardrailAction(pr, args) {
  const r = await cli(pr, ["guardrails", ...args]);
  const message = r.answered
    ? { ok: Boolean(r.data?.ok), text: String(r.data?.message ?? (r.data?.ok ? "Done." : "The CLI did not give a reason.")) }
    : { ok: false, text: `${r.reason} ${r.detail ?? ""}`.trim() };
  await loadGuardrails(pr, message);
  return message.ok;
}

// Sync: the plan first; it only runs with the user's confirmation.
export const sync = () => shared("qaharness.sync") ?? null;

export async function requestPlan(pr) {
  showView("sync");
  setShared("qaharness.sync", { phase: "asking" });
  const r = await cli(pr, ["sync"], 60_000);
  setShared("qaharness.sync", { phase: "answer", stage: "plan", ...r });
}

export async function confirmSync(pr) {
  setShared("qaharness.sync", { phase: "running" });
  const r = await cli(pr, ["sync", "--confirm"], 300_000);
  setShared("qaharness.sync", { phase: "answer", stage: "run", ...r });
}

export async function readMemory(pr) {
  if (checking()) return null;
  return memoryOf(await cli(pr, ["memory"]));
}

// ------------------------------------------------------------------ reports and approvals

// Each report's state comes from `status --json`: the user records the approval with
// `approve <TICKET>` and it stops counting if the report changes afterwards. The "Status:" line is not read here.
// Shared value: null (not loaded), a list, or { failure } if the CLI did not answer.
export const reports = () => shared("qaharness.reports") ?? null;
export const reportList = () => { const v = reports(); return Array.isArray(v) ? v : []; };

export async function loadReports(pr) {
  if (checking()) return;
  const r = await cli(pr, ["status"]);
  put("qaharness.reports", r.answered && Array.isArray(r.data) ? r.data
    : { failure: r.answered ? "The CLI returned the report status in another format." : `${r.reason} ${r.detail ?? ""}`.trim() });
}

/** How each `approval` value is shown. `waits`: needs a decision from the user. */
export const APPROVAL = {
  draft: { text: "Draft", color: C.amber, waits: true, alert: false },
  approved: { text: "Approved", color: C.green, waits: false, alert: false },
  modified: { text: "Modified after approval", color: C.error, waits: true, alert: true },
  unregistered: { text: "Ready without a recorded approval", color: C.error, waits: true, alert: true },
  "no-report": { text: "No report", color: C.dim, waits: false, alert: false },
};
export const approvalOf = (i) => APPROVAL[i.approval] ?? { text: capitalize(String(i.approval ?? "no status")), color: C.dim, waits: true, alert: false };
export const pending = () => reportList().filter((i) => approvalOf(i).waits);

// Reports opened from the layout in this app session (lost when it closes or the mod reloads).
const READ = new Set();
export const wasRead = (ticket) => READ.has(ticket);

export function readReport(pr, ticket) {
  READ.add(ticket);
  showTerminals();
  run("terminal.open", { argv: reader(`${pr.root}/investigations/${ticket}.md`), folder: pr.root, place: "right" });
}

export const approvalAnswer = () => shared("qaharness.approval") ?? null;

/** `approve` or `unapprove` a report. Only called from a user click in the inbox: no mod command
 *  reaches here. Leaves the CLI answer on screen. */
export async function decide(pr, action, ticket) {
  const r = await cli(pr, [action, ticket]);
  const d = r.data ?? {};
  setShared("qaharness.approval", r.answered
    ? { ticket, action, ok: Boolean(d.ok), text: String(d.message ?? (d.ok ? "Done." : "The CLI did not give a reason.")), detail: String(d.detail ?? "") }
    : { ticket, action, ok: false, text: r.reason, detail: String(r.detail ?? "") });
  await loadReports(pr);
  return r.answered && Boolean(d.ok);
}

/** Audit log summary (`metrics --json`): blocks, confirmations, approvals and integrity. */
export async function readMetrics(pr) {
  if (checking()) return null;
  const r = await cli(pr, ["metrics"]);
  return r.answered && r.data && typeof r.data === "object" ? r.data : { failure: r.answered ? "The CLI returned the metrics in another format." : r.reason };
}

export async function readAuditLog(pr) {
  if (checking()) return [];
  const r = await cli(pr, ["log"]);
  return r.answered && Array.isArray(r.data) ? r.data.slice(-8).reverse() : null;
}

// ------------------------------------------------------------------ resources and calendar links

/** Links from the global config (`links.resources` and `links.calendar`), via `resources --json`.
 *  Both are empty by default: then the top bar shows no resource or calendar buttons. */
export async function loadLinks(pr) {
  if (checking()) return { resources: [], calendar: [] };
  const r = await cli(pr, ["resources"]);
  const d = r.answered && r.data && typeof r.data === "object" ? r.data : {};
  const list = (x) => (Array.isArray(x) ? x.filter((e) => e && e.id && e.name) : []);
  return { resources: list(Array.isArray(d) ? d : d.resources), calendar: list(d.calendar) };
}

/** Opens a resource in the user's browser. The CLI resolves it (on WSL, the Windows browser).
 *  It always leaves a confirmation on screen: opened, or the reason with the address. */
export async function openResource(pr, id, name) {
  const r = await cli(pr, ["resources", "open", id], 25_000);
  const d = r.data ?? {};
  const ok = r.answered && d.ok === true;
  const who = (typeof d.resource === "string" ? d.resource : d.resource?.name) ?? name ?? id;
  setShared("qaharness.resource", { id, ok, at: Date.now() });
  if (ok) {
    notify({ title: `Opened in the browser: ${who}`, body: String(d.url ?? ""), level: "info", timeout: 5000 });
  } else {
    const reason = r.answered ? String(d.message ?? "The CLI did not give a reason.") : `${r.reason} ${r.detail ?? ""}`.trim();
    notify({ title: `Could not open ${who}`, body: d.url && !reason.includes(d.url) ? `${reason} Address: ${d.url}` : reason, level: "error", timeout: 12000 });
  }
  return ok;
}

export const MENU = { width: 300, row: 36, header: 26, margin: 16 };

/** Link dropdown menu (Resources or Calendar), next to the pointer. `groups`: [{ name, items: [{ id, name, note }] }]. */
export function openMenu(pr, groups) {
  const rows = groups.reduce((n, g) => n + g.items.length, 0);
  const headers = groups.filter((g) => g.name).length;
  const height = Math.min(520, rows * MENU.row + headers * MENU.header + MENU.margin);
  return openOverlay({ mod: MOD_ID, kind: "popup", width: MENU.width, height,
    props: { role: "menu", root: pr.root, groups, height } });
}

// ------------------------------------------------------------------ role selector

/** The active persona: the one of the tab shown in the workspace; otherwise the selected one. */
export function active(cat) {
  const sp = space();
  const tab = sp?.active ? sp.tabs.find((t) => t.active) : null;
  return (tab && personas(cat).find((p) => p.type === "primary" && p.name === tab.name)) || selected(cat);
}

/** Goes to a persona: a primary opens or shows its terminal; a subagent shows its card. */
export function goTo(p, pr) {
  select(p);
  if (p.type === "primary") openPersona(p, pr);
}

export const SELECTOR = { width: 400, height: 560 };

export function openSelector(pr) {
  return openOverlay({ mod: MOD_ID, kind: "popup", at: { x: 260, y: 42 }, width: SELECTOR.width, height: SELECTOR.height,
    props: { role: "selector", root: pr.root, launcher: pr.launcher } });
}
