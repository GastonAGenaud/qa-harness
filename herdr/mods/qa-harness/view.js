// Center views (in place of the terminals): orchestration map, approval inbox, quality dashboard,
// guardrails and sync. Anything that changes something is resolved by the harness CLI and fires only
// from a click: this view does not listen to mod commands.

import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { shared, checking, agents, window as appWindow } from "herdr";
import { C, text, icon, tag, capitalize, follow, personaById, skillById, colorOf, nameOf, select, showTerminals, showView, reportList,
  guardrails, loadGuardrails, guardrailAction, sync, requestPlan, confirmSync,
  reports, approvalOf, wasRead, readReport, decide, approvalAnswer, readAuditLog, readMetrics } from "./kit.js";

const line = (label, t) => h_flex().gap(6).items_start()
  .child(text(label, 11, C.dim, 600).flex_none().w(58))
  .child(text(t, 12, C.muted).line_height(1.4).flex_1().min_w(0));

const paragraph = (t, color = C.muted) => text(t, 12, color).line_height(1.45);

function button(id, t, action, { primary = false, name = null, enabled = true } = {}) {
  return h_flex().id(id).flex_none().h(32).px(12).gap(6).items_center().justify_center().rounded(8)
    .bg(primary ? C.violet : C.card).border(1).border_color(primary ? C.violet : C.border)
    .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(primary ? C.violetLight : C.raised)).on_click(action))
    .when(!enabled, (el) => el.opacity(0.5))
    .when(Boolean(name), (el) => el.child(icon(name, 14, primary ? C.white : C.blue)))
    .child(text(t, 12, C.white, 600));
}

/** Toned notice: info (blue), ok (green) or error. Never red for something merely informative. */
function notice(tone, title, body = []) {
  const [color, name] = { info: [C.blue, "info"], ok: [C.green, "done"], error: [C.error, "alert"] }[tone];
  return h_flex().flex_none().px(14).py(12).gap(12).items_start().rounded(8).bg(color + "1f").border(1).border_color(color)
    .child(icon(name, 18, color).mt(1))
    .child(v_flex().flex_1().min_w(0).gap(6)
      .child(text(title, 13, C.white, 700))
      .children(body.filter(Boolean)));
}

// Sync: how each CLI code is presented.
const SYNC = {
  plan: ["info", "Sync plan"],
  ok: ["ok", "Harness synced"],
  "manual-pr": ["info", "Changes pushed: the pull request still has to be opened"],
  "no-repo": ["info", "This copy of the harness is not a repository"],
  "no-remote": ["info", "The harness has no remote yet"],
  "no-changes": ["info", "There are no changes to sync"],
  "project-content": ["error", "There is project content among the changes"],
  "no-credentials": ["error", "Credentials for the remote are missing"],
  network: ["error", "Could not reach the remote"],
  "invalid-remote": ["error", "The configured remote is not valid"],
  rejected: ["error", "The remote rejected the changes"],
  error: ["error", "The sync failed"],
};

const textOf = (x) => (typeof x === "string" ? x : x?.file ?? x?.path ?? x?.message ?? JSON.stringify(x));
const listOf = (x) => (Array.isArray(x) ? x.map(textOf) : x == null || x === "" ? [] : [String(x)]);

