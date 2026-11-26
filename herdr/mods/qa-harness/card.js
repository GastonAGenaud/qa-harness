// Card of the selected persona, in three tabs:
//   Definition  what it does, when to use it, inputs, outputs, permissions and skills
//   Edit        color, display name and logo (initials or an icon), with Reset
//   Team        (primary roles) the team's subagents and presets to invoke
// Every change goes through the harness CLI; this shows its answer.

import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { run, shared, setShared } from "herdr";
import { C, text, icon, tag, badge, onColor, follow, personas, personaById, skillById, areaById, colorOf, nameOf,
  space, tabOf, selected, openPersona, looks, brand, teamOf, editPersona, editPreset, invokePreset, reportList } from "./kit.js";

const label = (t) => text(t.toUpperCase(), 10, C.dim, 700);
const section = (name, content) => v_flex().flex_none().gap(4).child(label(name)).child(content);
const paragraph = (t, color = C.muted) => text(t, 12, color).line_height(1.45);

const bullets = (items) => v_flex().gap(3).children((items ?? []).map((t) => h_flex().gap(8).items_start()
  .child(div().flex_none().mt(6).size(4).rounded(2).bg(C.blue))
  .child(paragraph(t).flex_1().min_w(0))));

function button(id, t, action, { primary = false, name = null, small = false } = {}) {
  return h_flex().id(id).flex_none().h(small ? 26 : 30).px(small ? 8 : 10).gap(6).items_center().justify_center().rounded(7).cursor_pointer()
    .bg(primary ? C.violet : C.card).border(1).border_color(primary ? C.violet : C.border)
    .hover((s) => s.bg(primary ? C.violetLight : C.raised))
    .on_click(action)
    .when(Boolean(name), (el) => el.child(icon(name, 13, primary ? C.white : C.blue)))
    .child(text(t, small ? 11 : 12, C.white, 600));
}

function message(a) {
  if (!a) return null;
  const color = a.ok ? C.green : C.error;
  return h_flex().flex_none().px(10).py(8).gap(8).items_start().rounded(8).bg(color + "1f").border(1).border_color(color)
    .child(icon(a.ok ? "done" : "alert", 14, color).mt(1))
    .child(paragraph(a.text).flex_1().min_w(0));
}

const TABS = [["definition", "Definition"], ["edit", "Edit"], ["team", "Team"]];

export default class Card {
  init(pr, cx) {
    this.pr = pr;
    follow(this, pr, cx);
    this.busy = false;
    this.focus = null;
    this.subs = new Set(); // subagents ticked for a new preset
    this.fields = {
      hex: InputState.new({ placeholder: "#RRGGBB" }),
      name: InputState.new({ placeholder: "Display name" }),
      initials: InputState.new({ placeholder: "AB" }),
      ticket: InputState.new({ placeholder: "DEMO-101" }),
      presetId: InputState.new({ placeholder: "preset-id" }),
      presetName: InputState.new({ placeholder: "Name" }),
      presetPrompt: InputState.new({ placeholder: "Prompt. Use {ticket} if it takes a ticket." }),
    };
    for (const [k, c] of Object.entries(this.fields)) {
      c.on("focus", (_e, cx) => { this.focus = k; cx.notify(); });
      c.on("blur", (_e, cx) => { if (this.focus === k) this.focus = null; cx.notify(); });
    }
  }

  /** Runs a CLI action without overlapping another one and redraws when it ends. */
  act(fn) {
    return (_e, cx) => {
      if (this.busy) return;
      this.busy = true;
      cx.notify();
      cx.spawn(async (cx) => { try { await fn(); } finally { this.busy = false; cx.notify(); } });
    };
  }

  field(key, width) {
    return Input.new(this.fields[key]).h(30).px(8).rounded(7).border_1().border_color(this.focus === key ? C.blue : C.border)
      .bg(C.canvas).text_size(12).text_color(C.white)
      .when(Boolean(width), (el) => el.flex_none().w(width)).when(!width, (el) => el.flex_1().min_w(0));
  }

  // ---------------------------------------------------------------- definition

