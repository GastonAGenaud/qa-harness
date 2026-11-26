#!/usr/bin/env python3
"""Builds the three SVG diagrams in docs/diagrams/ from code, with the brand tokens.

Each SVG carries its own light and dark palette (prefers-color-scheme), so it reads on GitHub,
in the manual and in the presentation in either theme. Run: python3 tools/diagrams/build.py
"""
import json
import pathlib
from html import escape

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "diagrams"
TOKENS = json.loads((ROOT / "brand" / "tokens.json").read_text())
C = TOKENS["color"]
BLUE, VIOLET, CYAN = (C["brand"][k]["$value"] for k in ("blue", "violet", "cyan"))
GREEN = C["accent"]["accent"]["$value"]
AMBER = C["status"]["warning"]["$value"]
RED = C["status"]["critical"]["$value"]

STYLE = f"""
<style>
  .bg {{ fill: {C['base']['bg']['$value']}; }}
  .panel {{ fill: #ffffff; stroke: {C['base']['line']['$value']}; stroke-width: 1.5; }}
  .soft {{ fill: {C['base']['bg-alt']['$value']}; stroke: {C['base']['line']['$value']}; stroke-width: 1; }}
  .t {{ fill: {C['base']['ink']['$value']}; font-family: Manrope, system-ui, -apple-system, 'Segoe UI', sans-serif; }}
  .m {{ fill: {C['base']['muted']['$value']}; font-family: Manrope, system-ui, -apple-system, 'Segoe UI', sans-serif; }}
  .mono {{ font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; }}
  .h {{ font-weight: 800; }}
  .b {{ font-weight: 700; }}
  .edge {{ stroke: {C['base']['muted']['$value']}; stroke-width: 1.6; fill: none; }}
  .arrowhead {{ fill: {C['base']['muted']['$value']}; }}
  .onfill {{ fill: #ffffff; font-family: Manrope, system-ui, sans-serif; font-weight: 700; }}
  @media (prefers-color-scheme: dark) {{
    .bg {{ fill: {C['dark']['background']['$value']}; }}
    .panel {{ fill: {C['dark']['surface']['$value']}; stroke: {C['dark']['border']['$value']}; }}
    .soft {{ fill: {C['dark']['chrome']['$value']}; stroke: {C['dark']['border']['$value']}; }}
    .t {{ fill: {C['dark']['foreground']['$value']}; }}
    .m {{ fill: {C['dark']['muted']['$value']}; }}
    .edge {{ stroke: {C['dark']['dim']['$value']}; }}
    .arrowhead {{ fill: {C['dark']['dim']['$value']}; }}
  }}
</style>
<defs>
  <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
    <path d="M0,0 L10,5 L0,10 z" class="arrowhead"/>
  </marker>
  <linearGradient id="brand" x1="0" x2="1" y1="0" y2="0">
    <stop offset="0" stop-color="{BLUE}"/><stop offset="0.55" stop-color="{VIOLET}"/><stop offset="1" stop-color="{CYAN}"/>
  </linearGradient>
</defs>
"""


def text(x, y, s, cls="t", size=14, anchor="start", extra=""):
    return f'<text x="{x}" y="{y}" class="{cls}" font-size="{size}" text-anchor="{anchor}" {extra}>{escape(s)}</text>'


def box(x, y, w, h, cls="panel", r=14, stroke=None):
    s = f' style="stroke:{stroke};stroke-width:2"' if stroke else ""
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" class="{cls}"{s}/>'


def accent_bar(x, y, h, color):
    return f'<rect x="{x}" y="{y}" width="6" height="{h}" rx="3" fill="{color}"/>'


def pill(x, y, w, label, color, h=26):
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{h/2}" fill="{color}"/>'
            + text(x + w / 2, y + h / 2 + 5, label, "onfill", 12.5, "middle"))


def line(points, dashed=False, label=None, lx=None, ly=None, color=None):
    d = "M" + " L".join(f"{x},{y}" for x, y in points)
    style = ' stroke-dasharray="6 5"' if dashed else ""
    if color:
        style += f' style="stroke:{color}"'
    out = f'<path d="{d}" class="edge"{style} marker-end="url(#arrow)"/>'
    if label:
        out += text(lx, ly, label, "m", 12, "middle")
    return out


