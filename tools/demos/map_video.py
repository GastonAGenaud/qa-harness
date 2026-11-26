#!/usr/bin/env python3
"""map_video.py — video of the ticket orchestration map with the QA Harness branding (The Virginia).

Usage: map_video.py output.mp4 [--poster output.jpg] [--fonts DIR] [--crf 23]

Reads catalog.json (map, personas and skills) and draws the path step by step.
At each gate (a step whose persona is "human") progress stops and waits for the decision.
Needs ffmpeg and Pillow (taken from pylibs/ next to the script, if present). The Manrope fonts
are looked up in --fonts, in QA_HARNESS_FONTS, in the fonts/ folder next to the script or in brand/fonts/.
"""
import argparse
import json
import os
import subprocess
import sys
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]

if (HERE / "pylibs").is_dir():  # local dependencies of the folder (Pillow)
    sys.path.insert(0, str(HERE / "pylibs"))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

WIDTH, HEIGHT, FPS = 1280, 720, 24
K = 2  # supersampling: drawn at twice the size and reduced, for smooth edges
BAR = 60
ACCENT = 4
DURATION = (31.0, 44.0)  # the total is fitted to this range if the map changes size


def tokens():
    color = json.loads((ROOT / "brand" / "tokens.json").read_text(encoding="utf8"))["color"]
    return {g: {k: v["$value"] for k, v in vals.items() if isinstance(v, dict) and "$value" in v}
            for g, vals in color.items() if isinstance(vals, dict)}


TK = tokens()
DARK, BRAND, TINT = TK["dark"], TK["brand"], TK["tint"]
BACKGROUND, SURFACE, LINE, CHROME = DARK["background"], DARK["surface"], DARK["border"], DARK["chrome"]
TEXT, SOFT, DIM = DARK["foreground"], DARK["muted"], DARK["dim"]
BLUE, VIOLET, CYAN = BRAND["blue"], BRAND["violet"], BRAND["cyan"]
LILAC = TINT["violet-light"]
GATE_BG, GATE_INK, OK = DARK["selected"], "#d9ccf7", TK["status"]["good"]
GRADIENT = ((0.0, BLUE), (0.55, VIOLET), (1.0, CYAN))

# Seconds of each stretch: reach the step, work or wait, and close.
T = {"intro": 2.4, "travel": 0.7, "work": 1.6, "done": 0.5, "wait": 3.3, "decision": 1.5, "final": 3.4}

TRACK_Y, NAMES_Y = 140, 180
R_ROLE, R_GATE = 24, 25
CARD = (80, 268, 1200, 628)  # x0, y0, x1, y1
STATUS_X = 1020

CAT = json.loads((ROOT / "catalog.json").read_text(encoding="utf8"))
MAP = CAT["map"]
PERSONA = {p["id"]: p for p in CAT["personas"]}
SKILL = {s["id"]: s for s in CAT["skills"]}
N = len(MAP)
IS_GATE = [p["persona"] == "human" for p in MAP]
N_GATES = sum(IS_GATE)
FONTS = {}


def S(v):
    return int(round(v * K))


def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, k):
    a, b = (rgb(c) if isinstance(c, str) else c for c in (a, b))
    k = max(0.0, min(1.0, k))
    return tuple(int(round(x + (y - x) * k)) for x, y in zip(a, b))


def clamp(x):
    return max(0.0, min(1.0, x))


