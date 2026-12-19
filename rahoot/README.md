# Rahoot

**The rabbit-in-the-moon quiz game.** Rahoot is a live classroom quiz with a leaderboard: the host shows
questions on the big screen, everyone answers on their phone, and faster correct answers score more.
It runs as a **Mac app** (the Mac hosts the game, phones on the same Wi-Fi join) or as a **web app** on any server.

The name and look come from *śaśin* (ศศิน), the Sanskrit and Thai word for the Moon, which literally means
"marked with a hare": the rabbit people see in the Moon.

## What it does

- **Quiz library and editor.** Make quizzes with 2–4 answers per question, true/false questions and polls
  (no right answer, no points). Per question: time limit (5–240 s), standard, double or no points, and an
  optional picture (shrunk automatically). Several correct answers are allowed. Duplicate, export and import quizzes.
- **Import from a spreadsheet.** Save it as CSV with the columns
  `question, answer 1, answer 2, answer 3, answer 4, correct, time, type, points` (see *Import…* in the app).
- **Live game.** A 6-digit game PIN, a join link and QR code in the lobby, bunny avatars, a lock to stop late
  joiners, and a click on a name to remove a player. Each question has a short read-out, a countdown, a live
  answer count, an answer chart, then the leaderboard (top 5 with moves and answer streaks) and finally a
  podium with confetti.
- **Phones.** Players see the question and the answers (colour, symbol and text), then "Correct! +850", their
  place and how far behind the next player they are. A phone that reloads or loses Wi-Fi gets its seat back.
- **Results.** At the end, download a CSV (Excel-ready, including Thai names) with every player's score and
  every answer. The Mac app also saves it in *File › Show Game Results*.
- **Original music and sound** generated live (lobby tune, thinking loop, countdown ticks, fanfare); press **M** to mute.
- Keyboard on the host screen: **Space**/**Enter**/**→** next, **M** mute, **F** full screen.

### Scoring

| | |
|---|---|
| Correct answer | 1000 points for an instant answer, falling evenly to 500 at the buzzer (double-points questions: 2000 → 1000) |
| Answer streak | from the 2nd correct answer in a row, +100 per answer in the streak, up to +500 (doubled on double points) |
| Wrong or no answer | 0 points; the streak starts again |
| Polls | no points; the streak is unaffected |

Equal scores share a place.

## The Mac app

### Download

Every push that changes `rahoot/` builds the Mac app in GitHub Actions (**Actions › Rahoot Mac build › Artifacts**):

- `Rahoot-mac-apple-silicon-dmg` for M1/M2/M3/M4 Macs
- `Rahoot-mac-intel-dmg` for older Intel Macs

Open the DMG and drag Rahoot to Applications. The app is not signed with an Apple Developer ID (that needs a paid
Apple developer account), so the first time macOS says it cannot check the app. Then:

1. Open **System Settings › Privacy & Security**, scroll down and click **Open Anyway** next to Rahoot, or
2. in Terminal: `xattr -dr com.apple.quarantine /Applications/Rahoot.app`

When asked whether Rahoot may accept incoming network connections, click **Allow**: that is how phones reach the game.

### Running a game

1. Open Rahoot. Your quizzes appear (three samples are included: *Moon Rabbit Trivia*, *Mabuhay! The Philippines Quiz* and *Rahoot Tour*).
2. Click **▶ Host** on a quiz, then **Open the lobby**. Put the window on the projector (**F** for full screen).
3. Players on the **same Wi-Fi** open the address shown (for example `192.168.1.20:3456`) or scan the QR code,
   and type the PIN.
4. Click **Start**, then **Next** after each step.

If phones cannot connect: make sure they are on the same Wi-Fi network as the Mac, not a guest network
(guest networks usually keep devices apart), and that Rahoot is allowed in **System Settings › Network › Firewall**.
University networks often block device-to-device traffic too; then use a phone hotspot for the Mac and players,
or run Rahoot as a web app (below).

Quizzes live in `~/Library/Application Support/Rahoot/data/quizzes` (*File › Show Quiz Files*), one JSON file per quiz.
Only the Mac's own window can edit and host quizzes: it gets a new random host password at every launch.

### Build it yourself

On a Mac with Node.js 20 or later:

```bash
cd rahoot && npm ci && npm start
```

```bash
cd rahoot && npm run dist:mac
```

