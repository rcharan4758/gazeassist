# GazeAssist v1.0.6

## Fixing phone pairing

The updated web app tries the configured Render signaling broker first, then PeerJS Cloud if a new session cannot register within 25 seconds. A new pairing code is issued only after the selected broker registers the laptop: **ga-r-** means Render and **ga-p-** means PeerJS Cloud. Use the exact new code from the laptop, or scan the QR code, and do not reuse a code from an earlier session. Explicit custom broker URLs stay on that broker. The phone displays separate signaling, laptop handshake and video status, and can retry an interrupted connection.

### Update your deployments

1. Replace your repository files with these files and push. Vercel will deploy the web frontend as before (keep your existing API key).
2. If you use the separate Render broker, redeploy it with **Root Directory: server**, **Build: npm ci**, **Start: npm start**, **Health Check Path: /**. The included render.yaml uses Node 22 and the server dependency is updated to PeerJS 1.0.2 with ws 8.
3. Open the updated app on both devices, refresh and check **build v1.0.6** at the bottom. If an installed PWA displays an old build, close it, clear the site cache/service worker from its browser and reopen it.
4. On the laptop choose Start screen share, select the screen, and accept the browser share dialog. Wait until the badge says Waiting for a device, then Show QR. On the phone scan it or type the exact code. Keep the laptop tab open; the phone should display Connected: showing the laptop screen.
5. Test on the same Wi-Fi first. Render free services can sleep and need around a minute to wake; visit the broker URL before starting a share if you prefer Render. Its root should return a PeerJS Server JSON response. A cloud fallback changes the code, so use the new one.

For custom broker deployments, set OWN_BROKER_HOST near the top of public/sync.js to your actual hostname before deploying. A custom query-string broker override is also supported for local development (both devices must use the override for manual entry; QR/full links carry it). Never expose secret TURN API keys in browser code. Existing public TURN relays are best-effort only: if pairing succeeds but the picture is unavailable on strict Wi-Fi/cellular/VPN, configure a reliable TURN service with appropriately scoped client credentials or test on the same Wi-Fi. Neither signaling server is a video relay.

Local regression tests: npm ci && npm test. For the background/resume browser UI regression (simulated PeerJS transport), start the app with node tests/serve_dev.js and run CHROME_BIN=/path/to/chrome python3 tests/e2e_resume_ui.py. For a browser WebRTC test run the broker (cd server && npm ci && npm start) and the app (node tests/serve_dev.js from root) in separate terminals, then CHROME_BIN=/path/to/chrome python3 tests/e2e_pairing_fixed.py with Python Playwright installed. The video test uses a synthetic screen instead of capturing a real desktop.


A browser PWA: speak a question or look at a block of text, and get a short answer. Built for studying, learning and hands-free use.

- **Listen:** the mic is transcribed live (Chrome/Edge speech recognition). Each sentence becomes a block; questions are tagged.
- **Look:** WebGazer estimates where you are looking from your webcam. Calibrate by clicking 9 dots 5 times. Resting your gaze on a block for 1.2 s selects it (optional auto-answer).
- **Answer:** `api/answer.js` is a Vercel function that calls Groq (`GROQ_API_KEY`, optional `GROQ_MODEL`). Modes: Answer, Explain, Study coach. 30 requests per minute per IP.

- **What am I watching:** a heatmap of where your gaze has been, plus a live list of which blocks got the most eye time.
- **Am I making sense?:** after you speak, it shows words, possible filler words, sentence length and pace, then asks the model for a /10 clarity score, the top fixes and a tighter version that only uses ideas you actually said.

- **Scan QR to view a screen:** button on the main screen opens the camera and reads a GazeAssist QR code directly in the app (no need to leave the app for the system Camera app). On a successful scan it navigates straight into viewer mode.
- **Two-way chat:** a "Chat" button (laptop header, or top-right once you're viewing on a phone) opens a small message panel. Either side can type and send; messages go over the same peer-to-peer link as everything else (no server stores them), and if more than one device is watching, a chat message is relayed to all of them so it's a shared conversation. An unread badge shows on the Chat button while the panel is closed. It can also be collapsed to a thin tab at the right edge of the screen (click the small arrow on the chat box) so it's out of the way without losing the conversation — new messages still show as an unread count on the tab, and clicking it again slides the panel back. A "Float" button pops the chat into its own small always-on-top window that stays visible across other tabs and other apps on the computer (desktop Chrome/Edge's Document Picture-in-Picture feature — not available in Safari or on iPhone/iPad, where it falls back to telling you so).
- **Starting a share doesn't pop anything up:** clicking "Share screen to phone" just starts sharing — the QR/code dialog only opens if you ask for it ("Pair phone", or "Show QR" on the badge). The full dialog is for when you actually want to view on a phone; it's not forced on you just for sharing.
- **Pairing code always visible:** once you've paired or started sharing, a small badge stays on screen (top right) with the code, a live device count, a "Show QR" button to reopen the full dialog, and Stop — so closing the popup never loses your code.
- **Multiple viewers at once:** any number of devices can watch the same laptop simultaneously — phone, another laptop, whatever. Each one pairs independently: scan the QR, or type/paste the pairing code shown under it into the "or type a pairing code" box and tap Join. One device leaving doesn't affect the others. (Closing a tab abruptly can take a little while for the laptop to notice and update its "N devices connected" count — that's a detection delay, not a dropped share.)
- **Phone mirror:** click "Pair phone", scan the QR code with your phone, and the phone shows a small map of the laptop screen with your gaze dot, a fading trail, and the block you're looking at highlighted. Gaze goes laptop to phone over WebRTC; The selected PeerJS signaling broker helps them find each other. Multiple approved viewers are supported. Try it without a camera with "mouse as gaze".

- **Screen to phone (no camera needed):** click "Share screen to phone". The browser's own picker lets you choose the whole screen, one window or one tab, and the phone shows it live. Tap the video on the phone for fullscreen. The browser shows its own sharing indicator while it's on. This works even when another app is using your camera, though gaze tracking then won't run.

- **Desktop app (TeamViewer-style, view only):** `desktop/` is an Electron app that starts sharing the whole screen automatically when your approved phone connects, with an always-visible red "sharing" bar. See `desktop/README.md`.

## Run and test

```bash
npm test                      # logic + API tests (no network, model stubbed)
# pairing test: npm i peer; node tests/peer_broker.js; node tests/serve_dev.js; python3 tests/e2e_pairing.py
node tests/serve_dev.js       # local server on :8765 with a stubbed model
```

Deploy: import the repo in Vercel, add the env var `GROQ_API_KEY`, deploy. Camera and mic need https (Vercel provides it) or localhost.

- When a viewer moves to the background, it closes its local connection without stopping the web laptop capture. On returning, it reconnects using the same code and device token. A foreground heartbeat watchdog also detects silent disconnections, and the Reconnect button is always available. If iOS relaunches at the home screen, tap Resume last connection (available for 12 hours following a successful pairing). Leave or Forget clears that saved link. Older sessions that have been stopped on the laptop cannot be resumed; scan a new QR. iOS can suspend background tabs, so video and chat are not guaranteed while the viewer is in the background.

- **If the phone is on cellular data instead of the same Wi-Fi as the laptop**, the connection can get stuck at "connecting" forever on networks with strict NAT. A free public TURN relay (Open Relay Project) is now configured as a fallback, which covers most cases, but a flaky/overloaded free relay can still occasionally fail — if that becomes a real problem, the fix is a paid/dedicated TURN server.
- **Build version** is stamped at the bottom of the page (e.g. "build v1.0.1") and bumped on every change, so you can tell at a glance whether a device is actually running the latest deploy versus a stale cached copy.
- **Reconnect button** always appears in the viewer — tap it to create a fresh connection to the same laptop, even when the status previously said Connected.
- **Self-hosted signaling broker (`server/`)**: the app tries the configured Render broker first, with PeerJS Cloud as fallback for newly created sessions. That's a shared community service with no uptime guarantee — it can work fine one day and be flaky the next, with nothing in the app itself having changed. `server/` is a tiny Node broker you can deploy yourself (e.g. one-click on Render via the included `render.yaml`) so reliability no longer depends on a third party. Once deployed, set `OWN_BROKER_HOST` near the top of `public/sync.js` to its hostname (e.g. `gazeassist-broker.onrender.com`) and redeploy the web app. Keep the hostname set to the actual Render broker; new web sessions can fall back to cloud if it is unavailable.
## Honest limits

- Gaze is coarse (roughly which paragraph, not which word), needs good light, and drifts if you move. Recalibrate when it does.
- A browser cannot see other windows or tabs, so gaze only works on this page's own blocks. Paste material into "Screen notes" to look at it.
- The mic only hears this device's microphone, not system or call audio.
- Chrome's speech recognition sends audio to Google; blocks you ask about go to Groq. Nothing is stored by this app.
- Pace is rough (it assumes about 3 seconds for the last sentence), and "like" is counted as a possible filler even when it's a real word.
- Answers can be wrong. Check anything important.
- The camera preview and the red "mic listening" pill are always visible by design.
- Use it where AI help is allowed. Many interviews, exams and proctored tests prohibit it.

- Pairing uses the selected signaling broker, Google STUN, and public TURN fallback. On strict networks these may fail; a reliable dedicated TURN server is recommended.
- Screen sharing sends exactly what you choose in the picker, at about 15 frames per second, with no audio. Anything visible in the shared window (passwords, messages) is visible on the phone.
- Gaze-only mode shows block outlines and the first 40 characters of each block. Screen sharing shows the selected screen or window.

## Licenses

WebGazer.js (vendored in `public/vendor`) is GPL-3.0-or-later, so if you distribute this app you must publish its source under a GPL-compatible licence. Keep the repo public, or replace WebGazer with MediaPipe directly.