def smooth(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def ease_out(x):
    return 1 - (1 - clamp(x)) ** 3


def gradient_at(k):
    for (p0, c0), (p1, c1) in zip(GRADIENT, GRADIENT[1:]):
        if p0 <= k <= p1:
            return mix(c0, c1, (k - p0) / (p1 - p0))
    return rgb(GRADIENT[-1][1])


def persona_color(step):
    return PERSONA.get(step["persona"], {}).get("color") or CYAN


@lru_cache(maxsize=None)
def font(weight, px):
    for path in FONTS[weight]:
        if os.path.exists(path):
            return ImageFont.truetype(path, S(px))
    return ImageFont.load_default()


def width(text, f, spacing=0):
    return f.getlength(text) / K + spacing * max(len(text) - 1, 0)


def write(d, x, y, text, f, color, anchor="l", spacing=0):
    """Text in 1x coordinates. anchor: l, m or r. With spacing it is drawn letter by letter."""
    w = width(text, f, spacing)
    x0 = x - (w / 2 if anchor == "m" else w if anchor == "r" else 0)
    if not spacing:
        d.text((S(x0), S(y)), text, font=f, fill=color)
        return
    for c in text:
        d.text((S(x0), S(y)), c, font=f, fill=color)
        x0 += f.getlength(c) / K + spacing


def wrap(text, f, max_width):
    lines, current = [], ""
    for word in text.split():
        attempt = f"{current} {word}".strip()
        if current and width(attempt, f) > max_width:
            lines.append(current)
            current = word
        else:
            current = attempt
    return lines + ([current] if current else [])


def circle(d, cx, cy, r, **kw):
    if r > 0:
        d.ellipse((S(cx - r), S(cy - r), S(cx + r), S(cy + r)), **{k: (S(v) if k == "width" else v) for k, v in kw.items()})


def check(d, cx, cy, r, color, stroke=None):
    points = [(cx - r * 0.5, cy + r * 0.02), (cx - r * 0.12, cy + r * 0.38), (cx + r * 0.52, cy - r * 0.34)]
    d.line([(S(x), S(y)) for x, y in points], fill=color, width=S(stroke or r * 0.22), joint="curve")
    for x, y in points:
        circle(d, x, y, (stroke or r * 0.22) / 2, fill=color)


def person_icon(d, cx, cy, r, color):
    circle(d, cx, cy - r * 0.32, r * 0.3, fill=color)
    d.pieslice((S(cx - r * 0.6), S(cy + r * 0.08), S(cx + r * 0.6), S(cy + r * 1.1)), 180, 360, fill=color)


def who(step):
    return "QA person" if step["persona"] == "human" else PERSONA.get(step["persona"], {}).get("name", step["persona"])


# ---------- script ----------

def timeline():
    scale = 1.0
    raw = T["intro"] + T["final"] + sum(
        T["travel"] + (T["wait"] + T["decision"] if g else T["work"] + T["done"]) for g in IS_GATE)
    if raw > DURATION[1]:
        scale = DURATION[1] / raw
    elif raw < DURATION[0]:
        scale = DURATION[0] / raw
    d = {k: v * scale for k, v in T.items()}
    scenes, t = [], d["intro"]
    for g in IS_GATE:
        middle, close = (d["wait"], d["decision"]) if g else (d["work"], d["done"])
        scenes.append({"t0": t, "travel": d["travel"], "middle": middle, "close": close})
        t += d["travel"] + middle + close
    return d, scenes, t, t + d["final"]


DUR, SCENES, T_STEPS_END, T_TOTAL = timeline()
XS = [100 + i * (WIDTH - 200) / max(N - 1, 1) for i in range(N)]
X_START = 44


# ---------- fixed layers ----------

def gradient_strip(w, h):
    strip = Image.new("RGB", (w, 1))
    strip.putdata([gradient_at(x / (w - 1)) for x in range(w)])
    return strip.resize((w, h), Image.NEAREST)


def base():
    im = Image.new("RGB", (S(WIDTH), S(HEIGHT)), BACKGROUND)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, S(WIDTH), S(BAR) - 1), fill=CHROME)
    im.paste(gradient_strip(S(WIDTH), S(ACCENT)), (0, S(BAR)))
    x = 28
    logo = ROOT / "brand" / "logo-mark-128.png"
    if logo.exists():
        mark = Image.open(logo).convert("RGBA")
        size = S(38)
        mark = mark.resize((int(mark.width * size / mark.height), size), Image.LANCZOS)
        im.paste(mark, (S(x), S((BAR - 38) / 2)), mark)
        x += 38 + 14
    write(d, x, 16, "QA Harness", font(800, 22), TEXT)
    write(d, WIDTH - 28, 18, "Orchestration map of a ticket", font(600, 19), SOFT, "r")
    # Legend
    y = 672
    circle(d, 96, y, 9, fill=CYAN)
    write(d, 114, y - 11, "Harness role", font(400, 17), SOFT)
    x = 114 + width("Harness role", font(400, 17)) + 36
    d.rounded_rectangle((S(x), S(y - 9), S(x + 18), S(y + 9)), radius=S(4), fill=VIOLET)
    write(d, x + 28, y - 11, "A person decides: work stops until they do", font(400, 17), SOFT)
    return im


def frame(d, w, h, gate):
    d.rounded_rectangle((0, 0, S(w) - 1, S(h) - 1), radius=S(20), fill=GATE_BG if gate else SURFACE,
                        outline=LILAC if gate else LINE, width=S(2))