The DMGs appear in `rahoot/dist/`.

## The web app

Run the same server on any machine with Node.js 20 or later; players join over the internet with no Wi-Fi limits.

```bash
cd rahoot && npm ci --omit=dev && RAHOOT_HOST_PASSWORD='choose-a-password' npm run serve
```

Open `http://<server>:3456/host`, sign in with the password, and players go to `http://<server>:3456`.
With no `RAHOOT_HOST_PASSWORD`, a random one is made and printed together with a ready-to-use host link.

| Setting | Meaning |
|---|---|
| `PORT` | port (default 3456) |
| `RAHOOT_HOST_PASSWORD` | password for the host pages (quiz editing and hosting) |
| `RAHOOT_DATA_DIR` | where quizzes and results are kept (default `./rahoot-data`) |
| `RAHOOT_PUBLIC_URL` | the address shown to players, e.g. `https://quiz.example.org`, when behind a proxy |
| `RAHOOT_OPEN_HOST=1` | no password at all; only for a machine nobody else can reach |

With Docker:

```bash
cd rahoot && docker build -t rahoot . && docker run -p 3456:3456 -v rahoot-data:/data -e RAHOOT_HOST_PASSWORD='choose-a-password' rahoot
```

Any host that runs a Node.js or Docker web service with WebSockets works (for example Render, Fly.io or Railway).
Put it behind HTTPS and set `RAHOOT_PUBLIC_URL`.

### Hosting on Bluehost (or another cPanel host)

Rahoot needs a host that keeps a Node.js program running. Bluehost says its **shared** plans do not run Node.js
apps; its **VPS** and **Dedicated** plans do. Some cPanel accounts have a **Setup Node.js App** tool (under
*Software*); if yours has it, try the steps below. If WebSockets are blocked, Rahoot falls back to ordinary
HTTP requests automatically, which is slower but still works.

1. Download `Rahoot-web-zip` from **Actions › Rahoot Mac build › Artifacts** (or run `npm run package:web`,
   which writes `dist/rahoot-web.zip`).
2. In cPanel, make a subdomain such as `quiz.yourdomain.com`. Rahoot must sit at the root of a (sub)domain,
   not in a sub-folder.
3. In **File Manager**, make a folder such as `rahoot` in your home folder, upload `rahoot-web.zip` into it and
   **Extract** it there.
4. Open **Setup Node.js App › Create Application**:
   - Node.js version: 20 or later
   - Application root: `rahoot`
   - Application URL: `quiz.yourdomain.com`
   - Application startup file: `app.js`
   - Environment variables: `RAHOOT_HOST_PASSWORD` = a password of your choice, and
     `RAHOOT_DATA_DIR` = `/home/YOUR-CPANEL-USER/rahoot-data` (keeps quizzes safe when you upload a new version)
5. Click **Create**, then **Run NPM Install**, then **Restart**.
6. Open `https://quiz.yourdomain.com/host` and sign in with your password. Players go to
   `https://quiz.yourdomain.com` and type the game PIN, or scan the QR code in the lobby.

Games live in the memory of one running program, so the host must run Rahoot as a single process (the cPanel tool
normally does). Restarting the app ends any game in progress; quizzes and results are kept.

On a VPS without cPanel: install Node.js 20 or later, unzip the package, run `npm install --omit=dev`, start
`node app.js` with the environment variables above (for example as a systemd service), and put it behind your
web server as a reverse proxy with WebSocket upgrades allowed.

## For developers

```
rahoot/
  server/      game engine (game.js), scoring rules, quiz validation and storage, HTTP + Socket.IO server
  public/      host and player pages (plain ES modules, no build step), styles, mascot
  electron/    the Mac app: starts the server and opens the host window
  samples/     bundled quizzes; each is copied into a library once, including libraries made by older versions
  test/        unit tests and whole games played over real sockets
  scripts/     browser end-to-end test, icon renderer
```

```bash
cd rahoot && npm test
```

```bash
cd rahoot && npm run test:e2e
```

The browser test needs Playwright with Chromium; it plays a full game with a host and two phones and saves
screenshots in `test-results/e2e`. The server is authoritative: phones never receive which answer is right until
the reveal, answer times are measured on the server, and nicknames are shown as text only.

Rahoot is an original work: its name, rabbit-and-moon artwork, answer symbols (carrot, moon, clover, star),
music and code were made for this project.
