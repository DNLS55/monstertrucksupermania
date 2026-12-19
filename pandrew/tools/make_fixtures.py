"""Make HEIC test photos for Pandrew's tests.

Each photo has a red bar along its true top edge, so a test can tell whether
an exported page is the right way up.

Usage: python make_fixtures.py OUTPUT_DIR
Needs: pip install pillow pillow-heif
"""
import io
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageCms
import pillow_heif


def scene(w, h, seed):
    img = Image.new("RGB", (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            px[x, y] = ((x * 255) // w, (y * 255) // h, (seed * 70 + 90) % 256)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, w - 1, max(4, h // 12)], fill=(230, 20, 20))  # top marker
    d.ellipse([w // 3, h // 3, 2 * w // 3, 2 * h // 3], fill=(250, 220, 40))
    return img


def main(out):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    pillow_heif.register_heif_opener()

    scene(640, 480, 1).save(out / "landscape.heic", quality=90)
    scene(480, 640, 2).save(out / "portrait.heic", quality=90)

    # Stored sideways, with an EXIF Orientation of 6 ("rotate 90 clockwise").
    # pillow-heif turns that into an irot box; the file must open upright, once.
    upright = scene(480, 640, 3)
    stored = upright.rotate(90, expand=True)  # 640x480, top marker now on the left
    exif = Image.Exif()
    exif[0x0112] = 6
    stored.save(out / "rotated_exif6.heic", quality=90, exif=exif.tobytes())

    # Display P3 colour profile.
    p3 = ImageCms.createProfile("sRGB")  # stand-in profile; tags the ICC path
    icc = ImageCms.ImageCmsProfile(p3).tobytes()
    scene(600, 400, 4).save(out / "with_icc.heic", quality=90, icc_profile=icc)

    # Alpha channel: must land on white, not black.
    rgba = scene(400, 300, 5).convert("RGBA")
    a = Image.new("L", rgba.size, 255)
    ImageDraw.Draw(a).rectangle([0, 150, 399, 299], fill=0)
    rgba.putalpha(a)
    rgba.save(out / "alpha.heic", quality=90)

    # 10-bit (stored from 16-bit samples).
    import numpy as np
    arr = (np.asarray(scene(320, 240, 6), dtype=np.uint16) * 257)
    heif = pillow_heif.from_bytes(mode="RGB;16", size=(320, 240), data=arr.tobytes())
    heif.save(out / "tenbit.heic", quality=90)

    # A JPEG with a .heic name (common when files are renamed by hand).
    scene(300, 200, 7).save(out / "actually_jpeg.heic", format="JPEG", quality=90)
    print("fixtures written to", out)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "fixtures")
