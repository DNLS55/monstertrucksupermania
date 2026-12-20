# Night Residents: Manila Hotel Horror

A survival horror game for the family Google TV, made to be played with a PS5 DualSense or any other controller.
A typhoon night in 1912’s grand old hotel on Manila Bay: fixed cinematic cameras, scarce ammunition, keys and
locked doors, safe rooms with a radio to save at, and a Night Manager who keeps coming.

All characters, events, story, music, sound and art are original and fictional. The hotel’s layout follows the
publicly known plan of the Manila Hotel: the driveway and porte-cochère, the Grand Lobby with its columns, the
Tap Room, the Champagne Room with its crystal palm-tree lamps, the Café, the MacArthur Suite on the fifth floor,
the Fiesta Pavilion, and the garden terrace on the seawall.

## Controls

| Controller | Action |
| --- | --- |
| Left stick / D-pad | Move (camera-relative; classic “tank” controls in Settings) |
| Circle (hold) | Run |
| L2 (hold) | Aim – picks the nearest threat |
| R2 | Fire |
| Right stick while aiming | Aim high (head) or low (legs), switch target |
| Square | Reload |
| Cross | Open, examine, pick up |
| Triangle | Items, files and map |
| L1 / R1 | Switch weapon / quick turn |
| Create / Options | Map / menu (resume, items, map, how to play, settings, quit to title) |

The TV remote also works (D-pad, OK to act or aim, Back for items), and the keyboard in a browser
(WASD, E, Shift, Q to aim, Space to fire, R, Tab, F, C, M, Esc).

## Opening and tutorial

The game opens with a fall from deep space onto the Earth, the Philippines, Manila and the hotel (`js/intro.js`):
the planet is ray-traced in one shader with nested imagery, then a typhoon, lightning and a dive through the storm.
Any button skips it; “Watch the opening” on the title screen plays it again. A new game starts with a short
tutorial, which can be skipped (hold L1 + R1) or turned off in Settings.

Imagery in `web/assets/earth/` (see `CREDITS.txt` there): NASA Blue Marble and Black Marble via NASA GIBS
(public domain), the three.js example Earth textures (MIT), and a street-light map of Manila rendered from
OpenStreetMap data, © OpenStreetMap contributors (ODbL).

## Files

- `web/` – the game (three.js, plain ES modules; no build step). `js/rooms.js` is the hotel, `js/game.js` the rules
  and story, `js/entities.js` the player and the creatures, `js/actors.js` the 3D people, `js/audio.js` all sound.
- `android/` – the TV app: a WebView that serves `web/` from the app’s assets and passes controller input and
  rumble through `window.TV`. `build-apk.sh` builds it with the Android SDK command-line tools only.
- `tools/make-art.cjs` – renders the TV banner, launcher icon and Family Apps tile from the game’s title scene.

## Try it in a browser

```bash
cd night-residents/web && python3 -m http.server 8731
```

Then open http://localhost:8731 and press a key or controller button.

## Build and publish to the TV

```bash
cd night-residents/android && ANDROID_HOME=~/Library/Android/sdk ./build-apk.sh
```

To put a new version in Family Apps, run `appstore/tools/build-all.sh` (with `HORROR_CHANGES="…"`) and push.
