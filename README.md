# My IPTV - PC version

An IPTV player for Windows (Electron). Works with Xtream Codes accounts and M3U playlists.

## Run

Double-click **Start My IPTV.bat** (the first run downloads Electron), or:

    npm install
    npm start

## Build a single .exe

    npm run dist

This writes `distMy IPTV.exe`, a portable app (no install, about 106 MB) you can copy
anywhere. It uses the same saved login and favorites as `npm start`. `app/config.js` is
never packed into it.

## What it does

- Live TV, Movies, Series, Favorites, Search, Settings.
- Several accounts and playlists: Settings > Accounts and playlists. Each one keeps its own
  favorites, hidden categories, resume positions and history.
- Sources: Xtream Codes (server, username, password) or an M3U playlist by address or from a file.
- Now / next programme for live channels (Xtream accounts).
- Movies and series as a poster grid with a details page (switch to a plain list in Settings).
- Recently watched list (Favorites > Recently watched) and resume for movies and episodes.
- Channel lists are saved on the PC, so the app opens instantly; they refresh in the
  background when older than 12 hours, or with Settings > Reload channel lists.
- The saved login is encrypted with your Windows user account.

## Keys

| Where | Key | Action |
|---|---|---|
| Everywhere | Arrows / Enter | move / open |
| | Esc or Backspace | back (twice on the top bar to exit) |
| | F11 | full screen (Esc leaves full screen first) |
| Lists | F | favorite |
| | H (on a category) | hide / un-hide |
| | PgUp / PgDn, Home / End | page, first / last |
| | 0-9 (Live TV) | jump to a channel number |
| Watching | Up / Down (live) | change channel |
| | 0-9 (live) | go to a channel number |
| | Space or Enter (movies) | play / pause |
| | Left / Right (movies) | 30 seconds back / forward |
| | Up / Down (movies), + / - | volume |
| | M | mute |
| | A / S | audio track / subtitles |
| | R | picture: fit, fill, stretch |
| | V | open the stream in VLC |

Mouse: click to open, wheel to scroll. In the player, move the mouse for the control bar,
click the bar to seek, wheel for volume, double-click for full screen.

## Tests

    npm test                 # ES5 syntax check + end-to-end tests in the real app
    node test/run.js grid    # one test group

The tests start a mock server (`test/mock.js`) and need sample videos: run `npm run media`
once (needs ffmpeg).