def svg(w, h, title, desc, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" '
            f'aria-labelledby="title desc"><title id="title">{escape(title)}</title><desc id="desc">{escape(desc)}</desc>'
            f'{STYLE}<rect width="{w}" height="{h}" rx="18" class="bg"/>{body}</svg>\n')


def header(title, subtitle):
    return (f'<rect x="32" y="30" width="44" height="6" rx="3" fill="url(#brand)"/>'
            + text(32, 66, title, "t h", 24) + text(32, 90, subtitle, "m", 14))


def architecture():
    b = [header("QA Harness · architecture", "One repo per project. The agent works; hooks decide; people approve; everything leaves a trace.")]
    # Layouts row
    b.append(box(32, 112, 1136, 92, "soft"))
    b.append(text(52, 140, "LAYOUTS", "m b", 12, extra='letter-spacing="1.5"'))
    for i, (name, sub, col) in enumerate([
        ("Herdr app", "mod + theme · map, inbox, dashboard", BLUE),
        ("tmux", "bin/terminal.sh · own server", VIOLET),
        ("Windows Terminal", "windows/*.cmd shortcuts", CYAN),
    ]):
        x = 52 + i * 372
        b.append(box(x, 150, 352, 42, "panel", 10))
        b.append(accent_bar(x, 150, 42, col))
        b.append(text(x + 18, 176, name, "t b", 15) + text(x + 334, 176, sub, "m", 12, "end"))
    # Agent
    b.append(box(32, 250, 330, 200, "panel"))
    b.append(accent_bar(32, 250, 200, BLUE))
    b.append(text(56, 282, "Agent session", "t h", 18))
    b.append(text(56, 306, "claude --agent <role>", "t mono", 13))
    for i, s in enumerate(["AGENTS.md · rules for any agent tool", ".claude/agents · 11 roles (personas)",
                           ".claude/skills · 21 skills", "Codex, Cursor, Gemini read AGENTS.md"]):
        b.append(text(56, 338 + i * 24, "• " + s, "m", 13))
    # Hooks
    b.append(box(412, 250, 360, 200, "panel"))
    b.append(accent_bar(412, 250, 200, VIOLET))
    b.append(text(436, 282, "Claude Code hooks", "t h", 18))
    for i, (ev, file, what, col) in enumerate([
        ("SessionStart", "session-start.js", "injects the compact context", CYAN),
        ("PreToolUse", "guard.js", "allow · block · ask to confirm", VIOLET),
        ("Stop", "end-of-turn.js", "validator on changed QA docs", BLUE),
    ]):
        y = 302 + i * 48
        b.append(pill(436, y, 118, ev, col))
        b.append(text(566, y + 12, file, "t mono", 12.5) + text(566, y + 29, what, "m", 12))
    # CLI
    b.append(box(822, 250, 346, 200, "panel"))
    b.append(accent_bar(822, 250, 200, CYAN))
    b.append(text(846, 282, "CLI", "t h", 18))
    b.append(text(890, 282, "node bin/qa.js", "t mono", 13))
    for i, s in enumerate(["init · doctor · context · status", "approve · unapprove  (people only)",
                           "guardrails on | off | add", "memory · runbook · kb", "log verify · metrics · sync",
                           "--json for the layouts"]):
        b.append(text(846, 312 + i * 22, s, "m mono" if i < 5 else "m", 12.5))
    # Data row
    stores = [
        ("catalog.json", ["areas, personas, skills", "ticket map + gates", "guardrail ids"], BLUE),
        ("Memory · 3 scopes", ["org: knowledge/ (versioned)", "project: project/memory/", "personal: ~/.config/qa-harness"], CYAN),
        ("Audit log", ["project/audit-log.jsonl", "each line chains the", "previous line's hash"], VIOLET),
        ("Approvals", ["investigations/<T>.md", ".approvals.json: sha256,", "who and when"], GREEN),
        ("repos/", ["project code", "edits gated by an", "approved report"], AMBER),
    ]
    for i, (name, lines_, col) in enumerate(stores):
        x = 32 + i * 230
        b.append(box(x, 500, 216, 118, "panel"))
        b.append(f'<rect x="{x}" y="500" width="216" height="6" rx="3" fill="{col}"/>')
        b.append(text(x + 16, 532, name, "t b", 15))
        for j, s in enumerate(lines_):
            b.append(text(x + 16, 556 + j * 20, s, "m", 12.5))
    # git hooks + sync
    b.append(box(32, 660, 700, 54, "soft", 12))
    b.append(text(52, 684, "Second layer · git hooks", "t b", 14))
    b.append(text(52, 703, "pre-commit · commit-msg · pre-push apply the same rules to any tool that runs git", "m", 12.5))
    b.append(box(752, 660, 416, 54, "soft", 12))
    b.append(text(772, 684, "sync → pull request", "t b", 14))
    b.append(text(772, 703, "harness improvements go upstream; project files never do", "m", 12.5))
    # Edges
    b.append(line([(197, 204), (197, 248)], label="opens a role", lx=245, ly=230))
    b.append(line([(995, 204), (995, 248)], dashed=True, label="reads --json", lx=1045, ly=230))
    b.append(line([(362, 350), (410, 350)]))
    b.append(text(386, 340, "every", "m", 11, "middle") + text(386, 372, "tool call", "m", 11, "middle"))
    b.append('<path d="M592,450 L592,472" class="edge"/><path d="M995,450 L995,472" class="edge"/>')
    b.append('<path d="M140,472 L1060,472" class="edge"/>')
    for x in (140, 370, 600, 830, 1060):
        b.append(line([(x, 472), (x, 497)]))
    b.append(text(796, 466, "hooks and CLI read and write plain files", "m", 12, "middle"))
    return svg(1200, 740, "QA Harness architecture",
               "Layouts open role sessions of the agent. Hooks inject context, guard every tool call and validate at the end of a turn. "
               "The CLI manages the catalog, memory in three scopes, the hash-chained audit log, approvals and sync. Git hooks are a second layer.",
               "".join(b))


