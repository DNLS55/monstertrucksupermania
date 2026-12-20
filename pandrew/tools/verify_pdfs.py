"""Independent check of Pandrew's PDFs.

For every page: the PDF opens with pypdf, the embedded photo decodes with Pillow, the page
orientation matches the photo, and the photo matches an independent decode of the source
(pillow-heif) – same shape, not rotated, similar colours.

Usage: python verify_pdfs.py PHOTOS_DIR ONE.pdf PER_PHOTO_DIR
"""
import io
import sys
from pathlib import Path

import pillow_heif
from PIL import Image, ImageChops, ImageOps, ImageStat
from pypdf import PdfReader

pillow_heif.register_heif_opener()
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
SUPPORTED = {".heic", ".heif", ".hif", ".avif", ".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".gif", ".bmp"}


def source(path):
    im = Image.open(path)
    im = ImageOps.exif_transpose(im) if im.format != "HEIF" else im
    if im.mode in ("RGBA", "LA", "P"):
        bg = Image.new("RGB", im.size, "white")
        im = im.convert("RGBA")
        bg.paste(im, mask=im.split()[3])
        im = bg
    return im.convert("RGB")


def compare(page, photo, label):
    mb = page.mediabox
    pw, ph = float(mb.width), float(mb.height)
    imgs = list(page.images)
    assert len(imgs) == 1, f"{label}: expected one image, found {len(imgs)}"
    got = Image.open(io.BytesIO(imgs[0].data)).convert("RGB")
    want = source(photo)
    # Same aspect ratio (no rotation, no squashing).
    assert abs(got.width / got.height - want.width / want.height) < 0.02, f"{label}: aspect {got.size} vs {want.size}"
    # Page orientation follows the photo.
    if abs(want.width - want.height) > 4:
        assert (pw > ph) == (want.width > want.height), f"{label}: page {pw:.0f}x{ph:.0f} for photo {want.size}"
    # Pixels match a small independent decode.
    a = got.resize((64, 64)); b = want.resize((64, 64))
    diff = ImageStat.Stat(ImageChops.difference(a, b)).mean
    assert max(diff) < 18, f"{label}: looks different from the source (mean diff {diff})"
    flipped = ImageStat.Stat(ImageChops.difference(a, b.rotate(180))).mean
    assert max(diff) < max(flipped) or max(flipped) < 3, f"{label}: may be upside down"
    print(f"ok  {label}: {got.size[0]}x{got.size[1]} on {pw:.0f}x{ph:.0f} pt, mean diff {max(diff):.1f}")


def main(photos_dir, one_pdf, per_dir):
    photos = sorted(p for p in Path(photos_dir).iterdir() if p.suffix.lower() in SUPPORTED)
    reader = PdfReader(one_pdf)
    assert len(reader.pages) == len(photos), f"{len(reader.pages)} pages for {len(photos)} photos"
    for page, photo in zip(reader.pages, photos):
        compare(page, photo, f"{Path(one_pdf).name} ← {photo.name}")
    for photo in photos:
        pdf = Path(per_dir) / (photo.stem + ".pdf")
        r = PdfReader(pdf)
        assert len(r.pages) == 1
        compare(r.pages[0], photo, f"{pdf.name}")
    print(f"All {len(photos) * 2} pages verified.")


if __name__ == "__main__":
    main(*sys.argv[1:4])
