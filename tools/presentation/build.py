#!/usr/bin/env python3
"""Build the QA Harness presentation page from catalog.json, brand/tokens.json and docs/diagrams/.

Usage: build.py <output-folder> [--posters [slug ...]]

Writes <output-folder>/index.html (one self-contained page), copies the diagrams and The Virginia mark into
<output-folder>/img/. Screenshots in img/ and videos in demos/ are included only if their files exist at build time.
--posters regenerates the .jpg poster of the given videos (or all of them) from the frame with the most detail,
sampled every half second. Needs ffmpeg and Pillow (tools/demos/pylibs).
"""
import html
import json
import re
import shutil
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CAT = json.loads((ROOT / "catalog.json").read_text(encoding="utf8"))
TOK = json.loads((ROOT / "brand" / "tokens.json").read_text(encoding="utf8"))
e = html.escape

ARGS = [a for a in sys.argv[1:] if a != "--posters"]
if not ARGS:
    sys.exit(__doc__)
OUT = Path(ARGS[0])
IMG = OUT / "img"
DEMOS = OUT / "demos"

SKILL = {s["id"]: s for s in CAT["skills"]}
PERSONA = {p["id"]: p for p in CAT["personas"]}
AREA = {a["id"]: a for a in CAT["areas"]}
VIDEOS = {}  # videos included in the page: slug -> file info

POSTER_OWN = {"11-map"}  # made by tools/demos/map_video.py


# ---------- video files ----------

def mp4_info(path):
    """Duration, size and dimensions read from the mvhd and tkhd boxes."""
    d = path.read_bytes()
    info = {"kb": len(d) / 1024, "sec": 0.0, "w": 1280, "h": 720}
    i = d.find(b"mvhd")
    if i > 0:
        scale, dur = struct.unpack(">IQ", d[i + 24:i + 36]) if d[i + 4] == 1 else struct.unpack(">II", d[i + 16:i + 24])
        info["sec"] = dur / scale if scale else 0.0
    j = d.find(b"tkhd")
    while j > 0:
        o = j + (92 if d[j + 4] == 1 else 80)
        w, h = (v >> 16 for v in struct.unpack(">II", d[o:o + 8]))
        if w and h:
            info["w"], info["h"] = w, h
            break
        j = d.find(b"tkhd", j + 4)
    return info


def posters(slugs):
    import subprocess
    import tempfile
    sys.path.insert(0, str(ROOT / "tools" / "demos" / "pylibs"))
    from PIL import Image, ImageFilter, ImageStat
    for mp4 in sorted(DEMOS.glob("*.mp4")):
        if mp4.stem in POSTER_OWN or (slugs and mp4.stem not in slugs):
            continue
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(["ffmpeg", "-v", "error", "-i", str(mp4), "-vf", "fps=2", str(Path(tmp) / "f%04d.png")], check=True)
            best, score, sec = None, -1.0, 0.0
            for n, frame in enumerate(sorted(Path(tmp).glob("*.png"))):
                edges = Image.open(frame).convert("L").filter(ImageFilter.FIND_EDGES).point(lambda v: 255 if v > 40 else 0)
                s = ImageStat.Stat(edges).sum[0]
                if s > score * 1.01:  # among near-identical frames, keep the first
                    best, score, sec = frame, s, n / 2
            if best:
                Image.open(best).convert("RGB").save(mp4.with_suffix(".jpg"), quality=82, optimize=True, progressive=True)
                print(f"poster {mp4.stem}.jpg: frame at {sec:.1f}s")


if "--posters" in sys.argv:
    posters(ARGS[1:])


# ---------- pieces ----------

# Commands that switch off, remove, delete or close something: shown without a Copy button.
BY_HAND = (
    (re.compile(r"\bguardrails\s+(off|remove)\b"), "switches a rule off: type it by hand"),
    (re.compile(r"\b(git-hooks\s+remove|sandbox\s+disable)\b"), "removes a protection layer: type it by hand"),
    (re.compile(r"\bunapprove\b"), "withdraws an approval: type it by hand"),
    (re.compile(r"(^|\s)rm\s+-"), "deletes a folder: type it by hand"),
    (re.compile(r"\sclose\s*$"), "closes the layout: type it by hand"),
)


def split_comment(line):
    quote = None
    for i, c in enumerate(line):
        if quote:
            quote = None if c == quote else quote
        elif c in "\"'":
            quote = c
        elif c == "#" and (i == 0 or line[i - 1].isspace()):
            return line[:i].rstrip(), line[i + 1:].strip()
    return line.rstrip(), ""


def cmd(text):
    """Command block: one row and one button per command. A line ending in \\ continues on the next one."""
    rows, lines, i = [], text.split("\n"), 0
    while i < len(lines):
        block = [lines[i]]
        while block[-1].rstrip().endswith("\\") and i + 1 < len(lines):
            i += 1
            block.append(lines[i])
        i += 1
        block[-1], note = split_comment(block[-1])
        shown = "\n".join(block).strip("\n")
        paste = " ".join(l.strip().rstrip("\\").strip() for l in block).strip()
        if not paste:
            if note:
                rows.append(f'<div class="cl"><p class="note"># {e(note)}</p></div>')
            continue
        button = f'<button type="button" class="copy" data-copy="{e(paste)}" aria-label="Copy: {e(paste)}">Copy</button>'
        for pattern, warning in BY_HAND:
            if pattern.search(paste):
                button, note = "", "; ".join(x for x in (note, warning) if x)
                break
        note = f'<p class="note"># {e(note)}</p>' if note else ""
        # each word in its own box: lines wrap at spaces, not at hyphens
        words = re.sub(r"\S+", lambda m: f'<span class="t">{e(m.group())}</span>', shown)
        rows.append(f'<div class="cl"><pre><code>{words}</code></pre>{button}{note}</div>')
    return f'<div class="cmd">{"".join(rows)}</div>'


def video(slug, title, text):
    mp4 = DEMOS / f"{slug}.mp4"
    if not mp4.exists():
        return ""
    v = VIDEOS[slug] = mp4_info(mp4)
    poster = f' poster="demos/{slug}.jpg"' if mp4.with_suffix(".jpg").exists() else ""
    mins = f' <span class="dur">{int(v["sec"] // 60)}:{int(v["sec"] % 60):02d}</span>' if v["sec"] else ""
    return f"""<figure class="demo">
  <div class="vid" style="aspect-ratio: {v['w']} / {v['h']}">
    <video controls preload="none" playsinline{poster} src="demos/{slug}.mp4" width="{v['w']}" height="{v['h']}" aria-label="{e(title)}"></video>
    <button type="button" class="play" hidden aria-label="Play: {e(title)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.2v13.6L19.5 12z"/></svg></button>
  </div>
  <figcaption><strong>{e(title)}.</strong>{mins} {e(text)}</figcaption>
</figure>"""


def img_size(path):
    """Width and height of a PNG or SVG, for the img attributes."""
    if path.suffix == ".png":
        w, h = struct.unpack(">II", path.read_bytes()[16:24])
        return w, h
    m = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', path.read_text(encoding="utf8")[:600])
    return (int(float(m[1])), int(float(m[2]))) if m else (1200, 700)


def shot(file, alt, title, text, wide=False, diagram=False):
    """Click-to-enlarge figure. Empty when the image is not in img/."""
    path = IMG / file
    if not path.exists():
        return ""
    w, h = img_size(path)
    return f"""<figure class="shot{' wide' if wide else ''}{' diagram' if diagram else ''}">
  <button type="button" class="zoom" data-title="{e(title)}" aria-haspopup="dialog" aria-label="Enlarge: {e(title)}"><img src="img/{file}" alt="{e(alt)}" width="{w}" height="{h}"{'' if diagram else ' loading="lazy"'}><span class="lens" aria-hidden="true">Enlarge</span></button>
  <figcaption><strong>{e(title)}.</strong> {text}</figcaption>
</figure>"""