def ticket_flow():
    steps = [
        ("Load context", "orchestrator", "load-context", "context of project, ticket, memory", None),
        ("Investigate", "investigator", "investigate-ticket", "investigations/DEMO-101.md", None),
        ("Approve the report", "human", None, "approve DEMO-101 · sha256, who, when", "gate"),
        ("Analyze", "qa-analyst", "design-test-cases", "DEMO-101-analysis.md · validator", None),
        ("Design cases", "test-designer", "design-test-cases", "DEMO-101-cases.md · RTM, coverage", None),
        ("Approve the cases", "human", None, "coverage and gaps reviewed", "gate"),
        ("Automate", "automation-engineer", "automate-test-case", "ticket branch + run", None),
        ("Integrate", "ci-cd", "review-pipeline", "validation build", None),
        ("Commit, push, PR", "human", None, "nothing is published unconfirmed", "gate"),
        ("Close", "admin", "log-hours", "ticket summary + hours proposal", None),
    ]
    colors = {"orchestrator": BLUE, "investigator": CYAN, "qa-analyst": "#5fb0f5", "test-designer": "#a283e0",
              "automation-engineer": VIOLET, "ci-cd": "#0a9aa2", "admin": AMBER, "human": GREEN}
    b = [header("Ticket flow · the catalog map", "Phases of agent work, each ending in a human gate. The hook keeps code closed until the report is approved.")]
    # Three phases laid out as rows
    rows = [steps[0:3], steps[3:6], steps[6:10]]
    phase_names = ["Phase 1 · understand", "Phase 2 · specify", "Phase 3 · deliver"]
    y = 120
    n = 0
    for r, row in enumerate(rows):
        b.append(box(32, y, 1136, 150, "soft"))
        b.append(text(52, y + 26, phase_names[r].upper(), "m b", 12, extra='letter-spacing="1.5"'))
        x = 52
        width = 255
        gap = 26
        for i, (name, persona, skill, produces, kind) in enumerate(row):
            n += 1
            col = colors[persona]
            if kind == "gate":
                b.append(box(x, y + 40, width, 92, "panel", 14, stroke=GREEN))
                b.append(f'<path d="M{x+20},{y+66} l8,-12 l8,12 l-8,12 z" fill="{GREEN}"/>')
                b.append(text(x + 40, y + 70, f"{n}. {name}", "t b", 15))
                b.append(text(x + 20, y + 96, "HUMAN GATE", "m b", 11.5, extra=f'style="fill:{GREEN}" letter-spacing="1.2"'))
                b.append(text(x + 20, y + 118, produces, "m", 12))
            else:
                b.append(box(x, y + 40, width, 92, "panel", 14))
                b.append(f'<circle cx="{x+26}" cy="{y+66}" r="8" fill="{col}"/>')
                b.append(text(x + 42, y + 71, f"{n}. {name}", "t b", 15))
                b.append(text(x + 20, y + 96, f"{persona} · {skill}", "m mono", 11.5))
                b.append(text(x + 20, y + 118, produces, "m", 12))
            if i < len(row) - 1:
                b.append(line([(x + width + 2, y + 86), (x + width + gap - 2, y + 86)]))
            x += width + gap
        if r < 2:
            b.append(line([(1100, y + 132), (1100, y + 150), (180, y + 150), (180, y + 168)], dashed=True))
        y += 172
    b.append(text(32, y + 14, "The orchestrator delegates each step to its subagent and stops at every gate. "
                  "Status and position per ticket: node bin/qa.js status --json · map --json", "m", 13))
    return svg(1200, y + 40, "Ticket flow with human gates",
               "Ten steps from the catalog map in three phases. Steps 3, 6 and 9 are human gates: approve the report, approve the cases, "
               "confirm commit, push and PR.", "".join(b))


