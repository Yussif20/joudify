# Joudify - PC version

An IPTV player for Windows (Electron). Works with Xtream Codes accounts and M3U playlists.

## Run

Double-click **Start Joudify.bat** (the first run downloads Electron), or:

    npm install
    npm start

## Install it like a normal app

    npm run dist

This writes `dist\Joudify Setup.exe`. Run it once: it installs for your Windows user (no
admin needed), adds Start menu and desktop shortcuts, and can be removed from Windows
Settings > Apps. Uninstalling keeps your saved login and favorites.

`npm run dist:portable` builds `dist\Joudify.exe` instead, a single file that runs without
installing. Both use the same saved login and favorites as `npm start`, and `app/config.js`
is never packed into either.

## What it does

- Live TV, Movies, Series, Favorites, Search, Settings.
- Several accounts and playlists: Settings > Accounts and playlists. Each one keeps its own
  favorites, hidden categories, resume positions and history.
- Sources: Xtream Codes (server, username, password) or an M3U playlist by address or from a file.
- Now / next programme for live channels (Xtream accounts).
- Movies and series as a poster grid with a details page (switch to a plain list in Settings).
- The selected movie or series is described in the line above the list (year, length, rating,
  genre, start of the plot). Movie pages and episode lists get the wide backdrop picture when
  the provider has one; episodes show their thumbnail, length and own description.
- **Trailer** button on movie and series pages that have one (key **T**; red button on the TV).
  On the PC it opens YouTube in a small window of its own (Esc closes it); on the TV it opens
  the TV's YouTube app (the TV closes Joudify meanwhile: open it again afterwards). Not offered in a kid profile.
- **Arabic or English**: Settings > Language (also a button on the sign-in screen). Arabic turns
  the screens right-to-left; Left and Right then follow what is on screen. The player keeps its
  usual sides (Right is always forward). The phone remote page follows the same language.
  Search results and favorites use the same poster view.
- Recently watched list (Favorites > Recently watched) and resume for movies and episodes.
  The position is saved every few seconds, so closing the app mid-video (without Back) loses
  nothing: next time the app reopens that movie or episode where it stopped (Settings can
  turn the reopening off; the position is kept either way).
- Channel lists are saved on the PC, so the app opens instantly; they refresh in the
  background when older than 12 hours, or with Settings > Reload channel lists.
- The saved login is encrypted with your Windows user account.
- Profiles, a kid profile and offline downloads: see below.
- Settings > Animations: Off removes the fades and the focus lift, for a slow PC.

## Profiles and the kid profile

Settings > **Profiles** > *Add a kid profile*. Each profile has its own favorites, history and
resume positions. With more than one profile the app asks "Who's watching?" at start, and the
profile name at the top right (or the **P** key) switches.

- **Choosing what she sees** (from your own profile): press **K** on a channel, movie or series,
  or on a category to allow the whole category. The same thing is the smiley icon that appears
  next to the star when you point at a row or poster, and a button on movie and series pages.
- **Her screen**: three tabs only (My shows, Continue watching, Downloads) with large posters.
  No Live TV / Movies browsing, no search, no settings, no channel numbers, no favorites editing.
- **Daily screen time**: Settings > Profiles > her profile > Daily screen time (30 to 180 min).
  It counts only while something is playing. When it runs out, playback stops and only
  "Switch profile" is offered. "Add 30 minutes for today" is in the same place.
- **Start the app in this profile**: same place. The app then opens straight on her screen.

### Roles and PINs

The first profile is the **main profile**. Only it opens Settings > Profiles in full: it adds
profiles and gives each one a role.

- **Kid**: sees only what you add to it, no Settings.
- **Normal**: browses everything. *Can change settings* (Off for a new profile) decides whether
  it also gets Settings: accounts, options, phone remote, hiding categories, choosing what kids
  see. With it Off, Settings shows only "My profile" and "Switch profile".

Both locks are optional and Off until you switch them on. A PIN is 4 digits; type it with the
number keys, or with the arrows and OK (mouse works too).

