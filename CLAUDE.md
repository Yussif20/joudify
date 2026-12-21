# Joudify

(Called "My IPTV" until December 2026. The app id, the data folder `%APPDATA%\my-iptv-pc` and
the `iptv.*` storage keys keep the old name on purpose, so an update keeps logins and settings.)

A personal IPTV player (Xtream Codes and M3U) with two builds:

- `E:\mine\lg-iptv-pc\`  Electron app for Windows. **This repo. The current, improved code.**
- `E:\mine\lg-iptv\`     LG webOS TV app. Its `app/` is generated from this repo by `npm run tv`.

## Layout

    main.js, preload.js   Electron shell: window state, single instance, full screen,
                          encrypted account file, VLC launcher, CORS header injection
    dl-main.js            PC download manager (main process): queue, .part files, Range resume,
                          downloads.json index, iptv-file:// protocol for local playback
    app/index.html        screens + script tags (order matters), CSP meta tag
    app/platform.js       PC-ONLY. Key map, labels, hls.js / mpegts.js engines, VLC, vault.
    app/parse.js          Xtream + M3U parsing and list download (also runs in the worker)
    app/worker.js         runs parse.js off the UI thread
    app/core.js           helpers, K key codes, store, settings, per-account user data, ui state
    app/sources.js        accounts, api(), loadType() with IndexedDB cache, EPG, details
    app/views.js          view model + render(): list, poster grid, details, strip, hints
    app/player.js         playback, recovery, OSD, control bar, tracks, resume, recent
    app/input.js          actions, key handling for the main screen, pointer, channel numbers
    app/profiles.js       profiles, kid allow list, screen time, "Who's watching?" screen,
                          small pick list (A.pick) and text prompt (A.prompt)
    app/downloads.js      Downloads tab and buttons; does nothing unless P.hasDownloads
    remote-main.js        PC phone remote (main process): HTTP server on the home network, pairing,
                          serves remote/ and passes the phone's calls to the window
    remote/               the phone page (modern JS, CSS variables and grid are fine here: it runs
                          in the phone's browser, not in app/)
    android/              Joudify Remote for Android: a WebView around the phone page plus
                          Finder.java (plain Java) that finds the PC. Built by build/make-apk.js
                          (npm run apk, no Gradle) into remote/joudify-remote.apk (git-ignored)
    app/remote.js         phone remote, app side; does nothing unless P.hasRemote
    update-main.js        self-update (main process): latest.json from GitHub releases, download,
                          SHA-256 + Ed25519 signature check, silent NSIS install
    update-format.js      what the update signature covers (shared with build/update-sign.js)
    app/update.js         Settings rows for updates; PC only (dropped from the TV build)
    build/update-sign.js  makes the signing key / signs latest.json
    build/release.ps1     npm run release: build, sign, publish the GitHub release
    app/boot.js           login screen, saved accounts, migration, start-up, offline start
    app/style.css         the whole look; palette listed in the comment at its top
    app/fonts/            bundled Outfit (Latin) and Tajawal (Arabic), SIL OFL, licences alongside
    app/lib/              vendored hls.js and mpegts.js (PC only)
    tv/                   TV-ONLY. platform.js and appinfo.json for the webOS build
    tv/service/           TV-ONLY. The phone remote's JS service (Node 8 on the TV, not ES5 but
                          nothing newer than Node 8): server.js = HTTP server, same protocol as
                          remote-main.js; service.js = glue to the app over luna
    build/make-tv.js      assembles the TV app (npm run tv)
    test/                 mock.js (mock server), run.js (Playwright + Electron), check-es5.js

All modules hang off one global, `window.IPTV` (`A` in the code). No build step, no framework.

## Rules

- Everything in `app/` stays **ES5** (no let/const/arrow functions/fetch/CSS grid): older
  webOS runs Chromium 38-79. `npm run check` enforces it. `main.js`/`preload.js`/`test/` may be modern.
- Anything that differs between PC and TV goes in `platform.js` (`A.plat`), never as an
  `if (PC)` in shared files. Shared code reads flags like `P.hasVolume`, `P.clickOpens`,
  `P.label.*` and calls `P.createEngine`, `P.mapKey`, `P.ownKey`, `P.loadAccounts`.
- CSS: no custom properties (`var(--x)`) either, old Chromium has none; colours are literal and
  listed once at the top of `style.css`. Row, cell, head and strip heights feed the list
  windowing in `views.js`: restyle freely, but do not change those heights. No entrance
  animations on rows / cells (they are redrawn often); `body.nomotion` (Settings > Animations)
  must switch every transition off. Outfit is a variable font: Chromium < 62 on old TVs shows
  it at one weight, which is acceptable.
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
  `episodes` (seasons in the left pane), `detail` (movie page), `accounts`, `profiles`,
  `profedit` (a sub view can have a `parent` that Back returns to).
- Tabs: `A.ALL_TABS` is every section; `A.setTabs()` fills `A.TABS` for the active profile
  (kid: My shows, Continue watching, Downloads, Switch profile; offline: Downloads only).
  Never address a tab by number, use its id.
- Profiles: `A.profiles` (global, `iptv.profiles`), `A.profile` (active). User data of profile
  `p0` is stored under the account id (as before profiles existed), others under
  `<accountId>.<profileId>` (`A.userKey`). A kid profile has `user.allow` = items + whole
  categories; parents edit it with K / the smiley icon (`A.toggleKid`).
  Roles: `p0` is the main profile (`A.isMain()`), the only one that manages profiles. A non-kid
  profile has `manage` (false for new ones; missing = true, for profiles older than roles).
  **Every settings-like action must check `A.canManage()`** (settings rows, hide category,
  kid marking, the phone's account switch). PINs: `profile.pin` and `A.profiles.kidPin` are
  `{s, h}` (salt + `A.hash`), made by `A.pinMake`, checked by `A.pinOk`. Every profile change
  goes through `A.enterProfile(p, first)` (never call `A.setProfile` directly from UI code): it
  asks the target's own PIN, else the parent PIN when leaving a kid profile or when a non-kid
  profile is chosen at start while a kid profile exists. `A.askPin(title, opts, cb)` is the pad
  (`#pinpad`; `A.pinOpen()`, `A.pinKey`); the keydown handler gives it every key first, and
  digits are never written into the page or the phone's state (`state().pin` = 1 only).
  Screen time: `iptv.usage.<profileId>` = {day, sec, extra}; `player.js` ticks it every 10 s.
