# Bangkok Kart

A family kart racer for Google TV (built for a 95-inch Sony Bravia), set on real Bangkok streets. The racers are your own family: add a photo from a phone and that face drives a kart.

The look and the game design follow modern console kart racers, but every character, item, sound and piece of music is original. There are no Nintendo characters, names or assets.

## Courses

All six courses follow real streets and parks, traced from OpenStreetMap, with the real buildings extruded around them.

| Course | Kind | Length | What you see |
|---|---|---|---|
| Lumpini Park | circuit | 2.7 km | the lake, swan boats, monitor lizards, park lawns |
| Siam Square | circuit | 1.5 km | malls, video billboards, the skytrain |
| Chatuchak Market | circuit | 1.4 km | market stalls, umbrellas, the clock tower |
| Sukhumvit Road | point to point | 4.2 km | condo towers under the skytrain all the way |
| Silom Road | point to point | 1.7 km | office towers, the skytrain on the first half |
| Yaowarat (Chinatown) | point to point | 1.3 km | the Chinatown gate, neon signs, lanterns, tuk-tuks |

Circuits run one to three laps, chosen so that every race takes about one to three minutes.

Map data © OpenStreetMap contributors, available under the Open Database Licence (ODbL). The credit is also shown on the course-selection screen.

## Playing

- **One to four players**, split-screen. Empty places are filled by computer racers.
- **Kid mode** (on by default; turn it off in Settings) and the **TV remote** both give automatic acceleration and gentle steering help, so a young child can race with just left and right.
- **Speeds:** Easy, Normal, Fast.
- **Rides:** after choosing a driver, each player picks a ride with ◀ ▶: go-kart, tuk-tuk, electric tuk-tuk, taxi, songthaew, motorbike taxi, elephant, horse or food cart. They differ in top speed, acceleration, handling and weight (heavy rides push light ones aside), and each has its own sound.
- **Time of day:** by default the sky follows the real Bangkok clock and date: sunrise, midday sun, sunset, and at night stars, the moon, lit windows, street lamps, neon signs and headlights. Settings → Time of day can fix it to morning, midday, sunset or night.
- **Music:** an original synthwave soundtrack, one song for the menus and one for racing, all synthesised in the browser.

### Controls

| | Gamepad | TV remote | Keyboard (browser) |
|---|---|---|---|
| Steer | stick or d-pad | left / right | arrows (player 2: A / D) |
| Accelerate | A or R2 | automatic | up (W) |
| Brake | X or L2 | down | down (S) |
| Drift / hop | R1 or B | – | Space (Q) |
| Use item | L1 or Y | OK or up | X (E) |
| Pause | Start | back | P or Esc (Tab) |

Hold drift through a corner: blue, orange and then purple sparks give a bigger mini-turbo when you let go.

**Controllers screen** (main menu): lists the remotes, game controllers, keyboards and phones that are connected, lights each one up when you press a button, and explains how to pair PlayStation, Switch Pro and Xbox controllers.

**Phones as controllers** (TV app): scan the QR code on the Controllers screen with a phone on the same Wi-Fi, turn it sideways, and it becomes a controller with a steering pad and Gas, Item and Drift buttons (up to four phones). The page is served by the TV app itself at `http://<TV address>:8765/pad`.

### Items

- **Chilli Boost** – a burst of speed.
- **Coconut** – thrown forwards; it rolls along the road towards the racer ahead.
- **Durian** – dropped behind you; anyone who hits it spins out.
- **Tuk-tuk Horn** – a shockwave that spins out everyone nearby.
- **Turbo Tuk-tuk** – drives for you at high speed for a few seconds.

## Adding family racers

1. On the TV, open **Family racers** from the main menu. It shows a QR code, an address and a four-digit PIN.
2. Scan the QR code with a phone on the same Wi-Fi (or type the address).
3. Enter the PIN, pick a photo from the phone's photo library (on an iPhone this is the Photos app), drag and zoom to frame the face, type a name and pick a kart colour.
4. The racer appears on the TV straight away and is listed first when players choose a character.

### 3D faces

Each family photo is turned into a 3D head. A face-mesh model (MediaPipe Face Landmarker) runs on the TV, Mac or browser itself – the photo never leaves the device – and finds 468 points of the face in 3D. Those points, with the photo as texture, become the racer's face; skull, hair (short or long), ears and neck are added around it in colours taken from the same photo. This happens once per photo, a few seconds after the game starts (a message says so), and the result is remembered. Photos in which no face is found (a pet, say) keep the round photo in a helmet, like the mascots.

