/* Platform module, LG webOS TV version.
   Same shape as the PC app/platform.js. The TV plays with its own video pipeline
   (no hls.js / mpegts.js), is driven by the remote, and has no downloads, VLC or
   window controls. `npm run tv` copies this file into the TV app as platform.js. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV = window.IPTV || {};

  /* Phone remote. A TV app cannot listen on the network, so the JS service packed with the app
     does (tv/service/): this object talks to it over the TV's message bus and has the same
     shape as the PC's pcBridge.remote. The setting and the pairing token live in localStorage. */
  function later() {
    var cbs = [], done = false, val;
    return {
      then: function (f) { if (done) f(val); else cbs.push(f); return this; },
      resolve: function (v) { var i; if (done) return; done = true; val = v; for (i = 0; i < cbs.length; i++) cbs[i](v); }
    };
  }
  function lunaRemote() {
    var BASE = 'luna://com.yusif.myiptv.service/', KEY = 'iptv.remote';
    var cfg = { enabled: false, token: '', port: 0 }, info, onInfo = null, onCall = null;
    var held = null, waiting = [], retries = 0, retryTimer = null, saved;
    function blank(err) { return { enabled: cfg.enabled, running: false, url: '', code: '', qr: '', phones: 0, error: err || '', others: [] }; }
    function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} }
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }
    if (saved && typeof saved === 'object') { cfg.enabled = !!saved.enabled; cfg.token = String(saved.token || ''); cfg.port = +saved.port || 0; }
    info = blank();

    function call(method, params, cb) {
      var b;
      try { b = new window.PalmServiceBridge(); } catch (e) { if (cb) cb(null); return null; }
      b.onservicecallback = function (s) { var o = null; try { o = JSON.parse(s); } catch (e) {} if (cb) cb(o); };
      b.call(BASE + method, JSON.stringify(params || {}));
      return b;
    }
    function tell() {
      var w = waiting, i;
      waiting = [];
      for (i = 0; i < w.length; i++) w[i].resolve(info);
      if (onInfo) onInfo(info);
    }
    function take(o) {
      if (o && o.info) {
        retries = 0;
        info = o.info; info.enabled = cfg.enabled;
        if (o.token && (o.token !== cfg.token || (info.port && info.port !== cfg.port))) { cfg.token = o.token; cfg.port = info.port || cfg.port; save(); }
        tell();
      } else if (o && o.call) {
        if (onCall) onCall(o.call);
      } else if (cfg.enabled) {
        /* the service is not there (yet), or it stopped: try again a few times */
        info = blank(retries >= 5 ? T('The phone remote could not start on this TV') : '');
        tell();
        if (retries++ < 5) { clearTimeout(retryTimer); retryTimer = setTimeout(open, 3000); }
      }
    }
    function drop() {
      clearTimeout(retryTimer);
      if (held) { try { held.cancel(); } catch (e) {} held = null; }
    }
    function open() {
      drop();
      if (!cfg.enabled) return;
      held = call('open', { subscribe: true, token: cfg.token, port: cfg.port }, take);
    }
    if (cfg.enabled) setTimeout(open, 0);

    return {
      info: function () { var l = later(); l.resolve(info); return l; },
      set: function (on) {
        var l = later();
        cfg.enabled = !!on; save();
        if (cfg.enabled) {
          retries = 0; info = blank(); waiting.push(l); open();
          setTimeout(function () { l.resolve(info); }, 6000);
        } else {
          drop();
          call('close', {});
          info = blank(); l.resolve(info);
        }
        return l;
      },
      reset: function () {
        var l = later();
        call('reset', {}, function (o) { if (o && o.info) take(o); l.resolve(info); });
        setTimeout(function () { l.resolve(info); }, 6000);
        return l;
      },
      autostart: function () { var l = later(); l.resolve(info); return l; },
      onInfo: function (cb) { onInfo = cb; },
      onCall: function (cb) { onCall = cb; },
      reply: function (id, r) { call('reply', { id: id, r: r }); },
      state: function (json) { call('state', { json: json }); }
    };
  }
  var hasBus = typeof window.PalmServiceBridge === 'function' || typeof window.PalmServiceBridge === 'object';

  A.plat = {
    name: 'tv',
    deviceName: 'TV',
    /* a trailer opens in the TV's own YouTube app; Back there returns to Joudify */
    trailer: hasBus ? function (id) {
      var l = later(), b;
      try { b = new window.PalmServiceBridge(); } catch (e) { l.resolve(false); return l; }
      b.onservicecallback = function (s) { var o = null; try { o = JSON.parse(s); } catch (e) {} l.resolve(!!(o && o.returnValue)); };
      b.call('luna://com.webos.applicationManager/launch', JSON.stringify({ id: 'youtube.leanback.v4', params: { contentTarget: 'https://www.youtube.com/tv?v=' + id } }));
      return l;
    } : null,
    hasRemote: !!hasBus,     /* phone remote over the home network (tv/service, app/remote.js) */
    remote: hasBus ? lunaRemote() : null,
    remoteKeys: { back: 461 },
    remoteNote: T('The phone remote works while Joudify is open on the TV.'),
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
    favHelp: T('Press the yellow button on any channel, movie or series to add it.'),
    tabsHint: '',
    cantPlay: T('This TV cannot play this video format.'),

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
