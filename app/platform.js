/* Platform module, PC (Electron) version.
   Everything that differs between the PC and the TV lives here. The TV build
   ships its own platform.js with the same shape (native playback, remote keys). */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV = window.IPTV || {};
  var B = window.pcBridge || null;

  /* keyboard key -> name of an app key in IPTV.K */
  var KEYMAP = {
    8: 'BACK', 70: 'YELLOW', 72: 'BLUE', 32: 'PAUSE', 77: 'MUTE',
    187: 'VOLUP', 107: 'VOLUP', 189: 'VOLDN', 109: 'VOLDN',
    65: 'RED', 83: 'GREEN', 82: 'ASPECT', 86: 'EXT', 73: 'INFO', 75: 'KID', 80: 'PROF', 68: 'DL', 84: 'TRAILER'
  };

  function names(list) {
    var out = [], i, t;
    for (i = 0; i < (list ? list.length : 0); i++) {
      t = list[i];
      out.push(String(t.name || t.lang || (T('Track ') + (i + 1))) + (t.name && t.lang && t.name !== t.lang ? ' (' + t.lang + ')' : ''));
    }
    return out;
  }

  function hlsEngine(video, url, played, onFatal) {
    /* Tuned for IPTV servers: a deeper buffer, patient retries, and no chasing of the live edge. */
    var H = window.Hls, h = new H({
      maxBufferLength: 60, maxMaxBufferLength: 120, backBufferLength: 30,
      lowLatencyMode: false, liveSyncDurationCount: 3, maxLiveSyncPlaybackRate: 1,
      startFragPrefetch: true, nudgeMaxRetry: 10, maxBufferHole: 0.5,
      manifestLoadingMaxRetry: 4, levelLoadingMaxRetry: 6, fragLoadingMaxRetry: 8,
      fragLoadingTimeOut: 30000, levelLoadingTimeOut: 15000
    }), dead = false, ready = false, mediaTries = 0, netTries = 0, timer = null;
    h.on(H.Events.MANIFEST_PARSED, function () { ready = true; });
    h.on(H.Events.ERROR, function (ev, d) {
      if (dead || !d || !d.fatal) return;
      if (d.type === H.ErrorTypes.MEDIA_ERROR && mediaTries < 2) { mediaTries++; h.recoverMediaError(); return; }
      if (d.type === H.ErrorTypes.NETWORK_ERROR && ready && played() && netTries < 3) {
        netTries++;
        clearTimeout(timer);
        timer = setTimeout(function () { if (!dead) h.startLoad(); }, 1500 * netTries);
        return;
      }
      onFatal();
    });
    h.on(H.Events.FRAG_BUFFERED, function () { netTries = 0; });
    h.loadSource(url);
    h.attachMedia(video);
    return {
      destroy: function () { dead = true; clearTimeout(timer); try { h.destroy(); } catch (e) {} },
      audio: function () { return names(h.audioTracks); },
      audioSel: function () { return h.audioTrack; },
      setAudio: function (i) { h.audioTrack = i; },
      subs: function () { return names(h.subtitleTracks); },
      subSel: function () { return h.subtitleTrack; },
      setSub: function (i) { h.subtitleDisplay = i >= 0; h.subtitleTrack = i; },
      stats: function () { return { name: 'HLS (hls.js)', bps: h.bandwidthEstimate || 0 }; }
    };
  }

  function tsEngine(video, url, onFatal) {
    var M = window.mpegts, dead = false;
    /* A larger first read smooths the start; cleaning up old data keeps a channel that is left
       on for hours from filling the memory (which shows up as stutter, then a stop). */
    var p = M.createPlayer({ type: 'mpegts', isLive: true, url: url }, {
      enableStashBuffer: true, stashInitialSize: 512 * 1024, lazyLoad: false, liveBufferLatencyChasing: false,
      autoCleanupSourceBuffer: true, autoCleanupMaxBackwardDuration: 90, autoCleanupMinBackwardDuration: 45
    });
    var speed = 0;
    p.on(M.Events.STATISTICS_INFO, function (s) { if (s && s.speed) speed = s.speed * 8192; });
    p.on(M.Events.ERROR, function () { if (!dead) onFatal(); });
    p.attachMediaElement(video);
    p.load();
    return {
      destroy: function () {
        dead = true;
        try { p.pause(); p.unload(); p.detachMediaElement(); p.destroy(); } catch (e) {}
      },
      stats: function () { return { name: 'MPEG-TS (mpegts.js)', bps: speed }; }
    };
  }

  var fullscreen = false;
  if (B && B.onFullscreen) B.onFullscreen(function (v) { fullscreen = v; });

  A.plat = {
    name: 'pc',
    clickOpens: true,        /* one click opens an item (TV pointer: select, then open) */
    hasVolume: true,         /* the app has its own volume control */
    hasExternal: !!B,        /* can hand a stream to an external player */
    hasFullscreen: !!B,
    gridCols: [7, 6, 5, 4, 3],   /* Settings > Posters per row */
    gridDefault: 7,
    textSizes: true,             /* Settings > Text size */
    hasLock: false,          /* the Lock button (blocks keys and mouse until its icon is clicked) is switched off */
    canHold: true,           /* playbackRate 0 holds the picture while the buffer refills */
    deviceName: 'PC',
    /* a trailer opens in its own small window (main.js); resolves false if it could not */
    trailer: B && B.trailer ? function (id) { return B.trailer(id); } : null,
    remoteNote: T('If the phone cannot open the address, allow Joudify in the Windows Firewall question (Private networks).'),
    hasRemote: !!(B && B.remote),  /* phone remote over the home network (remote-main.js, app/remote.js) */
    remote: B && B.remote,
    quietStart: /[?&]quiet=1/.test(location.search),   /* started minimized by Windows: do not play anything by itself */
    update: B && B.update,         /* updating itself from GitHub releases (update-main.js, app/update.js) */
    hasDownloads: !!(B && B.dl),   /* offline copies of movies and episodes */
    dl: B && B.dl,
    dlUrl: function (id, ext) { return 'iptv-file://' + id + '/v.' + (ext || 'mp4'); },
    seekPreview: true,
    dlPoster: function (id) { return 'iptv-file://' + id + '/p.img'; },
    showPassword: false,
    canPickFile: !!window.FileReader,
    formats: ['m3u8', 'ts'], /* live engines this platform can try */
    label: { fav: 'F', hide: 'H', page: 'PgUp / PgDn', back: 'Esc', ok: 'Enter', audio: 'A', subs: 'S', aspect: 'R', ext: 'V', info: 'I', kid: 'K', dl: 'D', trailer: 'T' },
    favHelp: T('Press F on any channel, movie or series to add it.'),
    tabsHint: T('  ·  <b>F11</b> full screen  ·  <b>F1</b> all keys'),

    /* Keyboard-only extras. Returns the name of an app action or ''. */
    shortcut: function (k, e, inInput) {
      if (k === 112) return 'help';                                        /* F1 */
      if (e.ctrlKey && k === 70) return 'search';                          /* Ctrl+F */
      if (e.ctrlKey && k >= 49 && k <= 57) return 'tab' + (k - 48);        /* Ctrl+1..9 */
      if (inInput || e.ctrlKey || e.altKey || e.metaKey) return '';
      if (k === 191) return e.shiftKey ? 'help' : 'search';                /* ?  and  / */
      return '';
    },
    help: [
      [T('Everywhere'), [[T('Arrows / Enter'), T('move / open')], [T('Esc or Backspace'), T(' back')], ['Ctrl+1 ... Ctrl+7', T('jump to a section')], [T('/ or Ctrl+F'), T(' search')],
        ['PgUp / PgDn, Home / End', T('page, first / last')], ['F11', T('full screen')], ['P', T('switch profile')], [T('F1 or ?'), T('this list')]]],
      [T('Lists'), [['F', T(' favorite')], [T('H (on a category)'), T('hide / un-hide')], ['K', T('add to / remove from the kid profile')], ['D', T('download a movie or episode')], [T('T (movie or series page)'), T('trailer')],
        [T('Del (Downloads)'), T('delete a download')], [T('0-9 (Live TV)'), T('channel number')]]],
      [T('Watching a movie or episode'), [[T('Space or Enter'), T('pause / continue')], [T('Left / Right'), T('30 seconds back / forward')], [T('Shift + Left / Right'), T('10 seconds')],
        [T('Ctrl + Left / Right'), T('5 minutes')], ['0-9', T('jump to 0% ... 90%')], ['Home', T('start again from the beginning')], ['PgUp / PgDn', T('next / previous episode')]]],
      [T('Watching live TV'), [[T('Up / Down'), T('next / previous channel')], ['0-9', T('channel number')], ['Space', T('pause / back to live')]]],
      [T('Watching, always'), [[T('Up / Down (movies), + / -'), T(' volume')], ['M', T(' mute')], ['A / S', T('audio track / subtitles')], ['R', T('picture: fit, fill, stretch')], ['I', T('stream info (buffer, speed, stalls)')],
        ['F', T(' favorite')], ['V', T('open in VLC')], ['Esc', T('back to the list')]]]
    ],
    cantPlay: T('Cannot play this video here. Press V to open it in VLC.'),

    mapKey: function (k, e) {
      if (e.ctrlKey || e.altKey || e.metaKey) return k;
      return KEYMAP[k] ? A.K[KEYMAP[k]] : k;
    },

    /* Keys the platform handles itself. Returns true when the key was used. */
    ownKey: function (k) {
      if (!B) return false;
      if (k === 122) { B.toggleFullscreen(); return true; }                 /* F11 */
      if (k === 27 && fullscreen) { B.toggleFullscreen(); return true; }    /* Esc leaves full screen first */
      return false;
    },

    /* Returns an engine object, or null to play with the plain <video> element. */
    createEngine: function (video, url, fmt, live, played, onFatal) {
      if (window.mpegts && window.mpegts.LoggingControl) window.mpegts.LoggingControl.enableAll = false;
      if (fmt === 'm3u8' && window.Hls && window.Hls.isSupported()) return hlsEngine(video, url, played, onFatal);
      if (fmt === 'ts' && live && window.mpegts && window.mpegts.isSupported()) return tsEngine(video, url, onFatal);
      return null;
    },

    openExternal: function (url, cb) {
      if (!B) return cb(false);
      B.openInVlc(url).then(cb, function () { cb(false); });
    },
    externalName: 'VLC',
    toggleFullscreen: function () { if (B) B.toggleFullscreen(); },
    exit: function () { try { window.close(); } catch (e) {} },

    /* The account list holds passwords, so on the PC it is kept encrypted by the OS. */
    loadAccounts: function (cb) {
      if (!B) { cb(localStorage.getItem('iptv.accounts')); return; }
      B.vaultGet().then(cb, function () { cb(null); });
    },
    saveAccounts: function (str) {
      if (!B) { try { localStorage.setItem('iptv.accounts', str); } catch (e) {} return; }
      B.vaultSet(str);
    }
  };
})();