- **PIN for this profile** (Settings > Profiles > your profile, or Settings > My profile): asked
  whenever someone switches to that profile, and at start if the app opens in it.
- **Parent PIN** (Settings > Profiles, main profile only): asked when leaving a kid profile for
  a profile that has no PIN of its own, also from the "Time is up" screen and after a restart.
  Kid to kid needs nothing.
- Five wrong tries: 30 seconds pause.
- **Forgotten PIN**: the main profile removes another profile's PIN (Settings > Profiles > that
  profile > Remove this profile's PIN) and can set the parent PIN again. For the main profile's
  own PIN or the parent PIN, choose "Forgot the PIN?" on the pad and type the subscription
  password of a saved account. A playlist-only setup has no such password: reinstall instead.
- While the PIN pad is open the phone remote can only move and press OK on it.

This is a family lock, not strong security: the PIN is stored hashed in the app's own data,
and someone with access to the Windows account or to the TV's developer mode can remove it.

## Downloads (offline)

- Movie page: **Download** button. Episode rows: the arrow icon or **D**. Series page:
  **Download this season / all episodes**. **D** also works on a movie poster.
- The **Downloads** tab shows posters: one per movie and one per series, with *All / Movies /
  Series / In progress* on the left and the free disk space on top. Enter (or click) plays a
  finished movie, pauses or resumes an unfinished one, and opens a series to its downloaded
  episodes in order. An episode started there goes on to the **next downloaded episode** by
  itself. **Del** deletes a download (on a series poster: all its episodes).
- Posters are saved with the downloads, so the tab looks the same without a connection.
- Watching a downloaded video, pointing at the play bar shows a **picture of that moment**
  above it. Streamed movies show the time only, unless you switch on Settings > *Preview
  picture on the play bar for streamed movies*: it needs a second connection to the provider,
  which many subscriptions refuse (the movie may stop). PC only: the LG TV cannot seek in a
  second video and loses the playing one (tried on a 43UP7500).
- A downloaded movie or episode plays from the disk automatically wherever you open it.
- Files go to `Videos\Joudify` (or `Videos\My IPTV` if that folder exists from before the rename) (change it in Settings > Download folder). One file downloads at
  a time; an interrupted download continues where it stopped, also after closing the app.
- Settings > *Pause downloads while watching* (on by default): many providers allow only one
  connection, so downloads wait while you watch a stream and continue afterwards.
- **No connection?** When the server cannot be reached at start, the screen offers
  *Watch downloads (offline)*. A kid profile sees only downloads of things she is allowed.
- Not downloadable: live channels and HLS (.m3u8) items.

## Keys

| Where | Key | Action |
|---|---|---|
| Everywhere | Arrows / Enter | move / open |
| | Esc or Backspace | back (twice on the top bar to exit) |
| | F11 | full screen (Esc leaves full screen first) |
| | F1 or ? | show all keys |
| | Ctrl+1 ... Ctrl+7 | jump to a section (also while watching) |
| | / or Ctrl+F | search |
| | P | switch profile (when there is more than one) |
| Lists | F (or right-click) | favorite |
| | H (on a category) | hide / un-hide |
| | K | add to / remove from the kid profile (item or whole category) |
| | D | download a movie or episode |
| | Del (Downloads tab) | delete a download |
| | PgUp / PgDn, Home / End | page, first / last |
| | 0-9 (Live TV) | jump to a channel number |
| Watching | F | favorite (for an episode: its series) |
| | Up / Down (live) | change channel |
| | 0-9 (live) | go to a channel number |
| | Space or Enter (movies) | play / pause |
| | Left / Right (movies) | 30 seconds back / forward (Shift: 10 seconds, Ctrl: 5 minutes) |
| | 0-9 (movies) | jump to 0% ... 90% |
| | Home (movies) | start again from the beginning |
| | PgUp / PgDn (episodes) | next / previous episode |
| | Space (live) | hold the picture / go back to live |
| | Up / Down (movies), + / - | volume |
| | M | mute |
| | A / S | audio track / subtitles |
| | R | picture: fit, fill, stretch |
| | V | open the stream in VLC |
| | I | stream info: picture size, buffer, download speed, stalls |