def two(a, b):
    return f'<div class="two">{a}{b}</div>' if a and b else a or b


def md(text):
    return re.sub(r"`([^`]+)`", r"<code>\1</code>", e(text))


def swatch(color):
    color = color if re.fullmatch(r"#[0-9A-Fa-f]{3,8}", color or "") else "transparent"
    return f'<i class="sw" style="--sw:{color}"></i>'


def chips(ids):
    return "".join(f"<li>{e(SKILL[s]['name'])}</li>" for s in ids if s in SKILL)


def role_card(p, area=None):
    primary = p["type"] == "primary"
    team = [PERSONA[i] for i in p.get("subagents") or [] if i in PERSONA]
    extra = ""
    if team:
        items = "".join(f"<li>{swatch(s.get('color'))}{e(s['name'])}</li>" for s in team)
        extra += f'<div class="group"><p class="lbl">Team</p><ul class="chips">{items}</ul></div>'
    if p.get("presets"):
        items = "".join(f'<li><code>{e(x["id"])}</code> {e(x["name"])}</li>' for x in p["presets"])
        extra += f'<div class="group"><p class="lbl">Presets</p><ul class="presets">{items}</ul></div>'
    opens = f'<dt>Opens</dt><dd><code>claude --agent {e(p["id"])}</code></dd>' if primary else '<dt>Runs</dt><dd>as a subagent</dd>'
    kicker = f'<p class="area-k"><b>{e(area["name"])}</b> {e(area["description"])}</p>' if area else ""
    return f"""<article class="role" style="--rol: {e(p.get('color') or 'var(--blue)')}">
  {kicker}<h4>{swatch(p.get('color'))}{e(p['name'])} <span class="kind">{'primary' if primary else 'subagent'}</span></h4>
  <p class="prop">{e(p['purpose'])}</p>
  <dl>
    <dt>Use when</dt><dd>{e(p['useWhen'])}</dd>
    <dt>Delivers</dt><dd>{e(' · '.join(p['outputs']))}</dd>
    <dt>May</dt><dd>{e(p['permissions'])}</dd>
    {opens}
  </dl>
  <div class="group"><p class="lbl">Skills</p><ul class="chips">{chips(p['skills'])}</ul></div>{extra}
</article>"""


def roles_html():
    """Areas with several personas get their own block; one-persona areas share a grid, labeled per card."""
    blocks, single = [], []
    for a in CAT["areas"]:
        people = [p for p in CAT["personas"] if p["area"] == a["id"]]
        if len(people) == 1:
            single.append(role_card(people[0], a))
        elif people:
            blocks.append(f"""<div class="area">
  <div class="area-head"><h3>{e(a['name'])}</h3><p>{e(a['description'])}</p></div>
  <div class="roles">{''.join(role_card(p) for p in people)}</div>
</div>""")
    if single:
        blocks.append(f"""<div class="area">
  <div class="area-head"><h3>Other areas</h3><p>One primary role each. They never edit project code.</p></div>
  <div class="roles">{''.join(single)}</div>
</div>""")
    return "".join(blocks)


def skills_html():
    return "".join(
        f'<li><div class="sk"><strong>{e(s["name"])}</strong><code>{e(s["id"])}</code></div>'
        f'<p>{e(s["summary"])}</p><p class="ask">&ldquo;{e(s["askLike"])}&rdquo;</p></li>'
        for s in CAT["skills"])


def map_phases():
    """Steps grouped in phases: a phase ends at a human gate; steps after the last gate close the last phase."""
    last_gate = max((s["step"] for s in CAT["map"] if s["persona"] == "human"), default=0)
    phases = [[]]
    for s in CAT["map"]:
        phases[-1].append(s)
        if s["persona"] == "human" and s["step"] != last_gate:
            phases.append([])
    return [p for p in phases if p]


def map_html():
    """The ticket flow in phases: each phase ends in a gate where the QA person decides."""
    phases = map_phases()
    blocks = []
    for n, phase in enumerate(phases, 1):
        nodes = []
        for s in phase:
            human = s["persona"] == "human"
            who, color = ("The QA person decides", "var(--violet)") if human else (
                PERSONA[s["persona"]]["name"], PERSONA[s["persona"]].get("color", "var(--blue)"))
            skill = f'<p class="skill">/{e(s["skill"])}</p>' if s.get("skill") else ""
            produces = f'<p class="produces">{md(s["produces"])}</p>' if s.get("produces") else ""
            control = f'<p class="control">{e(s["control"])}</p>' if s.get("control") else ""
            nodes.append(f"""<li class="{'gate' if human else 'step'}" style="--rol: {color}">
  <p class="head"><span class="n">{s['step']}</span><b>{e(s['name'])}</b></p>
  <p class="who">{e(who)}</p>{skill}{produces}{control}
</li>""")
        blocks.append(f'<div class="phase"><p class="phase-n">Phase {n}</p><ol class="flow">{"".join(nodes)}</ol></div>')
    return '<div class="map">' + '<p class="next">If the person approves, the next phase starts</p>'.join(blocks) + "</div>"


def guardrails_html():
    def effect(g):
        a = g["applies"]
        cls = "stop" if a == "block" else "gate" if a == "confirm" else "neutral"
        fixed = ' <span class="pill neutral">fixed</span>' if g.get("fixed") else ""
        return f'<span class="pill {cls}">{e(a)}</span>{fixed}'
    rows = "".join(
        f'<tr><th scope="row">{e(g["rule"])}<code class="gid">{e(g["id"])}</code></th><td>{md(g["detail"])}</td><td>{effect(g)}</td></tr>'
        for g in CAT["guardrails"])
    return ('<div class="table stack"><table><thead><tr><th>Rule</th><th>What it covers</th><th>Effect</th></tr></thead>'
            f'<tbody>{rows}</tbody></table></div>')


def roadmap_html():
    """docs/ROADMAP.md as two lists: each "## Heading" with its "- **Item.** text" bullets."""
    path = ROOT / "docs" / "ROADMAP.md"
    if not path.exists():
        return ""
    groups, current = [], None
    for line in path.read_text(encoding="utf8").splitlines():
        if line.startswith("## "):
            current = (line[3:].strip(), [])
            groups.append(current)
        elif current and line.startswith("- "):
            m = re.match(r"- \*\*(.+?)\*\*\s*(.*)", line)
            title, text = (m[1], m[2]) if m else ("", line[2:])
            current[1].append(f"<li><strong>{md(title)}</strong> {md(text)}</li>" if title else f"<li>{md(text)}</li>")
    cols = "".join(
        f'<div class="{"done" if t.lower() == "done" else "todo"}"><h3>{e(t)}</h3><ul>{"".join(items)}</ul></div>'
        for t, items in groups if items)
    return f'<div class="roadmap">{cols}</div>' if cols else ""


# ---------- styles ----------

