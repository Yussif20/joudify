# My IPTV

A personal Xtream Codes IPTV player with two builds that share one codebase by copy:

- `Documents\lg-iptv\`     LG webOS TV app. Source in `app/`, packaged to `com.yusif.myiptv_1.0.0_all.ipk`.
- `Documents\lg-iptv-pc\`  Electron wrapper for Windows (`main.js`, `preload.js`) around a copy of `app/`.

## How it is built

- `app/app.js` is one plain ES5 IIFE, no build step, no framework. Keep the TV copy ES5
  (no let/const/arrow functions/fetch/CSS grid): older webOS runs Chromium 38-79.
- Rendering is a windowed list: 9 rows per pane are re-rendered with innerHTML on every key.
- State lives in `ui`, `data`, `settings`, `favs`, `hidden`, `positions`; persisted in
  localStorage under the `iptv.` prefix.
- Xtream API: `player_api.php` (categories, streams, series info). Stream URLs are
  `/live/u/p/id.(m3u8|ts)`, `/movie/u/p/id.ext`, `/series/u/p/id.ext`.
- Live playback tries HLS first, falls back to MPEG-TS, and remembers what worked.
- The PC copy differs from the TV copy only by: `window.IPTV_PC` flag, keyboard mapping
  (F favorite, H hide, Esc/Backspace back, Space pause, V open in VLC), and playback
  through `lib/hls.min.js` / `lib/mpegts.js`. Electron runs with `webSecurity: false`
  so the local page can call the IPTV server.

## Commands

TV (PowerShell, in `lg-iptv`):

    ares-package app
    ares-install --device tv com.yusif.myiptv_1.0.0_all.ipk
    ares-launch --device tv com.yusif.myiptv
    ares-inspect --device tv --app com.yusif.myiptv    # remote DevTools for the TV app

PC (in `lg-iptv-pc`): `npm start`

## Tests

`lg-iptv\test\` has a mock Xtream server (`mock.js`, port 8765) and Playwright scripts
(`run.py` for the TV build, `run_pc.py` and `run_ts.py` for the PC build; set `APP=` to the
PC `app` folder and `HLS=1` or `TS=1`). They need sample media that is not checked in:

    ffmpeg -f lavfi -i testsrc=size=320x180:rate=10 -t 200 -an -c:v libvpx -b:v 40k sample.webm
    ffmpeg -f lavfi -i testsrc=size=320x180:rate=10 -t 30 -an -c:v libx264 -profile:v baseline -pix_fmt yuv420p -g 20 -hls_time 2 -hls_list_size 0 -f hls hls/index.m3u8
    # then concatenate hls/index*.ts into sample.ts

## Rules

- Never write the IPTV server address, username or password into any file that could be
  committed. Login is typed in the app, or put in `app/config.js` (keep it out of git).
- Verified so far only against the mock server plus one successful real login by the owner.

## Known gaps / ideas

- The two `app/` folders are copies; first refactor should be one shared source with a
  small build step that produces the TV and PC variants.
- No EPG (now/next) yet: `get_short_epg` returns base64 titles.
- No recently-watched list, no channel number entry, no poster grid for movies/series.
- Movie formats the TV cannot decode just show an error.