  definition(p, cat) {
    const primary = p.type === "primary";
    const color = colorOf(cat, p);
    return v_flex().gap(14)
      .child(h_flex().flex_none().flex_wrap().gap(6)
        .child(tag(`Area ${areaById(cat, p.area).name}`, color))
        .child(tag(primary ? "Primary agent" : "Subagent", primary ? C.blue : C.dim, primary)))
      .child(section("Purpose", paragraph(p.purpose)))
      .child(section("When to use it", paragraph(p.useWhen)))
      .child(section("Inputs", bullets(p.inputs)))
      .child(section("Outputs", bullets(p.outputs)))
      .child(section("Permissions", paragraph(p.permissions)))
      .child(section("Skills", v_flex().gap(6).children((p.skills ?? []).map((id) => {
        const s = skillById(cat, id);
        return v_flex().gap(1)
          .child(text(s.name, 12, C.blueLight, 600))
          .child(text(s.summary, 11, C.dim).line_height(1.4));
      }))));
  }

  // ---------------------------------------------------------------- edit

  edit(p, cat) {
    const a = looks()[p.id] ?? {};
    const current = String(colorOf(cat, p)).toUpperCase();
    const { palette, icons } = brand();
    const save = (args) => this.act(() => editPersona(this.pr, p.id, args));
    return v_flex().gap(14)
      .child(section("Color", v_flex().gap(8)
        .child(h_flex().flex_wrap().gap(6).children(palette.map((c) => div().id(`qa-ed-color-${c.slice(1)}`).flex_none().size(26).rounded(13).cursor_pointer()
          .bg(c).border(2).border_color(c === current ? C.white : "#00000000").tooltip(c)
          .on_click(save(["--color", c])))))
        .child(h_flex().gap(6).items_center()
          .child(div().flex_none().size(30).rounded(7).bg(current).border(1).border_color(C.border))
          .child(this.field("hex"))
          .child(button("qa-ed-hex", "Apply", this.act(async () => {
            const v = this.fields.hex.value().trim();
            if (await editPersona(this.pr, p.id, ["--color", v.startsWith("#") ? v : `#${v}`])) this.fields.hex.set_value("");
          }))))
        .when(a.inPalette === false, (el) => el.child(text(`${current} is outside the The Virginia palette.`, 11, C.amber)))))
      .child(section("Display name", v_flex().gap(4)
        .child(h_flex().gap(6).items_center()
          .child(this.field("name"))
          .child(button("qa-ed-name", "Save", this.act(async () => {
            if (await editPersona(this.pr, p.id, ["--name", this.fields.name.value().trim()])) this.fields.name.set_value("");
          }))))
        .child(text(`In the catalog: ${a.catalogName ?? p.name}`, 11, C.dim))))
      .child(section("Logo", v_flex().gap(8)
        .child(h_flex().gap(6).items_center()
          .child(text("Initials", 12, C.muted).flex_none())
          .child(this.field("initials", 64))
          .child(button("qa-ed-initials", "Use initials", this.act(async () => {
            const v = this.fields.initials.value().trim();
            if (await editPersona(this.pr, p.id, v ? ["--initials", v, "--icon", "initials"] : ["--icon", "initials"])) this.fields.initials.set_value("");
          }))))
        .child(h_flex().flex_wrap().gap(6).children(icons.filter((n) => n !== "initials").map((n) => {
          const on = a.icon === n;
          return div().id(`qa-ed-icon-${n}`).flex_none().size(32).rounded(8).flex().items_center().justify_center().cursor_pointer()
            .bg(on ? current : C.card).border(1).border_color(on ? C.white : C.border).tooltip(n)
            .hover((s) => s.bg(on ? current : C.raised))
            .on_click(save(["--icon", n]))
            .child(icon(`p-${n}`, 18, on ? onColor(current) : C.muted));
        })))))
      .child(h_flex().gap(8).items_center()
        .child(button("qa-ed-reset", "Reset", save(["--reset"]), { name: "sync" }))
        .child(text(a.own ? "Has custom changes." : "As in the catalog.", 11, C.dim)));
  }

  // ---------------------------------------------------------------- team and presets

