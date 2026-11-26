// Link dropdown: grouped resources or calendar views, from the global config.
// The links arrive in props; each one opens in the user's browser.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, closeOverlay } from "herdr";
import { C, MENU, text, icon, openResource } from "./kit.js";

export default class Menu {
  init(pr) { this.pr = pr; }

  render(_cx) {
    const groups = this.pr.groups ?? [];
    const height = this.pr.height ?? 200;
    const rows = [];
    for (const g of groups) {
      if (g.name) rows.push(div().flex_none().h(MENU.header).px(8).flex().items_center().child(text(g.name.toUpperCase(), 10, C.dim, 700)));
      for (const r of g.items) {
        rows.push(h_flex().id(`qa-menu-${r.id}`).flex_none().h(MENU.row).px(8).gap(8).items_center().rounded(8).cursor_pointer()
          .hover((s) => s.bg(C.raised))
          .on_click((_e, cx) => {
            // Open first and close the menu afterwards: closing the overlay cancels what it has in progress.
            const id = props()?.overlay;
            cx.spawn(async () => { await openResource(this.pr, r.id, r.name); if (id) closeOverlay(id); });
          })
          .child(icon("link", 14, C.blue))
          .child(v_flex().flex_1().min_w(0)
            .child(text(r.name, 12, C.white, 600).line_height(1.25).truncate())
            .when(Boolean(r.note), (el) => el.child(text(r.note, 10, C.dim).line_height(1.25).truncate()))));
      }
    }
    // Explicit size: a popup gives no height to size_full.
    return v_flex().id("qa-menu-links").w(MENU.width).h(height).bg(C.popover).p(8).overflow_y_scrollbar().children(rows);
  }
}