For the best 3D face, use a photo taken from the front, with the face filling the circle in the cropper.

### Importing a family file

A family file (`.json`, format `bangkok-kart-family`) holds several racers at once: name, colour, ride and a face photo. In the browser and the Mac app use **Family racers → Import family file**. For the TV app, send it from a computer with adb (loopback, so no PIN is needed):

```bash
adb forward tcp:18765 tcp:8765 && curl --data-binary @family-racers.json http://127.0.0.1:18765/api/family
```

The TV app must be open while you send it. Racers with the same name are replaced.

Photos are stored only on the TV, inside the app. They are never uploaded anywhere else, and they are not part of this repository. Uninstalling the app deletes them.

## Installing on the TV

### 1. Get the APK

Every push that changes `bangkok-kart/web/` or `bangkok-kart/android/` runs the **Bangkok Kart (Google TV app)** workflow. Open the repository's **Actions** tab on GitHub, select the latest run of that workflow and download the **BangkokKart-apk** artifact (a zip containing `BangkokKart.apk`).

To build it yourself instead, you need the Android SDK (platform 35 and build-tools 35.0.0) and a JDK 17:

```bash
cd monstertrucksupermania/bangkok-kart/android && ANDROID_HOME="$HOME/Android/Sdk" ./build-apk.sh ./build
```

### 2. Allow installing on the TV

On the Bravia: **Settings → System → About**, then select **Android TV OS build** seven times to turn on developer options. Then go to **Settings → Apps → Security & restrictions → Unknown sources** and allow the app you will install with (for example *Send files to TV* or *File Commander*).

### 3. Install

**Best: Family Apps.** The family app store installs Bangkok Kart and keeps it up to date from the TV itself. Set it up once from a Mac – see [`appstore/README.md`](../appstore/README.md). The newest APK is always at `appstore/apks/th.family.bangkokkart.apk`.

Other ways:

**Easiest:** install *Send files to TV* on both the TV and a phone, send `BangkokKart.apk` to the TV, open it there and choose **Install**.

**With adb from a computer:** on the TV, turn on **Settings → System → Developer options → USB debugging** (on Google TV this also enables network debugging), find the TV's IP address under **Settings → Network & Internet**, then run (replace the address with your TV's):

```bash
cd ~/Downloads && adb connect 192.168.1.50:5555 && adb install -r BangkokKart.apk
```

Accept the prompt on the TV the first time. The game then appears in the apps row as **Bangkok Kart**.

### Signing key

The APK is signed with `android/sideload.keystore`, a key that is deliberately public (alias `kart`, password `bangkokkart`). It is committed so that every build, whether from GitHub Actions or from your own computer, has the same signature: an update then installs over the old version and the family photos are kept. It is only meant for sideloading at home. Do not use it for anything published to a store.

## Mac app

Every push that changes `bangkok-kart/web/` or `bangkok-kart/mac/` runs the **Bangkok Kart (Mac app)** workflow. Download the **BangkokKart-mac** artifact from the Actions tab, unzip it and move **Bangkok Kart.app** to Applications. It runs on Apple silicon and Intel Macs with macOS 12 or later.

The app is not notarised by Apple, so macOS blocks it the first time. Either open it once, then go to **System Settings → Privacy & Security** and choose **Open Anyway**, or clear the download flag in Terminal:

```bash
cd /Applications && xattr -dr com.apple.quarantine "Bangkok Kart.app" && open "Bangkok Kart.app"
```

In the Mac app, **Family racers → Add family member** opens a file picker; your Photos library is under **Media** in its sidebar. **⌃⌘F** switches to full screen and **⌘Q** quits.

To build it yourself on a Mac with the Xcode command-line tools:

```bash
cd monstertrucksupermania/bangkok-kart/mac && ./build-mac.sh
```

## Picture quality

The game renders in real time with three.js (WebGL 2). On the TV it renders at up to 1920 × 1080 and the Bravia upscales to 4K; the resolution drops automatically if the frame rate falls. Shadows are on at the **High** quality setting, which is the default on computers; on the TV the default is **Medium**. You can change this in Settings.

## Playing in a browser

The whole game also runs in a desktop browser, which is handy for trying courses:

```bash
cd monstertrucksupermania/bangkok-kart/web && python3 -m http.server 8811
```

