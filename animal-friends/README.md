# Animal friends – talking friends for Google TV

Four apps from one code base: **Adi Adler** (German), **Blue Elephant** (Thai), **Paddy Teddy** (British English) and **Krake** (games and chat in German).
The remote is the input; the TV's own text-to-speech and speech recognition do the talking. Teaching and games need no AI. Chatting asks a
small helper on the home network, whose address is set under Parents.

- `web/` the page (art, words, logic, layout); `tools/build-page.py` joins it into one file
- `android/` the TV app: a WebView with a speech bridge; `FRIEND=krake android/build-apk.sh`
- published by `appstore/tools/build-all.sh`