  team(p, cat) {
    const e = teamOf(p.id);
    if (!e) return paragraph("Could not read this role's team yet.", C.dim);
    const subs = personas(cat).filter((x) => x.type !== "primary");
    const inTeam = new Set(e.subagents ?? []);
    const toggle = (id) => this.act(() => {
      const next = subs.map((x) => x.id).filter((x) => (x === id ? !inTeam.has(x) : inTeam.has(x)));
      return editPersona(this.pr, p.id, ["--subagents", next.join(",")], "team");
    });
    const tickets = reportList().map((i) => i.ticket);
    const takesTicket = (e.presets ?? []).some((x) => String(x.prompt).includes("{ticket}"));

    return v_flex().gap(14)
      .child(section("Team subagents", v_flex().gap(2)
        .children(subs.map((s) => {
          const on = inTeam.has(s.id);
          return h_flex().id(`qa-team-${s.id}`).flex_none().h(30).px(6).gap(8).items_center().rounded(7).cursor_pointer()
            .hover((st) => st.bg(C.card))
            .tooltip(on ? `Remove ${nameOf(s)} from the team` : `Add ${nameOf(s)} to the team`)
            .on_click(toggle(s.id))
            .child(icon(on ? "checkbox-checked" : "checkbox", 16, on ? C.blue : C.dim))
            .child(badge(s, colorOf(cat, s), 20))
            .child(text(nameOf(s), 12, on ? C.white : C.muted, on ? 600 : 400).flex_1().min_w(0).truncate());
        }))
        .child(h_flex().pt(4).gap(8).items_center()
          .child(button("qa-team-reset", "Reset team", this.act(() => editPersona(this.pr, p.id, ["--reset-team"], "team")), { name: "sync", small: true }))
          .child(text(e.ownTeam ? "Custom team." : "Catalog team.", 11, C.dim)))))
      .child(section("Presets", v_flex().gap(8)
        .when(takesTicket, (el) => el.child(v_flex().gap(4)
          .child(h_flex().gap(6).items_center()
            .child(text("Ticket", 12, C.muted).flex_none())
            .child(this.field("ticket")))
          .when(tickets.length > 0, (x) => x.child(h_flex().flex_wrap().gap(4).children(tickets.slice(0, 8).map((t) =>
            div().id(`qa-pr-ticket-${t}`).flex_none().h(22).px(8).flex().items_center().rounded(11).cursor_pointer()
              .bg(C.card).hover((s) => s.bg(C.raised))
              .on_click((_e, cx) => { this.fields.ticket.set_value(t); cx.notify(); })
              .child(text(t, 11, C.blueLight, 600))))))))
        .children((e.presets ?? []).map((x) => this.preset(p, x, cat)))))
      .child(section("Add a custom preset", v_flex().gap(6)
        .child(h_flex().gap(6).child(this.field("presetId", 120)).child(this.field("presetName")))
        .child(h_flex().child(this.field("presetPrompt")))
        .child(h_flex().flex_wrap().gap(4).children([...inTeam].map((id) => {
          const s = personaById(cat, id);
          const on = this.subs.has(id);
          return div().id(`qa-pr-sub-${id}`).flex_none().h(22).px(8).flex().items_center().rounded(11).cursor_pointer()
            .bg(on ? C.blue + "26" : C.card).border(1).border_color(on ? C.blue : "#00000000")
            .on_click((_e, cx) => { if (on) this.subs.delete(id); else this.subs.add(id); cx.notify(); })
            .child(text(s ? nameOf(s) : id, 11, on ? C.blueLight : C.dim, on ? 600 : 400));
        })))
        .child(h_flex().justify_end().child(button("qa-pr-add", "Add preset", this.act(async () => {
          const v = (k) => this.fields[k].value().trim();
          const ok = await editPreset(this.pr, p.id, ["add", p.id, v("presetId"), "--name", v("presetName"),
            "--subagents", [...this.subs].join(","), "--prompt", v("presetPrompt")]);
          if (ok) { for (const k of ["presetId", "presetName", "presetPrompt"]) this.fields[k].set_value(""); this.subs.clear(); }
        }), { name: "plus", small: true })))));
  }

  preset(p, x, cat) {
    const custom = x.source === "own";
    const names = x.subagentNames ?? x.subagents ?? [];
    return v_flex().flex_none().p(8).gap(6).rounded(8).bg(C.card).border(1).border_color(custom ? C.blueDark : C.border)
      .child(h_flex().gap(6).items_center()
        .child(text(x.name, 12, C.white, 700).flex_1().min_w(0).truncate())
        .when(custom, (el) => el.child(button(`qa-pr-remove-${x.id}`, "Remove", this.act(() => editPreset(this.pr, p.id, ["remove", p.id, x.id])), { small: true })))
        .child(button(`qa-pr-invoke-${x.id}`, "Invoke", this.act(() => invokePreset(this.pr, cat, p.id, x.id, this.fields.ticket.value().trim())),
          { primary: true, name: "run", small: true })))
      .child(text(x.prompt, 11, C.muted).line_height(1.4))
      .child(h_flex().flex_wrap().gap(4).items_center()
        .child(text(names.length ? "Delegates to" : "No subagents", 10, C.dim, 600))
        .children(names.map((n) => tag(n, C.dim)))
        .when(custom, (el) => el.child(tag("Own", C.cyan)))
        .when(x.source === "project", (el) => el.child(tag("Project", C.blueLight))));
  }

