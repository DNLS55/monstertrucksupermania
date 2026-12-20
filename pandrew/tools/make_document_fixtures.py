"""Makes the mixed-format fixtures for Pandrew's All-to-PDF tests (python-docx, openpyxl, reportlab, Pillow)."""
import io, os, sys
from email.message import EmailMessage
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "..", "tests", "fixtures", "docs")
os.makedirs(OUT, exist_ok=True)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

def page_image(lines, size=(1240, 1754), paper=(255, 255, 255), ink=(20, 20, 20), stamp=False):
    """An A4 page at 150 dpi with typed text, like a scan or a phone photo of a letter."""
    img = Image.new("RGB", size, paper)
    d = ImageDraw.Draw(img)
    y = 110
    for i, (text, px, bold) in enumerate(lines):
        f = ImageFont.truetype(BOLD if bold else FONT, px)
        d.text((110, y), text, font=f, fill=ink)
        y += int(px * 1.7)
    if stamp:
        d.ellipse((850, 1250, 1100, 1500), outline=(200, 20, 20), width=10)
        d.text((890, 1350), "PAID", font=ImageFont.truetype(BOLD, 60), fill=(200, 20, 20))
    return img

LETTER = [
    ("Thames Water Utilities Ltd", 46, True),
    ("Clearwater Court, Vastern Road, Reading RG1 8DB", 24, False),
    ("", 24, False),
    ("INVOICE", 64, True),
    ("Invoice date: 12 March 2024", 30, False),
    ("Invoice number: TW-448812", 30, False),
    ("Account: 9921 4471", 30, False),
    ("", 30, False),
    ("Water supply 1 Jan 2024 to 31 Mar 2024     GBP 123.45", 28, False),
    ("Total due by 2 April 2024                  GBP 123.45", 28, True),
]

# 1. A photo of a printed letter under a warm lamp: no real colour → should become greyscale.
warm = page_image(LETTER, paper=(246, 226, 196), ink=(40, 30, 20))
warm.save(os.path.join(OUT, "letter_photo.jpg"), quality=90)

# 2. A receipt with a red PAID stamp: has real colour.
page_image(LETTER, stamp=True).save(os.path.join(OUT, "stamped.png"))

# 3. A three-page TIFF, as from a scanner or a fax.
pages = [page_image([(f"Scanned page {n}", 60, True), ("Minutes of the meeting", 34, False)]).convert("L") for n in (1, 2, 3)]
pages[0].save(os.path.join(OUT, "scan_three_pages.tiff"), save_all=True, append_images=pages[1:], compression="tiff_lzw")

# 4. An image-only PDF (a scanned document with no text in it).
pages[0].convert("RGB").save(os.path.join(OUT, "scanned_no_text.pdf"), "PDF", resolution=150, save_all=True,
                             append_images=[page_image(LETTER).convert("RGB")])

# 5. A born-digital PDF with real text.
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
c = canvas.Canvas(os.path.join(OUT, "born_digital.pdf"), pagesize=A4)
c.setFont("Helvetica-Bold", 26); c.drawString(72, 760, "Employment Contract")
c.setFont("Helvetica", 12)
c.drawString(72, 730, "This agreement is made on 5 January 2023 between Pandrew Records Ltd and the employee.")
c.drawString(72, 712, "The parties hereby agree to the terms and conditions below.")
c.showPage()
c.setFont("Helvetica", 12); c.drawString(72, 760, "Page two of the contract. Signed by both parties.")
c.save()

# 6. Word and Excel.
import docx
doc = docx.Document()
doc.add_heading("Quotation", 0)
doc.add_paragraph("Bluebird Studios GmbH")
doc.add_paragraph("Datum: 03.02.2025")
doc.add_paragraph("Angebot für die Aufnahme eines Jazz-Quartetts. Gesamtpreis 1.200 EUR.")
doc.save(os.path.join(OUT, "angebot.docx"))

import openpyxl
wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Budget"
ws.append(["Item", "Cost"])
for row in (["Piano tuning", 90], ["Double bass strings", 75], ["Ride cymbal", 240]):
    ws.append(row)
ws.column_dimensions["A"].width = 28
wb.save(os.path.join(OUT, "budget.xlsx"))

# 7. Text formats.
open(os.path.join(OUT, "notes.md"), "w", encoding="utf-8").write(
    "# Session notes\n\nRecorded **live** at the *Pandrew* studio on 2024-11-08.\n\n"
    "- Bass: walking\n- Drums: brushes\n- [x] Mix done\n\n| Take | Length |\n|---|---|\n| 1 | 5:12 |\n| 2 | 4:58 |\n\n```\nlevel = -17 dBFS\n```\n")
open(os.path.join(OUT, "readme.txt"), "w", encoding="cp1252").write("Caf\xe9 receipts \u2013 kept for the tax return.\nTotal: \xa312.50\n")
open(os.path.join(OUT, "tracks.csv"), "w", encoding="utf-8").write('Title;Tempo;Key\n"Pandrew\'s Groove";138;C minor\n"Andrew\'s Mood";126;F minor\n')
open(os.path.join(OUT, "page.html"), "w", encoding="utf-8").write(
    "<!DOCTYPE html><html><head><meta charset='utf-8'><title>Gig poster</title></head>"
    "<body><h1>Friday Night Hard Bop</h1><p>Doors 8 pm. Tickets &pound;10.</p></body></html>")

# 8. An e-mail with an inline picture and an attachment (a PNG of a receipt).
m = EmailMessage()
m["From"] = "Blue Lamp Records <orders@bluelamprecords.co.uk>"
m["To"] = "Andrew <andrew@example.com>"
m["Subject"] = "Your order 5512 has shipped"
m["Date"] = "Tue, 14 May 2024 09:30:00 +0100"
m.set_content("Your order has shipped.")
buf = io.BytesIO(); Image.new("RGB", (40, 40), (30, 60, 200)).save(buf, "PNG")
m.add_alternative("<html><body><p>Your order has <b>shipped</b>.</p><img src='cid:logo'>"
                  "<img src='https://tracker.example.com/open.gif'><script>alert(1)</script></body></html>", subtype="html")
m.get_payload()[1].add_related(buf.getvalue(), "image", "png", cid="<logo>")
rb = io.BytesIO(); page_image(LETTER[:6]).resize((620, 877)).save(rb, "PNG")
m.add_attachment(rb.getvalue(), maintype="image", subtype="png", filename="receipt.png")
m.add_attachment(b"MZ\x90\x00", maintype="application", subtype="octet-stream", filename="setup.exe")
open(os.path.join(OUT, "order.eml"), "wb").write(bytes(m))

# 9. Something Pandrew cannot read.
open(os.path.join(OUT, "mystery.xyz"), "wb").write(b"\x00\x01\x02 not a document")
print("fixtures written to", os.path.abspath(OUT))
