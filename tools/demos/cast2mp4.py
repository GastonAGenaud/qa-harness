#!/usr/bin/env python3
"""cast2mp4.py — turns an asciinema v2 .cast into an MP4 with the QA Harness frame (The Virginia branding).

Usage: cast2mp4.py input.cast output.mp4 --title "Caption in the title bar"
"""
import argparse
import copy
import json
import math
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
if os.path.isdir(os.path.join(HERE, "pylibs")):  # local dependencies (Pillow, pyte, fontTools)
    sys.path.insert(0, os.path.join(HERE, "pylibs"))

import pyte  # noqa: E402
import pyte.graphics  # noqa: E402
from fontTools.ttLib import TTFont  # noqa: E402
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

WIDTH, HEIGHT = 1280, 720
BAR_HEIGHT = 60
ACCENT_HEIGHT = 4
MARGIN_X, MARGIN_Y = 28, 18
MAX_CELL = 14  # maximum cell width in px (about a 24 px font)


def load_tokens():
    with open(os.path.join(ROOT, "brand", "tokens.json"), encoding="utf-8") as f:
        tokens = json.load(f)
    color = tokens["color"]
    return {group: {k: v["$value"] for k, v in values.items() if isinstance(v, dict) and "$value" in v}
            for group, values in color.items() if isinstance(values, dict)}


TOKENS = load_tokens()
DARK, BRAND, TINT, STATUS = TOKENS["dark"], TOKENS["brand"], TOKENS["tint"], TOKENS["status"]

BACKGROUND = DARK["background"]
BAR = DARK["chrome"]
TEXT = DARK["foreground"]
MUTED = DARK["muted"]
CURSOR = BRAND["cyan"]
GRADIENT = (BRAND["blue"], BRAND["violet"], BRAND["cyan"])
GRADIENT_STOPS = (0.0, 0.55, 1.0)
LOGO = os.path.join(ROOT, "brand", "logo-mark-128.png")

# pyte color names ("brown" is ANSI yellow).
PALETTE = {
    "black": DARK["raised"], "red": STATUS["critical"], "green": STATUS["good"], "brown": STATUS["warning"],
    "blue": TINT["blue-light"], "magenta": TINT["violet-light"], "cyan": BRAND["cyan"], "white": DARK["muted"],
    "brightblack": DARK["dim"], "brightred": "#ef6f6a", "brightgreen": "#86d6b6",
    "brightbrown": "#f0cb7a", "brightblue": "#8cc6f8", "brightmagenta": "#bfa6ea",
    "brightcyan": TINT["cyan-light"], "brightwhite": DARK["foreground"],
}
PALETTE["bfightmagenta"] = PALETTE["brightmagenta"]  # pyte 0.8 typo for background 105
# 38;5;0-15 and 48;5;0-15 use the brand palette instead of the fixed xterm colors.
pyte.graphics.FG_BG_256[:16] = [
    "black", "red", "green", "brown", "blue", "magenta", "cyan", "white",
    "brightblack", "brightred", "brightgreen", "brightbrown", "brightblue",
    "brightmagenta", "brightcyan", "brightwhite",
]

MONO_FONTS = (
    (os.path.join(HERE, "fonts", "CascadiaMono.ttf"), None),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
     "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"),
)
FALLBACK_FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"


