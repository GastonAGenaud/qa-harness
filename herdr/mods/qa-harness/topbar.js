// Top bar: brand, role selector, resource links, agents, approval inbox, Sync and window buttons.

import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, run, checking, window as appWindow } from "herdr";
import { C, MOD, STATUS, gradient, text, icon, badge, follow, space, tabOf, colorOf,
  active, openSelector, requestPlan, sync, setTitle, nameOf, openResource, openMenu, pending, showView, loadLinks } from "./kit.js";

// Resources of this group stay visible in wide windows; the rest go to the Resources menu.
const DAILY = "Daily";

const noDrag = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export default class Topbar {
  init(pr, cx) {
    this.pr = pr;
    this.width = 0;
    this.links = { resources: [], calendar: [] };
    follow(this, pr, cx);
    setTitle(pr);
    if (checking()) return;
    const load = (cx) => cx.spawn(async (cx) => {
      const l = await loadLinks(pr);
      if (JSON.stringify(l) !== JSON.stringify(this.links)) { this.links = l; cx.notify(); }
    });
    load(cx);
    cx.timer.every(60_000, (cx) => { if (appWindow()?.visible !== false) load(cx); });
  }

  button(id, name, help, action, danger) {
    return noDrag(div().id(id).flex_none().w(34).h(28).flex().items_center().justify_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(danger ? C.error : C.raised)))
      .when(Boolean(help), (el) => el.tooltip(help))
      .on_click(action)
      .child(icon(name, 15, C.white));
  }

  /** The active role, always visible; a click drops down the harness personas. */
  selector() {
    const cat = this.catalog;
    const p = active(cat);
    const tab = p?.type === "primary" ? tabOf(space(), p) : null;
    const st = tab?.status ? STATUS[tab.status] : null;
    return noDrag(h_flex().id("qa-selector").flex_none().h(30).pl(4).pr(8).gap(8).items_center().rounded(15).cursor_pointer()
      .bg(C.card).border(1).border_color(C.border)
      .hover((s) => s.bg(C.raised)))
      .tooltip("Switch role: the harness personas")
      .on_click(() => openSelector(this.pr))
      .when(Boolean(p), (el) => el.child(badge(p, colorOf(cat, p), 22, true)))
      .child(text("Role", 11, C.dim, 600).flex_none())
      .child(text(p ? nameOf(p) : cat ? "Choose" : "No catalog", 13, C.white, 700).flex_none())
      .when(Boolean(st), (el) => el.child(div().flex_none().size(7).rounded(4).bg(st.color).tooltip(st.text)))
      .child(icon("chevron-down", 14, C.muted));
  }

  /** Links from the global config (`links.resources`, `links.calendar`): the Daily group visible when
   *  there is room, the calendar views in their own menu and the rest in the Resources menu.
   *  With no links configured, nothing is shown. */
  resources(wide) {
    const all = this.links.resources;
    const views = this.links.calendar.map((v) => ({ id: `calendar-${v.id}`, name: v.name, note: v.note ?? "" }));
    const item = (r) => ({ id: r.id, name: r.name, note: r.note ?? "" });
    const daily = all.filter((r) => r.group === DAILY);
    const names = [...new Set(all.map((r) => r.group || "Resources"))].filter((g) => (wide ? g !== DAILY : true));
    const groups = names.map((g) => ({ name: g, items: all.filter((r) => (r.group || "Resources") === g).map(item) }))
      .filter((g) => g.items.length);
    const button = (id, label, name, help, action) => noDrag(h_flex().id(id).flex_none().h(28).px(8).gap(5).items_center().rounded(8).cursor_pointer()
      .hover((s) => s.bg(C.raised)))
      .tooltip(help).on_click(action)
      .when(Boolean(name), (el) => el.child(icon(name, 14, C.muted)))
      .when(Boolean(label), (el) => el.child(text(label, 12, C.white, 600)));
    const pieces = [];
    if (wide) {
      for (const r of daily) {
        pieces.push(button(`qa-res-${r.id}`, r.name, null, r.note ? `${r.note}. Opens in the browser.` : `Open ${r.name} in the browser`,
          (_e, cx) => cx.spawn(async () => { await openResource(this.pr, r.id, r.name); })));
      }
    }
    if (views.length) {
      pieces.push(button("qa-res-calendar", wide ? "Calendar" : null, "p-calendar", "Calendar views",
        () => openMenu(this.pr, [{ name: "Calendar", items: views }])));
    }
    if (groups.length) {
      pieces.push(button("qa-res-menu", "Resources", "chevron-down", "Resources from the global config (links.resources)",
        () => openMenu(this.pr, groups)));
    }
    return pieces;
  }

  render(_cx) {
    const w = appWindow();
    const mac = (w?.platform ?? "linux") === "macos" && !w?.fullscreen;
    const all = agents();
    const working = all.filter((a) => a.status === "working").length;
    const waiting = all.filter((a) => a.status === "blocked");
    // In narrow windows the counters are shortened.
    const narrow = this.width > 0 && this.width < 1300;
    const notice = narrow
      ? `${waiting.length} waiting`
      : (waiting.length === 1 ? "1 needs attention" : `${waiting.length} need attention`);
    const busy = ["asking", "running"].includes(sync()?.phase);
    const inbox = pending().length; // reports waiting for the user's decision

    return div().id("qa-topbar").size_full().relative().overflow_hidden().bg(C.panel)
      .on_size_change((size, cx) => { this.width = size.width; cx.notify(); })
      .child(div().absolute().left(0).right(0).bottom(0).h(2).child(gradient(C.blue, C.violet, 90)))
      .child(h_flex().absolute().left(mac ? 84 : 14).right(8).top(0).bottom(2).gap(10).items_center()
        .child(image(`${MOD}/brand/logo-mark-128.png`).w(26).h(26).flex_none())
        .child(v_flex().flex_none().gap(0)
          .child(text("QA Harness", 15, C.white, 800).line_height(1.1))
          .child(text("by The Virginia", 9, C.dim, 600).line_height(1.1)))
        .child(div().flex_none().w(1).h(20).bg(C.border))
        .child(this.selector())
        .child(h_flex().flex_1().min_w(0).overflow_hidden().gap(2).items_center().children(this.resources(this.width >= 1500)))
        .when(waiting.length > 0, (el) => el.child(noDrag(div().id("qa-waiting").flex_none().h(24).px(10).flex().items_center().rounded(12)
          .bg(C.amber).cursor_pointer())
          .tooltip("Go to the agent that needs attention")
          .on_click(() => run("agent.focus", { terminal: waiting[0].address }))
          .loop("opacity", { from: 0.7, to: 1, period: 1100 })
          .child(text(notice, 12, C.canvas, 700))))
        .child(div().id("qa-agents").flex_none().h(24).px(10).flex().items_center().rounded(12).bg(C.card)
          .tooltip("Working agents over all open agents")
          .child(text(`${working} / ${all.length} agents`, 12, C.muted, 600)))
        .child(noDrag(h_flex().id("qa-inbox").flex_none().h(28).pl(10).pr(inbox ? 5 : 10).gap(6).items_center().rounded(14).cursor_pointer()
          .bg(C.card).border(1).border_color(inbox ? C.amber : C.border)
          .hover((s) => s.bg(C.raised)))
          .tooltip(inbox ? `Approval inbox: ${inbox === 1 ? "1 report waits" : `${inbox} reports wait`} for your decision` : "Approval inbox: nothing is waiting")
          .on_click(() => showView("inbox"))
          .child(icon("inbox", 14, C.white))
          .when(!narrow, (el) => el.child(text("Inbox", 12, C.white, 600)))
          .when(inbox > 0, (el) => el.child(div().flex_none().h(18).min_w(18).px(5).flex().items_center().justify_center().rounded(9).bg(C.amber)
            .child(text(String(inbox), 11, C.canvas, 700)))))
        .child(noDrag(h_flex().id("qa-sync").flex_none().h(28).px(12).gap(6).items_center().rounded(14).cursor_pointer()
          .bg(C.violet).hover((s) => s.bg(C.violetLight)))
          .tooltip("Sync the harness: shows the plan first, sends nothing without confirmation")
          .on_click((_e, cx) => { if (!busy) cx.spawn(async () => { await requestPlan(this.pr); }); })
          .child(icon("sync", 14, C.white))
          .child(text(busy ? "Sync…" : "Sync", 12, C.white, 700)))
        .child(this.button("qa-toggle-menu", "panel", "Show or hide the menu", () => run("layout.toggle", { id: "sidebar" })))
        .child(this.button("qa-toggle-card", "card", "Show or hide the card", () => run("layout.toggle", { id: "detail" })))
        .when(Boolean(w?.buttons), (el) => el.child(h_flex().flex_none().gap(2)
          .child(this.button("qa-min", "minimize", null, () => run("window.minimize")))
          .child(this.button("qa-max", w.maximized ? "restore" : "maximize", null, () => run("window.maximize")))
          .child(this.button("qa-close", "close", null, () => run("window.close"), true)))));
  }
}
