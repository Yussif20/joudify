/* Login screen, saved accounts, start-up. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV, $ = A.$, show = A.show, P = A.plat, K = A.K, ui = A.ui, V = A.V;
  var L = { type: 'xtream', sel: 1, adding: false, keep: null, busy: false, file: null };

  /* ---------- saved accounts ---------- */
  function saveAccounts() {
    P.saveAccounts(JSON.stringify({ list: A.accounts, active: A.account ? A.account.id : '' }));
  }
  function makeXtream(server, username, password) {
    return { kind: 'xtream', id: 'x' + A.hash(server + '|' + username), name: username + ' @ ' + server.replace(/^https?:\/\//i, ''), server: server, username: username, password: password };
  }
  function findAcc(id) { for (var i = 0; i < A.accounts.length; i++) if (A.accounts[i].id === id) return A.accounts[i]; return null; }

  /* ---------- login screen ---------- */
  function fields() {
    var all = document.querySelectorAll('#loginBox .field'), out = [], i;
    for (i = 0; i < all.length; i++) if (!all[i].classList.contains('hidden')) out.push(all[i]);
    return out;
  }
  function renderLogin() {
    var x = L.type === 'xtream', all = document.querySelectorAll('#loginBox .field'), i, f, name, vis;
    $('fType').textContent = x ? 'Xtream Codes' : T('M3U playlist');
    for (i = 0; i < all.length; i++) {
      name = all[i].getAttribute('data-f');
      vis = name === 'type' || name === 'go' || name === 'lang' || (name === 'cancel' ? L.adding : name === 'offline' ? !!(L.keep && !L.adding && A.dlHasDone && A.dlHasDone()) : name === 'file' ? (!x && P.canPickFile) :
        (name === 'server' || name === 'user' || name === 'pass') ? x : !x);
      show(all[i], vis);
    }
    $('fPass').type = P.showPassword || L.reveal ? 'text' : 'password';
    $('fShow').textContent = L.reveal ? T('Hide') : T('Show');
    show($('fShow'), !P.showPassword);
    f = fields();
    if (L.sel >= f.length) L.sel = f.length - 1;
    for (i = 0; i < f.length; i++) A.setCls(f[i], 'foc', i === L.sel);
    $('fLang').textContent = A.rtl ? 'English' : '\u0627\u0644\u0639\u0631\u0628\u064a\u0629';
    document.querySelector('#loginBox [data-f="file"]').textContent = L.file ? T('File: ') + L.file.name : T('Choose a playlist file...');
  }
  function loginMsg(t, err) { var m = $('loginMsg'); m.textContent = t; m.className = err ? 'err' : ''; }
  function showLogin(msg, err) {
    ui.screen = 'login';
    show($('main'), false); show($('player'), false); show($('login'), true);
    L.busy = false;
    loginMsg(msg || (L.adding ? T('Add an account or a playlist') : T('Enter your subscription details')), err);
    renderLogin();
  }
  A.showLogin = showLogin;

  /* ---------- connecting ---------- */
  function activate(acc, info) {
    var old = findAcc(acc.id), i;
    if (old && old !== acc) { i = A.accounts.indexOf(old); A.accounts[i] = acc; }
    else if (!old) A.accounts.push(acc);
    A.account = acc;
    A.accountInfo = info;
    saveAccounts();
    A.resetData();
    A.resetLists();
    A.offline = false;
    L.keep = null;
    $('fPass').value = ''; $('fUrl').value = ''; $('fName').value = '';
    startProfile(acc);
  }
  /* shared by a normal start and an offline start */
  function startProfile(acc) {
    var first, pinned = false, i;
    first = !L.started; L.started = true;
    if (first) for (i = 0; i < A.profiles.list.length; i++) if (A.profiles.list[i].id === A.profiles.startIn) { A.profile = A.profiles.list[i]; pinned = true; }
    A.loadUser(A.userKey(acc.id));
    A.loadKidMarks();
    A.setTabs();
    L.adding = false; L.file = null; L.busy = false;
    /* more than one profile and none pinned: ask who is watching */
    if (first && A.profiles.list.length > 1 && !pinned) A.showProfiles(true);
    /* the profile to start in is protected: ask over the "Who's watching?" screen */
    else if (first && (A.profile.pin || (A.profiles.kidPin && !A.profile.kid && A.kids().length))) { A.showProfiles(true); A.enterProfile(A.profile, true); }
    else enterMain(first);
  }

  /* cb(err) is only used when switching from inside the app */
  function connect(acc, fail) {
    L.busy = true;
    if (acc.kind === 'm3u') {
      if (acc.file) return activate(acc, T('Playlist: ') + acc.name);
      A.parseM3u({ kind: 'm3u', url: acc.url }, function (err, all) {
        if (err) return fail(err);
        A.storeM3u(acc, all);
        activate(acc, T('Playlist: ') + acc.name);
      });
      return;
    }
    A.api(acc, '', '', function (err, d) {
      var u = d && d.user_info, exp;
      if (err || !u || String(u.auth) !== '1') return fail(err || T('Wrong username or password, or the subscription has expired'));
      exp = parseInt(u.exp_date, 10);
      activate(acc, T('Account: ') + acc.username + (exp ? T('  ·  valid until ') + new Date(exp * 1000).toISOString().slice(0, 10) : ''));
    });
  }

  function submitLogin() {
    var server, user, pass, url, name, acc;
    if (L.busy) return;
    if (L.type === 'xtream') {
      server = A.normServer($('fServer').value); user = A.trim($('fUser').value); pass = $('fPass').value;
      /* retry after a failed start: an empty password means "the saved one" */
      if (!pass && L.keep && L.keep.server === server && L.keep.username === user) pass = L.keep.password;
      if (!server || !user || !pass) { showLogin(T('Please fill in server, username and password'), true); return; }
      acc = makeXtream(server, user, pass);
    } else {
      url = A.trim($('fUrl').value); name = A.trim($('fName').value);
      if (L.file) {
        acc = { kind: 'm3u', id: 'f' + A.hash(L.file.name + '|' + L.file.text.length + '|' + Date.now()), name: name || L.file.name, file: true };
        loginMsg(T('Reading the playlist...')); L.busy = true;
        A.parseM3u({ kind: 'm3u', text: L.file.text }, function (err, all) {
          if (err || (!all.live.items.length && !all.vod.items.length)) return showLogin(err || T('No channels were found in this file'), true);
          A.storeM3u(acc, all);
          activate(acc, T('Playlist: ') + acc.name);
        });
        return;
      }
      if (!/^https?:\/\/\S+$/i.test(url)) { showLogin(T('Enter the playlist address (http://...) or choose a file'), true); return; }
      acc = { kind: 'm3u', id: 'm' + A.hash(url), name: name || url.replace(/^https?:\/\//i, '').split(/[/?]/)[0], url: url };
    }
    loginMsg(T('Connecting...'));
    connect(acc, function (err) { showLogin(err, true); });
  }

  function loginAction(name) {
    var f = fields(), i;
    for (i = 0; i < f.length; i++) if (f[i].getAttribute('data-f') === name) L.sel = i;
    if (name === 'type') { L.type = L.type === 'xtream' ? 'm3u' : 'xtream'; renderLogin(); }
    else if (name === 'go') submitLogin();
    else if (name === 'offline') goOffline(L.keep);
    else if (name === 'lang') A.setLang(A.rtl ? 'en' : 'ar', true);
    else if (name === 'cancel') { L.adding = false; show($('login'), false); show($('main'), true); ui.screen = 'main'; V.render(); }
    else if (name === 'file') $('fFile').click();
    else { renderLogin(); f[L.sel].querySelector('input').focus(); }
  }

  A.onKeyLogin = function (k) {
    var a = document.activeElement, isInput = a && a.tagName === 'INPUT', f = fields();
    if (isInput) {
      if (k === K.OK) { a.blur(); L.sel = Math.min(f.length - 1, L.sel + 1); renderLogin(); if (f[L.sel].getAttribute('data-f') === 'go') submitLogin(); return true; }
      if (k === K.BACK || k === K.ESC) { a.blur(); return true; }
      if (k === K.UP || k === K.DOWN) { a.blur(); }
      else return false;
    }
    if (k === K.UP) { L.sel = Math.max(0, L.sel - 1); renderLogin(); return true; }
    if (k === K.DOWN) { L.sel = Math.min(f.length - 1, L.sel + 1); renderLogin(); return true; }
    if (k === K.OK) { loginAction(f[L.sel].getAttribute('data-f')); return true; }
    if ((k === K.BACK || k === K.ESC) && L.adding) { loginAction('cancel'); return true; }
    return false;
  };

  $('loginBox').addEventListener('click', function (e) {
    var el = e.target, name;
    if (el.id === 'fShow') { L.reveal = !L.reveal; renderLogin(); return; }
    while (el && el !== this) { name = el.getAttribute && el.getAttribute('data-f'); if (name) break; el = el.parentNode; }
    if (!name) return;
    if (e.target.tagName === 'INPUT') { var f = fields(), i; for (i = 0; i < f.length; i++) if (f[i] === el) L.sel = i; renderLogin(); return; }
    loginAction(name);
  });
  $('fFile').addEventListener('change', function () {
    var file = this.files && this.files[0], rd;
    if (!file) return;
    rd = new FileReader();
    rd.onload = function () { L.file = { name: file.name, text: String(rd.result || '') }; $('fUrl').value = ''; renderLogin(); };
    rd.onerror = function () { showLogin(T('Could not read this file'), true); };
    rd.readAsText(file);
    this.value = '';
  });
  $('fUrl').addEventListener('input', function () { if (L.file) { L.file = null; renderLogin(); } });

  /* ---------- account actions from Settings ---------- */
  A.accountAction = function (row) {
    var acc = A.account, i;
    if (row.set === 'acc') {
      if (row.acc === acc) return;
      if (L.busy) return;
      A.toast(T('Connecting to ') + row.acc.name + '...');
      connect(row.acc, function (err) { L.busy = false; A.toast(err); });
    } else if (row.set === 'addAcc') {
      L.adding = true; L.sel = 1; L.keep = null;
      $('fServer').value = ''; $('fUser').value = ''; $('fPass').value = '';
      showLogin();
    } else if (row.set === 'delAcc') {
      i = A.accounts.indexOf(acc);
      if (i >= 0) A.accounts.splice(i, 1);
      for (i = 0; i < A.profiles.list.length; i++) A.dropUser(A.userKey(acc.id, A.profiles.list[i]));
      A.dropCache(acc.id);
      A.account = null;
      A.resetData(); A.resetLists();
      saveAccounts();
      L.adding = false;
      if (A.accounts.length) {
        A.toast(T('Removed. Connecting to ') + A.accounts[0].name + '...');
        connect(A.accounts[0], function (err) { failedStart(A.accounts[0], err); });
      } else {
        $('fServer').value = acc.server || ''; $('fUser').value = acc.username || ''; $('fPass').value = '';
        showLogin(T('Logged out'));
      }
    }
  };

  function enterMain(first) {
    var last;
    ui.screen = 'main'; ui.zone = 'tabs'; ui.sub = null;
    show($('login'), false); show($('player'), false); show($('main'), true);
    A.switchTab(0);
    last = A.user.last;
    /* just reloaded for a language change: back to Settings, and nothing starts by itself */
    if (first && A.langSwitched) { A.langSwitched = false; for (last = 0; last < A.TABS.length; last++) if (A.TABS[last].id === 'settings') A.switchTab(last); return; }
    if (first && P.quietStart) return;
    if (first && A.resumeOpen()) return;
    if (first && A.settings.autoLast && !A.isKid() && !A.offline && last && last.t === 'live') A.startPlay([last], 0);
  }
  A.enterMain = enterMain;

  /* No connection, but there are downloads: open with the Downloads tab only. */
  function goOffline(acc) {
    if (!acc) return;
    A.account = acc;
    A.resetData(); A.resetLists();
    A.offline = true;
    startProfile(acc);
  }
  A.goOnline = function () {
    var acc = A.account;
    A.offline = false;
    showLogin(T('Connecting...'));
    connect(acc, function (err) { failedStart(acc, err); });
  };

  /* A saved account could not connect: let the user retry without retyping. */
  function failedStart(acc, err) {
    L.keep = acc; L.adding = false;
    if (acc.kind === 'm3u') { L.type = 'm3u'; $('fUrl').value = acc.url || ''; $('fName').value = acc.name || ''; }
    else {
      L.type = 'xtream';
      $('fServer').value = acc.server; $('fUser').value = acc.username; $('fPass').value = '';
      $('fPass').placeholder = T('saved - leave empty to use it');
    }
    renderLogin();
    for (L.sel = fields().length - 1; L.sel > 0 && fields()[L.sel].getAttribute('data-f') !== 'go'; L.sel--) { /* the Connect button: OK / Enter retries */ }
    showLogin((err || T('Cannot reach the server')) + T('. Press ') + (P.label.ok || 'OK') + T(' to try again.'), true);
  }

  /* ---------- start ---------- */
  function migrate(list) {
    /* versions before accounts existed kept one login and global favorites */
    var old = A.store.get('account', null), acc, keys = ['favs', 'hidden', 'pos', 'last'], i, v;
    if (!old || !old.server || !old.username) return null;
    acc = makeXtream(old.server, old.username, old.password || '');
    list.push(acc);
    for (i = 0; i < keys.length; i++) {
      v = A.store.get(keys[i], null);
      if (v != null) A.store.set('u.' + acc.id + '.' + keys[i], v);
      A.store.del(keys[i]);
    }
    A.store.del('account'); A.store.del('lastLogin');
    return acc;
  }

  function init() {
    P.loadAccounts(function (str) {
      var saved = null, cfg = A.TEST ? {} : (window.IPTV_CONFIG || {}), active = null, m;
      try { saved = JSON.parse(str || 'null'); } catch (e) {}
      A.accounts = saved && saved.list instanceof Array ? saved.list : [];
      active = saved ? findAcc(saved.active) : null;
      m = migrate(A.accounts);
      if (m) { active = active || m; P.saveAccounts(JSON.stringify({ list: A.accounts, active: active.id })); }
      if (!active && A.accounts.length) active = A.accounts[0];
      if (!active && cfg.server && cfg.username && cfg.password) active = makeXtream(A.normServer(cfg.server), cfg.username, cfg.password);
      if (!active) { showLogin(); return; }
      showLogin(T('Connecting...'));
      connect(active, function (err) { failedStart(active, err); });
    });
  }
  init();
})();