## Poster and text size

Settings > **Posters per row** (7, 6, 5, 4 or 3) makes the posters bigger, and Settings >
**Text size** (Normal, Large, Extra large) enlarges the text.

## Phone remote

Control Joudify on the PC from a phone on the same Wi-Fi. No app to install: the phone opens a page.

1. On the PC: **Settings > Phone remote > On**. A box shows a QR code, an address and a 6-digit code.
2. On the phone: scan the QR code with the camera (or open the address in the browser and type the code).
   In the browser menu, "Add to Home screen" gives it an icon like an app.
3. The page has a remote (arrows, OK, Back, volume, typing into the search box), the channel,
   movie and series lists with search, and a bar for what is playing (pause, seek, next channel, stop).

**Always ready:** switch on **Settings > Start Joudify with Windows, minimized**. Joudify then starts
quietly in the taskbar when you sign in to Windows (it plays nothing by itself) and comes up when
the phone plays something. The phone page remembers the pairing and reconnects by itself; the
**Install** button on the page explains how to put it on the home screen.

**Android app:** on an Android phone the **Install** button offers "Download the app" (Joudify
Remote, a 44 KB file served by your own PC). Open the downloaded file and allow the browser to
install it once. The app opens even when the PC is off, waits, finds the PC on the Wi-Fi by itself
(also after its address changed) and keeps the pairing. The phone's volume buttons change the PC's
volume while something is playing. Developers: `npm run apk` builds it (Android SDK + a JDK).

If the phone cannot open the address, allow Joudify when Windows Firewall asks (Private networks).
**Switch profile:** with more than one profile, the Remote tab has a **Switch profile** button.
A profile with a PIN (or leaving a kid profile) opens the PIN pad on the PC / TV; type it there
or with the phone's arrows and OK. The phone never sees or sends the PIN itself.

**Switch account:** with more than one saved account, the phone's Remote tab has a **Switch
account** button. Accounts appear by number ("Account 2"), in the order of Settings > Accounts
and playlists, because their names contain the login.

**Settings > Disconnect all phones** makes every phone pair again. The phone never receives the
subscription login or stream addresses, only names and pictures. It is off until you switch it on,
and answers only devices on the home network.

**On the TV too:** the TV version has the same Settings > Phone remote (see `..\lg-iptv\README.md`).
The phone page and the Android app work with both; the Android app keeps a pairing for each and
its **Switch** button chooses between the PC and the TV. Pairing with one never unpairs the other.

## TV version

`npm run tv` builds the LG webOS TV app from this same code into `..\lg-iptv\app` (and the phone
remote's helper into `..\lg-iptv\service`).
See `..\lg-iptv\README.md` for installing it on the TV and the remote keys.

## Smooth playback

- The app keeps up to a minute of video buffered ahead (live and movies) and retries a slow
  or dropped connection patiently before giving up.
- If the picture does run dry, it waits until a few seconds are buffered before it continues
  ("Buffering... 60%"), and waits a little longer each time it happens in the same video, so a
  slow connection gives one short wait instead of constant stutter.
- Press **I** while watching to see why: if *Speed* is below what the video needs, the
  connection or the provider is too slow at that moment and no player can fix that. A lower
  quality version of the channel, a cable instead of Wi-Fi, or downloading the movie first will.

Mouse: click to open, wheel to scroll, **Back** button at the top left (and in the player bar).
 In the player, move the mouse for the control bar,
click the bar to seek, wheel for volume, double-click for full screen.

## Tests

    npm test                 # ES5 syntax check + end-to-end tests in the real app
    node test/run.js grid    # one test group

The tests start a mock server (`test/mock.js`) and need sample videos: run `npm run media`
once (needs ffmpeg).
