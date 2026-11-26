// Side menu: areas with their personas, skills, reports, memory and shortcuts to the map, dashboard and guardrails.

import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { run, checking, nextCommand, shared, setShared, panes, window as appWindow } from "herdr";
import { C, STATUS, text, icon, tag, heading, divider, badge, capitalize, follow, personas, primaries, personaById,
  areaColor, colorOf, space, tabOf, selected, select, openPersona, showView, showTerminals, openSelector, reader,
  loadGuardrails, loadMenu, nameOf, active, reports, loadReports, approvalOf, pending, readReport } from "./kit.js";

/** For searching without accents or case. */
const plain = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const SCOPES = [["org", "Org"], ["project", "Project"], ["personal", "Personal"]];
const VIEWS = ["map", "inbox", "dashboard"];

export default class Sidebar {
  init(pr, cx) {
    this.pr = pr;
    follow(this, pr, cx);
    this.memory = null;
    this.skills = null;      // from `skills --json`: id, name, summary, askLike, personas
    this.query = "";
    this.skillNotice = null;
    this.searching = false;
    this.search = InputState.new({ placeholder: "Search a skill…" });
    this.search.on("change", (_e, cx) => { this.query = this.search.value(); this.skillNotice = null; cx.notify(); });
    this.search.on("focus", (_e, cx) => { this.searching = true; cx.notify(); });
    this.search.on("blur", (_e, cx) => { this.searching = false; cx.notify(); });
    if (checking()) return;
    const refresh = (cx) => cx.spawn(async (cx) => {
      const { skills: list, memory: m } = await loadMenu(pr);
      if (list && JSON.stringify(list) !== JSON.stringify(this.skills)) { this.skills = list; cx.notify(); }
      if (m && JSON.stringify(m) !== JSON.stringify(this.memory)) { this.memory = m; cx.notify(); }
    });
    refresh(cx);
    cx.timer.every(30_000, (cx) => { if (appWindow()?.visible !== false) refresh(cx); });
    // Report status is read more often: it is what waits for the user's decision.
    const check = (cx) => cx.spawn(async () => { await loadReports(pr); });
    check(cx);
    cx.timer.every(10_000, (cx) => { if (appWindow()?.visible !== false) check(cx); });
    // Mod commands (herdr-app do qa-harness.<command>). They only navigate: open, open-<id>, card-<id>,
    // card-definition, card-edit, card-team, selector, search, map, guardrails, inbox, dashboard and terminals.
    // Nothing that writes is exposed as a command: approve, unapprove, sync, changing guardrails,
    // editing personas or teams and invoking presets only happen from a click in the interface,
    // so an agent cannot do them with `herdr-app do` from a terminal.
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "open") await this.openFirst(cx);
        else if (c?.startsWith("open-")) { const p = personaById(this.catalog, c.slice(5)); if (p?.type === "primary") { select(p); openPersona(p, this.pr); } }
        else if (VIEWS.includes(c)) showView(c);
        else if (c === "guardrails") { showView(c); await loadGuardrails(this.pr); }
        else if (c === "selector") openSelector(this.pr);
        else if (c === "search") { run("layout.show", { id: "sidebar" }); this.search.focus(); }
        else if (["card-definition", "card-edit", "card-team"].includes(c)) { setShared("qaharness.card", c.slice(5)); run("layout.show", { id: "detail" }); }
        else if (c === "terminals") showTerminals();
        else if (c?.startsWith("card-")) { const p = personaById(this.catalog, c.slice(5)); if (p) select(p); }
        cx.notify();
      }
    });
  }

  /** Opens the workspace with the first primary persona of the catalog. */
  async openFirst(cx) {
    for (let i = 0; !this.catalog && i < 30; i++) await cx.sleep(100);
    const p = primaries(this.catalog)[0];
    if (p) { select(p); openPersona(p, this.pr); }
  }

  persona(p, color, sp, sel) {
    const primary = p.type === "primary";
    const tab = primary ? tabOf(sp, p) : null;
    const marked = sel?.id === p.id;
    const st = tab?.status ? STATUS[tab.status] : null;
    const help = primary
      ? (tab ? `Go to the terminal of ${nameOf(p)}` : `Open ${nameOf(p)} in a terminal with its agent`)
      : `View the card of ${nameOf(p)}. A primary role invokes it; it has no terminal of its own.`;
    return h_flex().id(`qa-persona-${p.id}`).flex_none().h(primary ? 38 : 30).pl(primary ? 6 : 22).pr(6).gap(8).items_center().rounded(8).cursor_pointer()
      .bg(marked ? C.selected : "#00000000").border(1).border_color(marked ? color : "#00000000")
      .hover((s) => s.bg(marked ? C.selected : C.card))
      .tooltip(help)
      .on_click(() => { select(p); if (primary) openPersona(p, this.pr); })
      .child(badge(p, color, primary ? 26 : 20, primary && Boolean(tab)))
      .child(text(nameOf(p), primary ? 13 : 12, primary ? C.white : C.muted, primary ? 600 : 400).flex_1().min_w(0).truncate())
      .when(Boolean(st), (el) => el.child(tag(st.text, st.color)))
      .when(primary && Boolean(tab) && !st, (el) => el.child(icon("terminal", 14, C.dim)))
      .when(!primary, (el) => el.child(text("subagent", 10, C.dim, 400).flex_none()));
  }

  area(a, sp, sel) {
    const cat = this.catalog;
    const color = areaColor(cat, a.id);
    const own = personas(cat).filter((p) => p.area === a.id);
    return v_flex().flex_none().gap(1)
      .child(h_flex().id(`qa-area-${a.id}`).flex_none().h(24).px(4).gap(8).items_center().tooltip(a.description)
        .child(div().flex_none().w(3).h(12).rounded(2).bg(color))
        .child(text(a.name, 12, color, 700).flex_1().min_w(0).truncate()))
      .children(own.map((p) => this.persona(p, colorOf(cat, p), sp, sel)));
  }

  /** The active role's terminal, if it is a primary role with its tab open. */
  activeTerminal() {
    const p = active(this.catalog);
    const tab = p?.type === "primary" ? tabOf(space(), p) : null;
    const pane = tab ? panes().find((x) => x.tab === tab.id && x.terminal) : null;
    return pane ? { p, tab, pane } : null;
  }

  /** Types the phrase in the active role's terminal, without sending it. Pastes it through the clipboard. */
  use(s, cx) {
    cx.write_to_clipboard(s.askLike);
    const t = this.activeTerminal();
    if (t) {
      openPersona(t.p, this.pr);
      run("pane.focus", { pane: t.pane.pane });
      // Paste only once the terminal has the keyboard; pasting in the same step does not arrive.
      cx.spawn(async (cx) => { await cx.sleep(250); run("pane.focus", { pane: t.pane.pane }); run("terminal.paste"); });
      this.skillNotice = { id: s.id, text: `Typed in the terminal of ${nameOf(t.p)}. Complete it and press Enter.` };
      return;
    }
    const names = new Set(s.personas ?? []);
    const p = primaries(this.catalog).find((x) => names.has(x.id) || names.has(x.name) || names.has(nameOf(x)));
    if (p) {
      select(p);
      openPersona(p, this.pr);
      this.skillNotice = { id: s.id, text: `Opened the terminal of ${nameOf(p)}. The phrase is copied: paste it when the agent is ready.` };
    } else {
      this.skillNotice = { id: s.id, text: "No primary role has this skill. The phrase is copied." };
    }
  }

  skill(s, own) {
    const action = (id, t, fn, primary) => div().id(id).flex_none().h(22).px(8).flex().items_center().rounded(6).cursor_pointer()
      .bg(primary ? C.violet : C.raised).hover((st) => st.bg(primary ? C.violetLight : C.hover))
      .on_click((_e, cx) => { fn(cx); cx.notify(); })
      .child(text(t, 11, C.white, 600));
    return v_flex().id(`qa-skill-${s.id}`).flex_none().px(8).py(6).gap(3).rounded(8)
      .bg(C.card).border(1).border_color(own ? C.blueDark : "#00000000")
      .tooltip(`/${s.id} · ${(s.personas ?? []).join(", ")}`)
      .child(h_flex().gap(6).items_center()
        .child(text(s.name, 12, own ? C.blueLight : C.white, 600).flex_1().min_w(0).truncate())
        .child(action(`qa-skill-copy-${s.id}`, "Copy", (cx) => { cx.write_to_clipboard(s.askLike); this.skillNotice = { id: s.id, text: "Phrase copied." }; }, false))
        .child(action(`qa-skill-use-${s.id}`, "Use", (cx) => this.use(s, cx), true)))
      .child(text(s.summary, 11, C.muted).truncate())
      .child(text(`Ask like this: "${s.askLike}"`, 11, C.dim).line_height(1.35))
      .when(this.skillNotice?.id === s.id, (el) => el.child(text(this.skillNotice.text, 11, C.green, 600).line_height(1.35)));
  }

  /** Skill search box, fixed above the menu: what is typed replaces the menu with the results. */
  searchBox() {
    return h_flex().flex_none().h(32).pl(8).pr(4).gap(6).items_center().rounded(8).bg(C.canvas)
      .border(1).border_color(this.searching ? C.blue : C.border)
      .child(icon("p-magnifier", 14, C.dim))
      .child(Input.new(this.search).flex_1().min_w(0).h(28).text_size(12).text_color(C.white))
      .when(Boolean(this.query), (el) => el.child(div().id("qa-skill-clear").flex_none().p(4).rounded(4).cursor_pointer().tooltip("Clear the search and go back to the menu")
        .hover((s) => s.bg(C.raised))
        .on_click((_e, cx) => { this.search.set_value(""); this.query = ""; this.skillNotice = null; cx.notify(); })
        .child(icon("close", 12, C.muted))));
  }

  words() { return plain(this.query).split(/\s+/).filter(Boolean); }

  /** Search results over every skill: name, summary, ask phrase and personas. */
  results(sel) {
    const message = (t) => text(t, 12, C.dim).px(6).py(4);
    const all = this.skills;
    if (all === null) return message("Reading the skills…");
    if (!Array.isArray(all)) return message(`Could not read the skills. ${all.failure ?? ""}`);
    const q = this.words();
    const own = new Set(sel?.skills ?? []);
    const list = all.filter((s) => { const hay = plain([s.id, s.name, s.summary, s.askLike, ...(s.personas ?? [])].join(" ")); return q.every((w) => hay.includes(w)); });
    list.sort((a, b) => Number(own.has(b.id)) - Number(own.has(a.id)));
    if (!list.length) {
      return v_flex().px(10).py(12).gap(4).rounded(8).bg(C.card)
        .child(text(`Nothing matches "${this.query.trim()}".`, 12, C.white, 600))
        .child(text("Try another word: the skill name, what it does or the persona that uses it.", 11, C.dim).line_height(1.35));
    }
    return v_flex().gap(6)
      .child(heading("Skills found", `${list.length} of ${all.length}`))
      .children(list.map((s) => this.skill(s, own.has(s.id))));
  }

  /** In the menu: the selected persona's skills. The rest are found with the search box. */
  skillsView(sel) {
    const message = (t) => text(t, 12, C.dim).px(6).py(4);
    const all = this.skills;
    if (all === null) return message("Reading the skills…");
    if (!Array.isArray(all)) return message(`Could not read the skills. ${all.failure ?? ""}`);
    const own = new Set(sel?.skills ?? []);
    const list = all.filter((s) => own.has(s.id));
    const rest = all.length - list.length;
    return v_flex().flex_none().gap(6)
      .children(list.map((s) => this.skill(s, true)))
      .when(!list.length, (el) => el.child(message(sel ? `${nameOf(sel)} has no skills of its own.` : "Choose a persona to see its skills.")))
      .when(rest > 0, (el) => el.child(text(`${rest} more: use the search box above to find them.`, 11, C.dim).px(4).line_height(1.35)));
  }

  report(i) {
    const a = approvalOf(i);
    const short = { modified: "Approve again", unregistered: "Not approved" }[i.approval] ?? a.text;
    return h_flex().id(`qa-rep-${i.ticket}`).flex_none().h(30).px(6).gap(8).items_center().rounded(8).cursor_pointer()
      .hover((s) => s.bg(C.card))
      .tooltip(`${i.title ? `${i.title}. ` : ""}${a.text}. Click: read investigations/${i.ticket}.md`)
      .on_click(() => readReport(this.pr, i.ticket))
      .child(icon(a.alert ? "alert" : "report", 15, a.color))
      .child(text(i.ticket, 12, C.white, 600).flex_1().min_w(0).truncate())
      .child(tag(short, a.color, i.approval === "approved"));
  }

  entry(e) {
    const info = [e.type, e.ticket, e.date].filter(Boolean).join(" · ");
    return h_flex().id(`qa-mem-${e.file}`).flex_none().min_h(30).px(6).py(3).gap(8).items_center().rounded(8).cursor_pointer()
      .hover((s) => s.bg(C.card))
      .tooltip(`Open ${e.file}`)
      .on_click(() => { showTerminals(); run("terminal.open", { argv: reader(e.file), folder: this.pr.root, place: "right" }); })
      .child(icon("memory", 15, C.dim))
      .child(v_flex().flex_1().min_w(0)
        .child(text(e.title || e.file.split("/").pop(), 12, C.white, 600).truncate())
        .when(Boolean(info), (el) => el.child(text(info, 10, C.dim).truncate())));
  }

  memoryView() {
    const m = this.memory;
    const message = (t) => text(t, 12, C.dim).px(6).py(4);
    if (m === null) return message("Reading the memory…");
    if (!Array.isArray(m)) return message(`Could not read the memory. ${m.failure ?? ""}`);
    const others = [...new Set(m.map((e) => e.scope))].filter((a) => !SCOPES.some(([id]) => id === a)).map((a) => [a, capitalize(a)]);
    const ofProject = m.filter((e) => e.scope === "project").sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 5);
    return v_flex().flex_none().gap(4)
      .child(h_flex().flex_wrap().gap(4).px(2).children([...SCOPES, ...others].map(([id, name]) => {
        const n = m.filter((e) => e.scope === id).length;
        return h_flex().flex_none().h(22).px(8).gap(6).items_center().rounded(11).bg(C.card)
          .child(text(name, 11, C.dim))
          .child(text(String(n), 11, n ? C.cyan : C.dim, 700));
      })))
      .child(ofProject.length ? v_flex().gap(1).children(ofProject.map((e) => this.entry(e)))
        : message("No memory for this project yet."));
  }

  shortcut(id, name, label, help, view) {
    const on = shared("qaharness.view") === view;
    return h_flex().id(id).flex_1().min_w(0).h(32).gap(6).items_center().justify_center().rounded(8).cursor_pointer()
      .bg(C.card).border(1).border_color(on ? C.blue : C.border)
      .hover((s) => s.bg(C.raised))
      .tooltip(help)
      .on_click((_e, cx) => { showView(view); if (view === "guardrails") cx.spawn(async () => { await loadGuardrails(this.pr); }); })
      .child(icon(name, 14, C.blue))
      .child(text(label, 12, C.white, 600));
  }

  render(_cx) {
    const cat = this.catalog;
    const sp = space();
    const sel = selected(cat);
    const rep = reports();
    const waiting = pending().length;
    const message = (t) => text(t, 12, C.dim).px(6).py(4);

    if (!cat) {
      return v_flex().id("qa-sidebar").size_full().p(10)
        .child(message(this.pr.root ? "Could not read catalog.json at the harness root." : "The layout has no harness root configured. Run herdr/install.sh."));
    }

    let list;
    if (rep === null) list = message("Reading the reports…");
    else if (!Array.isArray(rep)) list = message(`Could not read the report status. ${rep.failure ?? ""}`);
    else if (!rep.length) list = message("No reports yet. They are created when a ticket is investigated.");
    else list = v_flex().gap(1).children(rep.map((i) => this.report(i)));

    const isSearching = this.words().length > 0;
    return v_flex().id("qa-sidebar").size_full()
      .child(div().flex_none().px(10).pt(10).pb(2).child(this.searchBox()))
      .when(isSearching, (el) => el.child(v_flex().id("qa-results").flex_1().min_h(0).overflow_y_scrollbar().px(10).pb(10).gap(2)
        .child(this.results(sel))))
      .when(!isSearching, (el) => el.child(v_flex().id("qa-menu").flex_1().min_h(0).overflow_y_scrollbar().px(10).pb(10).gap(2)
        .child(heading("Areas", `${personas(cat).length} personas`))
        .child(v_flex().flex_none().gap(6).children((cat.areas ?? []).map((a) => this.area(a, sp, sel))))
        .child(divider())
        .child(heading(sel ? `Skills of ${nameOf(sel)}` : "Skills", Array.isArray(this.skills) ? `${(sel?.skills ?? []).length} of ${this.skills.length}` : null))
        .child(this.skillsView(sel))
        .child(divider())
        .child(heading("Reports", Array.isArray(rep) && rep.length ? `${rep.filter((i) => i.approval === "approved").length} of ${rep.length} approved` : null))
        .child(list)
        .when(Array.isArray(rep) && rep.length > 0, (el) => el.child(h_flex().id("qa-go-inbox").flex_none().mt(2).h(28).px(6).gap(8).items_center().rounded(8).cursor_pointer()
          .hover((s) => s.bg(C.card))
          .tooltip("Open the approval inbox")
          .on_click(() => showView("inbox"))
          .child(icon("inbox", 14, waiting ? C.amber : C.dim))
          .child(text(waiting ? (waiting === 1 ? "1 waits for your decision" : `${waiting} wait for your decision`) : "Nothing waits for your decision", 12, waiting ? C.white : C.dim, waiting ? 600 : 400).flex_1().min_w(0))
          .child(icon("arrow", 12, C.dim))))
        .child(divider())
        .child(heading("Memory", Array.isArray(this.memory) ? `${this.memory.length} entries` : null))
        .child(this.memoryView())))
      .child(h_flex().flex_none().p(10).gap(6).border_t(1).border_color(C.border)
        .child(this.shortcut("qa-show-map", "map", "Map", "Orchestration map: the steps of a ticket and who does each one", "map"))
        .child(this.shortcut("qa-show-dashboard", "dashboard", "Dashboard", "Quality dashboard: reports, approvals and blocks from the audit log", "dashboard"))
        .child(this.shortcut("qa-show-guardrails", "shield", "Guardrails", "Rules the harness blocks or asks to confirm", "guardrails")));
  }
}