C = TOK["color"]
v = lambda group, key: C[group][key]["$value"]  # noqa: E731
LIGHT = {
    "blue": v("brand", "blue"), "violet": v("brand", "violet"), "cyan": v("brand", "cyan"), "green": v("accent", "accent"),
    "bg": v("base", "bg"), "bg-alt": v("base", "bg-alt"), "surface": v("base", "surface"), "ink": v("base", "ink"),
    "ink-2": v("base", "ink-2"), "muted": v("base", "muted"), "line": v("base", "line"),
    "link": v("tint", "blue-dark"), "accent-ink": v("tint", "violet-dark"), "on-accent": "#ffffff", "focus": v("brand", "blue"),
    "gate-bg": "#f1ecfa", "gate-line": v("brand", "violet"), "gate-ink": v("tint", "violet-dark"), "info-bg": "#e7f2fd",
    "code-bg": v("dark", "background"), "code-fg": v("dark", "foreground"), "code-muted": v("dark", "dim"), "code-line": v("dark", "border"),
    "code-btn": v("dark", "raised"), "code-btn-line": v("dark", "border"), "code-btn-hover": v("dark", "hover"), "code-ok": v("accent", "accent"),
    "ok": "#1d7a55", "ok-bg": "#e3f5ed", "stop": "#b3302b", "stop-bg": "#fbe9e8",
    "shadow": "rgba(36, 36, 36, .12)", "scrim": "rgba(20, 20, 22, .82)",
}
DARK = dict(LIGHT, **{
    "bg": v("dark", "background"), "bg-alt": v("dark", "chrome"), "surface": v("dark", "surface"), "ink": v("dark", "foreground"),
    "ink-2": v("dark", "muted"), "muted": v("dark", "muted"), "line": v("dark", "border"),
    "link": v("tint", "blue-light"), "accent-ink": v("tint", "violet-light"), "on-accent": v("dark", "canvas"), "focus": v("tint", "cyan-light"),
    "gate-bg": v("dark", "selected"), "gate-line": v("tint", "violet-light"), "gate-ink": "#cdb9f2", "info-bg": "#17304a",
    "code-bg": v("dark", "canvas"), "ok": v("accent", "accent"), "ok-bg": "#16352a", "stop": "#f2908b", "stop-bg": "#3d1b1a",
    "shadow": "rgba(0, 0, 0, .5)", "scrim": "rgba(8, 8, 10, .88)",
})


def tokens(t):
    return " ".join(f"--{k}: {val};" for k, val in t.items())