def step_card(i):
    """Fixed part of a step card: who, name, what it produces and which control it has."""
    step, g = MAP[i], IS_GATE[i]
    w, h = CARD[2] - CARD[0], CARD[3] - CARD[1]
    im = Image.new("RGB", (S(w), S(h)), BACKGROUND)
    d = ImageDraw.Draw(im)
    frame(d, w, h, g)
    x, y, col = 44, 34, 660
    label = f"STEP {step.get('step', i + 1)} OF {N}"
    write(d, x, y, label, font(700, 16), SOFT, spacing=1.6)
    if g:
        write(d, x + width(label, font(700, 16), 1.6) + 16, y, "GATE", font(800, 16), GATE_INK, spacing=1.6)
    y += 36
    write(d, x, y, who(step) + (" · decides" if g else ""), font(700, 23), GATE_INK if g else mix(persona_color(step), TEXT, 0.3))
    y += 38
    px = 46
    while px > 30 and len(wrap(step["name"], font(800, px), col)) > 1:
        px -= 2
    for line in wrap(step["name"], font(800, px), col):
        write(d, x, y, line, font(800, px), TEXT)
        y += px * 1.18
    y += 18
    rows = [(r, step[c]) for r, c in (("PRODUCES", "produces"), ("CONTROL", "control")) if step.get(c)]
    parts, body = [], 21
    for body in (21, 19, 17, 15):  # the text fits whole: if it does not, the size goes down
        f = font(400, body)
        parts = [wrap(text, f, col - 120) for _, text in rows]
        if y + sum(len(lines) * body * 1.38 + 12 for lines in parts) <= h - 26:
            break
    f = font(400, body)
    for (label, _), lines in zip(rows, parts):
        write(d, x, y + body - 17, label, font(700, 14), DIM, spacing=1.4)
        for line in lines:
            write(d, x + 120, y, line, f, TEXT)
            y += body * 1.38
        y += 12
    d.line((S(STATUS_X - CARD[0] - 170), S(34), S(STATUS_X - CARD[0] - 170), S(h - 34)), fill=LILAC if g else LINE, width=S(1))
    return im


def text_card(title, subtitle):
    w, h = CARD[2] - CARD[0], CARD[3] - CARD[1]
    im = Image.new("RGB", (S(w), S(h)), BACKGROUND)
    d = ImageDraw.Draw(im)
    frame(d, w, h, False)
    lines = wrap(title, font(800, 46), w - 160)
    y = h / 2 - (len(lines) * 56 + 46) / 2
    for line in lines:
        write(d, w / 2, y, line, font(800, 46), TEXT, "m")
        y += 56
    write(d, w / 2, y + 14, subtitle, font(600, 24), CYAN, "m")
    return im


def status(d, i, k_middle, k_close, t_local):
    """Status block on the right of the card (card coordinates)."""
    step, g = MAP[i], IS_GATE[i]
    cx, cy, r = STATUS_X - CARD[0], 128, 50
    bg = GATE_BG if g else SURFACE
    closed = ease_out(k_close * 2.2) if k_close > 0 else 0
    if g:
        if not closed:
            for phase in (0.0, 0.5):  # halo: two rings that open while waiting
                f = (t_local / 1.5 + phase) % 1
                circle(d, cx, cy, r + 4 + 26 * f, outline=mix(LILAC, bg, 0.25 + 0.75 * f), width=3)
        circle(d, cx, cy, r, fill=mix(VIOLET, OK, closed), outline=mix(LILAC, OK, closed), width=4)
        if closed:
            check(d, cx, cy, r * 0.9 * (0.6 + 0.4 * closed), BACKGROUND)
        else:
            person_icon(d, cx, cy, r, TEXT)
        title, subtitle = ("Approved", "Work continues") if closed else ("Work waits", "The QA person decides")
        color = OK if closed else GATE_INK
    else:
        accent = persona_color(step)
        circle(d, cx, cy, r, outline=LINE, width=8)
        if k_middle > 0 and not closed:
            d.arc((S(cx - r), S(cy - r), S(cx + r), S(cy + r)), -90, -90 + 360 * clamp(k_middle), fill=accent, width=S(8))
            for j in range(3):  # three dots that light up in turn
                active = int(t_local * 4) % 3 == j
                circle(d, cx + (j - 1) * 20, cy, 6 if active else 5, fill=accent if active else DIM)
        if closed:
            circle(d, cx, cy, r + 4, fill=mix(accent, OK, closed))
            check(d, cx, cy, r * 0.9 * (0.6 + 0.4 * closed), BACKGROUND)
        title = "Done" if closed else "In progress"
        name = SKILL.get(step.get("skill"), {}).get("name")
        subtitle = "On to the next step" if closed else (f"Skill: {name}" if name else "")
        color = OK if closed else TEXT
    write(d, cx, cy + r + 34, title, font(800, 25), color, "m")
    y = cy + r + 72
    for line in wrap(subtitle, font(400, 17), 290)[:2]:
        write(d, cx, y, line, font(400, 17), SOFT, "m")
        y += 24


