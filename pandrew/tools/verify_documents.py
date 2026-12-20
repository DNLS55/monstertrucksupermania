"""Independent check of Pandrew's All-to-PDF output on Windows (pypdf only, no Pandrew code).

Usage: python verify_documents.py SELFTEST_DIR
Reads SELFTEST_DIR/selftest.log to learn whether Windows OCR and an office converter were available.
"""
import sys
from pathlib import Path
from pypdf import PdfReader

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


def text(pdf):
    return " ".join((p.extract_text() or "") for p in PdfReader(pdf).pages)


def main(selftest):
    root = Path(selftest)
    log = (root / "selftest.log").read_text(encoding="utf-8", errors="replace")
    ocr = "OCR: NOT AVAILABLE" not in log
    office = any(f"{n}=yes" in log for n in ("Microsoft Word", "LibreOffice"))
    each = root / "docs" / "each"
    problems = []

    def expect(name, *words, max_kb=None, pages=None):
        pdf = each / name
        if not pdf.exists():
            problems.append(f"{name}: missing"); return
        kb = pdf.stat().st_size / 1024
        r = PdfReader(pdf)
        t = text(pdf)
        for w in words:
            if w.lower() not in t.lower():
                problems.append(f"{name}: text “{w}” not found (got: {t[:120]!r})")
        if max_kb and kb > max_kb:
            problems.append(f"{name}: {kb:.0f} KB, expected under {max_kb} KB")
        if pages and len(r.pages) != pages:
            problems.append(f"{name}: {len(r.pages)} pages, expected {pages}")
        print(f"ok  {name}: {len(r.pages)} pages, {kb:.0f} KB, {len(t)} characters of text")

    ocr_words = ("Thames", "Invoice") if ocr else ()
    expect("letter_photo.pdf", *ocr_words, max_kb=200, pages=1)
    expect("stamped.pdf", *ocr_words, max_kb=250, pages=1)
    expect("scanned_no_text.pdf", *(("Scanned", "Thames") if ocr else ()), max_kb=400, pages=2)
    expect("scan_three_pages.pdf", *(("Minutes",) if ocr else ()), max_kb=300, pages=3)
    expect("born_digital.pdf", "Employment Contract", "hereby agree", pages=2)
    expect("order.pdf", "Your order 5512 has shipped", "Blue Lamp Records")
    expect("notes.pdf", "Session notes", "brushes")
    expect("page.pdf", "Friday Night Hard Bop")
    expect("readme.pdf", "Café receipts")
    if office:
        expect("angebot.pdf", "Bluebird Studios")
        expect("budget.pdf", "Ride cymbal")
    else:
        print("(no office converter on this machine: Word and Excel files not checked)")

    # The grey letter photo is stored as a greyscale picture.
    if (each / "letter_photo.pdf").exists():
        page = PdfReader(each / "letter_photo.pdf").pages[0]
        xobj = page["/Resources"]["/XObject"]
        cs = [xobj[k].get_object()["/ColorSpace"] for k in xobj]
        if "/DeviceGray" not in cs:
            problems.append(f"letter_photo.pdf: picture colour space {cs}, expected /DeviceGray")

    everything = root / "docs" / "everything.pdf"
    n = len(PdfReader(everything).pages)
    print(f"ok  everything.pdf: {n} pages, {everything.stat().st_size / 1024:.0f} KB")
    if n < 14:
        problems.append(f"everything.pdf: only {n} pages")

    if problems:
        print("\nPROBLEMS:\n" + "\n".join(problems))
        sys.exit(1)
    print(f"All document checks passed (OCR {'on' if ocr else 'not available'}, office converter {'yes' if office else 'no'}).")


if __name__ == "__main__":
    main(sys.argv[1])