  // ---------------------------------------------------------------- frame

  render(_cx) {
    const cat = this.catalog;
    const p = selected(cat);
    const close = div().id("qa-card-close").flex_none().p(4).rounded(4).cursor_pointer().tooltip("Hide the card")
      .hover((s) => s.bg(C.raised)).on_click(() => run("layout.hide", { id: "detail" }))
      .child(icon("close", 14, C.muted));
    if (!p) {
      return v_flex().id("qa-card").size_full().p(12).gap(8)
        .child(h_flex().justify_between().child(text("Card", 14, C.white, 700)).child(close))
        .child(paragraph(cat ? "Choose a persona in the menu to see its definition." : "Could not read catalog.json."));
    }
    const primary = p.type === "primary";
    const color = colorOf(cat, p);
    const tab = primary ? tabOf(space(), p) : null;
    const tabs = TABS.filter(([id]) => primary || id !== "team");
    const asked = shared("qaharness.card");
    const which = tabs.some(([id]) => id === asked) ? asked : "definition";

    const footer = primary
      ? h_flex().id("qa-card-open").flex_none().h(34).gap(8).items_center().justify_center().rounded(8).cursor_pointer()
        .bg(C.violet).hover((s) => s.bg(C.violetLight))
        .tooltip(this.pr.launcher ? `Terminal at the harness root with ${this.pr.launcher} --agent ${p.id}` : "Terminal at the harness root")
        .on_click(() => openPersona(p, this.pr))
        .child(icon("terminal", 15, C.white))
        .child(text(tab ? "Go to its terminal" : "Open its terminal", 12, C.white, 700))
      : h_flex().flex_none().p(10).gap(8).items_start().rounded(8).bg(C.card).border(1).border_color(C.border)
        .child(icon("map", 15, C.blue).mt(1))
        .child(paragraph("Subagent: a primary role invokes it during a ticket. It has no terminal of its own.").flex_1().min_w(0));

    const zone = which === "edit" ? "persona" : which === "team" ? ["team", "preset"] : null;
    const last = shared("qaharness.notice");
    const answer = last && last.id === p.id && zone && [].concat(zone).includes(last.zone) ? message(last) : null;

    return v_flex().id("qa-card").size_full()
      .child(h_flex().flex_none().h(52).px(12).gap(10).items_center().border_b(2).border_color(color)
        .child(badge(p, color, 32))
        .child(v_flex().flex_1().min_w(0)
          .child(text(nameOf(p), 15, C.white, 700).truncate())
          .child(text(primary ? `claude --agent ${p.id}` : `subagent ${p.id}`, 11, C.dim).truncate()))
        .child(close))
      .child(h_flex().flex_none().px(8).pt(6).gap(2).border_b(1).border_color(C.border).children(tabs.map(([id, name]) => {
        const on = id === which;
        return div().id(`qa-card-tab-${id}`).h(30).px(10).flex().items_center().cursor_pointer()
          .border_b(2).border_color(on ? color : "#00000000")
          .hover((s) => s.bg(C.card))
          .on_click(() => setShared("qaharness.card", id))
          .child(text(name, 12, on ? C.white : C.dim, on ? 700 : 400));
      })))
      .child(v_flex().id("qa-card-body").flex_1().min_h(0).overflow_y_scrollbar().p(12)
        .child(which === "edit" ? this.edit(p, cat) : which === "team" ? this.team(p, cat) : this.definition(p, cat)))
      .child(v_flex().flex_none().p(12).gap(8).border_t(1).border_color(C.border)
        // The CLI answer goes here, outside the scrolling zone, so the controls do not move.
        .when(Boolean(answer), (el) => el.child(answer))
        .child(footer));
  }
}
