// QA Harness: the harness workspace in Herdr. One mod, several views (props.role):
//   topbar    top bar: brand, role selector, agents, approval inbox and window buttons
//   sidebar   menu: areas and personas, skills, reports, memory, shortcuts to the map and the guardrails
//   card      card of the selected persona
//   view      map, approval inbox, dashboard, guardrails or sync, in place of the terminals
//   panel     header of each terminal
//   selector  role selector dropdown (opened as a popup from the top bar)
//   opening   brand animation when a persona's terminal opens
//   menu      dropdown of resource links or calendar views
// The content comes from catalog.json at the harness root (props.root, written by install.sh).

import { View, div } from "gpui-kit";
import { props, exec, appHome, checking, window as appWindow } from "herdr";
import Topbar from "./topbar.js";
import Sidebar from "./sidebar.js";
import Card from "./card.js";
import CenterView from "./view.js";
import Panel from "./panel.js";
import Selector from "./selector.js";
import Opening from "./opening.js";
import Menu from "./menu.js";

const VIEWS = { topbar: Topbar, sidebar: Sidebar, card: Card, view: CenterView, panel: Panel, selector: Selector, opening: Opening, menu: Menu };

/** The family of the .ttf files in the mod fonts/ or a system Manrope; otherwise the Herdr font. */
async function font() {
  // Windows has no fontconfig: Herdr loads the .ttf files of the mod fonts/ at startup.
  if (appWindow()?.platform === "windows") return "Manrope";
  const script = 'f=$(fc-scan --format "%{family}\\n" "$1"/mods/qa-harness/fonts/*.[to]tf 2>/dev/null | head -1 | cut -d, -f1); '
    + '[ -n "$f" ] || f=$(fc-list : family 2>/dev/null | grep -i -m1 manrope | cut -d, -f1); printf %s "$f"';
  try {
    const r = await exec("sh", ["-c", script, "sh", appHome()], { timeout: 5000 });
    return r.stdout.trim() || "Geist";
  } catch { return "Geist"; }
}

export default class QaHarness extends View {
  init(p, cx) {
    const pr = props() ?? p ?? {};
    this.font = "Geist";
    const V = VIEWS[pr.role] ?? (pr.pane ? Panel : null);
    this.view = V ? new V() : null;
    this.view?.init?.(pr, cx);
    // Without a role (herdr-app check): every view, so the check covers them all.
    if (!this.view) this.all = Object.values(VIEWS).map((K) => { const v = new K(); v.init?.(pr, cx); return v; });
    if (!checking()) cx.spawn(async (cx) => { this.font = await font(); cx.notify(); });
  }

  render(cx) {
    const root = div().size_full().font_family(this.font);
    if (!this.view) return root.flex().flex_col().children(this.all.map((v) => div().h(240).child(v.render(cx))));
    return root.child(this.view.render(cx));
  }
}
