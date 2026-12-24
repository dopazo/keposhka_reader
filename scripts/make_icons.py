"""
Draws the tab icon, the home-screen icon and the link preview image from the app's own fonts and colours.

    uv run --no-project --with pillow --with fonttools python scripts/make_icons.py
"""

from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT / "public" / "fonts"
RED, RED_DARK, BLACK, CREAM, CONCRETE, GREEN = "#89181a", "#6b1315", "#000000", "#f5f0e6", "#1a1a1a", "#9ccb64"


def glyph_svg(char: str) -> str:
    """A square SVG with one Keposhka glyph, as a path: an SVG favicon cannot load the web font."""
    font = TTFont(FONTS / "KeposhkaRegular.otf")
    glyphs = font.getGlyphSet()
    name = font.getBestCmap()[ord(char)]
    path, bounds = SVGPathPen(glyphs), BoundsPen(glyphs)
    glyphs[name].draw(path)
    glyphs[name].draw(bounds)
    x0, y0, x1, y1 = bounds.bounds
    k = 36 / max(x1 - x0, y1 - y0)
    tx, ty = 32 - (x0 + x1) / 2 * k, 32 + (y0 + y1) / 2 * k
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
        f'<rect width="64" height="64" fill="{BLACK}"/><rect x="4" y="4" width="56" height="56" fill="{RED}"/>'
        f'<path fill="{CREAM}" transform="translate({tx:.3f} {ty:.3f}) scale({k:.5f} {-k:.5f})" d="{path.getCommands()}"/>'
        "</svg>\n"
    )


def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(FONTS / name, size)


def touch_icon(size: int = 180) -> Image.Image:
    s = size * 4  # supersampled
    im = Image.new("RGB", (s, s), RED)
    d = ImageDraw.Draw(im)
    d.rectangle([s * 0.07, s * 0.07, s * 0.93, s * 0.93], outline=BLACK, width=s // 36)
    d.text((s / 2, s / 2), "K", font=font("KeposhkaRegular.otf", int(s * 0.62)), fill=CREAM, anchor="mm")
    return im.resize((size, size), Image.LANCZOS)


def preview() -> Image.Image:
    """1200x630: a poster that shows what the app does, glyphs with the Latin letters laid over them."""
    w, h, k = 1200, 630, 2
    im = Image.new("RGB", (w * k, h * k), CONCRETE)
    d = ImageDraw.Draw(im)
    box = lambda *v: [c * k for c in v]

    # faint diagonal rays behind the poster
    for i in range(-8, 24, 2):
        d.polygon([(i * 90 * k, 0), ((i * 90 + 70) * k, 0), ((i * 90 - 300) * k, h * k), ((i * 90 - 370) * k, h * k)], fill="#1f1f1f")

    d.rectangle(box(0, 0, w, 128), fill=RED)
    for x in range(-128, w, 12):
        d.line(box(x, 128, x + 128, 0), fill=RED_DARK, width=3 * k)
    d.rectangle(box(0, 128, w, 138), fill=BLACK)
    d.text((64 * k, 66 * k), "KEPOSHKA READER", font=font("Oswald-Bold.ttf", 68 * k), fill=CREAM, anchor="lm")
    d.text(((w - 64) * k, 66 * k), "UNOFFICIAL FAN PROJECT", font=font("JetBrainsMono-Regular.ttf", 22 * k), fill=CREAM, anchor="rm")

    # the decoded word: one glyph per column, its letter stamped above like the app's overlay
    word, cell, gap = "KEPOSHKA", 122, 14
    left = (w - len(word) * cell - (len(word) - 1) * gap) / 2
    glyph_font, letter_font = font("KeposhkaRegular.otf", 96 * k), font("Oswald-Bold.ttf", 76 * k)
    for i, ch in enumerate(word):
        x = left + i * (cell + gap)
        d.rectangle(box(x + 8, 186, x + cell + 8, 316), fill=BLACK)
        d.rectangle(box(x, 178, x + cell, 308), fill="#2a2a2a")
        d.text(((x + cell / 2) * k, 243 * k), ch, font=letter_font, fill=GREEN, anchor="mm")
        d.rectangle(box(x, 320, x + cell, 446), outline="#4a4a4a", width=2 * k)
        d.text(((x + cell / 2) * k, 383 * k), ch, font=glyph_font, fill=CREAM, anchor="mm")

    d.text((w / 2 * k, 516 * k), "Point it at Keposhka writing. Read it in English letters.", font=font("Oswald-Medium.ttf", 40 * k), fill=CREAM, anchor="mm")
    d.text((w / 2 * k, 574 * k), "IN YOUR BROWSER  ·  IMAGES NEVER LEAVE YOUR DEVICE  ·  WORKS OFFLINE", font=font("JetBrainsMono-Regular.ttf", 21 * k), fill="#9a9a9a", anchor="mm")
    return im.resize((w, h), Image.LANCZOS)


if __name__ == "__main__":
    public = ROOT / "public"
    (public / "favicon.svg").write_text(glyph_svg("K"), encoding="utf-8", newline="\n")
    touch_icon().save(public / "apple-touch-icon.png", optimize=True)
    preview().save(public / "og.png", optimize=True)