export default class CenterView {
  init(pr, cx) {
    this.pr = pr;
    follow(this, pr, cx);
    this.busy = false;
    this.form = { applies: "command", effect: "block" };
    this.fields = {
      id: InputState.new({ placeholder: "no-temp-deletes" }),
      pattern: InputState.new({ placeholder: "regular expression, for example rm\\s+-rf" }),
      message: InputState.new({ placeholder: "What is explained to whoever triggers it" }),
    };
    this.focus = null;
    for (const [k, c] of Object.entries(this.fields)) {
      c.on("focus", (_e, cx) => { this.focus = k; cx.notify(); });
      c.on("blur", (_e, cx) => { if (this.focus === k) this.focus = null; cx.notify(); });
    }
    // Inbox: the confirmation lives in this view's memory, not in shared state or in commands.
    this.confirming = null; // { ticket, action }
    this.log = [];
    this.metrics = null;
    if (checking()) return;
    cx.spawn(async (cx) => { await loadGuardrails(pr); cx.notify(); });
    const readLog = (cx) => cx.spawn(async (cx) => {
      const b = await readAuditLog(pr);
      if (JSON.stringify(b) !== JSON.stringify(this.log)) { this.log = b; cx.notify(); }
    });
    this.readLog = readLog;
    readLog(cx);
    cx.timer.every(15_000, (cx) => { if (shared("qaharness.view") === "inbox" && appWindow()?.visible !== false) readLog(cx); });
    // Dashboard: metrics are requested only while it is shown, every 30 s.
    const measure = (cx) => cx.spawn(async (cx) => {
      const m = await readMetrics(pr);
      if (JSON.stringify(m) !== JSON.stringify(this.metrics)) { this.metrics = m; cx.notify(); }
    });
    let before = null;
    cx.timer.every(1_000, (cx) => {
      const now = shared("qaharness.view");
      if (now === "dashboard" && before !== "dashboard") { measure(cx); readLog(cx); }
      before = now;
    });
    cx.timer.every(30_000, (cx) => { if (shared("qaharness.view") === "dashboard" && appWindow()?.visible !== false) { measure(cx); readLog(cx); } });
  }

  // ---------------------------------------------------------------- map

