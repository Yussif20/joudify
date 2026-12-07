/* Platform module, LG webOS TV version.
   Same shape as the PC app/platform.js. The TV plays with its own video pipeline
   (no hls.js / mpegts.js), is driven by the remote, and has no downloads, VLC or
   window controls. `npm run tv` copies this file into the TV app as platform.js. */
(function () {
  'use strict';
  var A = window.IPTV = window.IPTV || {};

  A.plat = {
    name: 'tv',
    clickOpens: false,       /* Magic Remote pointer: first click selects, second opens */
    hasVolume: false,        /* the TV has its own volume keys */
    hasExternal: false,
    hasFullscreen: false,
    hasDownloads: false,
    hasLock: false,          /* no Lock on the TV: without the pointer it could not be undone */
    gridCols: [6, 5, 4, 3],  /* Settings > Posters per row: the screen is far away, so bigger posters */
    gridDefault: 5,
    textSizes: true,         /* Settings > Text size */
    canHold: false,          /* the TV's player does its own buffering */
    showPassword: true,      /* typing with a remote: show what is typed */
    canPickFile: false,
    formats: ['m3u8', 'ts'],
    /* no fav / hide / audio / subs / kid: the hints then name the colour buttons */
    label: { page: 'CH + / -', back: 'Back', ok: 'OK' },
    favHelp: 'Press the yellow button on any channel, movie or series to add it.',
    tabsHint: '',
    cantPlay: 'This TV cannot play this video format.',

    /* remote keys already are the app keys; INFO opens the stream info */
    mapKey: function (k) { return k === 457 ? A.K.INFO : k; },
    ownKey: function () { return false; },

    createEngine: function () { return null; },   /* native <video> */

    openExternal: function (url, cb) { cb(false); },
    externalName: '',
    toggleFullscreen: function () {},
    exit: function () {
      try { if (window.webOS && window.webOS.platformBack) { window.webOS.platformBack(); return; } } catch (e) {}
      try { window.close(); } catch (e2) {}
    },

    loadAccounts: function (cb) {
      var s = null;
      try { s = localStorage.getItem('iptv.accounts'); } catch (e) {}
      cb(s);
    },
    saveAccounts: function (str) {
      try { localStorage.setItem('iptv.accounts', str); } catch (e) {}
    }
  };
})();
