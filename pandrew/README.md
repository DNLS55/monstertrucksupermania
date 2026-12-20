# Pandrew

**All → PDF, with hot chicks and the Pandrew Trio.** A small native Windows app that turns
anything – iPhone photos, scans, PDFs, Word/Excel/PowerPoint, web pages, text and e-mails – into
small, searchable PDFs named after what they say, while baby chicks keep warm under a heat lamp
and an original, fully synthesised hard-bop piano trio improvises in the background.

![Pandrew on Windows, celebrating a finished PDF](docs/screenshot.png)

*Screenshot taken by the packaged app itself on a Windows build machine (no sound card there, so the trio is silent).*

- **All to PDF:** HEIC/HEIF, JPEG, PNG, WebP, AVIF, multi-page TIFF; PDFs (pages with text are
  copied as they are, scanned pages are re-read); Word, Excel, PowerPoint, ODF and RTF (via
  Microsoft Office, else LibreOffice); HTML, SVG, text, Markdown and CSV (via Edge); e-mails
  (.eml and Outlook .msg, laid out with their headers, followed by their attachments, with web
  trackers removed). By button, folder or drag and drop.
- **Searchable:** OCR with the engine built into Windows; every word is laid invisibly over the
  picture in a glyph-less Unicode font, so search, selection and copy line up with the scan.
- **Small:** pages without real colour become greyscale JPEG with the paper whitened; content
  streams are compressed. A photographed A4 letter is about 50 KB.
- **Named from its contents:** an offline namer finds the date, kind (invoice, receipt,
  contract, payslip… in English, German and French) and sender – “2024-03-12 Invoice – Thames
  Water Utilities Ltd”. If Claude Code or the Codex CLI is installed and signed in, Claude and
  ChatGPT are asked too, using the subscription sign-in (API-key variables are removed).
- Reorder (drag or buttons), rotate, remove; large preview.
- One PDF or one PDF per file; A4, Letter or photo-shaped pages; three quality levels.
- Photos are identified by content, never by name; HEIC rotation is applied once (no
  double-rotated portraits); wide-gamut colour is converted to sRGB; transparency lands on white.
- PDFs are streamed to disk page by page by Pandrew's own writer, written to a temporary file and
  renamed into place. A target that is open in a PDF viewer is saved as "name (2).pdf".
- **Hot chicks:** six animated chicks (one in shades, one in a pork-pie hat) that dance on the
  beat, peck, hop, cheep and celebrate finished PDFs. Or a slideshow of your own folder.
- **The Pandrew Trio:** piano (additive synthesis with inharmonic partials), upright bass
  (Karplus–Strong) and drums (synthesised ride, hi-hat "chick", feathered kick, snare comping),
  playing three original tunes with walking bass, rootless-voicing comping and an improvised
  solo that is different every chorus. Vinyl crackle optional.
- Offline, except for the optional Claude/ChatGPT naming.

## Download

Every push builds Windows artifacts in GitHub Actions (**Actions → Pandrew (Windows) → Artifacts**):
`Pandrew-win-x64` is a ZIP with a single `Pandrew.exe` (self-contained, no .NET install needed).
`Pandrew-selftest` holds the screenshots, PDFs and music recorded by the packaged app on a
Windows machine during the build.

## Develop

```bash
cd pandrew
dotnet test tests/Pandrew.Core.Tests            # runs on Windows, macOS or Linux
dotnet publish src/Pandrew/Pandrew.csproj -c Release -o publish   # Windows exe (builds on any OS)
publish/Pandrew.exe --selftest tests/fixtures selftest           # on Windows
python tools/verify_pdfs.py tests/fixtures "selftest/all photos.pdf" "selftest/per photo"
python tools/verify_documents.py selftest
```

On Linux the tests use Tesseract and poppler (if installed) in place of Windows OCR and the
Windows PDF renderer, and LibreOffice for office files.

| Folder | What is in it |
|---|---|
| `src/Pandrew.Core` | Decoding (Magick.NET/libheif), PDF writer with OCR text layer, All-to-PDF pipeline, namers, the jazz engine |
| `src/Pandrew` | The Windows Forms app: window, naming dialog, Windows OCR/PDF/Office/Edge adapters, chick scene, music player (NAudio), self-test |
| `tests` | Unit tests, HEIC test photos and mixed documents (`tools/make_fixtures.py`, `tools/make_document_fixtures.py`) |
| `tools` | Fixture and icon generators, independent PDF verifier |

Third-party components: see [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