CSS = """
:root { %(light)s
  --sans: "Manrope", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --mono: ui-monospace, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace;
  --grad: linear-gradient(100deg, var(--blue) 0%%, var(--violet) 55%%, var(--cyan) 100%%);
  color-scheme: light;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { %(dark)s color-scheme: dark; } }
:root[data-theme="dark"] { %(dark)s color-scheme: dark; }
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%%; }
body { margin: 0; background: var(--bg); color: var(--ink); font-family: var(--sans); font-size: 16px; line-height: 1.6; overflow-x: clip; }
.wrap { max-width: 1120px; margin-inline: auto; padding-inline: max(16px, env(safe-area-inset-left, 0px)) max(16px, env(safe-area-inset-right, 0px)); }
@media (min-width: 700px) { .wrap { padding-inline: 28px; } }
h1, h2, h3, h4 { text-wrap: balance; margin: 0; line-height: 1.2; }
p { margin: 0; }
a { color: var(--link); }
button { font: inherit; color: inherit; }
code { font-family: var(--mono); font-size: .86em; overflow-wrap: anywhere; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%%); white-space: nowrap; }

/* Hero: brand stripe, mark, title, lead and the counts read from the catalog. */
.hero { position: relative; padding-block: 2.75rem 2.5rem; background: var(--bg-alt); border-bottom: 1px solid var(--line); }
.hero::before { content: ""; position: absolute; inset: 0 0 auto; height: 6px; background: var(--grad); }
.hero .wrap { display: grid; gap: 1.1rem; }
.brand { display: flex; align-items: center; gap: .8rem; }
.brand img { width: 52px; height: 52px; }
.brand p { font-size: .86rem; color: var(--muted); font-weight: 600; line-height: 1.35; }
.brand b { display: block; color: var(--ink); font-size: 1rem; font-weight: 800; }
.hero h1 { font-size: clamp(2.1rem, 6vw, 3.6rem); font-weight: 800; letter-spacing: -.02em; max-width: 18ch; }
.grad { background: var(--grad); -webkit-background-clip: text; background-clip: text; color: transparent; }
.hero .lead { max-width: 64ch; font-size: 1.1rem; color: var(--ink-2); }
.counts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%%, 9.5rem), 1fr)); gap: .75rem; margin: .6rem 0 0; padding: 0; list-style: none; font-variant-numeric: tabular-nums; }
.counts li { padding: .8rem 1rem; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; color: var(--muted); font-size: .88rem; font-weight: 600; line-height: 1.3; }
.counts b { display: block; font-size: 1.9rem; font-weight: 800; color: var(--ink); line-height: 1.15; }
.ctas { display: flex; flex-wrap: wrap; gap: .6rem; margin-top: .4rem; }
.btn { display: inline-block; padding: .55rem 1.1rem; border-radius: 999px; font-weight: 700; font-size: .92rem; text-decoration: none; border: 1px solid var(--line); color: var(--ink); background: var(--surface); }
.btn.primary { background: var(--blue); border-color: var(--blue); color: #fff; }

/* Sticky index: one strip that scrolls within itself when it does not fit. */
nav.toc { position: sticky; top: 0; z-index: 5; background: color-mix(in srgb, var(--bg) 92%%, transparent); backdrop-filter: blur(8px); border-bottom: 1px solid var(--line); }
nav.toc ul { display: flex; gap: .15rem; list-style: none; margin: 0 -.5rem; padding: .5rem 0; overflow-x: auto; scrollbar-width: none; font-size: .82rem; font-weight: 700; }
nav.toc ul::-webkit-scrollbar { display: none; }
nav.toc a { display: block; white-space: nowrap; text-decoration: none; color: var(--ink-2); padding: .3rem .65rem; border-radius: 999px; }
nav.toc a:hover { background: var(--info-bg); }
nav.toc a[aria-current] { background: var(--ink); color: var(--bg); }
nav.toc a:focus-visible { outline-offset: -3px; }

main { display: grid; gap: 4.5rem; padding-block: 3.5rem 4.5rem; }
section.block { display: grid; gap: 1.5rem; scroll-margin-top: 4rem; min-width: 0; }
section.block > * { min-width: 0; }
.block > h2 { font-size: clamp(1.5rem, 3.4vw, 2rem); font-weight: 800; letter-spacing: -.01em; }
.block > h2::before { content: ""; display: block; width: 44px; height: 4px; border-radius: 4px; background: var(--grad); margin-bottom: .8rem; }
.block > h2 + p.sub { color: var(--muted); max-width: 70ch; font-size: 1.05rem; margin-top: -.6rem; }
.block h3 { font-size: 1.12rem; font-weight: 800; }
.text { display: grid; gap: .9rem; max-width: 70ch; min-width: 0; }
.text > * { min-width: 0; }
.text p, .text li { color: var(--ink-2); }
.text ul { margin: 0; padding-left: 1.2rem; display: grid; gap: .4rem; }
.two { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 2rem; align-items: start; }
.two > * { min-width: 0; }
.two > .text { max-width: none; }
@media (max-width: 860px) { .two { grid-template-columns: minmax(0, 1fr); } }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%%, 240px), 1fr)); gap: 1rem; }
.card { padding: 1.1rem 1.2rem; background: var(--surface); border: 1px solid var(--line); border-radius: 14px; display: grid; gap: .45rem; align-content: start; }
.card h3 { font-size: 1.02rem; }
.card p { color: var(--muted); font-size: .94rem; }

/* Commands: one row per command, the button in its own column and the text wrapping. */
.cmd { background: var(--code-bg); color: var(--code-fg); border-radius: 12px; min-width: 0; border: 1px solid var(--code-line); }
.cl { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .2rem .75rem; align-items: start; padding: .6rem .6rem .6rem 1rem; }
.cl + .cl { border-top: 1px solid var(--code-line); }
.cl pre { grid-column: 1; margin: 0; padding: .2rem 0; font-family: var(--mono); font-size: .84rem; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.cl pre code { font-size: 1em; }
.cl .t { display: inline-block; max-width: 100%%; vertical-align: top; white-space: pre-wrap; overflow-wrap: anywhere; }
.cl .note { grid-column: 1 / -1; font-family: var(--mono); font-size: .76rem; line-height: 1.5; color: var(--code-muted); overflow-wrap: anywhere; }
.copy { grid-column: 2; font-weight: 700; font-size: .72rem; min-width: 4.4rem; text-align: center; color: var(--code-fg); background: var(--code-btn); border: 1px solid var(--code-btn-line); border-radius: 6px; padding: .32rem .55rem; cursor: pointer; }
.copy:hover { background: var(--code-btn-hover); }
.copy.ok { border-color: var(--code-ok); color: var(--code-ok); }
.steps { display: grid; gap: 1.1rem; counter-reset: st; list-style: none; margin: 0; padding: 0; }
.steps > li { display: grid; gap: .45rem; min-width: 0; }
.steps > li > p:first-child { font-weight: 700; }
.steps > li > p:first-child::before { counter-increment: st; content: counter(st) ". "; color: var(--blue); }

/* Diagrams, screenshots and videos */
figure { margin: 0; }
figure.demo, figure.shot { display: grid; gap: .6rem; align-content: start; min-width: 0; }
.diagram .zoom { background: var(--bg); }
.vid { position: relative; max-width: 100%%; background: var(--code-bg); border-radius: 12px; border: 1px solid var(--line); overflow: hidden; }
.vid video { display: block; width: 100%%; height: 100%%; }
.play { position: absolute; inset: 0; margin: auto; width: clamp(56px, 16%%, 84px); aspect-ratio: 1; display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%%; cursor: pointer; background: #fff; color: var(--blue); box-shadow: 0 0 0 8px rgba(36, 36, 36, .45); }
.play[hidden] { display: none; }
.play svg { width: 52%%; height: 52%%; fill: currentColor; }
figcaption { font-size: .88rem; color: var(--muted); }
figcaption strong { color: var(--ink); }
.dur { font-variant-numeric: tabular-nums; }
.gallery { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%%, 320px), 1fr)); gap: 1.5rem; }
.gallery .wide { grid-column: 1 / -1; }
.videos { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%%, 420px), 1fr)); gap: 1.5rem; }
.zoom { position: relative; display: block; width: 100%%; padding: 0; background: var(--code-bg); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; cursor: zoom-in; }
.zoom img { display: block; width: 100%%; height: auto; }
.lens { position: absolute; right: .5rem; bottom: .5rem; font-size: .72rem; font-weight: 700; padding: .2rem .65rem; border-radius: 999px; background: var(--surface); color: var(--ink); border: 1px solid var(--line); }
.zoom:hover, .zoom:focus-visible { border-color: var(--blue); }
dialog.viewer { width: min(96vw, 1400px); max-width: none; max-height: 94vh; padding: 0; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); color: var(--ink); overflow: hidden; }
dialog.viewer[open] { display: grid; grid-template-rows: auto minmax(0, 1fr); }
dialog.viewer::backdrop { background: var(--scrim); }
.viewer-top { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding: .6rem .7rem .6rem 1rem; border-bottom: 1px solid var(--line); }
.viewer-top p { font-weight: 800; }
.viewer-top button { font-size: .82rem; font-weight: 700; padding: .35rem .85rem; border-radius: 999px; border: 1px solid var(--line); background: var(--bg); cursor: pointer; }
.viewer-img { overflow: auto; background: var(--bg); }
.viewer-img img { display: block; width: max(100%%, 900px); max-width: none; height: auto; }

/* Tables */
.table { overflow-x: auto; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
table { border-collapse: collapse; width: 100%%; font-size: .92rem; }
th, td { text-align: left; padding: .7rem .9rem; border-bottom: 1px solid var(--line); vertical-align: top; }
thead th { font-size: .72rem; letter-spacing: .09em; text-transform: uppercase; color: var(--muted); font-weight: 800; }
tbody tr:last-child > * { border-bottom: 0; }
tbody th { font-weight: 700; }
td { color: var(--ink-2); }
.gid { display: block; font-weight: 500; font-size: .76rem; color: var(--muted); margin-top: .15rem; }
.table.stack tbody th { width: 30%%; }
.table.stack td:last-child { width: 1%%; white-space: nowrap; }
.pill { display: inline-block; font-size: .76rem; font-weight: 800; line-height: 1.35; padding: .15rem .6rem; border-radius: 999px; }
.pill.stop { background: var(--stop-bg); color: var(--stop); }
.pill.gate { background: var(--gate-bg); color: var(--gate-ink); }
.pill.ok { background: var(--ok-bg); color: var(--ok); }
.pill.neutral { background: var(--bg); color: var(--muted); border: 1px solid var(--line); }
@media (max-width: 640px) {
  .table.stack thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%%); }
  .table.stack table, .table.stack tbody { display: block; }
  .table.stack tr { display: grid; gap: .35rem; padding: .8rem .9rem; border-bottom: 1px solid var(--line); }
  .table.stack tr:last-child { border-bottom: 0; }
  .table.stack tbody th, .table.stack td, .table.stack td:last-child { display: block; width: auto; padding: 0; border: 0; white-space: normal; }
}

/* Two failure modes */
.fails { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%%, 340px), 1fr)); gap: 1.25rem; }
.fails > div { padding: 1.2rem 1.3rem; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); display: grid; gap: .6rem; align-content: start; }
.fails .risk { color: var(--muted); }
.fails ul { margin: 0; padding: 0; list-style: none; display: grid; gap: .55rem; }
.fails li { padding-left: 1.5rem; position: relative; color: var(--ink-2); font-size: .94rem; }
.fails li::before { content: "\\2713"; position: absolute; left: 0; color: var(--ok); font-weight: 800; }
.fails li b { color: var(--ink); }

/* Roles: one block per area with its personas. */
.area { display: grid; gap: .8rem; }
.area + .area { margin-top: .6rem; }
.area-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: .2rem 1rem; }
.area-head p { color: var(--muted); font-size: .94rem; }
.area-k { display: grid; font-size: .8rem; color: var(--muted); line-height: 1.4; }
.area-k b { font-size: .68rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: var(--accent-ink); }
.roles { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%%, 300px), 1fr)); gap: 1rem; }
.role { background: var(--surface); border: 1px solid var(--line); border-top: 4px solid var(--rol); border-radius: 14px; padding: 1rem 1.15rem 1.15rem; display: grid; gap: .7rem; align-content: start; min-width: 0; }
.role h4 { font-size: 1.08rem; font-weight: 800; }
.kind { font-size: .68rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin-left: .3rem; }
.prop { font-weight: 600; color: var(--ink-2); font-size: .95rem; }
.role dl { margin: 0; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .3rem .8rem; font-size: .85rem; }
.role dt { color: var(--muted); font-weight: 700; }
.role dd { margin: 0; overflow-wrap: anywhere; color: var(--ink-2); }
.sw { display: inline-block; width: .8em; height: .8em; border-radius: 3px; margin-right: .45em; border: 1px solid var(--line); background: var(--sw); vertical-align: -.02em; }
.group { display: grid; gap: .4rem; padding-top: .7rem; border-top: 1px solid var(--line); }
.lbl { font-size: .68rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.chips { display: flex; flex-wrap: wrap; gap: .35rem; list-style: none; margin: 0; padding: 0; }
.chips li { font-size: .76rem; font-weight: 700; line-height: 1.35; padding: .15rem .55rem; border: 1px solid var(--line); border-radius: 999px; color: var(--ink-2); }
.presets { list-style: none; margin: 0; padding: 0; display: grid; gap: .2rem; font-size: .84rem; color: var(--ink-2); }
.presets code { color: var(--accent-ink); }
.skills { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%%, 300px), 1fr)); column-gap: 2rem; align-items: start; }
.skills li { display: grid; grid-row: span 3; grid-template-rows: subgrid; row-gap: .2rem; padding: .8rem 0; border-top: 1px solid var(--line); min-width: 0; }
.sk { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: .1rem .75rem; }
.sk code { color: var(--muted); font-size: .74rem; }
.skills p { color: var(--muted); font-size: .88rem; }
.skills .ask { color: var(--accent-ink); font-style: italic; }

/* Ticket map */
.map { display: grid; gap: .5rem; }
.phase-n { font-size: .72rem; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; color: var(--muted); margin-bottom: .4rem; }
.flow { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; align-items: stretch; gap: 1.6rem; }
.flow li { position: relative; flex: 1 1 13rem; max-width: 19rem; padding: .75rem .9rem; background: var(--surface); border: 1px solid var(--line); border-left: 5px solid var(--rol); border-radius: 12px; }
.flow li + li::before { content: "\\2192"; position: absolute; left: -1.3rem; top: 50%%; transform: translateY(-50%%); color: var(--muted); font-weight: 800; }
.flow li.gate { background: var(--gate-bg); border: 2px solid var(--gate-line); }
.flow .head { display: flex; gap: .5rem; align-items: center; }
.flow .n { flex: none; width: 1.7rem; height: 1.7rem; border-radius: 50%%; display: grid; place-items: center; font-size: .84rem; font-weight: 800; font-variant-numeric: tabular-nums; background: var(--rol); color: #fff; text-shadow: 0 0 3px rgba(0, 0, 0, .6); }
.flow li.gate .n { border-radius: 6px; }
.flow .who { font-size: .72rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin-top: .3rem; }
.flow li.gate .who { color: var(--gate-ink); }
.flow .skill { font-size: .8rem; color: var(--accent-ink); font-family: var(--mono); }
.flow .produces, .flow .control { font-size: .84rem; color: var(--muted); margin-top: .2rem; }
.flow .control { color: var(--ink-2); }
.next { font-size: .84rem; font-weight: 700; color: var(--gate-ink); padding-left: .2rem; }
.next::before { content: "\\2193  "; }
@media (max-width: 560px) { .flow { gap: 1.4rem; } .flow li { max-width: none; } .flow li + li::before { content: "\\2193"; left: 1.2rem; top: -1.25rem; transform: none; } }

.status { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%%, 320px), 1fr)); gap: 1.25rem; }
.status > div, .roadmap > div { padding: 1.1rem 1.2rem; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); }
.status h3, .roadmap h3 { font-size: 1rem; margin-bottom: .6rem; }
.status ul, .roadmap ul { margin: 0; padding-left: 1.1rem; display: grid; gap: .45rem; color: var(--ink-2); font-size: .94rem; }
.status .yes h3, .roadmap .done h3 { color: var(--ok); }
.status .no h3 { color: var(--stop); }
.roadmap .todo h3 { color: var(--gate-ink); }
.roadmap { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%%, 340px), 1fr)); gap: 1.25rem; }
.faq details { border-bottom: 1px solid var(--line); padding: .85rem 0; }
.faq summary { cursor: pointer; font-weight: 800; }
.faq details p { color: var(--ink-2); margin: .5rem 0 0; max-width: 78ch; }
@media print { .faq details > p { display: block; } }
footer { border-top: 1px solid var(--line); padding-block: 1.6rem 2.6rem; color: var(--muted); font-size: .88rem; background: var(--bg-alt); }
footer .wrap { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 1rem; }
footer .who { display: flex; align-items: center; gap: .7rem; }
footer img { width: 32px; height: 32px; flex: none; }
footer a { color: inherit; }

@media (prefers-reduced-motion: no-preference) {
  nav.toc a { transition: background-color .2s ease, color .2s ease; }
  .copy { transition: background-color .15s ease, border-color .15s ease, color .15s ease; }
  .copy.ok { animation: copied .35s ease; }
  .role, .zoom, .card { transition: border-color .18s ease, box-shadow .18s ease, transform .18s ease; }
  .role:hover, .zoom:hover { transform: translateY(-2px); box-shadow: 0 8px 22px var(--shadow); }
}
@keyframes copied { 0%% { transform: scale(.92); } 60%% { transform: scale(1.05); } 100%% { transform: scale(1); } }
""" % {"light": tokens(LIGHT), "dark": tokens(DARK)}