  /** A step of the flow: a node with the role's color, or a human gate. A click opens the role card or the inbox. */
  node(s, here) {
    const cat = this.catalog;
    const human = s.persona === "human";
    const p = human ? null : personaById(cat, s.persona);
    const color = human ? C.violetLight : colorOf(cat, p);
    const open = human ? () => showView("inbox") : () => { if (p) select(p); };
    const hint = human ? "Open the approval inbox" : p?.type === "primary" ? "View the role card" : "View the subagent card";
    return v_flex().id(`qa-step-${s.step}`).flex_none().w(196).gap(6).px(12).py(10).rounded(10)
      .bg(human ? C.violet + "40" : C.card).border(human ? 2 : 1).border_color(here.length ? C.cyan : color)
      .cursor_pointer().hover((st) => st.bg(C.raised)).tooltip(hint).on_click(open)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_none().size(22).rounded(11).flex().items_center().justify_center().bg(human ? C.violet : color + "33")
          .border(1).border_color(color).child(text(String(s.step), 11, C.white, 700)))
        .child(text(s.name, 13, C.white, 700).line_height(1.3).flex_1().min_w(0))
        .when(human, (el) => el.child(icon("gate", 15, C.violetLight))))
      .child(human ? tag("The QA person decides", C.violetLight, true) : tag(p ? nameOf(p) : s.persona, color))
      .when(Boolean(s.skill), (el) => el.child(text(`/${s.skill}`, 11, C.dim).tooltip(skillById(cat, s.skill).summary)))
      .when(Boolean(s.produces), (el) => el.child(text(s.produces, 11, C.muted).line_height(1.35)))
      .when(here.length > 0, (el) => el.child(h_flex().flex_wrap().gap(4).children(here.map((i) => tag(i.ticket, C.cyan, true)))));
  }

  /** A ticket's flow in phases: each row ends at a gate where the agent waits for the person. */
  map() {
    const steps = this.catalog?.map ?? [];
    const phases = [[]];
    for (const s of steps) { phases[phases.length - 1].push(s); if (s.persona === "human") phases.push([]); }
    const tickets = reportList();
    const here = (s) => tickets.filter((i) => i.step === s.step);
    const arrow = () => icon("arrow", 16, C.dim).mx(2);
    return v_flex().gap(14)
      .child(v_flex().gap(4)
        .child(paragraph(this.catalog?.mapPurpose ?? "", C.white))
        .child(paragraph(tickets.length
          ? `Tickets in progress: ${tickets.map((i) => `${i.ticket} at step ${i.step}`).join(" · ")}. Inferred from the reports, their approval and the test cases.`
          : "No tickets in progress: they are marked here once their report exists in investigations/.", C.dim)))
      .children(phases.filter((f) => f.length).map((phase, n, all) => v_flex().gap(8)
        .child(text(`Phase ${n + 1}`, 11, C.dim, 700))
        .child(h_flex().flex_wrap().gap(6).items_center()
          .children(phase.flatMap((s, i) => (i ? [arrow(), this.node(s, here(s))] : [this.node(s, here(s))]))))
        .when(n < all.length - 1, (el) => el.child(h_flex().gap(6).items_center().child(icon("chevron-down", 14, C.violetLight)).child(text("If the person approves, the next phase follows", 11, C.violetLight))))))
      .child(h_flex().gap(14).flex_wrap()
        .child(text("● role color: click to view its card", 11, C.dim))
        .child(text("◆ gate: the agent stops until the person decides (click: inbox)", 11, C.dim))
        .child(text("Marked ticket: the step it is at", 11, C.dim)));
  }

  // ---------------------------------------------------------------- approval inbox

  /** Runs approve or unapprove after the person confirms and refreshes what is shown. */
  resolve(action, ticket) {
    return (_e, cx) => {
      if (this.busy) return;
      this.busy = true;
      cx.notify();
      cx.spawn(async (cx) => {
        try { await decide(this.pr, action, ticket); } finally { this.busy = false; this.confirming = null; this.readLog?.(cx); cx.notify(); }
      });
    };
  }

  report(i) {
    const a = approvalOf(i);
    const approved = i.approval === "approved";
    const conf = this.confirming?.ticket === i.ticket ? this.confirming : null;
    const ask = (action) => (_e, cx) => { this.confirming = { ticket: i.ticket, action }; cx.notify(); };
    const when = String(i.approvedAt ?? "").replace("T", " ").slice(0, 16);
    const signature = i.approvedBy ? `Approved by ${i.approvedBy}${when ? ` on ${when}` : ""}` : null;

    let footer;
    if (!conf) {
      footer = h_flex().gap(8).items_center()
        .child(button(`qa-in-read-${i.ticket}`, "Read", () => readReport(this.pr, i.ticket), { name: "report" }))
        .child(approved
          ? button(`qa-in-unapprove-${i.ticket}`, "Unapprove", ask("unapprove"))
          : button(`qa-in-approve-${i.ticket}`, a.alert ? "Approve again" : "Approve", ask("approve"), { primary: true, name: "done" }))
        // An approval that no longer counts can also be removed from the record.
        .when(i.approval === "modified", (el) => el.child(button(`qa-in-unapprove-${i.ticket}`, "Unapprove", ask("unapprove"))))
        .when(wasRead(i.ticket), (el) => el.child(text("Opened in this session", 11, C.dim)));
    } else {
      const approving = conf.action === "approve";
      // Second step: the buttons sit lower than the first ones, so a double click does not confirm by itself.
      footer = v_flex().p(10).gap(8).rounded(8).bg(C.canvas).border(1).border_color(approving ? C.violetLight : C.border)
        .child(text(`${approving ? "Approve" : "Unapprove"} ${i.ticket}${i.title ? ` — ${i.title}` : ""}?`, 13, C.white, 700).line_height(1.35))
        .child(paragraph(approving
          ? "The approval is recorded under your name, with the date and the current content of the report. It enables the code changes of this ticket."
          : "The recorded approval is removed. The code changes of this ticket are blocked again."))
        .when(approving && !wasRead(i.ticket), (el) => el.child(h_flex().px(10).py(8).gap(8).items_start().rounded(8).bg(C.error + "1f").border(1).border_color(C.error)
          .child(icon("alert", 15, C.error).mt(1))
          .child(paragraph("You have not opened this report from here in this session yet. Read it before approving.").flex_1().min_w(0))
          .child(button(`qa-in-read2-${i.ticket}`, "Read", () => readReport(this.pr, i.ticket), { name: "report" }))))
        .child(h_flex().gap(8).items_center()
          .child(button(`qa-in-cancel-${i.ticket}`, "Cancel", (_e, cx) => { this.confirming = null; cx.notify(); }))
          .child(button(`qa-in-confirm-${i.ticket}`, this.busy ? "Recording…" : approving ? `Yes, approve ${i.ticket}` : `Yes, unapprove ${i.ticket}`,
            this.resolve(conf.action, i.ticket), { primary: true, name: approving ? "done" : null, enabled: !this.busy })));
    }

    return v_flex().flex_none().px(12).py(10).gap(8).rounded(8).bg(C.card).border(1).border_color(a.alert ? C.error : C.border)
      .child(h_flex().gap(10).items_center()
        .child(icon(a.alert ? "alert" : approved ? "done" : "report", 18, a.color))
        .child(text(i.ticket, 13, C.white, 700).flex_none())
        .child(text(i.title || "Untitled", 13, C.muted).flex_1().min_w(0).truncate())
        .child(tag(a.text, a.color, approved)))
      .when(Boolean(signature) || Boolean(i.type) || Boolean(i.date), (el) => el.child(text([signature, i.type ? capitalize(i.type) : null, i.date ? `report of ${i.date}` : null].filter(Boolean).join(" · "), 11, C.dim).pl(28)))
      .when(i.approval === "modified", (el) => el.child(paragraph("The report changed after that approval, so it no longer counts: review it and approve it again.", C.error).pl(28)))
      .when(i.approval === "unregistered", (el) => el.child(paragraph('It says "Status: ready" but has no recorded approval: it does not enable code changes.', C.error).pl(28)))
      .child(div().pl(28).child(footer));
  }

  logRows(b, withDetail) {
    return v_flex().px(12).py(8).gap(4).rounded(8).bg(C.card).border(1).border_color(C.border).children(b.map((r) => h_flex().gap(8).items_start()
      .child(text(String(r.date ?? "").replace("T", " ").slice(0, 16), 11, C.dim).flex_none().w(108))
      .child(text([r.type, r.action].filter(Boolean).join(" · "), 11, r.type === "block" ? C.error : C.cyan, 600).flex_none().w(150).truncate())
      .child(text([r.ticket, withDetail ? r.detail || r.rule : r.rule, r.person].filter(Boolean).join(" · "), 11, C.muted).flex_1().min_w(0).line_height(1.35))));
  }

  inboxView() {
    const v = reports();
    if (v === null) return paragraph("Reading the reports…", C.dim);
    if (!Array.isArray(v)) {
      return notice("error", "Could not read the report status", [v.failure ? paragraph(v.failure) : null,
        paragraph("Alternative: in a terminal of your own, from the harness root, node bin/qa.js status")]);
    }
    const waiting = v.filter((i) => approvalOf(i).waits);
    const approved = v.filter((i) => !approvalOf(i).waits);
    const stopped = agents().filter((a) => a.status === "blocked").length;
    const label = (t, n) => h_flex().flex_none().pt(6).gap(8).items_center()
      .child(text(t.toUpperCase(), 11, C.dim, 700))
      .child(text(String(n), 11, C.dim));
    const parts = [
      notice("info", "Approval belongs to the person", [
        paragraph("Approving records your name, the date and the content of the report. If the report changes afterwards, the approval stops counting. An agent cannot approve: the CLI and the hook refuse it."),
      ]),
    ];
    if (stopped && waiting.length) {
      parts.push(paragraph(`${stopped === 1 ? "1 agent is waiting" : `${stopped} agents are waiting`} in its terminal. From here it is not possible to tell whether it waits for one of these reports.`, C.dim));
    }
    parts.push(label("Waiting for your decision", waiting.length));
    if (waiting.length) parts.push(...waiting.map((i) => this.report(i)));
    else parts.push(paragraph(v.length ? "Nothing is waiting: every report is approved." : "No reports yet. They are created when a ticket is investigated.", C.dim));
    if (approved.length) { parts.push(label("Approved", approved.length)); parts.push(...approved.map((i) => this.report(i))); }
    const b = this.log;
    if (Array.isArray(b) && b.length) {
      parts.push(label("Latest audit log records", b.length));
      parts.push(this.logRows(b, true));
    }
    return v_flex().gap(8).children(parts);
  }

  // ---------------------------------------------------------------- dashboard

  /** A number with its label and a detail line. */
  figure(label, value, detail, color = C.white, onClick = null) {
    return v_flex().flex_1().min_w(150).p(12).gap(4).rounded(8).bg(C.card).border(1).border_color(C.border)
      .when(Boolean(onClick), (el) => el.id(`qa-db-${label}`).cursor_pointer().hover((s) => s.bg(C.raised)).on_click(onClick))
      .child(text(label.toUpperCase(), 10, C.dim, 700))
      .child(text(String(value), 26, color, 700))
      .child(text(detail, 11, C.muted).line_height(1.35));
  }

  count(title, data, color) {
    const rows = Object.entries(data ?? {}).sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...rows.map(([, n]) => n));
    return v_flex().flex_1().min_w(240).p(12).gap(6).rounded(8).bg(C.card).border(1).border_color(C.border)
      .child(text(title.toUpperCase(), 10, C.dim, 700))
      .when(!rows.length, (el) => el.child(paragraph("No records.", C.dim)))
      .children(rows.map(([k, n]) => h_flex().gap(8).items_center()
        .child(text(k, 11, C.muted).flex_none().w(150).truncate())
        .child(div().flex_1().h(8).rounded(4).bg(C.canvas).child(div().h(8).rounded(4).bg(color).w(Math.max(4, Math.round(520 * n / max)))))
        .child(text(String(n), 11, C.white, 600).flex_none().w(28))));
  }

  dashboardView() {
    const v = reports();
    const list = Array.isArray(v) ? v : [];
    const waiting = list.filter((i) => approvalOf(i).waits).length;
    const modified = list.filter((i) => i.approval === "modified").length;
    const ag = agents();
    const stopped = ag.filter((a) => a.status === "blocked").length;
    const m = this.metrics;
    const parts = [paragraph("State of the work and of the controls, read from the reports and the project audit log. Read-only: decisions are made in the inbox.")];
    parts.push(h_flex().flex_wrap().gap(8)
      .child(this.figure("Reports", list.length, `${list.length - waiting} approved · ${waiting} waiting`, C.white, () => showView("inbox")))
      .child(this.figure("Awaiting decision", waiting, modified ? `${modified} changed after approval` : "Decided in the inbox", waiting ? C.amber : C.white, () => showView("inbox")))
      .child(this.figure("Agents", ag.length, stopped ? `${stopped} waiting in their terminal` : "None waiting", stopped ? C.amber : C.white))
      .child(this.figure("Blocks", m && !m.failure ? m.blocks?.total ?? 0 : "—", "Actions a guardrail stopped", C.white, () => showView("guardrails"))));
    if (m === null) parts.push(paragraph("Reading the audit log…", C.dim));
    else if (m.failure) parts.push(notice("error", "Could not read the metrics", [paragraph(m.failure), paragraph("Alternative: node bin/qa.js metrics")]));
    else if (!m.events) parts.push(notice("info", "The audit log is still empty", [paragraph("Blocks, confirmations and approvals show up here as they happen.")]));
    else {
      const a = m.approvals ?? {};
      parts.push(h_flex().flex_wrap().gap(8)
        .child(this.figure("Confirmations", m.confirms?.total ?? 0, "Asked to the human before writing outside"))
        .child(this.figure("Approvals", a.approved ?? 0, `${a.reapprovals ?? 0} re-approvals · ${a.unapproved ?? 0} unapprovals`))
        .child(this.figure("Guardrail changes", m.guardrails?.changes ?? 0, "Made by the person"))
        .child(this.figure("Audit log", m.integrity?.ok ? "Intact" : "Altered", `${m.integrity?.lines ?? m.events} chained records · ${m.since} → ${m.until}`, m.integrity?.ok ? C.green : C.error)));
      parts.push(h_flex().flex_wrap().gap(8)
        .child(this.count("Blocks by rule", m.blocks?.byRule, C.violet))
        .child(this.count("Blocks by day", m.blocks?.byDay, C.blue)));
    }
    const b = this.log;
    if (Array.isArray(b) && b.length) {
      parts.push(text("LATEST RECORDS", 11, C.dim, 700).pt(6));
      parts.push(this.logRows(b, false));
    }
    return v_flex().gap(10).children(parts);
  }

  // ---------------------------------------------------------------- guardrails

  action(args) {
    return (_e, cx) => {
      if (this.busy) return;
      this.busy = true;
      cx.notify();
      cx.spawn(async (cx) => { try { await guardrailAction(this.pr, args); } finally { this.busy = false; cx.notify(); } });
    };
  }

  example() {
    this.fields.id.set_value("no-temp-deletes");
    this.fields.pattern.set_value("rm\\s+-rf\\s+/tmp");
    this.fields.message.set_value("Shared temporary folders are not deleted.");
    this.form = { applies: "command", effect: "confirm" };
  }

  async add() {
    if (this.busy) return;
    const v = Object.fromEntries(Object.entries(this.fields).map(([k, c]) => [k, c.value().trim()]));
    this.busy = true;
    try {
      const ok = await guardrailAction(this.pr, ["add", v.id, "--applies", this.form.applies, "--pattern", v.pattern, "--effect", this.form.effect, "--message", v.message]);
      if (ok) for (const c of Object.values(this.fields)) c.set_value("");
    } finally { this.busy = false; }
  }

  toggle(g) {
    const on = g.active;
    return div().id(`qa-gr-toggle-${g.id}`).flex_none().w(40).h(22).rounded(11).relative().cursor_pointer()
      .bg(on ? C.blue : C.raised).border(1).border_color(on ? C.blue : C.border)
      .tooltip(on ? "Turn this guardrail off" : "Turn this guardrail on")
      .on_click(this.action([on ? "off" : "on", g.id]))
      .child(div().absolute().top(2).left(on ? 20 : 2).size(16).rounded(8).bg(on ? C.white : C.dim));
  }

  rule(g) {
    const custom = g.source === "custom";
    const tone = g.effect === "block" ? C.violetLight : /confirm/.test(g.effect ?? "") ? C.blue : C.dim;
    // Three lines: the name with its toggle, the detail, and the tags. That way the name is not cut.
    return v_flex().flex_none().px(12).py(10).gap(6).rounded(8)
      .bg(C.card).border(1).border_color(custom ? C.blueDark : C.border)
      .child(h_flex().gap(10).items_center()
        .child(icon("shield", 18, g.active ? tone : C.dim))
        .child(text(g.rule, 13, g.active ? C.white : C.muted, 700).flex_1().min_w(0).truncate())
        .child(g.fixed
          ? div().id(`qa-gr-fixed-${g.id}`).flex_none().w(40).flex().justify_center().tooltip("Fixed guardrail: it cannot be turned off")
            .child(text("fixed", 11, C.dim, 600))
          : this.toggle(g)))
      .child(text(g.detail, 12, C.muted).line_height(1.4).pl(28))
      .child(h_flex().flex_wrap().gap(6).items_center().pl(28)
        .child(tag(custom ? "Custom" : "Base", custom ? C.cyan : C.dim))
        .child(tag(capitalize(g.effect), tone, g.effect === "block" && g.active))
        .when(!g.active, (el) => el.child(tag("Off", C.muted)))
        .child(text(g.id, 10, C.dim).flex_none())
        .when(custom, (el) => el.child(div().flex_1()).child(button(`qa-gr-remove-${g.id}`, "Remove", this.action(["remove", g.id])))));
  }

  field(label, key, width) {
    const c = this.fields[key];
    return v_flex().gap(4).when(Boolean(width), (el) => el.flex_none().w(width)).when(!width, (el) => el.flex_1().min_w(0))
      .child(text(label.toUpperCase(), 10, C.dim, 700))
      .child(Input.new(c).h(32).px(10).rounded(8).border_1().border_color(this.focus === key ? C.blue : C.border)
        .bg(C.canvas).text_size(12).text_color(C.white));
  }

  option(label, key, values) {
    return v_flex().flex_none().gap(4)
      .child(text(label.toUpperCase(), 10, C.dim, 700))
      .child(h_flex().h(32).p(2).gap(2).rounded(8).bg(C.canvas).border(1).border_color(C.border)
        .children(values.map(([v, t]) => {
          const on = this.form[key] === v;
          return div().id(`qa-gr-${key}-${v}`).h(26).px(10).flex().items_center().rounded(6).cursor_pointer()
            .bg(on ? C.raised : "#00000000")
            .on_click((_e, cx) => { this.form[key] = v; cx.notify(); })
            .child(text(t, 12, on ? C.white : C.dim, on ? 600 : 400));
        })));
  }

  form_() {
    return v_flex().flex_none().mt(8).p(12).gap(10).rounded(8).bg(C.card).border(1).border_color(C.border)
      .child(h_flex().items_center().justify_between()
        .child(text("Add a guardrail", 13, C.white, 700))
        .child(div().id("qa-gr-example").cursor_pointer().on_click((_e, cx) => { this.example(); cx.notify(); })
          .child(text("Load an example", 11, C.blue, 600))))
      .child(h_flex().gap(10).items_end()
        .child(this.field("Id", "id"))
        .child(this.option("Applies to", "applies", [["command", "Command"], ["file", "File"]])))
      .child(h_flex().gap(10).items_end()
        .child(this.field("Pattern", "pattern"))
        .child(this.option("Effect", "effect", [["block", "Block"], ["confirm", "Ask for confirmation"]])))
      .child(h_flex().gap(10).items_end()
        .child(this.field("Message", "message")))
      .child(h_flex().justify_end()
        .child(button("qa-gr-add", this.busy ? "Applying…" : "Add", (_e, cx) => cx.spawn(async (cx) => { await this.add(); cx.notify(); }),
          { primary: true, name: "plus", enabled: !this.busy })));
  }

  guardrailsView() {
    const g = guardrails();
    const parts = [];
    parts.push(notice("info", "The person changes them, not the agent", [
      paragraph("Every change is recorded in project/guardrails.log. The agent cannot turn guardrails on or off, add or remove them: the hook blocks it."),
    ]));
    if (g?.failure) parts.push(notice("error", g.failure.reason, [g.failure.detail ? paragraph(g.failure.detail) : null,
      paragraph("Alternative: in a terminal, from the harness root, node bin/qa.js guardrails")]));
    if (!g) parts.push(paragraph("Reading the guardrails…", C.dim));
    else if (g.list) parts.push(...g.list.map((x) => this.rule(x)));
    if (g?.list) parts.push(this.form_());
    return v_flex().gap(8).children(parts);
  }

  // ---------------------------------------------------------------- sync

  syncView() {
    const s = sync();
    const again = button("qa-sync-plan", "Ask for the plan again", (_e, cx) => cx.spawn(async () => { await requestPlan(this.pr); }), { name: "sync" });
    if (!s) return v_flex().gap(10).child(paragraph("The plan has not been requested yet.", C.dim)).child(h_flex().child(again));
    if (s.phase === "asking") return paragraph("Reading the sync plan…", C.dim);
    if (s.phase === "running") return notice("info", "Syncing…", [paragraph("The CLI is sending the changes. Do not close the window.")]);
    if (!s.answered) {
      return v_flex().gap(10)
        .child(notice("error", s.reason ?? "The CLI did not answer", [s.detail ? paragraph(s.detail) : null,
          paragraph("Alternative: in a terminal, from the harness root, node bin/qa.js sync")]))
        .child(h_flex().child(again));
    }
    const d = s.data ?? {};
    const [tone, title] = SYNC[d.code] ?? (d.ok ? ["ok", "Done"] : ["error", `The CLI answered "${d.code ?? "no code"}"`]);
    const files = listOf(d.files);
    const commits = listOf(d.localCommits);
    const body = [
      d.message ? paragraph(d.message) : null,
      d.branch ? line("Branch", d.branch) : null,
      d.remote ? line("Remote", d.remote) : null,
      commits.length ? line("Commits", commits.join(" · ")) : null,
      d.link ? line("Link", d.link) : null,
      d.detail ? line("Detail", textOf(d.detail)) : null,
      d.retry ? line("Retry", textOf(d.retry)) : null,
      files.length ? v_flex().gap(2)
        .child(text(`${files.length} ${files.length === 1 ? "file" : "files"}`, 11, C.dim, 600))
        .children(files.slice(0, 40).map((a) => text(a, 12, C.muted)))
        .when(files.length > 40, (el) => el.child(text(`and ${files.length - 40} more`, 11, C.dim))) : null,
    ];
    const isPlan = d.code === "plan" && d.ok !== false;
    return v_flex().gap(10)
      .child(notice(tone, title, body))
      .when(isPlan, (el) => el
        .child(paragraph("Nothing has been sent yet. The sync only runs if you confirm it.", C.dim))
        .child(h_flex().gap(8)
          .child(button("qa-sync-confirm", "Confirm and sync", (_e, cx) => cx.spawn(async () => { await confirmSync(this.pr); }), { primary: true, name: "sync" }))
          .child(button("qa-sync-cancel", "Cancel", () => showTerminals()))))
      .when(!isPlan, (el) => el.child(h_flex().child(again)));
  }

  // ---------------------------------------------------------------- frame

  render(_cx) {
    const asked = shared("qaharness.view");
    const which = ["guardrails", "sync", "inbox", "dashboard"].includes(asked) ? asked : "map";
    if (which !== "inbox" && this.confirming) this.confirming = null; // leaving the inbox drops a half-done confirmation
    const cat = this.catalog;
    const T = {
      map: ["map", "How a ticket moves", `${cat?.map?.length ?? 0} steps in phases; each phase ends where the QA person decides.`],
      guardrails: ["shield", "Guardrails", "Rules the harness blocks, asks to confirm or checks."],
      sync: ["sync", "Sync the harness", "The plan first. Nothing is sent without your confirmation."],
      inbox: ["inbox", "Approval inbox", "Reports waiting for your decision and the ones already approved."],
      dashboard: ["dashboard", "Quality dashboard", "Reports, approvals and what the guardrails stopped, in one view."],
    }[which];
    // CLI answer to the last guardrail change: in a fixed strip, so the rows do not move.
    const m = which === "guardrails" ? guardrails()?.message : null;
    const ra = which === "inbox" ? approvalAnswer() : null;
    const footer = m ? notice(m.ok ? "ok" : "error", m.ok ? "Done" : "The change was not applied", [paragraph(m.text)])
      : ra ? notice(ra.ok ? "ok" : "error", ra.ok ? (ra.action === "approve" ? `${ra.ticket} approved` : `${ra.ticket} unapproved`) : `Could not ${ra.action} ${ra.ticket}`,
        [paragraph(ra.text), ra.detail ? paragraph(ra.detail, C.dim) : null])
      : null;
    const body = which === "sync" ? this.syncView()
      : which === "inbox" ? this.inboxView()
      : which === "guardrails" ? this.guardrailsView()
      : which === "dashboard" ? this.dashboardView()
      : !cat ? text("Could not read catalog.json at the harness root.", 12, C.dim) : this.map();
    return v_flex().id("qa-view").size_full().bg(C.panel)
      .child(h_flex().flex_none().h(56).px(16).gap(12).items_center().border_b(1).border_color(C.border)
        .child(icon(T[0], 20, C.blue))
        .child(v_flex().flex_1().min_w(0)
          .child(text(T[1], 15, C.white, 700))
          .child(text(T[2], 11, C.dim).truncate()))
        .child(button("qa-back", "Back to the terminals", () => showTerminals(), { name: "back" })))
      .child(v_flex().id("qa-view-body").flex_1().min_h(0).overflow_y_scrollbar().p(16).child(body))
      .when(Boolean(footer), (el) => el.child(div().flex_none().px(16).py(10).border_t(1).border_color(C.border).child(footer)));
  }
}
