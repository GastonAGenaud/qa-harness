// Role selector dropdown: the harness personas, each primary role with its team of subagents below.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { props, closeOverlay, setShared, run } from "herdr";
import { C, text, icon, tag, heading, badge, follow, personas, primaries, personaById, areaById, colorOf,
  nameOf, teamOf, space, tabOf, active, goTo, select, SELECTOR } from "./kit.js";

const { width: WIDTH, height: HEIGHT } = SELECTOR;

export default class Selector {
  init(pr, cx) { this.pr = pr; follow(this, pr, cx); }

  close() { const id = props()?.overlay; if (id) closeOverlay(id); }

  go(p) { goTo(p, this.pr); this.close(); }

  edit(p) {
    select(p);
    setShared("qaharness.card", "edit");
    run("layout.show", { id: "detail" });
    this.close();
  }

  /** One row: a click on the row goes to the persona; the pencil opens its editor. `key` avoids repeated ids. */
  persona(p, act, key, nested) {
    const cat = this.catalog;
    const primary = p.type === "primary";
    const is = act?.id === p.id;
    const open = primary && Boolean(tabOf(space(), p));
    return h_flex().id(`qa-sel-${key}`).flex_none().h(nested ? 32 : 42).pl(nested ? 30 : 8).pr(4).gap(10).items_center().rounded(8).cursor_pointer()
      .bg(is ? C.selected : "#00000000").border(1).border_color(is ? colorOf(cat, p) : "#00000000")
      .hover((s) => s.bg(is ? C.selected : C.card))
      .on_click(() => this.go(p))
      .child(badge(p, colorOf(cat, p), nested ? 20 : 24, primary))
      .child(v_flex().flex_1().min_w(0)
        .child(text(nameOf(p), nested ? 12 : 13, nested ? C.muted : C.white, primary ? 600 : 400).line_height(1.25).truncate())
        .when(!nested, (el) => el.child(text(areaById(cat, p.area).name, 10, C.dim).line_height(1.25).truncate())))
      .when(is, (el) => el.child(tag("Active", C.blue, true)))
      .child(text(primary ? (open ? "Go to terminal" : "Opens terminal") : "View card", 11, C.dim).flex_none())
      .child(div().id(`qa-sel-edit-${key}`).flex_none().p(5).rounded(6).cursor_pointer().tooltip(`Edit ${nameOf(p)}: color, name and logo`)
        .hover((s) => s.bg(C.raised))
        .on_click((_e, cx) => { cx.stop_propagation(); this.edit(p); })
        .child(icon("edit", 14, C.blue)));
  }

  render(_cx) {
    const cat = this.catalog;
    // Explicit size: in a popup, size_full gives the list no height and only the footer would show.
    if (!cat) return div().w(WIDTH).h(80).bg(C.popover).p(12).child(text("Could not read catalog.json.", 12, C.dim));
    const act = active(cat);
    const inTeam = new Set();
    const rows = [];
    for (const p of primaries(cat)) {
      rows.push(this.persona(p, act, p.id, false));
      for (const id of teamOf(p.id)?.subagents ?? []) {
        const s = personaById(cat, id);
        if (s) { inTeam.add(id); rows.push(this.persona(s, act, `${p.id}--${id}`, true)); }
      }
    }
    const loose = personas(cat).filter((p) => p.type !== "primary" && !inTeam.has(p.id));
    return v_flex().id("qa-dropdown").w(WIDTH).h(HEIGHT).bg(C.popover)
      .child(v_flex().id("qa-dropdown-list").flex_1().min_h(0).overflow_y_scrollbar().p(8).gap(1)
        .child(heading("Personas", `${personas(cat).length} in the harness`))
        .children(rows)
        .when(loose.length > 0, (el) => el
          .child(text("Subagents without a team", 10, C.dim, 600).px(8).pt(6).pb(2))
          .children(loose.map((p) => this.persona(p, act, `loose--${p.id}`, true)))));
  }
}