JS = """
(function () {
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Copy: one command per button. Without clipboard access, the text is selected instead.
  var live = document.getElementById('live');
  document.querySelectorAll('.copy').forEach(function (b) {
    var timer;
    b.addEventListener('click', function () {
      var code = b.parentElement.querySelector('code');
      var done = function (label, cls, said) {
        b.textContent = label; b.classList.add(cls); live.textContent = said;
        clearTimeout(timer);
        timer = setTimeout(function () { b.textContent = 'Copy'; b.classList.remove('ok', 'sel'); live.textContent = ''; }, 1800);
      };
      var select = function () {
        var r = document.createRange(); r.selectNodeContents(code);
        var s = getSelection(); s.removeAllRanges(); s.addRange(r);
        done('Selected', 'sel', 'Command selected. Copy it with the keyboard.');
      };
      try { navigator.clipboard.writeText(b.getAttribute('data-copy')).then(function () { done('Copied', 'ok', 'Command copied'); }, select); }
      catch (err) { select(); }
    });
  });

  // Videos: a big button over the poster. Native controls appear once playing.
  document.querySelectorAll('.vid').forEach(function (box) {
    var v = box.querySelector('video'), b = box.querySelector('.play');
    v.controls = false; b.hidden = false;
    b.addEventListener('click', function () {
      v.controls = true;
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
      v.focus();
    });
    v.addEventListener('play', function () { v.controls = true; b.hidden = true; });
    v.addEventListener('ended', function () { b.hidden = false; });
  });

  // Images: click to enlarge. The modal dialog closes with Escape, the button or a click outside.
  var viewer = document.getElementById('viewer');
  if (viewer && viewer.showModal) {
    var big = viewer.querySelector('img'), title = viewer.querySelector('.viewer-top p');
    document.querySelectorAll('.zoom').forEach(function (b) {
      b.addEventListener('click', function () {
        var small = b.querySelector('img');
        big.src = small.getAttribute('src'); big.alt = small.alt;
        title.textContent = b.getAttribute('data-title');
        viewer.showModal();
      });
    });
    viewer.querySelector('button').addEventListener('click', function () { viewer.close(); });
    viewer.addEventListener('click', function (ev) { if (ev.target === viewer) viewer.close(); });
  }

  // Index: mark the section under the strip and keep its link in view inside the strip.
  var nav = document.querySelector('nav.toc');
  var list = nav.querySelector('ul');
  var links = [].slice.call(nav.querySelectorAll('a'));
  var sections = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
  var active = null, pending = false;
  function mark() {
    pending = false;
    var edge = nav.getBoundingClientRect().bottom + 28, n = -1;
    sections.forEach(function (s, i) { if (s && s.getBoundingClientRect().top <= edge) n = i; });
    if (n >= 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) n = sections.length - 1;
    var next = n >= 0 ? links[n] : null;
    if (next === active) return;
    if (active) active.removeAttribute('aria-current');
    active = next;
    if (active) active.setAttribute('aria-current', 'true');
    var x = active ? Math.max(0, active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2) : 0;
    if (list.scrollTo) list.scrollTo({ left: x, behavior: still ? 'auto' : 'smooth' }); else list.scrollLeft = x;
  }
  function ask() { if (!pending) { pending = true; requestAnimationFrame(mark); } }
  window.addEventListener('scroll', ask, { passive: true });
  window.addEventListener('resize', ask);
  mark();
})();
"""

# ---------- assets ----------

IMG.mkdir(parents=True, exist_ok=True)
for svg in ("architecture", "ticket-flow", "guardrail-cycle"):
    shutil.copyfile(ROOT / "docs" / "diagrams" / f"{svg}.svg", IMG / f"{svg}.svg")
MARK = "logo-mark-128.png"
shutil.copyfile(ROOT / "brand" / MARK, IMG / MARK)