- Downloads (PC): the page asks `P.dl.start({url, key, item, title, sub, ext})`; `dl-main.js`
  builds the file name itself, stores the stream address encrypted (it contains the login) and
  drops it when the file is complete. The page only ever sees `iptv-file://<id>/v.<ext>`.
  `A.streamUrl` returns the local copy when there is one; `A.remoteUrl` is always the server.
  Progress events must not redraw rows (a redraw between mouse-down and mouse-up loses the
  click): `downloads.js` patches the numbers in place unless a state changed.
  Shared files call download hooks only if they exist (`A.dlMark && ...`).
  The Downloads tab is a poster grid (`A.dlCats`, `A.dlRows(cat)`, `A.dlCell`): a movie is a
  record, a series is `{recs, key, title}` (`it.dl.recs`) and opens the sub view `dleps`, rows
  sorted by the "S1 E2" in the title; `playRow` there hands the player all its done episodes,
  which is what makes the next downloaded episode follow. Progress patches `.val` / `.dlst`
  in place. Posters: dl-main saves `userData/dl-posters/<id>.img` (page passes `poster` to
  `start`, or `P.dl.poster(id, url)` once for older records) and serves it as
  `iptv-file://<id>/p.img` (`P.dlPoster`).
  Seek preview (`P.seekPreview`, `#barPv` in player.js): a second muted video element on the
  same `iptv-file:` source. For a stream only when `settings.pvStream` is on (off by default: it
  is a second provider connection). Not on the TV: tried on the 43UP7500, a second video element
  loads but never seeks, and the playing one then fails with a network error.
