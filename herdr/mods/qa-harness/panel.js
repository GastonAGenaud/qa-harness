// Header of each terminal. If the tab belongs to a persona, it wears its color:
// stripe, badge with its initials and name. Also: program, folder, branch, status and buttons.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { panes, props, run, home } from "herdr";
import { C, STATUS, text, icon, tag, folder, badge, follow, personaOfTab, colorOf, nameOf } from "./kit.js";

export default class Panel {
  init(pr, cx) { follow(this, pr, cx); }

  button(id, name, command, args, help) {
    return div().id(id).flex_none().p(3).rounded(4).cursor_pointer().tooltip(help)
      .hover((s) => s.bg(C.raised))
      .on_click((_e, cx) => { cx.stop_propagation(); run(command, args); })
      .child(icon(name, 14, C.muted));
  }

  render(_cx) {
    const me = props()?.pane;
    const p = panes().find((x) => x.pane === me);
    if (!p) return div().size_full().bg(C.panel);
    const program = p.name || ((p.program?.agent || p.program?.shell) && p.program.name) || p.title || p.program?.name || "terminal";
    const st = p.status ? STATUS[p.status] : null;
    const persona = personaOfTab(this.catalog, p.tab);
    const color = persona ? colorOf(this.catalog, persona) : null;
    return h_flex().id(`qa-panel-${me}`).size_full().relative().pl(persona ? 12 : 10).pr(10).gap(8).items_center()
      .bg(persona ? color + (p.focused ? "33" : "1f") : p.focused ? C.card : C.panel)
      .border_b(persona ? 2 : 1).border_color(persona ? color : C.border)
      .on_click(() => run("pane.focus", { pane: me }))
      .when(Boolean(persona), (el) => el
        .child(div().absolute().left(0).top(0).bottom(0).w(4).bg(color))
        .child(badge(persona, color, 20, true))
        .child(text(nameOf(persona), 12, C.white, 700).flex_shrink(1).min_w(0).max_w(220).truncate())
        .child(text(program, 12, C.muted).flex_shrink(4).min_w(0).max_w(160).truncate()))
      .when(!persona, (el) => el
        .child(div().flex_none().size(7).rounded(4).bg(p.focused ? C.blue : C.border))
        .child(text(program, 12, C.white, 600).flex_shrink(1).min_w(0).max_w(260).truncate()))
      .child(text(`${folder(p.cwd, home())}${p.branch ? `  ⎇ ${p.branch}` : ""}`, 12, C.dim).flex_1().min_w(0).truncate())
      .when(Boolean(st), (el) => el.child(tag(st.text, st.color)))
      // The buttons are always visible: showing them only on hover was not reliable.
      .child(h_flex().flex_none().gap(1)
        .child(this.button(`qa-pr-${me}`, "split-right", "pane.split", { pane: me, direction: "right" }, "Split right"))
        .child(this.button(`qa-pd-${me}`, "split-down", "pane.split", { pane: me, direction: "down" }, "Split down"))
        .child(this.button(`qa-pz-${me}`, "expand", "pane.zoom", { pane: me }, p.zoomed ? "Restore" : "Zoom"))
        .child(this.button(`qa-pc-${me}`, "close", "pane.close", { pane: me }, "Close")));
  }
}
