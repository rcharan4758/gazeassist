# GazeAssist Screen Link (desktop app)

Shares this computer's screen to **your own phone**, view only. When your phone connects and you approve it, sharing starts on its own: no screen picker, no click. It stops when the phone disconnects or you press Stop.

## Run

```bash
cd desktop
npm install
npm start            # copies the shared pairing code, then launches the app
npm run dist         # builds an installer for the OS you run it on (Windows: .exe installer + portable)
```

First launch: enter the address of your deployed GazeAssist site (for example `https://gazeassist.vercel.app`). A QR code appears. Scan it with your phone, then click **Allow** on the laptop. Next time that phone connects, it is recognised and sharing starts with no prompt. The pairing code is saved, so the same phone link works every time.

## Safety design

- Nothing is captured until a phone is approved. A new phone always needs your click on **Allow**; **Forget all phones** resets that.
- While sharing, a red bar is always on top of your screen ("Sharing your screen to your phone") with a Stop button, and the tray icon says so too. The bar is part of what the phone sees, on purpose.
- Only the primary screen is captured, video only, no audio, no camera, no microphone. All other permission requests are refused.
- The window loads only local files. It never loads remote pages and can't navigate away.
- View only: the phone cannot click, type or control anything.
- Closing the window hides it to the tray, so the app keeps listening. Quit from the tray menu. "Start at login" is off until you tick it.

## Honest limits

- Pairing goes through PeerJS's free public broker, and video goes peer to peer. Strict networks may block it; a TURN server would fix that and isn't included.
- Video is about 15 frames per second, resolution of your screen, no sound.
- Anyone with the pairing QR can *ask* to view, but still needs your Allow click the first time. Don't post the QR.
- macOS asks for Screen Recording permission the first time. Wayland on Linux may need extra setup.
- Installers are unsigned, so Windows SmartScreen will warn on first run.
- The `tests/e2e_desktop.py` test needs a Linux machine with Xvfb, a local PeerJS broker (`node ../tests/peer_broker.js`) and `node ../tests/serve_dev.js`.
