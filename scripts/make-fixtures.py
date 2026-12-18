"""Generates synthetic edge-case test photos (all original, made here).

Usage: python scripts/make-fixtures.py <out_dir> [--big]
Needs: pip install pillow pillow-heif numpy
"""
import os
import sys

import numpy as np
import pillow_heif
from PIL import Image, ImageDraw

out = sys.argv[1]
big = '--big' in sys.argv
os.makedirs(out, exist_ok=True)


def scene(w, h, label, hue=(40, 90, 200)):
    yy, xx = np.mgrid[0:h, 0:w]
    r = (xx / w * 255).astype(np.uint8)
    g = (yy / h * 255).astype(np.uint8)
    b = np.full((h, w), hue[2], np.uint8)
    im = Image.fromarray(np.dstack([r, g, b]), 'RGB')
    d = ImageDraw.Draw(im)
    # An "up" arrow so orientation mistakes are obvious.
    cx = w // 2
    s = min(w, h) // 3
    d.polygon([(cx, h // 2 - s), (cx - s // 2, h // 2), (cx + s // 2, h // 2)], fill=(255, 255, 255))
    d.rectangle([cx - s // 6, h // 2, cx + s // 6, h // 2 + s], fill=(255, 255, 255))
    d.text((10, 10), label, fill=(0, 0, 0))
    return im


def save_heif(im, name, **kw):
    hf = pillow_heif.from_pillow(im)
    hf.save(os.path.join(out, name), quality=80, **kw)


# 1. Plain sRGB landscape and portrait
save_heif(scene(1600, 1200, 'landscape'), 'landscape_srgb.heic')
save_heif(scene(1200, 1600, 'portrait'), 'portrait_srgb.heic')

# 2. 10-bit HEIC (HDR-style container)
im16 = scene(1200, 900, '10-bit')
h10 = pillow_heif.from_bytes(mode='RGB;16', size=im16.size,
                             data=(np.asarray(im16).astype(np.uint16) * 257).tobytes())
h10.save(os.path.join(out, 'ten_bit.heic'), quality=80)

# 3. HEIC with transparency
rgba = scene(800, 800, 'alpha').convert('RGBA')
a = Image.new('L', rgba.size, 0)
ImageDraw.Draw(a).ellipse([50, 50, 750, 750], fill=255)
rgba.putalpha(a)
save_heif(rgba, 'alpha.heic')

# 4. Multi-image HEIC (primary is the second image added)
multi = pillow_heif.from_pillow(scene(640, 480, 'secondary', hue=(0, 0, 30)))
multi.add_from_pillow(scene(640, 480, 'PRIMARY'))
multi.save(os.path.join(out, 'multi_primary_second.heic'), quality=80, primary_index=1)

# 5. Lying extensions and broken files
scene(1000, 750, 'jpeg named heic').save(os.path.join(out, 'really_a_jpeg.heic'), format='JPEG', quality=88)
save_heif(scene(1000, 750, 'heic named jpg'), 'really_a_heic.jpg')
with open(os.path.join(out, 'landscape_srgb.heic'), 'rb') as f:
    data = f.read()
with open(os.path.join(out, 'truncated.heic'), 'wb') as f:
    f.write(data[: len(data) // 3])
with open(os.path.join(out, 'not_an_image.heic'), 'w') as f:
    f.write('hello, I am a text file')

# 6. Unicode and awkward names
save_heif(scene(900, 1200, 'unicode'), 'Café Ünïcødé 写真 📷.heic')
save_heif(scene(900, 600, 'lower'), 'IMG_0001.heic')
save_heif(scene(600, 900, 'upper'), 'IMG_0001.HEIC.heif')
save_heif(scene(700, 700, 'reserved'), 'CON.heic')
os.makedirs(os.path.join(out, 'other_folder'), exist_ok=True)
pillow_heif.from_pillow(scene(800, 600, 'same name, other folder')).save(os.path.join(out, 'other_folder', 'img_0001.HEIC'), quality=80)

# 7. PNG with transparency
rgba.save(os.path.join(out, 'transparent.png'), format='PNG')

# 8. Very large photo (48 MP, like iPhone 15/16 Pro "ProRAW max" HEIC)
if big:
    save_heif(scene(8064, 6048, '48MP'), 'huge_48mp.heic')

print('fixtures written to', out)