def guardrail_cycle():
    b = [header("Guardrail cycle", "The agent tries; the hook decides; a person confirms when needed; the audit log keeps the trace.")]
    # Nodes
    nodes = {
        "agent": (60, 150, 250, 110, BLUE, "1 · Agent tries", ["Edit, Write, Bash or a", "connector (MCP) call"]),
        "hook": (420, 150, 300, 110, VIOLET, "2 · guard.js decides", ["PreToolUse: rules from catalog.json", "+ project on/off + custom rules"]),
        "allow": (840, 120, 290, 76, GREEN, "Allow", ["no rule matched"]),
        "confirm": (840, 216, 290, 76, AMBER, "Ask to confirm", ["external writes: tickets, hours"]),
        "block": (840, 312, 290, 76, RED, "Block + explain why", ["no approved report, skipped test…"]),
        "log": (420, 360, 300, 110, CYAN, "3 · Audit log", ["project/audit-log.jsonl", "type, rule, tool, ticket; hash chain"]),
        "person": (60, 360, 250, 110, GREEN, "Person", ["approves reports, toggles", "guardrails, answers prompts"]),
    }
    for key, (x, y, w, h, col, title, lines_) in nodes.items():
        b.append(box(x, y, w, h, "panel"))
        b.append(accent_bar(x, y, h, col))
        b.append(text(x + 22, y + 30, title, "t b", 16))
        for j, s in enumerate(lines_):
            b.append(text(x + 22, y + 54 + j * 20, s, "m", 12.5))
    b.append(line([(310, 205), (418, 205)], label="tool call", lx=364, ly=196))
    b.append(line([(720, 190), (838, 158)]))
    b.append(line([(720, 205), (838, 254)]))
    b.append(line([(720, 222), (838, 350)]))
    b.append(line([(985, 388), (985, 415), (722, 415)], label="block / confirm", lx=905, ly=432))
    b.append(line([(840, 256), (790, 256), (790, 520), (185, 520), (185, 472)], dashed=True, label="the person answers", lx=490, ly=512))
    b.append(line([(185, 360), (185, 262)], dashed=True, label="node bin/qa.js approve · guardrails on|off", lx=330, ly=320))
    b.append(line([(420, 415), (312, 415)], dashed=True, label="log verify · metrics", lx=366, ly=406))
    b.append(text(60, 568, "The agent cannot approve, edit the audit log, read API keys or change guardrails: those are rules too "
                  "(human-approval, protected-audit-log, protected-secrets, protected-guardrails).", "m", 13))
    return svg(1200, 600, "Guardrail cycle",
               "The agent attempts a tool call. guard.js evaluates rules and allows, asks for confirmation or blocks. "
               "Blocks and confirmations are appended to the hash-chained audit log. The person approves reports and toggles guardrails.",
               "".join(b))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name, fn in [("architecture", architecture), ("ticket-flow", ticket_flow), ("guardrail-cycle", guardrail_cycle)]:
        (OUT / f"{name}.svg").write_text(fn())
        print(f"docs/diagrams/{name}.svg")
