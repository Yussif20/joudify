/* Phone remote, app side. Only where the platform has it (P.hasRemote): the platform passes
   calls from the phone page (P.remote.onCall) and takes the answers and the state.
   The phone gets names, pictures and item keys only. Never a stream address, a server
   address or a password: `card()` below is the only thing that leaves the app. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV, $ = A.$, P = A.plat, ui = A.ui, V = A.V;
  if (!P.hasRemote) return;
  var R = P.remote, info = { enabled: false, running: false, url: '', code: '', qr: '', phones: 0, error: '', others: [] };
  var boxOpen = false, listGen = {}, lists = {}, listOrder = [], lastSent = '', stateTimer = null;
  var KEYS = { up: 38, down: 40, left: 37, right: 39, ok: 13, back: 27, pgup: 33, pgdn: 34, home: 36, end: 35 };
  var LIBS = { live: 1, vod: 1, series: 1 };
  var DEVN = P.deviceName || 'PC', DEV = T(DEVN), k;   /* DEVN goes to the phone, DEV is shown here */
  if (P.remoteKeys) for (k in P.remoteKeys) if (P.remoteKeys.hasOwnProperty(k)) KEYS[k] = P.remoteKeys[k];

  /* ---------- what the phone may see of an item ---------- */
  function card(it) {
    var o = { k: A.itemKey(it), t: it.t, n: String(it.n || '') }, p;
    if (A.imgUrl(it.i)) o.i = it.i;
    if (it.r) o.r = String(it.r);
    if (it.st) o.st = String(it.st);
    if (it.se != null) o.se = String(it.se);
    if (it.t !== 'series' && A.favIdx[A.itemKey(A.favTarget(it) || it)]) o.f = 1;
    else if (it.t === 'series' && A.favIdx[A.itemKey(it)]) o.f = 1;
    p = it.t === 'live' || it.t === 'series' ? null : A.user.pos[A.itemKey(it)];
    if (p && p.s >= A.RESUME_MIN) o.p = p.s;
    return o;
  }

  function keep(sig, arr) {
    if (!lists[sig]) { listOrder.push(sig); if (listOrder.length > 8) { delete listGen[listOrder[0]]; delete lists[listOrder.shift()]; } }
    lists[sig] = arr; listGen[sig] = A.gen;
  }
  function pickItem(p) {
    var arr = lists[String(p.sig || '')], i, k = String(p.k || '');
    if (!arr || listGen[String(p.sig)] !== A.gen) return null;   /* a list of another account or before a reload */
    if (arr[p.idx] && A.itemKey(arr[p.idx]) === k) return { arr: arr, idx: p.idx };
    for (i = 0; i < arr.length; i++) if (A.itemKey(arr[i]) === k) return { arr: arr, idx: i };
    return null;
  }
  function ready() {
    if (A.pinOpen()) return T('Enter the PIN on the ') + DEV + T(' first');
    if (ui.screen === 'login') return T('Sign in on the ') + DEV + T(' first');
    if (ui.screen === 'profiles') return T('Choose a profile on the ') + DEV + T(' first');
    if (ui.screen === 'timeup') return T('Screen time is over for today');
    return '';
  }

  /* ---------- lists ---------- */
  function hiddenOf(type) { return A.settings.showHidden ? {} : (A.user.hidden[type] || {}); }
  function types() { return A.isKid() ? ['kid', 'recent'] : A.offline ? [] : ['live', 'vod', 'series', 'fav', 'recent']; }
  function source(type, cat) {
    var d, hid, out, i, f;
    if (types().indexOf(type) < 0) return null;
    if (type === 'kid') return A.kidItems();
    if (type === 'recent') return A.user.recent.slice(0);
    if (type === 'fav') {
      f = A.user.favs; out = [];
      for (i = 0; i < f.length; i++) if (!cat || cat === '*' || f[i].t === cat) out.push(f[i]);
      return out;
    }
    d = A.data[type];
    if (!d) return [];
    hid = hiddenOf(type);
    if (cat && cat !== '*') return hid[cat] ? [] : (d.byCat[cat] || []);
    out = d.items;
    for (i in hid) if (hid.hasOwnProperty(i)) { out = d.items.filter(function (it) { return !hid[it.c]; }); break; }
    return out;
  }
  function withType(type, cb) {
    if (!LIBS[type] || A.data[type]) return cb();
    A.loadType(type, function () { cb(); });
  }

  var M = {};
  M.hello = function (p, cb) {
    cb({ ok: 1, types: types(), kid: A.isKid(), profile: A.profile ? A.profile.name : '', hasVolume: !!P.hasVolume, device: DEVN, lang: A.lang });
  };
  M.cats = function (p, cb) {
    var type = String(p.type || '');
    if (types().indexOf(type) < 0) return cb({ error: T('Not available') });
    if (type === 'fav') return cb({ cats: [{ id: '*', name: T('All') }, { id: 'live', name: T('Live TV') }, { id: 'vod', name: T('Movies') }, { id: 'series', name: T('Series') }] });
    if (!LIBS[type]) return cb({ cats: [] });
    withType(type, function () {
      var d = A.data[type], hid = hiddenOf(type), out = [{ id: '*', name: T('All') }], i;
      if (d) for (i = 0; i < d.cats.length; i++) if (!hid[d.cats[i].id]) out.push({ id: d.cats[i].id, name: d.cats[i].name });
      cb({ cats: out });
    });
  };
  M.list = function (p, cb) {
    var type = String(p.type || ''), cat = String(p.cat || '*'), q = String(p.q || '').toLowerCase().slice(0, 60);
    var off = Math.max(0, p.offset | 0), lim = Math.max(1, Math.min(120, p.limit | 0 || 60));
    withType(type, function () {
      var arr = source(type, cat), sig, out = [], i;
      if (!arr) return cb({ error: T('Not available') });
      if (q) arr = arr.filter(function (it) { return (it.l || String(it.n || '').toLowerCase()).indexOf(q) >= 0; });
      sig = [type, cat, q, A.gen, arr.length].join('|');
      keep(sig, arr);
      for (i = off; i < arr.length && i < off + lim; i++) out.push(card(arr[i]));
      cb({ sig: sig, total: arr.length, offset: off, items: out });
    });
  };
  M.episodes = function (p, cb) {
    var hit = pickItem(p), it;
    if (!hit || hit.arr[hit.idx].t !== 'series') return cb({ error: T('Series not found. Refresh the list.') });
    it = hit.arr[hit.idx];
    A.seriesInfo(it, function (err, d) {
      var sig, out = [], i;
      if (err) return cb({ error: String(err) });
      sig = ['eps', A.itemKey(it), A.gen].join('|');
      keep(sig, d.episodes);
      for (i = 0; i < d.episodes.length; i++) out.push(card(d.episodes[i]));
      cb({ sig: sig, title: it.n, seasons: d.seasons, plot: d.info && d.info.plot ? String(d.info.plot).slice(0, 600) : '', items: out });
    });
  };
  M.play = function (p, cb) {
    var why = ready(), hit = pickItem(p), it;
    if (why) return cb({ error: why });
    if (!hit) return cb({ error: T('Not found. Refresh the list.') });
    it = hit.arr[hit.idx];
    if (it.t === 'series') return cb({ error: T('Choose an episode') });
    if (A.pickOpen()) A.pickKey(A.K.BACK);
    if (A.promptOpen()) A.promptDone(false);
    A.startPlay(hit.arr, hit.idx, { fromStart: !!p.fromStart });
    cb({ ok: 1 }); push();
  };
  M.fav = function (p, cb) {
    var hit = pickItem(p);
    if (A.isKid()) return cb({ error: T('Not in a kid profile') });
    if (A.pinOpen()) return cb({ error: ready() });
    if (!hit) return cb({ error: T('Not found. Refresh the list.') });
    A.toggleFav(hit.arr[hit.idx]);
    if (ui.screen === 'main') V.render();
    cb({ ok: 1, f: card(hit.arr[hit.idx]).f ? 1 : 0 });
  };

  /* ---------- accounts ----------
     An account's name holds its username and server address, so the phone never gets it:
     it sees "Account 2 (Xtream)", numbered as in Settings > Accounts and playlists. */
  function accLabel(i) { return T('Account ') + (i + 1) + (A.accounts[i].kind === 'm3u' ? T(' (playlist)') : T(' (Xtream)')); }
  M.accounts = function (p, cb) {
    var out = [], i;
    if (!A.canManage()) return cb({ error: T('This profile cannot change accounts') });
    for (i = 0; i < A.accounts.length; i++) out.push({ n: accLabel(i), on: A.accounts[i] === A.account ? 1 : 0 });
    cb({ accounts: out });
  };
  M.account = function (p, cb) {
    var why = ready(), i = p.idx | 0;
    if (why) return cb({ error: why });
    if (!A.canManage()) return cb({ error: T('This profile cannot change accounts') });
    if ((p.total | 0) !== A.accounts.length || !A.accounts[i]) return cb({ error: T('The accounts changed. Open the list again.') });
    if (A.accounts[i] === A.account && !A.offline) return cb({ ok: 1, same: 1 });
    if (A.pickOpen()) A.pickKey(A.K.BACK);
    if (A.promptOpen()) A.promptDone(false);
    if (ui.screen === 'player') A.stopPlay();
    A.accountAction({ set: 'acc', acc: A.accounts[i] });
    cb({ ok: 1, n: accLabel(i) }); push();
  };

  /* ---------- keys, typing, playback ---------- */
  function sendKey(code) {
    var e = document.createEvent('Event');
    e.initEvent('keydown', true, true);
    e.keyCode = code; e.which = code;
    (document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body).dispatchEvent(e);
  }
  M.key = function (p, cb) {
    var code = KEYS[String(p.name || '')];
    if (!code) return cb({ error: T('Unknown key') });
    sendKey(code);
    cb({ ok: 1 }); push();
  };
  function activeInput() {
    var el = document.activeElement;
    return el && el.tagName === 'INPUT' && el.type !== 'file' ? el : null;
  }
  M.text = function (p, cb) {
    var el = activeInput(), ev;
    if (!el) return cb({ error: T('Select a text box on the ') + DEV + T(' first (search, login or a name)') });
    el.value = String(p.value == null ? '' : p.value).slice(0, 300);
    ev = document.createEvent('Event'); ev.initEvent('input', true, true); el.dispatchEvent(ev);
    if (p.enter) sendKey(13);
    cb({ ok: 1 }); push();
  };
  M.ctl = function (p, cb) {
    var C = A.playerCtl, a = String(p.a || ''), v = +p.v;
    if (ui.screen !== 'player' || !A.player.active) return cb({ error: T('Nothing is playing') });
    if (a === 'toggle') C.toggle();
    else if (a === 'seek' && isFinite(v)) C.seek(Math.max(-3600, Math.min(3600, v)));
    else if (a === 'seekTo' && isFinite(v)) C.seekTo(Math.max(0, Math.min(1, v)));
    else if (a === 'vol' && isFinite(v)) C.setVolume(v);
    else if (a === 'volBy' && isFinite(v)) C.setVolume((A.settings.vol || 0) + v);
    else if (a === 'mute') C.toggleMute();
    else if (a === 'next') C.zap(1);
    else if (a === 'prev') C.zap(-1);
    else if (a === 'stop') A.stopPlay();
    else return cb({ error: T('Unknown action') });
    cb({ ok: 1 }); push();
  };

  /* ---------- state for the phone ---------- */
  /* ---------- profiles ----------
     The phone may ask for another profile, also on "Who's watching?" and "Time is up". The
     change goes through A.enterProfile, so a PIN is asked on the PC / TV exactly as there
     (the phone can type it with its arrows; it never sees or sends digits). */
  function profReady() {
    if (A.pinOpen()) return T('Enter the PIN on the ') + DEV + T(' first');
    if (ui.screen === 'login' || !A.profile) return T('Sign in on the ') + DEV + T(' first');
    return '';
  }
  M.profiles = function (p, cb) {
    var why = profReady(), l = A.profiles.list, out = [], i;
    if (why) return cb({ error: why });
    for (i = 0; i < l.length; i++) out.push({ n: l[i].name, kid: l[i].kid ? 1 : 0, lock: l[i].pin ? 1 : 0, on: l[i] === A.profile && ui.screen !== 'profiles' ? 1 : 0 });
    cb({ profiles: out });
  };
  M.profile = function (p, cb) {
    var why = profReady(), l = A.profiles.list, i = p.idx | 0, t = l[i];
    if (why) return cb({ error: why });
    if ((p.total | 0) !== l.length || !t || String(p.n) !== t.name) return cb({ error: T('The profiles changed. Open the list again.') });
    if (ui.screen === 'profiles') A.chooseProfile(i);
    else {
      if (t === A.profile) return cb({ ok: 1, same: 1 });
      if (A.pickOpen()) A.pickKey(A.K.BACK);
      if (A.promptOpen()) A.promptDone(false);
      if (ui.screen === 'player') A.stopPlay();
      A.enterProfile(t, false);
    }
    cb({ ok: 1, pin: A.pinOpen() ? 1 : 0 }); push();
  };

  function state() {
    var pl = A.player, v = $('video'), it = pl.active ? pl.item : null, el = activeInput(), s;
    s = { screen: ui.screen, profile: A.profile ? A.profile.name : '', kid: A.isKid() ? 1 : 0, types: types(), gen: A.gen, lang: A.lang };
    if (ui.screen === 'main' && A.TABS[ui.tab]) s.tab = A.TABS[ui.tab].name;
    if (el) s.input = { v: String(el.value || '').slice(0, 300), ph: el.placeholder || '', secret: el.type === 'password' ? 1 : 0 };
    if (s.input && s.input.secret) s.input.v = '';
    if (it) {
      s.now = {
        k: A.itemKey(it), t: it.t, n: String(it.n || ''), st: it.st ? String(it.st) : '',
        paused: (v.paused || pl.livePaused) ? 1 : 0, live: it.t === 'live' ? 1 : 0,
        pos: Math.floor(v.currentTime || 0), dur: it.t !== 'live' && isFinite(v.duration) ? Math.floor(v.duration) : 0,
        failed: pl.failed ? 1 : 0, started: pl.played ? 1 : 0
      };
      if (A.imgUrl(it.i)) s.now.i = it.i;
    }
    if (A.pinOpen()) s.pin = 1;
    if (A.profile && A.profiles.list.length > 1) s.profs = A.profiles.list.length;
    if (A.canManage() && A.accounts.length > 1) { s.accs = A.accounts.length; s.acc = A.accounts.indexOf(A.account); }
    if (P.hasVolume) { s.vol = Math.round((A.settings.vol || 0) * 100); s.muted = A.settings.muted ? 1 : 0; }
    return s;
  }
  function push() {
    var j;
    if (!info.running) return;
    try { j = JSON.stringify(state()); } catch (e) { return; }
    if (j === lastSent) return;
    lastSent = j; R.state(j);
  }
  function watch() {
    clearInterval(stateTimer); stateTimer = null;
    if (info.running) { lastSent = ''; stateTimer = setInterval(push, 1000); push(); }
  }

  R.onCall(function (c) {
    var done = false;
    function reply(r) { if (!done) { done = true; R.reply(c.id, r); } }
    try {
      if (!M[c.m]) return reply({ error: T('Unknown request') });
      M[c.m](c.p || {}, reply);
    } catch (e) { reply({ error: T('Joudify could not do that') }); }
  });

  /* ---------- Settings rows and the pairing box ---------- */
  function drawBox() {
    var h;
    A.show($('remoteBox'), boxOpen);
    if (!boxOpen) return;
    h = T('<div id="remoteCard"><h1>Phone remote</h1>');
    if (info.error) h += '<p class="rerr">' + A.esc(info.error) + '</p>';
    else if (!info.running) h += T('<p>Starting...</p>');
    else {
      h += '<div class="rcols"><div class="rqr">' + (info.qr ? '<img src="' + A.esc(info.qr) + '" alt="">' : '') + '</div><div class="rtxt">' +
        T('<p><b>1.</b> Connect the phone to the same Wi-Fi as this ') + DEV + '.</p>' +
        T('<p><b>2.</b> Scan the code with the phone camera.</p>') +
        T('<p class="rdim">Or open this address in the phone browser and type the code:</p>') +
        '<p class="raddr">' + A.esc(info.url.replace(/^http:\/\//, '').replace(/\/$/, '')) + '</p>' +
        '<p class="rcode">' + A.esc(info.code.slice(0, 3) + ' ' + info.code.slice(3)) + '</p>' +
        '<p class="rdim">' + (info.phones ? info.phones + (info.phones === 1 ? T(' phone is') : T(' phones are')) + T(' connected now.') : T('No phone is connected yet.')) + '</p>' +
        '</div></div>' +
        (P.remoteNote ? '<p class="rdim">' + A.esc(P.remoteNote) + '</p>' : '');
    }
    A.setHtml($('remoteBox'), h + T('<div class="hnote">Press ') + A.esc(P.label.back) + T(' or click to close</div></div>'));
  }
  function openBox(on) { boxOpen = !!on; drawBox(); }
  $('remoteBox').addEventListener('click', function () { openBox(false); });
  A.remoteBoxOpen = function () { return boxOpen; };
  A.remoteBoxKey = function () { openBox(false); };

  function setInfo(i) {
    info = i || info;
    watch(); drawBox();
    if (ui.screen === 'main' && V.curTab() === 'settings' && !ui.sub) { V.rebuild('settings', false); A.touch(); V.render(); }
  }
  R.onInfo(setInfo);
  R.info().then(setInfo);

  A.remoteSettings = function (rows) {
    rows.push({ set: 'remote', n: T('Phone remote (control Joudify from a phone on this Wi-Fi)'), v: info.enabled ? T('On') : T('Off') });
    if (info.enabled) {
      rows.push({ set: 'remoteShow', n: T('Connect a phone (show the code)'), v: info.phones ? info.phones + T(' connected') : '' });
      rows.push({ set: 'remoteReset', n: T('Disconnect all phones'), v: '' });
      if (info.canAutostart) rows.push({ set: 'remoteAuto', n: T('Start Joudify with Windows, minimized (the phone can connect any time)'), v: info.autostart ? T('On') : T('Off') });
    }
  };
  A.remoteSetting = function (row) {
    if (row.set === 'remote') {
      R.set(!info.enabled).then(function (i) { setInfo(i); if (i.enabled) openBox(true); });
      return true;
    }
    if (row.set === 'remoteShow') { openBox(true); return true; }
    if (row.set === 'remoteAuto') { R.autostart(!info.autostart).then(setInfo); return true; }
    if (row.set === 'remoteReset') {
      A.pick(T('Disconnect all phones?'), [T('Disconnect them (they must pair again)'), T('Cancel')], function (n) {
        if (n === 0) R.reset().then(function (i) { setInfo(i); A.toast(T('All phones were disconnected')); });
      });
      return true;
    }
    return false;
  };
})();