# ---------- content ----------

n_personas, n_skills, n_areas = len(CAT["personas"]), len(CAT["skills"]), len(CAT["areas"])
n_primary = sum(1 for p in CAT["personas"] if p["type"] == "primary")
n_steps = len(CAT["map"])
gates = [s for s in CAT["map"] if s["persona"] == "human"]
n_guard = len(CAT["guardrails"])
GATE_STEPS = ", ".join(str(s["step"]) for s in gates[:-1]) + f" and {gates[-1]['step']}" if len(gates) > 1 else str(gates[0]["step"]) if gates else ""
REPO = "https://github.com/GastonAGenaud/qa-harness"

CMD_GUARD = cmd('''node bin/qa.js guardrails                 # list with on/off state and custom rules
node bin/qa.js guardrails off protected-branches
node bin/qa.js guardrails on protected-branches
node bin/qa.js guardrails add no-publish --applies command \\
  --pattern "npm\\\\s+publish" --effect block --message "No package publishing"
node bin/qa.js guardrails remove no-publish
node bin/qa.js git-hooks install acme-shop   # same rules at commit and push
node bin/qa.js sandbox enable             # Claude Code's shell sandbox on top''')
CMD_MEMORY = cmd('''node bin/qa.js memory search lockout attempts
node bin/qa.js memory add --scope project --type finding \\
  --title "Lockout counter is per device" --source "src/auth.js:9" \\
  --text "failedAttempts is stored on the account object"
node bin/qa.js runbook search flaky
node bin/qa.js runbook show triage-broken-pipeline''')
CMD_LAYOUTS = cmd('''herdr/install.sh <herdr-home>      # Linux, WSL
herdr\\install.ps1 <herdr-home>     # Windows
bin/terminal.sh                    # tmux layout
bin/terminal.sh close''')
CMD_WINDOWS = cmd('powershell -c "irm https://releases.herdr.dev/app/install.ps1 | iex"' + chr(10) + "windows\\install.cmd")
CMD_INIT = cmd('''node bin/qa.js init global --name "Jane Doe" --email jane@example.com
node bin/qa.js init project "Acme Shop" --tracker jira \\
  --site https://example.atlassian.net --prefix DEMO --protected main,develop
node bin/qa.js doctor''')

S = {}  # sections: id -> (index label, HTML)

S["idea"] = ("Idea", f"""
  <h2>The idea</h2>
  <p class="sub">QA Harness is a folder you clone once per project and open with Claude Code. It turns a general-purpose coding agent into a QA team with roles, skills and rules, and gives every decision point back to a person.</p>
  <div class="cards">
    <div class="card"><h3>Investigate first</h3><p>No code change in <code>repos/</code> without a report with evidence in <code>investigations/&lt;TICKET&gt;.md</code>. The agent writes it and stops; a person approves it.</p></div>
    <div class="card"><h3>Approval is human</h3><p>The agent cannot mark its own report as ready, publish, log hours or write to a ticket without confirmation. Approvals are bound to the report's sha256.</p></div>
    <div class="card"><h3>Controls that run</h3><p>The rules live in a <code>PreToolUse</code> hook that runs before every tool call and in a validator for test documents. They do not depend on the model remembering them.</p></div>
    <div class="card"><h3>Project data stays out</h3><p>The harness never versions project data: <code>project/</code>, <code>investigations/</code> and <code>repos/</code> are ignored, and <code>sync</code> refuses to publish them.</p></div>
  </div>""")

S["failures"] = ("Two failures", """
  <h2>Two ways an agent fails at QA</h2>
  <p class="sub">Coding agents are fast and confident. In QA that is a risk. Each failure mode has its own controls in the harness.</p>
  <div class="fails">
    <div><h3>It doesn't see what matters</h3><p class="risk">It changes code before understanding the ticket, fills gaps with guesses and calls untested things done.</p>
      <ul>
        <li><b>Report first.</b> Without an approved report the hook blocks edits in <code>repos/</code> (<code>report-first</code>).</li>
        <li><b>Evidence for every claim:</b> <code>file:line</code>, build, query or ticket quote. What was not checked is marked <em>unverified</em>.</li>
        <li><b>Approval bound to content.</b> If the report changes after approval, work stops again (<code>human-approval</code>).</li>
        <li><b>Context loaded first:</b> the <code>SessionStart</code> hook and the <code>load-context</code> skill bring project, reports and memory into every session.</li>
      </ul></div>
    <div><h3>It fills with noise</h3><p class="risk">Generic test cases, inflated coverage, findings without a source, silenced tests and warnings nobody reads.</p>
      <ul>
        <li><b>A validator, not the model's word:</b> traces, evidence per row, RTM and coverage sums are checked by a script at the end of every turn.</li>
        <li><b>Tests stay active:</b> <code>@skip</code>, <code>.only</code> or deleting a test is blocked (<code>tests-active</code>).</li>
        <li><b>One category per failure:</b> <code>test/framework</code>, <code>data</code>, <code>environment/backend</code> or <code>product</code>. Only the first is fixed in the automation repos.</li>
        <li><b>Memory and runbooks with sources,</b> so the same thing is not investigated twice.</li>
      </ul></div>
  </div>""")

S["architecture"] = ("Architecture", f"""
  <h2>Architecture</h2>
  <p class="sub">Layouts open agent sessions per role. Hooks inject context, guard every tool call and validate at the end of a turn. The CLI manages the catalog, memory, the audit log, approvals and sync. <code>catalog.json</code> is the single source of truth.</p>
  {shot("architecture.svg", "Architecture: layouts open agent sessions; hooks inject context, guard tool calls and validate; the CLI manages catalog, memory, audit log, approvals and sync", "Architecture", "Git hooks are an optional second layer for tools without hook support.", wide=True, diagram=True)}""")

S["flow"] = ("Ticket flow", f"""
  <h2>Ticket flow</h2>
  <p class="sub">{e(CAT['mapPurpose'])} {n_steps} steps in {len(map_phases())} phases, with human gates at steps {GATE_STEPS}.</p>
  {shot("ticket-flow.svg", f"{n_steps} steps from load context to close, with human gates at steps {GATE_STEPS}", "The catalog map", "Three phases of agent work, each ending in a human gate.", wide=True, diagram=True)}
  {map_html()}
  {cmd("node bin/qa.js map               # the same map in the terminal" + chr(10) + "node bin/qa.js status --json      # each ticket's current step")}""")

S["guardrails"] = ("Guardrails", f"""
  <h2>Guardrails</h2>
  <p class="sub">{n_guard} rules enforced by <code>.claude/hooks/guard.js</code> before every edit, command and connector call. Each one allows, blocks or asks for confirmation, and leaves a line in the audit log.</p>
  {shot("guardrail-cycle.svg", "The agent tries a tool call, guard.js allows, asks to confirm or blocks, and the audit log keeps the trace", "Guardrail cycle", "Allow, confirm or block, and always a trace.", wide=True, diagram=True)}
  {guardrails_html()}
  {two('''<div class="text"><h3>Switch, add, remove</h3>
    <p>Only people do this, from their own terminal or the layout: the agent cannot change guardrail configuration (<code>protected-guardrails</code>). Rules marked <em>fixed</em> have no switch.</p>
    <p>A custom guardrail is a regular expression over the command (<code>--applies command</code>) or the file path (<code>--applies file</code>), with effect <code>block</code> or <code>confirm</code>. Switches and custom rules are per project and every change is logged.</p>
    <p>Not a sandbox: the hook covers editing tools, the common shell commands and MCP connectors. Claude Code's shell sandbox and the git hooks add layers on top.</p></div>''',
      CMD_GUARD)}""")

