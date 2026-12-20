"""Draws Pandrew's icon (a panda holding a PDF page) at every Windows icon size.

Usage: python make_icon.py OUT.ico [OUT.png]
"""
import sys
from PIL import Image, ImageDraw

BLUE = (27, 63, 139, 255)
AMBER = (242, 169, 0, 255)
INK = (20, 20, 24, 255)
WHITE = (250, 248, 240, 255)


def draw(size):
    s = size * 4  # supersample
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    u = s / 64
    d.rounded_rectangle([1 * u, 1 * u, 63 * u, 63 * u], radius=14 * u, fill=BLUE)
    # PDF page behind the panda, top right.
    d.polygon([(36 * u, 6 * u), (54 * u, 6 * u), (58 * u, 10 * u), (58 * u, 30 * u), (36 * u, 30 * u)], fill=WHITE)
    d.rectangle([39 * u, 19 * u, 55 * u, 26 * u], fill=AMBER)
    # Ears.
    d.ellipse([9 * u, 14 * u, 23 * u, 28 * u], fill=INK)
    d.ellipse([33 * u, 14 * u, 47 * u, 28 * u], fill=INK)
    # Face.
    d.ellipse([10 * u, 19 * u, 46 * u, 55 * u], fill=WHITE)
    # Eye patches (tilted ovals) and eyes.
    d.ellipse([16 * u, 30 * u, 25 * u, 42 * u], fill=INK)
    d.ellipse([31 * u, 30 * u, 40 * u, 42 * u], fill=INK)
    d.ellipse([19 * u, 33 * u, 23 * u, 37 * u], fill=WHITE)
    d.ellipse([33 * u, 33 * u, 37 * u, 37 * u], fill=WHITE)
    # Nose and smile.
    d.ellipse([25 * u, 42 * u, 31 * u, 46 * u], fill=INK)
    d.arc([23 * u, 43 * u, 33 * u, 51 * u], start=20, end=160, fill=INK, width=max(1, int(1.6 * u)))
    # Amber "music" note bottom right.
    d.ellipse([47 * u, 47 * u, 55 * u, 54 * u], fill=AMBER)
    d.rectangle([53 * u, 34 * u, 55 * u, 51 * u], fill=AMBER)
    d.polygon([(55 * u, 34 * u), (61 * u, 38 * u), (61 * u, 41 * u), (55 * u, 38 * u)], fill=AMBER)
    return im.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    out = sys.argv[1]
    big = draw(256)
    big.save(out, sizes=[(16, 16), (20, 20), (24, 24), (32, 32), (40, 40), (48, 48), (64, 64), (128, 128), (256, 256)])
    if len(sys.argv) > 2:
        draw(512).save(sys.argv[2])