Then open <http://localhost:8811/>. In the browser, family photos are added from the **Family racers** screen with a file picker and kept in the browser's local storage.

## How it is made

- `web/` – the game: plain ES modules, no build step. `js/main.js` (screens and main loop), `race.js` (rules, items, computer racers), `kart.js` (kart physics and model), `world.js` (builds the city from course data), `track.js`, `hud.js`, `input.js`, `audio.js` (all sound and music are synthesised), `roster.js` (mascots and family racers).
- `web/courses/*.json` – course paths, building footprints and heights, parks, water and rail lines, extracted from OpenStreetMap.
- `mac/` – a small macOS app: a window with a WebKit view and a local web server on 127.0.0.1 that serves the bundled game.
- `android/` – a small Android TV app: a full-screen WebView, a key and gamepad bridge for the remote and controllers, and a local web server that serves the game, the phone upload page (protected by the PIN) and the phone controller page (a WebSocket).
- `web/js/vehicles.js` (the rides, in real Bangkok colours: the blue and yellow tuk-tuk, the yellow and green taxi, the red songthaew, the motorbike taxi with its orange vest), `facehead.js` (3D heads from photos), `sky.js` (sun position and time-of-day look), `logo.js` (the logo and icons, drawn in SVG).

## Licences

- three.js – MIT licence (`web/vendor/three-LICENSE.txt`).
- MediaPipe Tasks Vision and the Face Landmarker model by Google – Apache License 2.0 (`web/vendor/mediapipe/LICENSE` and `NOTICE`). The face-mesh triangles in `web/js/facetris.js` come from MediaPipe's canonical face model, under the same licence.
- qrcode-generator by Kazuhiko Arase – MIT licence (header of `web/vendor/qrcode.mjs`).
- Map data – © OpenStreetMap contributors, ODbL.
- Location photos on the loading screens (`web/img/places/`) – from Wikimedia Commons, cropped and colour-graded for the game. Each adapted photo keeps its original licence (the CC BY-SA ones are shared under the same CC BY-SA licence):
  - lumpini: “Bangkok - 49531280958.jpg” by Sergei Gussev, CC BY 2.0 – https://commons.wikimedia.org/wiki/File:Bangkok_-_49531280958.jpg
  - siam: “Siam Paragon 06.23.jpg” by Supanut Arunoprayote, CC BY 4.0 – https://commons.wikimedia.org/wiki/File:Siam_Paragon_06.23.jpg
  - silomsathorn: “Bangrak Chaophya River.jpg” by Chainwit, CC BY-SA 4.0 – https://commons.wikimedia.org/wiki/File:Bangrak_Chaophya_River.jpg
  - yaowarat: “Yaowarat at night (32455695783).jpg” by Ninara from Helsinki, Finland, CC BY 2.0 – https://commons.wikimedia.org/wiki/File:Yaowarat_at_night_(32455695783).jpg
  - chatuchak: “Chatuchak Weekend Market Soi.jpg” by JJ Harrison (https://www.jjharrison.com.au/), CC BY-SA 3.0 – https://commons.wikimedia.org/wiki/File:Chatuchak_Weekend_Market_Soi.jpg
  - sukhumvit: “View from hotel window on Sukhumvit Road in Bangkok (14826596614).jpg” by cloud.shepherd, CC BY 2.0 – https://commons.wikimedia.org/wiki/File:View_from_hotel_window_on_Sukhumvit_Road_in_Bangkok_(14826596614).jpg
  - silom: “Bangkok skytrain sunset.jpg” by User:Diliff, CC BY-SA 3.0 – https://commons.wikimedia.org/wiki/File:Bangkok_skytrain_sunset.jpg
  - charoenkrung: “View of inner Bangkok (I).jpg” by Supanut Arunoprayote, CC BY 4.0 – https://commons.wikimedia.org/wiki/File:View_of_inner_Bangkok_(I).jpg
  - grandpalace: “Grand Palace Bangkok, Thailand.jpg” by Andy Marchand, CC BY-SA 3.0 – https://commons.wikimedia.org/wiki/File:Grand_Palace_Bangkok,_Thailand.jpg
  - ratchadamnoen: “010-Democracy Monument.jpg” by Nawit science, CC BY-SA 4.0 – https://commons.wikimedia.org/wiki/File:010-Democracy_Monument.jpg
- Fonts: Titan One (logo and headings) and Baloo 2 (text), both under the SIL Open Font License 1.1 (`web/fonts/OFL-*.txt`).