- Phone remote (PC, `P.hasRemote`): off until Settings > Phone remote. `remote-main.js` listens on
  port 8730 (`IPTV_REMOTE_PORT` in tests), answers only private addresses and IP-literal Host
  headers, and wants the token on every call. A phone gets the token from the QR code (URL
  fragment) or with the 6-digit code (`POST /api/pair`; 5 wrong tries = new code + 30 s pause).
  `POST /api/rpc {m, p}` goes to `app/remote.js` (methods `hello`, `cats`, `list`, `episodes`,
  `play`, `fav`, `key`, `text`, `ctl`, `accounts`, `account`, `profiles`, `profile`); `GET /api/events` streams `state()` once a second when it
  changed. **`card()` in app/remote.js is the only item data that leaves the app: never add a
  stream address, server address, item id or password to it or to `state()`.** Lists are
  addressed by `sig` + index + key, so a stale phone list is refused, not guessed. Keys from the
  phone are synthetic keydown events, so they obey every rule the keyboard does. Config:
  `userData/remote.json` {enabled, port, token}.
  Accounts on the phone (`accounts`, `account {idx, total}`): an account's name is
  "username @ server", so the phone only ever gets "Account 2 (Xtream)", numbered as in
  Settings > Accounts and playlists. A list is tied to `A.gen` (`listGen`): after an account
  switch or reload the phone's old lists are refused.
  Profiles on the phone (`profiles`, `profile {idx, total, n}`): any profile may ask, also on
  "Who's watching?" and "Time is up"; the change goes through `A.enterProfile`, so a PIN is asked
  on the device's pad (the phone's arrows can type it) and the reply only says `pin: 1`.
  Settings > Start Joudify with Windows = `app.setLoginItemSettings` with `--hidden` (packaged
  build only; tests fake it and use `IPTV_HIDDEN`): the window starts minimized, the page gets
  `?quiet=1` (`P.quietStart`: no auto-play, no resume) and a `play` / `key` / `text` call from the
  phone restores the window. The phone page cannot be a real installable PWA or work offline:
  it is plain HTTP on a LAN address, so no service worker; it retries every 5 s instead.
  The Android app (`android/`) fills that gap: `Finder` scans the phone's /24 on ports 8730-8732
  with `GET /api/ping?n=<nonce>` (answer: `{joudify:1, proof: HMAC-SHA256(token, nonce)}`), and
  hands its saved token (URL fragment) only to a PC whose proof matches; any other Joudify gets
  the pairing screen. The page talks to the app through `window.JoudifyApp` (`paired`, `forget`,
  `playing`, `lost`: all one-way, the page can read nothing from the app) and the app calls
  `window.joudifyVol` / `window.joudifyBack`. `android/sign/` holds the signing key (git-ignored;
  losing it means phones must uninstall before they can update). Build the APK before `npm run
  dist` so the installer carries it; `node test/run.js remote` runs the finder on the PC's JVM.
