# My IPTV

A personal IPTV player (Xtream Codes and M3U) with two builds:

- `Documents\lg-iptv-pc\`  Electron app for Windows. **This repo. The current, improved code.**
- `Documents\lg-iptv\`     LG webOS TV app, still the old single-file version. To be re-ported from here.

## Layout

    main.js, preload.js   Electron shell: window state, single instance, full screen,
                          encrypted account file, VLC launcher, CORS header injection
    app/index.html        screens + script tags (order matters), CSP meta tag
    app/platform.js       PC-ONLY. Key map, labels, hls.js / mpegts.js engines, VLC, vault.
    app/parse.js          Xtream + M3U parsing and list download (also runs in the worker)
    app/worker.js         runs parse.js off the UI thread
    app/core.js           helpers, K key codes, store, settings, per-account user data, ui state
    app/sources.js        accounts, api(), loadType() with IndexedDB cache, EPG, details
    app/views.js          view model + render(): list, poster grid, details, strip, hints
    app/player.js         playback, recovery, OSD, control bar, tracks, resume, recent
    app/input.js          actions, key handling for the main screen, pointer, channel numbers
    app/boot.js           login screen, saved accounts, migration, start-up
    app/lib/              vendored hls.js and mpegts.js (PC only)
    test/                 mock.js (mock server), run.js (Playwright + Electron), check-es5.js

All modules hang off one global, `window.IPTV` (`A` in the code). No build step, no framework.

## Rules

- Everything in `app/` stays **ES5** (no let/const/arrow functions/fetch/CSS grid): older
  webOS runs Chromium 38-79. `npm run check` enforces it. `main.js`/`preload.js`/`test/` may be modern.
- Anything that differs between PC and TV goes in `platform.js` (`A.plat`), never as an
  `if (PC)` in shared files. Shared code reads flags like `P.hasVolume`, `P.clickOpens`,
  `P.label.*` and calls `P.createEngine`, `P.mapKey`, `P.ownKey`, `P.loadAccounts`.
- No inline scripts, inline event handlers or `style="..."` attributes: the CSP blocks them.
  Set styles from JS (`el.style.x`) or with classes.
- Never write a real server address, username or password into a file that could be committed.
  `app/config.js` (optional auto-login) is git-ignored. Tests never read it (`?test=1`).
- Row content that changes without the list array changing (stars, loaded info) must call
  `A.touch()` before `render()`, or the item pane will only re-toggle selection classes.
- Replies to requests made before an account switch / reload must be dropped: compare `A.gen`.

## How things work

- State: `A.ui` (screen, tab, zone, sub view), `A.data` (lists), `A.settings`, `A.user`
  (favs, hidden, pos, last, recent; stored per account under `iptv.u.<accountId>.*`).
- Zones: `tabs`, `input` (search box), `cats`, `items`. Sub views (`ui.sub.kind`):
  `episodes` (seasons in the left pane), `detail` (movie page), `accounts`.
- Lists: `loadType` reads IndexedDB first, else downloads in the worker; cache is refreshed
  in the background after 12 h. M3U playlists fill all three types from one download.
- Live playback: tries the saved format (HLS or MPEG-TS). If it never starts, tries the other
  one and remembers it only after 10 s of stable playback. If a playing stream drops, it
  reconnects in the same format up to 3 times. hls.js media errors use `recoverMediaError()`.
- PC security: `webSecurity` is on. `main.js` adds `Access-Control-Allow-Origin: *` to
  responses so the local page can read the IPTV server. Accounts are stored with `safeStorage`.

## Commands

    npm start          run the app
    npm run check      ES5 check of app/
    npm test           ES5 check + end-to-end tests (real Electron against test/mock.js)
    node test/run.js grid m3u     run some test groups; screenshots land in test/out/

The tests open real windows. Moving the real mouse over them while they run can fail the
mouse and lock groups (the app reacts to it, correctly); re-run that group if so.

    npm run media      generate the sample videos the tests need (git-ignored, needs ffmpeg)
    npm run dist       build distMy IPTV Setup.exe (per-user NSIS installer, electron-builder)
    npm run dist:portable   build distMy IPTV.exe (single file, no install)

To test a packaged build: set `IPTV_EXE` to `distwin-unpackedMy IPTV.exe` and run `node test/run.js`.
The app keeps its data in `%APPDATA%my-iptv-pc` for both `npm start` and the .exe.

## Porting to the TV (next step)

1. Copy `app/` (without `lib/` and `platform.js`) into `lg-iptv\app\`, keep its `appinfo.json`.
2. Write the TV `platform.js`: `name: 'tv'`, `clickOpens: false`, `hasVolume: false`,
   `hasExternal: false`, `hasFullscreen: false`, `showPassword: true`, `formats: ['m3u8', 'ts']`,
   `label` without `fav`/`hide`/`audio`/`subs` (the hints then name the colour buttons),
   `mapKey` returning the key unchanged, `createEngine` returning null (native video),
   `exit` via `webOS.platformBack()`, accounts in localStorage.
3. Remove the two `lib/` script tags from the TV `index.html`.
4. Check on a real TV: worker + IndexedDB on old webOS, poster grid speed, memory with a big list.

- Lock (`A.setLock`, input.js): `#lock` overlay eats pointer events and the keydown handler
  returns early while `A.locked`. Only a click on `#lockIcon` unlocks.
- Icon: `build/make-icon.ps1` draws `build/icon.png` (512) and `app/icon.png` (256).
  `build/after-sign.js` writes it into the .exe with rcedit (electron-builder skipped it).

## Known gaps

- Verified against the mock server only; needs a pass with a real subscription.
- No EPG for M3U playlists (would need XMLTV). No Stalker portals.
- Formats Chromium cannot decode (HEVC, AC3) still need "open in VLC".
- The installer and .exe are unsigned, so Windows SmartScreen may warn on first run on another PC.
