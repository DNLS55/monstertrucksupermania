#!/usr/bin/env python3
"""build-page.py FRIEND OUTDIR – writes OUTDIR/index.html (one page with everything inside) and OUTDIR/fonts."""
import pathlib, shutil, sys
web = pathlib.Path(__file__).resolve().parent.parent / "web"
friend, out = sys.argv[1], pathlib.Path(sys.argv[2])
read = lambda f: (web / f).read_text(encoding="utf8")
page = read("template.html").replace("%%TITLE%%", friend).replace("%%SEARCH%%", "").replace("%%FRIEND%%", friend)
page = "\n".join(l for l in page.split("\n") if "fonts.googleapis.com" not in l)   # the TV uses the bundled fonts
for key, f in (("CHARS", "chars.js"), ("DATA", "data.js"), ("THAI", "thai.js"), ("APP", "app.js")):
    assert "</script" not in read(f).lower(), f
    page = page.replace("%%" + key + "%%", read(f) if f != "thai.js" or friend == "elefant" else "")   # the course is only in the Thai app
out.mkdir(parents=True, exist_ok=True)
(out / "index.html").write_text(page, encoding="utf8")
shutil.copytree(web / "fonts", out / "fonts", dirs_exist_ok=True)