- Phone remote on the TV (`P.hasRemote` when `PalmServiceBridge` exists): a webOS app cannot
  listen, so `tv/service` is packed with it (`ares-package app service`). `tv/platform.js`
  `lunaRemote()` has the shape of `pcBridge.remote` and holds one subscribed luna call
  (`open {token, port}`); the service answers on it with `{info, token}` and `{call}`, the app
  sends `reply`, `state`, `reset`, `close`. The service refuses any sender but the app, and
  stops the server when that call is cancelled (app closed). Setting + token:
  localStorage `iptv.remote`. **remote-main.js is not shared with the TV on purpose: a change
  to the protocol must be made in both it and tv/service/server.js**, and the PC `remote` tests
  must stay green. Texts name the device with `P.deviceName`; `P.remoteKeys` (TV: back = 461);
  the TV's `/api/ping` adds `kind: 'tv'` (the page and the Android app say "TV" from that).
  Android app: one token per paired device (`tokens` pref), `forget()` drops only the token of
  the device on screen, `switchDevice()` (the page's Switch button) offers every Joudify found.
  `node test/run.js tvremote` runs the TV build + the real service under Node with a stand-in
  luna bus (`test/fake-webos`, `test/luna-shim.js`).
- Provider extras (Xtream): `parse.js` keeps a series' short plot / genre / year / backdrop from
  the list (`p`, `g`, `y`, `b`; `A.listInfo`), so they show with no request; bump `LIST_V` in
  sources.js whenever parse.js keeps more, or saved lists never get the new fields. The line
  next to the list title (`headInfo` in views.js) describes the selected item: series from the
  list, movies from `get_vod_info` asked after 700 ms of rest (cache of 300). `#backdrop` is set
  by `render()` from `sub.info.back` (detail and episodes views only). Episodes carry `th`
  (thumbnail), `d`, `p` for the list only; `A.itemCopy` drops them. `node tools/probe.js`
  reports what a provider really sends (field fill rates, image sizes) with the login removed;
  it reads the login from the TV's config.js itself: never print that file or the raw answers.
- Language (`app/lang.js`, loaded first): `A.lang` 'en' / 'ar' in localStorage `iptv.lang`,
  `A.rtl`, `A.t(text)`. English texts in the code are the keys; **every on-screen text is written
  as `T('...')`** (`var T = window.IPTV.t` at the top of each file) and needs an entry in the
  table in lang.js (key = the text without spaces / " · " at its ends). Never wrap an id, a class
  or anything that is compared. Tables built at load (tabs, labels, help) are why
  `A.setLang` reloads the page (main.js lets the page reload itself; `A.langSwitched` then
  skips auto-play and returns to Settings). Texts in index.html are translated by a walk in
  lang.js. Arabic sets `body.rtl` + `dir=rtl`; the mirror rules are at the end of style.css, and
  the keydown handler swaps Left / Right outside the player. The player, the PIN keypad and
  typed addresses stay left-to-right. The phone page has its own table inside remote/remote.js
  and follows `lang` from `hello` / `state()` (it reloads once when it differs).
- Trailers: `A.ytId` accepts an id or a YouTube address; `A.canTrailer(info)` / `A.openTrailer`;
  `P.trailer(id)`: PC = main.js opens youtube.com/watch in a child window with its own storage
  partition, no popups, navigation limited to YouTube / Google (embeds are refused by YouTube
  outside a web page, error 152 / 153); TV = luna launch of `youtube.leanback.v4`.
- Lists: `loadType` reads IndexedDB first, else downloads in the worker; cache is refreshed
  in the background after 12 h. M3U playlists fill all three types from one download.
- Live playback: tries the saved format (HLS or MPEG-TS). If it never starts, tries the other
  one and remembers it only after 10 s of stable playback. If a playing stream drops, it
  reconnects in the same format up to 3 times. hls.js media errors use `recoverMediaError()`.
- Buffering: `platform.js` tunes the engines (hls.js: 60 s forward buffer, no low-latency
  chasing, more retries; mpegts.js: stash buffer on, no latency chasing, source buffer cleanup
  for long live sessions). An engine may expose `stats()` -> {name, bps}. After a `waiting`
  event `player.js` holds the picture with `playbackRate = 0` (not pause, so pause logic and
  the OSD are untouched) until 4-10 s are buffered ahead (grows with `pl.stalls`), or 8 s pass
  without new data, or 45 s in all. Only when `P.canHold`; a seek is never a stall. Key I
  (`K.INFO`) shows `#pinfo`. Test with `mock.state.slow` (bytes per 50 ms, 0 = unthrottled).
  On the TV: check that `playbackRate = 0` works on native video before setting `canHold`.
- Self-update (PC): like Sahm. Releases live on the public repo Yussif20/joudify. Each one carries
  `Joudify-Setup-<v>.exe`, `Joudify-Setup.exe` (stable link for first installs:
  `releases/latest/download/Joudify-Setup.exe`) and `latest.json` {version, notes, file, size,
  sha256, sig}. `sig` = Ed25519 over `update-format.js`'s text, made with
  `%USERPROFILE%\.joudify\update.key`; `PUBLIC_KEY` in update-main.js must match it. **Losing the
  key means installed copies refuse every update** (back it up). Checks 10 s after start and every
  12 h while Settings > "Look for new versions" is on (`userData/update.json` {auto}); it only
  tells (toast + Settings row), installing waits for a click. Install = download to
  `%TEMP%\joudify-update`, hash + signature check, run with `/S --updated --force-run`, quit.
  Only in an installed copy (`canUpdate`: packaged, not portable, not tests). Test against a
  local server with `IPTV_UPDATE_URL=<latest.json url>` (then any download address is allowed).
- PC security: `webSecurity` is on. `main.js` adds `Access-Control-Allow-Origin: *` to
  responses so the local page can read the IPTV server. Accounts are stored with `safeStorage`.

## Commands

    npm start          run the app
    npm run check      ES5 check of app/
    npm test           ES5 check + end-to-end tests (real Electron against test/mock.js)
    node test/run.js grid m3u     run some test groups; screenshots land in test/out/

The tests open real windows. Moving the real mouse over them while they run can fail the
mouse and lock groups (the app reacts to it, correctly); re-run that group if so.

    npm run tv         build the LG TV app into ..\lg-iptv\app
    npm run media      generate the sample videos the tests need (git-ignored, needs ffmpeg)
    npm run dist       build dist\Joudify Setup.exe (per-user NSIS installer, electron-builder)
    npm run dist:portable   build dist\Joudify.exe (single file, no install)
    npm run release    bump "version" in package.json + write release-notes.md first; builds,
                       signs latest.json and publishes the GitHub release (gh must be logged in)

To test a packaged build: set `IPTV_EXE` to `dist\win-unpacked\Joudify.exe` and run `node test/run.js`.
The app keeps its data in `%APPDATA%\my-iptv-pc` for both `npm start` and the .exe.

## The TV build

`npm run tv` (`build/make-tv.js`) writes the webOS app into `..\lg-iptv\app`: the shared
files of `app/` (no `lib/`, no `downloads.js`, their script tags removed from index.html),
`tv/platform.js` as platform.js, `tv/appinfo.json`, the fonts and 80 / 130 px icons. That
folder is output only; `config.js` in it is the owner's and is never read or replaced.
Packaging and installing (`ares-package`, `ares-install`) are described in `..\lg-iptv\README.md`.

`tv/platform.js`: native video (`createEngine` returns null), remote key codes are already
the `K` codes (INFO 457 is mapped to `K.INFO`), labels without fav / hide / audio / subs / kid
so the hints name the colour buttons (green marks an item for the kid profile in lists and is
subtitles while watching), accounts in localStorage, `canHold: false`, no downloads / VLC /
volume / full screen. Options behind platform flags, on both: `gridCols` + `gridDefault` (PC 7, TV 5) (Settings > Posters per row: 7 is the
default 3 rows, 6 / 5 / 4 show 2 rows, 3 shows 1; `V.userCols()`, CSS classes `c6`..`c3`, 72vh in all like the default 3 rows of 7) and
`textSizes` (Settings > Text size: body classes `text1` / `text2`, font sizes only, heights fixed). `node test/run.js tv` builds it to a scratch folder and drives it in
Electron (`IPTV_APP_DIR`, test mode only) with synthetic remote key codes. That proves the
shared code works with the TV platform, not that a real TV plays the streams: the list of
things to check on the TV is in `..\lg-iptv\CLAUDE.md`.

- Keyboard-only extras come from the platform: `P.shortcut(k, e, inInput)` returns an action
  name (`help`, `search`, `tabN`) and `P.help` is the key list shown by F1. The TV has neither.
- Resume: `savePos` runs every 5 s of playback and on pause / seek / pagehide / beforeunload /
  visibilitychange. `user.open` is the movie or episode on screen; `stopPlay` clears it, so if it
  is still set at start-up the app was closed (or the TV switched off) mid-video and
  `A.resumeOpen()` reopens it. On the TV, check that `visibilitychange` fires on power-off.
- Lock is switched off on both platforms since December 2026 (`P.hasLock: false`; the owner
  asked to remove it). The code is still there behind the flag. Lock (`A.setLock`, input.js): `#lock` overlay eats pointer events and the keydown handler
  returns early while `A.locked`. Only a click on `#lockIcon` unlocks.
- Icon: `build/make-icon.ps1` draws `build/icon.png` (512) and `app/icon.png` (256).
  `build/after-sign.js` writes it into the .exe with rcedit (electron-builder skipped it).

## Known gaps

- Verified against the mock server only; needs a pass with a real subscription
  (also: whether the provider allows a download and a stream at the same time).
- Android app: built and its finder tested on the PC, but there is no emulator here: the
  WebView shell is only proven on the owner's phone.
- Phone remote on the TV: works only while Joudify is open there; no volume from the phone.
  The Android app's chooser and Switch are compiled but not yet tried on a phone.
- Phone remote: plain
  HTTP on the home network, so anyone already on the Wi-Fi who sees the 6-digit code can pair.
- Downloads: no HLS (.m3u8) items, no live recording, no automatic downloads, PC only.
- No EPG for M3U playlists (would need XMLTV). No Stalker portals.
- Formats Chromium cannot decode (HEVC, AC3) still need "open in VLC".
- The installer and .exe are unsigned, so Windows SmartScreen may warn on first run on another PC.
