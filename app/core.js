/* Joudify - shared helpers and state.
   Plain ES5 on purpose so the same files also run on older webOS versions. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV = window.IPTV || {};

  A.K = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 461, ESC: 27,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406,
    PLAY: 415, PAUSE: 19, STOP: 413, FF: 417, RW: 412, CHUP: 33, CHDN: 34, HOME: 36, END: 35,
    MUTE: 1001, VOLUP: 1002, VOLDN: 1003, ASPECT: 1004, EXT: 1005, LOCK: 1006, INFO: 1010, KID: 1007, PROF: 1008, DL: 1009, TRAILER: 1011, DEL: 46
  };
  /* every section that exists; A.TABS holds the ones the current profile sees (A.setTabs) */
  A.ALL_TABS = [
    { id: 'live', name: T('Live TV') },
    { id: 'vod', name: T('Movies') },
    { id: 'series', name: T('Series') },
    { id: 'fav', name: T('Favorites') },
    { id: 'search', name: T('Search') },
    { id: 'dl', name: T('Downloads') },
    { id: 'settings', name: T('Settings') },
    { id: 'kshows', name: T('My shows') },
    { id: 'kcont', name: T('Continue watching') },
    { id: 'kswitch', name: T('Switch profile') }
  ];
  A.TABS = [];
  A.offline = false;   /* started without a connection: downloads only */
  A.TEST = /[?&]test=1/.test(location.search);

  A.$ = function (id) { return document.getElementById(id); };
  A.esc = function (s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  A.show = function (el, on) { if (on) el.classList.remove('hidden'); else el.classList.add('hidden'); };
  A.setCls = function (el, name, on) { if (on) el.classList.add(name); else el.classList.remove(name); };
  /* innerHTML only when the markup really changed (keeps images from reloading) */
  A.setHtml = function (el, html) { if (el._h !== html) { el.innerHTML = html; el._h = html; } };
  A.toArr = window.IPTV_PARSE.toArr;
  A.trim = window.IPTV_PARSE.trim;
  A.hash = window.IPTV_PARSE.hash;
  /* a YouTube video id, from a bare id or from an address; '' when it is neither */
  A.ytId = function (v) {
    var m;
    v = A.trim(String(v == null ? '' : v));
    if (/^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    m = /(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/.exec(v);
    return m ? m[1] : '';
  };
  A.imgUrl = function (u) { return /^(https?:\/\/|data:image\/)/i.test(u || '') ? u : ''; };
  A.fmtTime = function (s) {
    s = Math.max(0, Math.floor(s || 0));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x;
  };
  A.clock = function (ms) {
    var d = new Date(ms), h = d.getHours(), m = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  };

  /* ---------- toast ---------- */
  var toastTimer = null;
  A.toast = function (msg) {
    var t = A.$('toast');
    t.textContent = msg; A.show(t, true);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { A.show(t, false); }, 3000);
  };

  /* ---------- storage ---------- */
  var warnedFull = false;
  A.store = {
    get: function (k, d) {
      try { var v = localStorage.getItem('iptv.' + k); return v == null ? d : JSON.parse(v); }
      catch (e) { return d; }
    },
    set: function (k, v) {
      try { localStorage.setItem('iptv.' + k, JSON.stringify(v)); }
      catch (e) { if (!warnedFull) { warnedFull = true; A.toast(T('Could not save: storage on this device is full')); } }
    },
    del: function (k) { try { localStorage.removeItem('iptv.' + k); } catch (e) {} }
  };

  /* ---------- settings (stored values on top of defaults) ---------- */
  var DEFAULTS = { motion: true, cols: 0, text: 0, autoResume: true, autoLast: true, showHidden: false, fmt: 'm3u8', grid: true, vol: 1, muted: false, aspect: 'fit' };
  A.settings = (function () {
    var s = A.store.get('settings', null) || {}, out = {}, k;
    for (k in DEFAULTS) if (DEFAULTS.hasOwnProperty(k)) out[k] = s[k] === undefined || typeof s[k] !== typeof DEFAULTS[k] ? DEFAULTS[k] : s[k];
    return out;
  })();
  A.applyMotion = function () {
    var t = A.plat.textSizes ? (A.settings.text || 0) : 0;
    A.setCls(document.body, 'nomotion', !A.settings.motion);
    A.setCls(document.body, 'text1', t === 1);
    A.setCls(document.body, 'text2', t === 2);
  };
  A.saveSettings = function () { A.store.set('settings', A.settings); A.applyMotion(); };

  /* ---------- per-account data: favorites, hidden categories, positions ---------- */
  var USER_KEYS = ['favs', 'hidden', 'pos', 'last', 'recent', 'allow', 'open'];
  function emptyAllow() { return { items: [], cats: { live: {}, vod: {}, series: {} } }; }
  function fixAllow(a) {
    var t = ['live', 'vod', 'series'], i;
    if (!a || typeof a !== 'object') return emptyAllow();
    if (!(a.items instanceof Array)) a.items = [];
    if (!a.cats || typeof a.cats !== 'object') a.cats = {};
    for (i = 0; i < t.length; i++) if (!a.cats[t[i]] || typeof a.cats[t[i]] !== 'object') a.cats[t[i]] = {};
    return a;
  }
  A.fixAllow = fixAllow;
  /* allow: what a kid profile may watch (single items and whole categories) */
  function emptyUser() { return { favs: [], hidden: { live: {}, vod: {}, series: {} }, pos: {}, last: null, recent: [], allow: emptyAllow(), open: null };   /* open: the movie / episode on screen when the app was closed */ }
  A.user = emptyUser();
  A.userId = '';
  A.favIdx = {};
  A.RESUME_MIN = 20;   /* seconds watched before a position is worth resuming */
  A.itemKey = function (it) { return it.t + ':' + it.id; };
  A.rebuildFavIdx = function () {
    A.favIdx = {};
    for (var i = 0; i < A.user.favs.length; i++) A.favIdx[A.itemKey(A.user.favs[i])] = 1;
  };
  A.loadUser = function (id) {
    var u = emptyUser(), i, k, v, t = ['live', 'vod', 'series'];
    A.userId = id;
    for (i = 0; i < USER_KEYS.length; i++) {
      k = USER_KEYS[i]; v = A.store.get('u.' + id + '.' + k, null);
      if (v != null && typeof v === typeof u[k] && (v instanceof Array) === (u[k] instanceof Array)) u[k] = v;
      else if ((k === 'last' || k === 'open') && v) u[k] = v;
    }
    for (i = 0; i < t.length; i++) if (!u.hidden[t[i]] || typeof u.hidden[t[i]] !== 'object') u.hidden[t[i]] = {};
    u.allow = fixAllow(u.allow);
    A.user = u;
    A.rebuildFavIdx();
  };
  A.saveUser = function (k) { if (A.userId) A.store.set('u.' + A.userId + '.' + k, A.user[k]); };
  A.dropUser = function (id) { for (var i = 0; i < USER_KEYS.length; i++) A.store.del('u.' + id + '.' + USER_KEYS[i]); };
  /* what a favorite applies to: an episode stands for its series */
  A.favTarget = function (it) {
    if (!it || it.set || it.act) return null;
    if (it.t === 'episode') return it.sr || null;
    return it;
  };
  A.isFav = function (it) { var f = A.favTarget(it); return !!f && !!A.favIdx[A.itemKey(f)]; };
  A.itemCopy = function (it) {
    var o = { t: it.t, id: it.id, n: it.n, c: it.c, i: it.i, x: it.x };
    if (it.u) o.u = it.u;
    if (it.m) o.m = it.m;
    return o;
  };

  /* ---------- UI state ---------- */
  A.ui = { screen: 'login', tab: 0, zone: 'tabs', st: {}, sub: null, backAt: 0 };
  A.resetLists = function () {
    for (var i = 0; i < A.ALL_TABS.length; i++) {
      A.ui.st[A.ALL_TABS[i].id] = { catSel: 0, catTop: 0, itemSel: 0, itemTop: 0, cats: [], items: [] };
    }
    A.ui.sub = null;
  };
  A.resetLists();

  /* ---------- profiles ---------- */
  A.profiles = (function () {
    var p = A.store.get('profiles', null);
    if (p && p.list instanceof Array && p.list.length && p.list[0] && p.list[0].id === 'p0') return p;
    return { list: [{ id: 'p0', name: T('Me'), kid: false, limit: 0 }], startIn: '' };
  })();
  A.profile = A.profiles.list[0];
  A.saveProfiles = function () { A.store.set('profiles', A.profiles); };
  A.isKid = function () { return !!A.profile.kid; };
  /* Roles. The first profile (p0) is the main one: only it manages the other profiles.
     A kid profile sees only what was added to it. Any other profile is "normal"; the main
     profile decides whether it may change settings (manage). Profiles from before roles
     existed have no `manage` field and keep everything they could do. */
  A.isMain = function () { return A.profile.id === 'p0'; };
  A.mainProfile = function () { return A.profiles.list[0]; };
  A.canManage = function () { return A.profile.id === 'p0' || (!A.profile.kid && A.profile.manage !== false); };
  /* PINs (4 digits): kept as salt + hash. A family lock, not strong security. */
  A.pinMake = function (pin) { var s = Math.random().toString(36).slice(2, 10); return { s: s, h: A.hash(s + '|' + pin) + '.' + A.hash(pin + '#' + s) }; };
  A.pinOk = function (rec, pin) { return !!rec && !!rec.s && rec.h === A.hash(rec.s + '|' + pin) + '.' + A.hash(pin + '#' + rec.s); };
  A.kids = function () { var out = [], i; for (i = 0; i < A.profiles.list.length; i++) if (A.profiles.list[i].kid) out.push(A.profiles.list[i]); return out; };
  /* storage key for one profile's data on one account; the first profile keeps the old key */
  A.userKey = function (accId, p) { p = p || A.profile; return p.id === 'p0' ? accId : accId + '.' + p.id; };
  A.setTabs = function () {
    var ids, out = [], i, j, many = A.profiles.list.length > 1;
    if (A.offline) ids = many ? ['dl', 'kswitch'] : ['dl'];
    else if (A.isKid()) ids = ['kshows', 'kcont', 'dl', 'kswitch'];
    else ids = ['live', 'vod', 'series', 'fav', 'search', 'dl', 'settings'];
    for (i = 0; i < ids.length; i++) {
      if (ids[i] === 'dl' && !A.plat.hasDownloads) continue;
      for (j = 0; j < A.ALL_TABS.length; j++) if (A.ALL_TABS[j].id === ids[i]) out.push(A.ALL_TABS[j]);
    }
    A.TABS = out;
    if (A.ui.tab >= out.length) A.ui.tab = 0;
  };
  A.setTabs();
  /* bumped whenever row content changes without the list itself changing */
  A.ver = 0;
  A.touch = function () { A.ver++; };

  document.body.className += ' plat-' + A.plat.name;
  A.applyMotion();
  if (!A.plat.hasLock) document.body.className += ' nolock';
  /* hide broken logos and posters */
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'IMG') t.style.visibility = 'hidden';
  }, true);
})();
