# Andréw & Blue

**HEIC to PDF, served smooth.** An offline Windows app that turns iPhone HEIC/HEIF photos
into PDFs, with an art-deco lounge to look at and an original jazz band to listen to while it works.

- Import HEIC, HEIF, JPEG, PNG, WebP and AVIF by button, drag and drop (files or whole folders),
  or by dropping photos onto `AndrewAndBlue.exe`.
- Preview, rotate, reorder (drag, buttons or keyboard), sort and remove photos.
- Export **one merged PDF** or **one PDF per photo**, on A4, Letter, Legal or photo-shaped pages,
  with margins and three quality levels.
- A slideshow of seven original art-deco illustrations and "Blue After Hours", an original tune
  played live by a generative Web Audio jazz quartet. Mute (remembered), volume, your own music
  files, and a **work-safe mode** that hides the three glamour scenes.
- Fully offline: the app makes no network requests at all.

## Download

Every push builds Windows artifacts in GitHub Actions (**Actions → Windows build → Artifacts**):

- `AndrewAndBlue-win-x64-zip`: the app folder as a ZIP. Right-click → **Extract All**, then run `AndrewAndBlue.exe`.
- `AndrewAndBlue-portable-exe`: a single self-extracting `.exe` (slower to start).

The build is not code-signed, so SmartScreen shows "Windows protected your PC" the first time:
click **More info → Run anyway**. See `build/README-Windows.txt` (shipped as `README.txt` in the ZIP).

## How the hard parts are handled

| Hazard | What the app does |
|---|---|
| **HEIC variety** | Files are identified by magic bytes, never by extension (a `.heic` that is really a JPEG, and the reverse, both work). Only the HEIF **primary** image is exported (bursts, edits, depth maps and Live Photo stills are ignored). libheif applies `irot`/`imir`/`clap`, and EXIF Orientation is deliberately **not** applied again, so portrait iPhone photos are never double-rotated. The primary item's `colr` box is parsed (ICC or nclx), Display P3 pixels are tagged as P3 and converted to sRGB by Chromium, so PDFs don't look washed out. 10-bit, alpha (composited on white), grid/tiled and multi-image files are covered by tests. HEIF sequences are rejected with a clear message. |
| **Memory on big batches** | Decoding runs in Web Workers, one photo at a time per worker; photos over 20 MP are decoded alone. Only 480 px thumbnails are kept. WebAssembly memory never shrinks, so a worker is replaced after any decode that grows its heap past 256 MB. The PDF is **streamed to disk** page by page (no pdf-lib, no whole PDF in memory). Measured: 30 × 48 MP photos at full resolution peak at about 1.35 GB in one process. Progress and Cancel are always available. |
| **Page geometry and file names** | A4/Letter/Legal with "match each photo" orientation, or photo-shaped pages; images are fitted inside the margins with their aspect ratio. One-PDF-per-photo names are sanitised for Windows (`<>:"/\|?*`, trailing dots, `CON`, `NUL.txt`, `COM¹`…), deduplicated case-insensitively against the batch and the folder (`IMG_0001.pdf`, `img_0001 (2).pdf`), NFC-normalised and length-limited for the 260-character path limit. PDFs are written to a temporary file and renamed into place; if the target is open in a PDF viewer the file is saved as "name (2).pdf" instead of losing the work. Disk-full, Controlled Folder Access and OneDrive "online-only" errors get plain-English messages. PDF metadata is UTF-16 so any name survives. |
| **Electron and Windows packaging** | Sandboxed renderer, `contextIsolation` on, `nodeIntegration` off, a tiny preload API, strict CSP (`script-src 'self' 'wasm-unsafe-eval'`, no `unsafe-inline`), a custom `app://` origin served from inside the asar (so the WASM needs no unpacking), navigation, new windows, permissions and all http(s)/ws traffic blocked, the spell-check dictionary download disabled. The renderer never reads paths: it only gets opaque ids for files the user picked, dropped or opened with the app. Electron fuses: no `RunAsNode`, no `NODE_OPTIONS`, no `--inspect`, asar integrity on. Single-instance lock with "open with" forwarding. The exe and user-data folder are ASCII (`AndrewAndBlue.exe`, `%APPDATA%\Andrew and Blue`); the é only appears in the UI. |
| **Media and content** | Music starts on the Export click (autoplay-safe) and fades out afterwards, or plays "always"/"never". Mute and volume are remembered. All artwork and music are original to this repository and listed in the Credits dialog. Work-safe mode hides the glamour scenes (`Ctrl+Shift+W`). |

## Develop

```bash
npm ci
npm start                 # builds the renderer and runs the app
npm run test:unit         # node:test unit tests
pip install pillow pillow-heif pypdf numpy
npm run fixtures          # synthetic edge-case photos + pinned real iPhone samples
npm run test:e2e          # drives the real app and verifies the PDFs with Python
npm run dist              # Windows zip + portable exe (run on Windows)
```

The end-to-end test launches the app with test photos as command-line arguments, drives it over
the Chrome DevTools protocol, exports both PDF modes, and then decodes every page and compares it
with an independent decode (pillow-heif + LittleCMS) to catch rotation, colour and layout errors.
In CI it runs against the packaged `AndrewAndBlue.exe`.

## Layout

```
src/main/        main process: window, protocol, IPC, file access, streaming PDF writer, settings
src/preload/     the sandboxed bridge (window.ab)
src/shared/      format sniffing, HEIF box parsing, Windows-safe naming
src/renderer/    UI, decoder worker (libheif WASM), art, music
test/            unit tests, end-to-end runner and PDF verifier
scripts/         renderer build, fixture generation, sample download
```

Third-party components and licences: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Also in this repository

- [`junkyard-drop/`](junkyard-drop/README.md) – **Junkyard Drop**, an old-school falling-crate puzzle game
  for Google TV / Android TV, for one or two players.