S["roles"] = ("Roles & skills", f"""
  <h2>Roles &amp; skills</h2>
  <p class="sub">{n_personas} personas in {n_areas} areas. {n_primary} are primary roles that open a session; the rest are subagents the orchestrator delegates to. Only the QA personas touch <code>repos/</code>, and only through the ticket flow.</p>
  {roles_html()}
  <h3>{n_skills} skills</h3>
  <p class="sub" style="margin-top:-.8rem">You don't name the skill: ask naturally and the persona picks it. <code>node bin/qa.js skills &lt;words&gt;</code> searches them.</p>
  <ul class="skills">{skills_html()}</ul>
  {cmd('''node bin/qa.js catalog                    # areas, personas, skills
node bin/qa.js catalog orchestrator       # one persona's card
node bin/qa.js preset orchestrator        # the persona's presets
node bin/qa.js persona orchestrator --name "Lead QA" --color "#0a84e8"''')}""")

S["approvals"] = ("Approvals & audit", f"""
  <h2>Approvals &amp; audit log</h2>
  {two('''<div class="text"><h3>Approval is bound to the content</h3>
    <p><code>approve</code> computes the sha256 of the report (without its <code>Status:</code> line), stores it in <code>investigations/.approvals.json</code> with the ticket, the person and the local time, and sets <code>Status: ready</code>.</p>
    <ul>
      <li>Writing <code>Status: ready</code> by hand is not enough: the hook requires the record.</li>
      <li>If the report changes afterwards, the hook blocks: <em>the report changed after approval; review the changes and approve again</em>.</li>
      <li><code>approve</code> and <code>unapprove</code> refuse to run inside an agent session.</li>
    </ul></div>''',
      cmd('''node bin/qa.js status              # draft, approved, or modified after approval
node bin/qa.js approve DEMO-101     # the person, in their own terminal
node bin/qa.js unapprove DEMO-101   # back to draft'''))}
  {two('''<div class="text"><h3>A hash-chained audit log</h3>
    <p>Every block, confirmation request, approval and guardrail change is one JSON line in <code>project/audit-log.jsonl</code>: local time, type, rule id, tool, ticket and a short detail. It never stores commands, file contents or values.</p>
    <p>Each line carries the hash of the previous one, so <code>log verify</code> detects an edited, inserted, moved or deleted line. Metrics count blocks by rule, day, tool and ticket, approvals, re-approvals and reports modified after approval.</p></div>''',
      cmd('''node bin/qa.js log --since 2026-11-01
node bin/qa.js log verify           # check the hash chain
node bin/qa.js metrics --since 2026-11-01 --json'''))}""")

S["memory"] = ("Memory & runbooks", f"""
  <h2>Memory &amp; runbooks</h2>
  <p class="sub">Work memory is plain Markdown in the workspace, not a tool's private memory: what stays only in a chat is lost when you change session, machine or tool.</p>
  <div class="table"><table>
    <thead><tr><th>Scope</th><th>Folder</th><th>Versioned</th><th>For</th></tr></thead>
    <tbody>
      <tr><th scope="row"><code>org</code></th><td><code>knowledge/</code></td><td>yes</td><td>Tool gotchas and generic runbooks, valid for any project</td></tr>
      <tr><th scope="row"><code>project</code></th><td><code>project/memory/</code></td><td>no</td><td>Facts about this project</td></tr>
      <tr><th scope="row"><code>personal</code></th><td><code>$QA_HARNESS_HOME/memory/</code></td><td>no</td><td>The person's own notes</td></tr>
    </tbody>
  </table></div>
  {two('''<div class="text"><p>Each scope has an <code>INDEX.md</code> to read first, and every entry has a type, date, ticket and source.</p>
    <p>Runbooks, checklists and playbooks are Markdown procedures with a source and a last-verified date. Before an operational procedure (bringing up an environment, unblocking a pipeline, an incident) the agent searches for one and follows it step by step with the <code>runbook</code> skill, stopping where a person decides.</p></div>''',
      CMD_MEMORY)}""")

_gallery = "".join(shot(f, alt, t, txt) for f, alt, t, txt in (
    ("herdr-layout.png", "QA Harness in Herdr: role selector, skills menu, terminals and persona card", "Herdr layout", "Role selector, skills search, terminals and the persona card, all read from <code>catalog.json</code>."),
    ("herdr-selector.png", "Role selector open with every primary role and its team", "Role selector", "Each primary role with its team of subagents."),
    ("herdr-skills.png", "Skills search filtering as you type", "Skills search", "<b>Use</b> types the phrase into the active role's terminal; <b>Copy</b> puts it on the clipboard."),
    ("herdr-map.png", "Ticket map with gates highlighted", "Ticket map", "Where each ticket is and which gate it waits on."),
    ("herdr-inbox.png", "Approval inbox with a report waiting for a decision", "Approval inbox", "Read, approve or unapprove in two steps, plus the latest audit log entries."),
    ("herdr-guardrails.png", "Guardrails view with switches and a form to add rules", "Guardrails", "One switch per rule, your own rules, and fixed ones without a switch."),
    ("herdr-dashboard.png", "Quality dashboard with reports, approvals and blocks by rule", "Dashboard", "Reports by state, blocks by rule and day, and the audit log integrity check."),
    ("terminal-guardrails.png", "A blocked edit in the terminal with the hook's explanation", "A blocked edit", "The hook explains which rule blocked and why."),
    ("tmux.png", "tmux layout with one window per primary role", "tmux layout", "Its own tmux server and a branded status line."),
))
S["layouts"] = ("Layouts", f"""
  <h2>Layouts: Herdr, tmux, Windows Terminal</h2>
  <p class="sub">Three equivalent ways to work, all reading the same catalog. Approve, unapprove, sync and guardrail switches in the Herdr layout are triggered only by a click, never by a mod command an agent could fire.</p>
  <div class="cards">
    <div class="card"><h3>Herdr</h3><p>A branded desktop layout: role selector, skills search, ticket map, approval inbox, guardrails and a quality dashboard. Installed into its own Herdr home, so your everyday setup is untouched.</p></div>
    <div class="card"><h3>tmux</h3><p><code>bin/terminal.sh</code> starts its own tmux server with one window per primary role and a branded status line.</p></div>
    <div class="card"><h3>Windows Terminal</h3><p><code>windows/open-native.cmd</code> or the Desktop shortcut <code>QA Harness (terminal).cmd</code> opens one tab per primary role.</p></div>
  </div>
  {CMD_LAYOUTS}
  {f'<div class="gallery">{_gallery}</div>' if _gallery else ''}""")

S["try"] = ("Try it", f"""
  <h2>Try it</h2>
  <p class="sub">Requirements: Claude Code, Git and Node.js 18+. No npm dependencies.</p>
  {two(f'''<div class="text"><h3>Demo instance, no real data</h3>
    <ol class="steps">
      <li><p>Create the demo instance</p>{cmd("node bin/qa.js demo ~/qa-harness-demo")}
        <p>An isolated copy with its own global config and the fictional <b>Acme Shop</b> project on branch <code>DEMO-101-account-lockout</code>, plus a draft report for <b>DEMO-101 &mdash; Lock the account after 3 failed sign-in attempts</b>. No real data.</p></li>
      <li><p>Ask for the investigation, then approve it yourself</p>{cmd('claude --agent orchestrator        # then: "investigate DEMO-101"' + chr(10) + "node bin/qa.js approve DEMO-101")}</li>
    </ol></div>''',
      f'''<div class="text"><h3>A real project</h3><ol class="steps">
      <li><p>Install on Linux, macOS or WSL</p>{cmd(f"git clone {REPO}.git qa-acme" + chr(10) + "cd qa-acme" + chr(10) + "bin/install.sh                 # checks, init, Herdr layout, doctor" + chr(10) + "cd repos && git clone <your-project-repo> && cd ..")}</li>
      <li><p>Windows with the native Herdr app</p>{CMD_WINDOWS}</li>
      <li><p>Configure with flags instead of the wizard</p>{CMD_INIT}</li>
    </ol></div>''')}""")

