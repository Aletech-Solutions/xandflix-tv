# Xandflix TV

A TV-first, remote-friendly web interface for the Xandflix Jellyfin server (192.168.0.13:8096).
Jellyfin stays the backend: this is a static page plus an nginx proxy (`/jf/` → Jellyfin), so
every person signs in with their own Jellyfin account and watch progress is shared with the
official Jellyfin apps.

- Open: http://192.168.0.13:8097 (TV browser, Fire TV/Android TV browser, PC, Silk…)
- Sign in with **Quick Connect** (type the 6-digit code in Jellyfin → Profile → Quick Connect on a
  phone) or user + password. Several accounts can be saved on one TV ("Quem está assistindo?").
- Remote: arrows move, OK selects, Back goes back. In the player: OK pauses, ←/→ seek 10 s (hold to
  go faster), ↑/↓ show the controls, media keys work.

## Layout
- `public/` the app (no build step, plain ES2017 for old TV browsers; hls.js vendored in `vendor/`)
  - `js/core.js` DOM helper, storage, router · `js/api.js` Jellyfin client · `js/nav.js` spatial navigation
  - `js/ui.js` rail, cards, rows, menus · `js/views/*` screens (profiles/login, home, library, detail, search, player)
- `nginx.conf` + `compose.yaml` production (nginx:alpine, port 8097)
- `dev.mjs` local dev server with the same proxy: `node dev.mjs 8097`
- `tests/smoke.mjs` Chrome smoke test at 1920×1080 driven by remote keys

## Deploy (on .13)
    rsync -rt --delete --exclude .git --exclude shots ./ oem@192.168.0.13:~/xandflix-tv/
    ssh oem@192.168.0.13 'cd ~/xandflix-tv && DOCKER_HOST=unix:///var/run/docker.sock docker compose -p xandflix-tv up -d'
Static files are mounted read-only, so a front-end change only needs the rsync (no restart).

## Playback
The player asks Jellyfin (`PlaybackInfo`) with a device profile built from what this browser can
decode: MP4/WebM direct play when possible, otherwise HLS (video copied when it can be, audio
converted). Subtitles are fetched as WebVTT and added from script (a loading `<track>` would block
playback while Jellyfin extracts embedded subtitles); image subtitles (PGS/VobSub) are burned in.
