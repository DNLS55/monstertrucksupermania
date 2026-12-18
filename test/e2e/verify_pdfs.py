"""Checks the PDFs produced by the end-to-end run against independent references.

For every page it decodes the source photo with pillow-heif / Pillow (a different
decoder from the app's libheif-wasm), colour-manages it to sRGB, applies the rotation the
test asked for, and compares it with the JPEG embedded in the PDF. It also checks that the
expected orientation is the best match out of all four, so a sideways or double-rotated
page fails even when colours are similar.

usage: python verify_pdfs.py <pdf_dir> <fixture_dir> [<fixture_dir> ...]
needs: pip install pypdf pillow pillow-heif numpy
"""
import io
import json
import os
import sys

import numpy as np
import pillow_heif
from PIL import Image, ImageCms, ImageOps
from pypdf import PdfReader

pillow_heif.register_heif_opener()
# Windows consoles default to cp1252; file names here include ×, é and CJK.
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

pdf_dir = sys.argv[1]
fixture_dirs = sys.argv[2:]
out_dir = os.path.dirname(os.path.abspath(pdf_dir))
items = json.load(open(os.path.join(out_dir, 'items.json'), encoding='utf-8'))
usable = [i for i in items if i['status'] == 'ready']
ROTATED = {'landscape_srgb.heic': 90}
failures = []


def check(cond, msg):
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond:
        failures.append(msg)


def find_source(name):
    for d in fixture_dirs:
        for root, _dirs, files in os.walk(d):
            if name in files:
                return os.path.join(root, name)
    raise FileNotFoundError(name)


SRGB = ImageCms.createProfile('sRGB')


def reference(name, rotation):
    im = Image.open(find_source(name))
    im = ImageOps.exif_transpose(im) if im.format == 'JPEG' else im
    icc = im.info.get('icc_profile')
    if im.mode in ('RGBA', 'LA', 'P'):
        im = im.convert('RGBA')
        bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
        im = Image.alpha_composite(bg, im)
    im = im.convert('RGB')
    if icc:
        im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), SRGB, outputMode='RGB')
    if rotation:
        im = im.rotate(-rotation, expand=True)  # app rotates clockwise
    return im


def small(im, size=(64, 64)):
    return np.asarray(im.convert('RGB').resize(size, Image.BILINEAR)).astype(np.float32)


def page_image(page):
    imgs = page.images
    if len(imgs) != 1:
        return None
    return Image.open(io.BytesIO(imgs[0].data))


def compare(name, rotation, got):
    ref = reference(name, rotation)
    diffs = {}
    for extra in (0, 90, 180, 270):
        cand = ref.rotate(-extra, expand=True) if extra else ref
        diffs[extra] = float(np.abs(small(cand) - small(got)).mean())
    best = min(diffs, key=diffs.get)
    shape_ok = (ref.width >= ref.height) == (got.width >= got.height) or abs(ref.width - ref.height) < 4
    return diffs[0], best, shape_ok


# ------------------------------------------------------------------ merged PDF
merged = [f for f in os.listdir(pdf_dir) if f.lower().endswith('.pdf')]
check(len(merged) == 1, f'exactly one merged PDF written ({merged})')
leftovers = [f for f in os.listdir(pdf_dir) if f.endswith('.partial')]
check(not leftovers, 'no temporary .partial files left behind')
if merged:
    reader = PdfReader(os.path.join(pdf_dir, merged[0]), strict=True)
    check(len(reader.pages) == len(usable), f'merged PDF has {len(reader.pages)} pages, expected {len(usable)}')
    check((reader.metadata or {}).get('/Producer') == 'Andréw & Blue', 'PDF producer metadata is set (Unicode-safe)')
    for page, item in zip(reader.pages, usable):
        name = item['name']
        got = page_image(page)
        if got is None:
            check(False, f'{name}: page has exactly one image')
            continue
        diff, best, shape_ok = compare(name, ROTATED.get(name, 0), got)
        check(best == 0 and diff < 14, f'{name}: page matches the source photo upright (diff {diff:.1f}, best extra rotation {best})')
        check(shape_ok, f'{name}: page image keeps the right portrait/landscape shape ({got.width}×{got.height})')
        w = float(page.mediabox.width)
        h = float(page.mediabox.height)
        check(abs(min(w, h) - 595.28) < 0.5 and abs(max(w, h) - 841.89) < 0.5, f'{name}: page is A4 ({w:.0f}×{h:.0f})')
        check((w > h) == (got.width > got.height) or got.width == got.height, f'{name}: page orientation follows the photo')
        check(max(got.width, got.height) <= 3000, f'{name}: Balanced quality caps the long edge at 3000 px ({max(got.width, got.height)})')

    # P3 handling: the iPhone photo should be closer to the colour-managed reference than to raw P3 numbers.
    arrow_i = next((k for k, it in enumerate(usable) if it['name'] == 'pug.heic'), None)
    if arrow_i is not None:
        got = page_image(reader.pages[arrow_i])
        raw = Image.open(find_source('pug.heic')).convert('RGB')
        managed = reference('pug.heic', 0)
        d_managed = float(np.abs(small(managed) - small(got)).mean())
        d_raw = float(np.abs(small(raw) - small(got)).mean())
        check(d_managed < d_raw, f'Display P3 photo is converted to sRGB (diff to managed {d_managed:.2f} < raw {d_raw:.2f})')

# ------------------------------------------------------------------ one PDF per photo
ind_dir = os.path.join(pdf_dir, 'individual')
names = sorted(os.listdir(ind_dir)) if os.path.isdir(ind_dir) else []
check(len(names) == len(usable), f'{len(names)} individual PDFs written, expected {len(usable)}')
for expected in ['CON_.pdf', 'IMG_0001.pdf', 'img_0001 (2).pdf', 'IMG_0001.HEIC.pdf', 'Café Ünïcødé 写真 📷.pdf', 'really_a_jpeg.pdf']:
    check(expected in names, f'individual export contains "{expected}"')
for n in names:
    r = PdfReader(os.path.join(ind_dir, n), strict=True)
    if len(r.pages) != 1:
        check(False, f'{n} has exactly one page')

print(f'\n{len(failures)} PDF check(s) failed' if failures else '\nAll PDF checks passed')
sys.exit(1 if failures else 0)