def sans(weight):
    for path in (os.path.join(HERE, "fonts", f"Manrope-{weight}.ttf"),
                 os.path.join(ROOT, "brand", "fonts", f"Manrope-{weight}.ttf"),
                 "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
        if os.path.exists(path):
            return path
    return None


# pyte reads "CSI > ... m" (and similar) as SGR: they are dropped first.
PRIVATE_CSI = re.compile(r"\x1b\[[<=>][0-9;:]*[ -/]*[@-~]")
ALTERNATE_SCREEN = {47, 1047, 1049}


def rgb(value):
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def color(name, default):
    if name == "default":
        return default
    if name in PALETTE:
        return rgb(PALETTE[name])
    try:
        return rgb(name)  # 256 colors and truecolor arrive as "rrggbb"
    except ValueError:
        return default


def gradient_strip(width, height):
    stops = [rgb(c) for c in GRADIENT]
    pixels = []
    for x in range(width):
        k = x / (width - 1)
        for (p0, c0), (p1, c1) in zip(zip(GRADIENT_STOPS, stops), zip(GRADIENT_STOPS[1:], stops[1:])):
            if p0 <= k <= p1:
                t = (k - p0) / (p1 - p0)
                pixels.append(tuple(round(c0[i] + (c1[i] - c0[i]) * t) for i in range(3)))
                break
    strip = Image.new("RGB", (width, 1))
    strip.putdata(pixels)
    return strip.resize((width, height), Image.NEAREST)


class Screen(pyte.Screen):
    """pyte.Screen with an alternate screen (vim, less, htop, lazygit...)."""

    _saved = None

    def set_mode(self, *modes, **kw):
        if kw.get("private") and ALTERNATE_SCREEN.intersection(modes):
            if self._saved is None:
                self._saved = (copy.deepcopy(dict(self.buffer)), self.cursor.x, self.cursor.y)
                self.erase_in_display(2)
                self.cursor_position()
            modes = [m for m in modes if m not in ALTERNATE_SCREEN]
        super().set_mode(*modes, **kw)

    def reset_mode(self, *modes, **kw):
        if kw.get("private") and ALTERNATE_SCREEN.intersection(modes):
            if self._saved is not None:
                rows, x, y = self._saved
                self._saved = None
                self.buffer.clear()
                self.buffer.update(rows)
                self.cursor.x, self.cursor.y = x, y
                self.dirty.update(range(self.lines))
            modes = [m for m in modes if m not in ALTERNATE_SCREEN]
        super().reset_mode(*modes, **kw)


class Font:
    """Monospaced font scaled so the advance is exactly `cell` px."""

    def __init__(self, path, cell, bold_path=None):
        tt = TTFont(path, lazy=True)
        self.cmap = tt.getBestCmap()
        advance = tt["hmtx"][self.cmap[ord("M")]][0]
        size = cell * tt["head"].unitsPerEm / advance
        variable = "fvar" in tt
        tt.close()
        self.regular = ImageFont.truetype(path, size)
        self.bold = ImageFont.truetype(bold_path or path, size)
        self.fake_bold = False
        if variable:
            self._weight(self.regular, 400)
            self._weight(self.bold, 700)
        elif not bold_path:
            self.fake_bold = True
        self.ascent, self.descent = self.regular.getmetrics()

    @staticmethod
    def _weight(font, weight):
        axes = font.get_variation_axes()
        values = [a["default"] for a in axes]
        for i, axis in enumerate(axes):
            name = axis.get("name", "")  # Pillow returns it as bytes
            if isinstance(name, bytes):
                name = name.decode("utf-8", "replace")
            if name.lower() in ("weight", "wght"):
                values[i] = max(axis["minimum"], min(axis["maximum"], weight))
        font.set_variation_by_axes(values)


class Frame:
    def __init__(self, cols, rows, title, logo):
        self.cols, self.rows = cols, rows
        path, bold = next(f for f in MONO_FONTS if os.path.exists(f[0]))
        self.font = self._fit(path, bold)
        self.cw = self.cell
        self.ch = self.font.ascent + self.font.descent
        self.fallback = None
        if path != FALLBACK_FONT and os.path.exists(FALLBACK_FONT):
            self.fallback = Font(FALLBACK_FONT, self.cell)
        self.missing_glyphs = set()
        self.x0 = (WIDTH - cols * self.cw) // 2
        self.y0 = BAR_HEIGHT + ACCENT_HEIGHT + MARGIN_Y
        self.img = self._base(title, logo)
        self.cache = {}
        self.drawn = [None] * rows

    def _fit(self, path, bold):
        usable_w = WIDTH - 2 * MARGIN_X
        usable_h = HEIGHT - BAR_HEIGHT - ACCENT_HEIGHT - 2 * MARGIN_Y
        for cell in range(min(MAX_CELL, usable_w // self.cols), 3, -1):
            font = Font(path, cell, bold)
            if self.rows * (font.ascent + font.descent) <= usable_h:
                self.cell = cell
                return font
        sys.exit(f"cast2mp4: a {self.cols}x{self.rows} terminal does not fit in {WIDTH}x{HEIGHT}")

    def _base(self, title, logo):
        img = Image.new("RGB", (WIDTH, HEIGHT), rgb(BACKGROUND))
        draw = ImageDraw.Draw(img)
        draw.rectangle([0, 0, WIDTH, BAR_HEIGHT - 1], fill=rgb(BAR))
        img.paste(gradient_strip(WIDTH, ACCENT_HEIGHT), (0, BAR_HEIGHT))

        x_free = MARGIN_X
        if logo and os.path.exists(logo):
            mark = Image.open(logo).convert("RGBA")
            size = BAR_HEIGHT - 22
            mark = mark.resize((round(mark.width * size / mark.height), size), Image.LANCZOS)
            img.paste(mark, (MARGIN_X, (BAR_HEIGHT - size) // 2), mark)
            x_free = MARGIN_X + mark.width + 14
        elif logo:
            print(f"cast2mp4: logo {logo} not found, continuing without it", file=sys.stderr)

        name_font = ImageFont.truetype(sans(800), 22)
        draw.text((x_free, BAR_HEIGHT // 2), "QA Harness", font=name_font, fill=rgb(TEXT), anchor="lm")
        x_free += draw.textlength("QA Harness", font=name_font) + 24

        if title:
            path = sans(600)
            for size in range(19, 11, -1):
                font = ImageFont.truetype(path, size)
                if draw.textlength(title, font=font) <= WIDTH - MARGIN_X - x_free:
                    break
            draw.text((WIDTH - MARGIN_X, BAR_HEIGHT // 2), title, font=font, fill=rgb(MUTED), anchor="rm")
        return img

    def _row(self, cells, cursor_x):
        cw, ch, f = self.cw, self.ch, self.font
        background, text = rgb(BACKGROUND), rgb(TEXT)
        img = Image.new("RGB", (self.cols * cw, ch), background)
        d = ImageDraw.Draw(img)
        stroke = max(1, ch // 14)
        for x, c in enumerate(cells):
            fg, bg = color(c.fg, text), color(c.bg, None)
            if c.reverse:
                fg, bg = (bg or background), fg
            if x == cursor_x:
                fg, bg = background, rgb(CURSOR)
            px = x * cw
            if bg:
                d.rectangle([px, 0, px + cw - 1, ch - 1], fill=bg)
            char = c.data
            if char and not char.isspace():
                font = f
                if ord(char[0]) not in f.cmap:
                    font = self.fallback if self.fallback and ord(char[0]) in self.fallback.cmap else None
                if font is None:
                    self.missing_glyphs.add(char)
                    d.rectangle([px + 2, ch // 4, px + cw - 3, ch - ch // 4], outline=fg)
                else:
                    face = font.bold if c.bold else font.regular
                    d.text((px, f.ascent), char, font=face, fill=fg, anchor="ls")
                    if c.bold and font.fake_bold:
                        d.text((px + 1, f.ascent), char, font=face, fill=fg, anchor="ls")
            if c.underscore:
                y = min(ch - stroke, f.ascent + 2)
                d.rectangle([px, y, px + cw - 1, y + stroke - 1], fill=fg)
            if c.strikethrough:
                y = f.ascent - f.ascent // 3
                d.rectangle([px, y, px + cw - 1, y + stroke - 1], fill=fg)
        return img

    def render(self, screen, with_cursor):
        """Repaints the rows that changed and returns the frame as raw RGB."""
        cur = screen.cursor
        visible = with_cursor and not cur.hidden and cur.y < self.rows and cur.x < self.cols
        for y in range(self.rows):
            line = screen.buffer[y]
            key = (tuple(line[x] for x in range(self.cols)), cur.x if visible and cur.y == y else None)
            if self.drawn[y] == key:
                continue
            row = self.cache.get(key)
            if row is None:
                if len(self.cache) > 4000:
                    self.cache.clear()
                row = self.cache[key] = self._row(*key)
            self.img.paste(row, (self.x0, self.y0 + y * self.ch))
            self.drawn[y] = key
        return self.img.tobytes()


def read_cast(path):
    with open(path, encoding="utf-8") as f:
        header = json.loads(f.readline())
        if header.get("version") != 2:
            sys.exit("cast2mp4: only asciinema v2 is supported")
        events = []
        for line in f:
            if line.strip():
                event = json.loads(line)
                if event[1] == "o":
                    events.append((float(event[0]), event[2]))
    return header, events


def retime(events, speed, max_pause):
    out, previous, t = [], 0.0, 0.0
    for original, data in events:
        delta = max(0.0, original - previous) / speed
        if max_pause > 0:
            delta = min(delta, max_pause)
        t += delta
        previous = original
        out.append((t, data))
    return out


def main():
    ap = argparse.ArgumentParser(description="Turns an asciinema v2 .cast into an MP4 with the QA Harness frame.")
    ap.add_argument("cast")
    ap.add_argument("mp4")
    ap.add_argument("--title", default="", help="caption on the right of the title bar")
    ap.add_argument("--max-pause", type=float, default=2.5, metavar="SEC",
                    help="trims silences longer than SEC (0 = no trimming; default 2.5)")
    ap.add_argument("--hold", type=float, default=2.0, metavar="SEC",
                    help="seconds the last frame is held (default 2)")
    ap.add_argument("--speed", type=float, default=1.0, metavar="X",
                    help="speed factor; applied before --max-pause (default 1)")
    ap.add_argument("--fps", type=int, default=15)
    ap.add_argument("--crf", type=int, default=26, help="x264 quality: higher = lighter (default 26)")
    ap.add_argument("--logo", default=LOGO, help="PNG with transparency for the bar ('' = no logo)")
    ap.add_argument("--no-cursor", action="store_true", help="does not draw the cursor")
    ap.add_argument("--still", nargs=2, metavar=("SEC", "PNG"), action="append", default=[],
                    help="also saves the frame at SEC seconds of the output as PNG (repeatable)")
    a = ap.parse_args()
    if a.speed <= 0 or a.fps <= 0:
        ap.error("--speed and --fps must be greater than 0")

    header, events = read_cast(a.cast)
    events = retime(events, a.speed, a.max_pause)
    cols, rows = int(header["width"]), int(header["height"])
    screen = Screen(cols, rows)
    stream = pyte.Stream(screen)
    frame = Frame(cols, rows, a.title, a.logo)
    stills = {round(float(sec) * a.fps): png for sec, png in a.still}

    end = events[-1][0] if events else 0.0
    frames = max(math.ceil((end + a.hold) * a.fps), math.ceil(end * a.fps) + 1, 1)
    ffmpeg = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error",
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(a.fps), "-i", "-",
         "-an", "-vf", "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int",
         "-c:v", "libx264", "-preset", "slow", "-tune", "stillimage", "-crf", str(a.crf),
         "-g", str(a.fps * 10), "-pix_fmt", "yuv420p",
         "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
         "-movflags", "+faststart", a.mp4],
        stdin=subprocess.PIPE)

    i, raw, failures = 0, None, 0
    try:
        for k in range(frames):
            changed = raw is None
            while i < len(events) and events[i][0] <= k / a.fps + 1e-9:
                try:
                    stream.feed(PRIVATE_CSI.sub("", events[i][1]))
                except Exception as e:  # an odd sequence should not break the video
                    failures += 1
                    if failures == 1:
                        print(f"cast2mp4: pyte could not handle a sequence ({e!r}); continuing", file=sys.stderr)
                i += 1
                changed = True
            if changed:
                raw = frame.render(screen, not a.no_cursor)
            if k in stills:
                frame.img.save(stills[k])
            ffmpeg.stdin.write(raw)
        ffmpeg.stdin.close()
    except BrokenPipeError:
        pass
    if ffmpeg.wait() != 0:
        sys.exit("cast2mp4: ffmpeg failed")

    if frame.missing_glyphs:
        listed = " ".join(sorted(frame.missing_glyphs))
        print(f"cast2mp4: characters without a glyph (drawn as a box): {listed}", file=sys.stderr)
    duration = frames / a.fps
    kb = os.path.getsize(a.mp4) / 1024
    print(f"{a.mp4}: {duration:.1f} s, {frames} frames at {a.fps} fps, {kb:.0f} KB "
          f"({kb / duration * 30:.0f} KB per 30 s), terminal {cols}x{rows}, cell {frame.cw}x{frame.ch} px")


if __name__ == "__main__":
    main()
