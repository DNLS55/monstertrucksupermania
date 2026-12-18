# Third-party notices

Andréw & Blue bundles the following third-party software. Everything else in the app,
including all artwork and music, is original to this project.

| Component | Used for | Licence |
|---|---|---|
| [libheif](https://github.com/strukturag/libheif) | Reading HEIC/HEIF files | LGPL-3.0 |
| [libde265](https://github.com/strukturag/libde265) | HEVC (H.265) image decoding inside libheif | LGPL-3.0 |
| [libheif-js](https://github.com/catdad-experiments/libheif-js) 1.23.7 | WebAssembly build of libheif | LGPL-3.0 |
| [Electron](https://www.electronjs.org/) 45 | Application shell | MIT |
| [Chromium](https://www.chromium.org/) | Rendering, JPEG encoding, colour management | BSD-3-Clause and others, see `LICENSES.chromium.html` in the app folder |

The libheif/libde265 WebAssembly module is shipped unmodified as part of
`resources/app.asar` (`app-dist/renderer/decoder-worker.js`). Under the LGPL you may
replace it with your own build: rebuild this project from source with a different
`libheif-js` version or your own libheif WebAssembly build. Full licence texts are in
`resources/licenses/`.

HEVC is covered by patents in some countries. This app decodes HEVC images only on the
user's own computer, using the open-source libde265 decoder.
