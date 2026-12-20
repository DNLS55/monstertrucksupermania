# Junkyard Drop

An old-school falling-crate puzzle game for **Google TV / Android TV**, for **one or two players**.
Stack the falling crates to fill whole rows – and a monster truck drives across and flattens every
full row. Crush four rows at once for a **MONSTER CRUSH**.

![Title screen](store/screenshots/1-title.png)

- **1 player:** classic marathon – the speed rises every ten rows, with a top-ten table and arcade-style
  three-letter name entry.
- **2 players:** side-by-side duel, best of three rounds. Crushing two or more rows dumps junk rows on
  your rival. Each player picks their own start level, so a parent can play a child on fair terms.
- **Drivers:** before each game, pick Lucas, Vanessa, Daniel, Guest 1 or Guest 2. Each driver keeps
  their own start level, best score and trophy count on the TV, and 2-player games keep a head-to-head
  tally (for example “Lucas 3 – 1 Daniel”). Named drivers’ high scores are saved under their name;
  guests type their initials.
- Original 8-bit chiptune music and sound effects, synthesised live (no audio files).
- Retro pixel art, all drawn by the code: night-time junkyard, crate sprites, the monster truck.
- Works with the **TV remote alone** (D-pad and OK), with Bluetooth **gamepads**, with a keyboard, and
  with **touch** on phones and tablets.
- Fully offline. No adverts, no accounts, no in-app purchases, no tracking, no permissions.

## Controls

| | Move | Faster | Turn | Turn back | Slam down | Pause |
|---|---|---|---|---|---|---|
| TV remote | ◀ ▶ | ▼ | ▲ or OK | – | – | Back |
| Gamepad | D-pad / stick | ▼ | A | B | X or Y | Start |
| Keyboard 1 | ← → | ↓ | ↑, Enter | Comma, Z | Space | Esc |
| Keyboard 2 | A D | S | W, F | Q | G | – |
| Touch | buttons | button | TURN | – | SLAM | ‖ |

In the menu, **UP BUTTON** switches ▲ between “turn” and “slam”. **DROP SHADOW** shows where the
crate will land (switch it off for the purist experience).

**Two players on Google TV:** each player needs their own controller. The remote plus one Bluetooth
gamepad works, as do two gamepads. Each player presses OK (or A) on the join screen to claim a side.

## Install on your family’s Google TVs (sideloading)

Every push builds the app in GitHub Actions: **Actions → Junkyard Drop (Google TV / Android) →
latest run → Artifacts → `JunkyardDrop-android`**. Inside is `JunkyardDrop-debug.apk`.

1. On the TV: **Settings → System → About**, select **Android TV OS build** seven times to enable
   developer options, then **Settings → Apps → Security & restrictions → Unknown sources** and allow
   the app you will use to install (for example *Downloader* or *Send Files to TV*).
2. Copy `JunkyardDrop-debug.apk` to the TV with that app, open it and choose **Install**.
3. Junkyard Drop appears in **Apps** on the Google TV home screen, with its own banner.

From a computer with Android platform tools, `adb connect <tv-ip-address>` followed by
`adb install JunkyardDrop-debug.apk` also works.

## Publish on Google Play (and Google Play family sharing)

Google Play is the store Google TV uses, and an app bought or installed there can be shared with up to
five family members through **Google Play Family Library**.

1. Create an upload key once (keep the file and passwords safe – they cannot be recovered):

   ```bash
   keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```

2. Add four repository secrets (**Settings → Secrets and variables → Actions**):
   `JD_UPLOAD_KEYSTORE_BASE64` (the output of `base64 -w0 upload.jks`), `JD_UPLOAD_KEYSTORE_PASSWORD`,
   `JD_UPLOAD_KEY_ALIAS` (`upload`) and `JD_UPLOAD_KEY_PASSWORD`. The next build then also contains a
   signed `JunkyardDrop.aab` (for Play) and `JunkyardDrop.apk`.
3. In the Google Play Console create the app, upload `JunkyardDrop.aab`, and under
   **Advanced settings → Form factors** add **Google TV / Android TV**.
4. Store listing assets are ready in [`store/`](store): `icon-512.png`, `feature-graphic-1024x500.png`,
   `tv-banner-1280x720.png` and 1920 × 1080 screenshots in `store/screenshots/`.
5. Policy answers that fit this app: **Ads:** none. **Data safety:** no data collected or shared.
   **Target audience:** can include children (the game meets the Families policy: no ads, no data
   collection, no external links). **Content rating:** answer the IARC questionnaire – there is no
   violence beyond cartoon vehicles flattening crates. **Privacy policy URL:** publish
   [`PRIVACY.md`](PRIVACY.md) (for example via GitHub Pages) and give its address.

The version code is the GitHub Actions run number, so every build can be uploaded as an update.

## Play in a browser

The game also runs in any modern browser: serve the `web/` folder (for example
`python3 -m http.server -d junkyard-drop/web`) and open it. Gamepads work through the browser’s
Gamepad API.

## How it is built

| Part | Where |
|---|---|
| Game rules (no drawing; unit-tested in Node) | `web/js/core.js` |
| Pixel art, monster truck, junkyard background | `web/js/gfx.js` |
| Pixel font | `web/js/font.js` |
| Chiptune music and sound effects (Web Audio) | `web/js/audio.js` |
| Remote, gamepad, keyboard and native input | `web/js/input.js` |
| Menus, 1- and 2-player flow, effects, touch, high scores | `web/js/main.js` |
| Android TV app: WebView serving the game from the APK only | `android/app/src/main/java/.../MainActivity.java` |
| Launcher icons, TV banner and store graphics generator | `tools/make-art.mjs` |

The Android app opens the game at `https://appassets.androidplatform.net/web/index.html`, a fixed
address that never reaches the network: every request is answered from the APK’s own `assets/web`
folder, and anything else is refused. The app declares no permissions at all, not even internet access.
Key events are read in the activity, so each remote or gamepad keeps its own device id – that is
what lets two controllers play as two separate players.

### Develop and test

```bash
node --test junkyard-drop/test/core.test.js     # game rules
node junkyard-drop/test/smoke.mjs                # drives the browser build with Playwright, saves screenshots
node junkyard-drop/tools/make-art.mjs            # re-renders icons, banner and store art
gradle -p junkyard-drop/android assembleDebug    # needs the Android SDK (platform 36) and JDK 17+
```

## Name and originality

Junkyard Drop is an original game in the falling-block puzzle genre. Its name, artwork, music, truck,
crate designs and junkyard theme were all created for this project; it does not use the name, logo,
music or look of any existing game.