# ---------- frame ----------

class Video:
    def __init__(self):
        self.base = base()
        self.track = gradient_strip(S(XS[-1] - X_START), S(5))
        self.fixed = [step_card(i) for i in range(N)]
        self.finished = [self.card(i, 1, 1, 0) for i in range(N)]
        plural = "decisions" if N_GATES != 1 else "decision"
        self.intro = text_card("A ticket's work, step by step", f"{N} steps · {N_GATES} {plural} by a person")
        self.final = text_card(f"{N} steps, {N_GATES} {plural} by a person", "Work does not move on without them")
        f = font(600, 14)
        self.names = [wrap(p["name"], f, 104)[:3] for p in MAP]

    def card(self, i, k_middle, k_close, t_local):
        im = self.fixed[i].copy()
        status(ImageDraw.Draw(im), i, k_middle, k_close, t_local)
        return im

    def render(self, t):
        im = self.base.copy()
        d = ImageDraw.Draw(im)
        current = -1
        for i, e in enumerate(SCENES):
            if t >= e["t0"]:
                current = i
        at_end = t >= T_STEPS_END
        kt = km = kc = t_middle = 0.0
        if current >= 0:
            e = SCENES[current]
            kt = clamp((t - e["t0"]) / e["travel"])
            t_middle = max(0.0, t - e["t0"] - e["travel"])
            km = clamp(t_middle / e["middle"])
            kc = clamp((t - e["t0"] - e["travel"] - e["middle"]) / e["close"])

        # State of each node: 0 pending, 1 active or waiting, 2 done
        state = []
        for j in range(N):
            if j < current or at_end:
                state.append(2)
            elif j == current and kt >= 1:
                state.append(2 if kc > (0.0 if IS_GATE[j] else 0.3) else 1)
            else:
                state.append(0)

        # Track and progress
        head = X_START
        if current >= 0:
            start = XS[current - 1] if current else X_START
            stop = XS[current] - (R_GATE + 18 if IS_GATE[current] else 0)
            head = start + (stop - start) * smooth(kt)
            if kc > 0 or at_end:
                head = stop + (XS[current] - stop) * ease_out(kc * 2.5)
        appear = (lambda j: ease_out((t - 0.25 - j * 0.1) / 0.3)) if current < 0 else (lambda j: 1.0)
        d.line((S(X_START), S(TRACK_Y), S(XS[-1]), S(TRACK_Y)), fill=LINE, width=S(5))
        if head > X_START:
            w = S(head - X_START)
            im.paste(self.track.crop((0, 0, w, self.track.height)), (S(X_START), S(TRACK_Y) - self.track.height // 2))
        for j in range(N):  # barrier in front of each undecided gate
            if IS_GATE[j] and state[j] < 2:
                x, a = XS[j] - R_GATE - 11, 17 * appear(j)
                d.rounded_rectangle((S(x - 3), S(TRACK_Y - a), S(x + 3), S(TRACK_Y + a)), radius=S(3), fill=LILAC)
        if current >= 0 and not at_end and state[current] < 2:
            pulse = 1.5 * (1 + (t_middle * 2.2) % 1) if state[current] == 1 and IS_GATE[current] else 0
            circle(d, head, TRACK_Y, 7 + pulse, fill=TEXT)

        for j in range(N):
            x, k, g = XS[j], appear(j), IS_GATE[j]
            if k <= 0:
                continue
            if g:
                if state[j] == 1:
                    for phase in (0.0, 0.5):
                        f = (t_middle / 1.5 + phase) % 1
                        r = R_GATE + 4 + 16 * f
                        d.rounded_rectangle((S(x - r), S(TRACK_Y - r), S(x + r), S(TRACK_Y + r)), radius=S(9 + 6 * f),
                                            outline=mix(LILAC, BACKGROUND, 0.2 + 0.8 * f), width=S(3))
                r = R_GATE * k
                fill = (BACKGROUND, GATE_BG, VIOLET)[state[j]]
                d.rounded_rectangle((S(x - r), S(TRACK_Y - r), S(x + r), S(TRACK_Y + r)), radius=S(8), fill=fill, outline=LILAC, width=S(3))
                ink = (LILAC, TEXT, "#FFFFFF")[state[j]]
            else:
                pc = persona_color(MAP[j])
                fill = (BACKGROUND, mix(BACKGROUND, pc, 0.35), pc)[state[j]]
                edge = (LINE, pc, pc)[state[j]]
                circle(d, x, TRACK_Y, R_ROLE * k, fill=fill, outline=edge, width=3)
                ink = (SOFT, "#FFFFFF", BACKGROUND)[state[j]]
            if k > 0.6:
                write(d, x, TRACK_Y - 15, str(MAP[j].get("step", j + 1)), font(800, 21), ink, "m")
            if g and state[j] == 2:
                circle(d, x + R_GATE - 2, TRACK_Y - R_GATE + 2, 11, fill=OK, outline=BACKGROUND, width=2)
                check(d, x + R_GATE - 2, TRACK_Y - R_GATE + 2, 10, BACKGROUND, 2.6)
            color = mix(BACKGROUND, (DIM, TEXT, SOFT)[state[j]], k)
            for n, line in enumerate(self.names[j]):
                write(d, x, NAMES_Y + n * 19, line, font(600, 14), color, "m")

        # Card
        if current < 0:
            card = self.intro
        elif at_end:
            card = Image.blend(self.finished[-1], self.final, smooth((t - T_STEPS_END) / 0.5))
        else:
            previous = self.finished[current - 1] if current else self.intro
            new = self.card(current, km, kc, t_middle)
            a = smooth((t - SCENES[current]["t0"]) / 0.45)
            card = new if a >= 1 else Image.blend(previous, new, a)
        im.paste(card, (S(CARD[0]), S(CARD[1])))

        decided = sum(1 for j in range(N) if IS_GATE[j] and state[j] == 2)
        write(d, WIDTH - 84, 661, f"Decisions by a person: {decided} of {N_GATES}", font(600, 17),
              GATE_INK if decided else SOFT, "r")
        return im.reduce(K)


def poster_time():
    """Middle of a gate's wait, with several steps already done."""
    gates = [i for i, g in enumerate(IS_GATE) if g]
    if not gates:
        return T_TOTAL / 2
    e = SCENES[gates[min(1, len(gates) - 1)]]
    return e["t0"] + e["travel"] + e["middle"] * 0.55


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("output")
    ap.add_argument("--poster", help="JPG with a frame stopped at a gate")
    ap.add_argument("--fonts", default=os.environ.get("QA_HARNESS_FONTS", str(HERE / "fonts")))
    ap.add_argument("--crf", type=int, default=23)
    a = ap.parse_args()
    fallback = {400: "DejaVuSans.ttf", 600: "DejaVuSans-Bold.ttf", 700: "DejaVuSans-Bold.ttf", 800: "DejaVuSans-Bold.ttf"}
    for weight in fallback:
        FONTS[weight] = (os.path.join(a.fonts, f"Manrope-{weight}.ttf"), str(ROOT / "brand" / "fonts" / f"Manrope-{weight}.ttf"),
                         "/usr/share/fonts/truetype/dejavu/" + fallback[weight])
        if not any(os.path.exists(p) for p in FONTS[weight][:2]):
            print(f"warning: Manrope-{weight}.ttf is missing in {a.fonts}; using a fallback font", file=sys.stderr)

    video = Video()
    frames = int(round(T_TOTAL * FPS))
    ff = subprocess.Popen(
        ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "-",
         "-c:v", "libx264", "-preset", "slow", "-crf", str(a.crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart", a.output],
        stdin=subprocess.PIPE)
    for n in range(frames):
        ff.stdin.write(video.render(n / FPS).tobytes())
    ff.stdin.close()
    if ff.wait():
        sys.exit("ffmpeg failed")
    if a.poster:
        video.render(poster_time()).save(a.poster, quality=86, optimize=True, progressive=True)
    print(f"{a.output}: {T_TOTAL:.1f} s, {N} steps, {N_GATES} gates, {os.path.getsize(a.output) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
