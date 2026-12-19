# Pandrew

**HEIC → PDF, with hot chicks and the Pandrew Trio.** A small native Windows app that turns
iPhone HEIC photos into PDFs, while baby chicks keep warm under a heat lamp and an original,
fully synthesised hard-bop piano trio improvises in the background.

![Pandrew on Windows, celebrating a finished PDF](docs/screenshot.png)

*Screenshot taken by the packaged app itself on a Windows build machine (no sound card there, so the trio is silent).*

- Add HEIC/HEIF (and JPEG, PNG, WebP, AVIF, TIFF) by button, folder or drag and drop.
- Reorder (drag or buttons), rotate, remove; large preview.
- One PDF or one PDF per photo; A4, Letter or photo-shaped pages; three quality levels.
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
- Fully offline.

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
```

| Folder | What is in it |
|---|---|
| `src/Pandrew.Core` | HEIC decoding (Magick.NET/libheif), PDF writer, converter, the jazz engine |
| `src/Pandrew` | The Windows Forms app: window, chick scene, music player (NAudio), self-test |
| `tests` | Unit tests and HEIC test photos (`tools/make_fixtures.py` makes them) |
| `tools` | Fixture and icon generators, independent PDF verifier |

Third-party components: see [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