VIDEO_LIST = (
    ("01-start", "Getting started", "Install, initialize the person and the project, and check everything with doctor."),
    ("02-roles", "Roles and skills", "The catalog in the terminal: areas, personas, the skills search and the ticket map."),
    ("03-guardrails", "Guardrails", "With the report still a draft, Claude is asked to edit the repo: the hook blocks it and git status stays clean. Then the hook's test cases run."),
    ("04-test-cases", "Test cases", "Analysis and test suite for DEMO-101 pass the validator; then a broken trace and inflated coverage are caught."),
    ("06-terminal", "Terminal layout", "The tmux layout with one window per primary role, on its own server."),
    ("07-open", "Guardrails, memory and sync", "A guardrail switched off and a custom one added, a memory entry with its source, and sync with no remote yet."),
    ("11-map", "Ticket map", "The ten steps of the catalog map and its three human gates."),
)
_videos = [x for x in (video(*args) for args in VIDEO_LIST) if x]
if _videos:
    S["videos"] = ("Videos", f"""
  <h2>Videos</h2>
  <p class="sub">Short recordings of the demo instance with the fictional Acme Shop project.</p>
  <div class="videos">{''.join(_videos)}</div>""")

S["status"] = ("Status & limits", f"""
  <h2>Status &amp; limits</h2>
  <div class="status">
    <div class="yes"><h3>What it does today</h3><ul>
      <li>Blocks code edits until a person approves the investigation report, and again if it changes.</li>
      <li>Enforces {n_guard} guardrails in Claude Code, with per-project switches and custom rules.</li>
      <li>Validates analyses and test suites at the end of every turn.</li>
      <li>Keeps a hash-chained audit log, metrics, memory in three scopes and runbooks.</li>
      <li>Runs on Linux, macOS, WSL and native Windows, with three layouts.</li>
    </ul></div>
    <div class="no"><h3>What it is not</h3><ul>
      <li><b>Not a sandbox.</b> The hook covers editing tools, the common shell commands and MCP connectors; a shell command outside its patterns can still write files.</li>
      <li><b>Automatic guardrails only in Claude Code.</b> Other tools follow the rules in <code>AGENTS.md</code>, and git hooks enforce the main ones at commit and push.</li>
      <li><b>Other agent tools are untested.</b> Codex, Cursor and Gemini CLI read <code>AGENTS.md</code>, but the hooks and personas were not tried there.</li>
      <li><code>log verify</code> cannot detect the last lines being dropped or a full rewrite; keep the last hash somewhere else if you need that.</li>
    </ul></div>
  </div>
  {roadmap_html()}""")

S["faq"] = ("FAQ", """
  <h2>FAQ</h2>
  <div class="faq">
    <details open><summary>Does it replace the QA person?</summary><p>No. The agent investigates, drafts and proposes; the person approves each report, decides every external write and owns the quality.</p></details>
    <details open><summary>How is it different from using Claude Code alone?</summary><p>The agent is the same. The harness adds roles with skills, rules that run before every action, recorded approvals, file-based memory and layouts to work with all of it.</p></details>
    <details open><summary>Can the agent approve its own report?</summary><p>No. The <code>human-approval</code> guardrail blocks writing <code>Status: ready</code>, running <code>approve</code> and touching the approvals record, and <code>approve</code> itself refuses to run inside an agent session.</p></details>
    <details open><summary>I edited the report after approving it. Now everything is blocked.</summary><p>That is intended. Review the change and run <code>node bin/qa.js approve &lt;TICKET&gt;</code> again.</p></details>
    <details open><summary>The hook doesn't find my report.</summary><p>The branch name must contain the ticket key, for example <code>DEMO-101-account-lockout</code>.</p></details>
    <details open><summary>Where is my project data?</summary><p>In <code>project/</code>, <code>investigations/</code> and <code>repos/</code> of your clone. They are in <code>.gitignore</code> and <code>sync</code> refuses to publish them.</p></details>
    <details open><summary>Can I use it in several projects?</summary><p>Yes: one clone per project. Your global config (person, preferences, personal presets) is shared across them.</p></details>
    <details open><summary>How do harness improvements go back upstream?</summary><p><code>node bin/qa.js sync --confirm</code> creates a branch, pushes it and opens a pull request to the upstream harness repository. Project files never go.</p></details>
    <details open><summary>How do I run the tests?</summary><p><code>for t in tests/*.test.js; do node $t; done</code>. No dependencies.</p></details>
  </div>""")

S["license"] = ("License", f"""
  <h2>License</h2>
  <div class="text">
    <p><a href="{REPO}/blob/main/LICENSE">MIT</a> &copy; Gaston Genaud. <a href="https://herdr.dev">Herdr</a> is Apache-2.0 and is not bundled: the layout and mod contain no Herdr code. Manrope is under the SIL Open Font License 1.1. The Virginia name and logo are not covered by the MIT license.</p>
    <p>Source, issues and the full <a href="{REPO}/blob/main/docs/user-manual.md">user manual</a>: <a href="{REPO}">github.com/GastonAGenaud/qa-harness</a>.</p>
  </div>""")

toc = "".join(f'<li><a href="#{i}">{e(label)}</a></li>' for i, (label, body) in S.items() if body)
blocks = "\n".join(f'<section class="block" id="{i}">{body}\n</section>\n' for i, (label, body) in S.items() if body)

PAGE = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>QA Harness</title>
<meta name="description" content="A guardrailed workspace for QA work with AI coding agents. Investigate first, then change code.">
<link rel="icon" href="img/{MARK}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap">
<style>{CSS}</style>
</head>
<body>
<header class="hero"><div class="wrap">
  <div class="brand"><img src="img/{MARK}" alt="The Virginia mark" width="52" height="52"><p><b>QA Harness</b>by The Virginia &middot; Gaston Genaud</p></div>
  <h1>Investigate first, <span class="grad">then change code</span></h1>
  <p class="lead">A guardrailed workspace for QA work with AI coding agents. Roles, skills and rules on top of Claude Code, and every decision point belongs to a person.</p>
  <ul class="counts">
    <li><b>{n_areas}</b>areas</li><li><b>{n_personas}</b>personas</li><li><b>{n_skills}</b>skills</li><li><b>{n_guard}</b>guardrails</li><li><b>{len(gates)}</b>human gates</li>
  </ul>
  <div class="ctas"><a class="btn primary" href="#try">Try the demo</a><a class="btn" href="{REPO}">GitHub</a></div>
</div></header>

<nav class="toc" aria-label="Contents"><div class="wrap"><ul>{toc}</ul></div></nav>

<main class="wrap">
{blocks}</main>

<footer><div class="wrap">
  <span class="who"><img src="img/{MARK}" alt="" width="32" height="32"><span>QA Harness &middot; MIT &middot; <a href="{REPO}">github.com/GastonAGenaud/qa-harness</a></span></span>
  <span>Generated from <code>catalog.json</code></span>
</div></footer>

<dialog class="viewer" id="viewer" aria-label="Enlarged image">
  <div class="viewer-top"><p></p><button type="button">Close</button></div>
  <div class="viewer-img" tabindex="0"><img src="" alt=""></div>
</dialog>
<p class="sr" id="live" role="status" aria-live="polite"></p>
<script>{JS}</script>
</body>
</html>
"""

OUT.mkdir(parents=True, exist_ok=True)
DEST = OUT / "index.html"
DEST.write_text(PAGE, encoding="utf8")
missing = [s for s in VIDEOS if not (DEMOS / f"{s}.jpg").exists()]
print(f"{DEST}: {len(PAGE) // 1024} KB, {len(VIDEOS)} videos" + (f"; no poster: {', '.join(missing)}" if missing else ""))
