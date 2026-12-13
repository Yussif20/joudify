/* Profiles: roles, PINs, the kid profile's allow list, screen time, the profile screen. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV, $ = A.$, esc = A.esc, show = A.show, K = A.K, ui = A.ui, V = A.V;
  var TYPES = ['live', 'vod', 'series'];
  var LIMITS = [0, 30, 60, 90, 120, 180];

  /* ---------- what the kid profiles may watch ---------- */
  var marks = {}, idx = {}, catIdx = { live: {}, vod: {}, series: {} };
  function allowKey(p) { return 'u.' + A.userKey(A.account.id, p) + '.allow'; }
  function reindex() {
    var id, a, i, t, c;
    idx = {}; catIdx = { live: {}, vod: {}, series: {} };
    for (id in marks) if (marks.hasOwnProperty(id)) {
      a = marks[id];
      for (i = 0; i < a.items.length; i++) idx[A.itemKey(a.items[i])] = 1;
      for (t = 0; t < TYPES.length; t++) for (c in a.cats[TYPES[t]]) if (a.cats[TYPES[t]].hasOwnProperty(c)) catIdx[TYPES[t]][c] = 1;
    }
  }
  A.loadKidMarks = function () {
    var k = A.kids(), i;
    marks = {};
    if (A.account) for (i = 0; i < k.length; i++) marks[k[i].id] = A.fixAllow(A.store.get(allowKey(k[i]), null));
    reindex();
  };
  /* lit when the item itself, or its whole category, is allowed for a kid profile */
  A.kidMarked = function (it) {
    var f = A.favTarget(it);
    return !!f && (!!idx[A.itemKey(f)] || !!(catIdx[f.t] && catIdx[f.t][f.c]));
  };
  A.kidCatMarked = function (type, catId) { return !!(catIdx[type] && catIdx[type][catId]); };
  A.canMarkKids = function () { return A.canManage() && A.kids().length > 0; };

  function toggleFor(p, target) {
    var a = marks[p.id] || (marks[p.id] = A.fixAllow(null)), k, i, had = false, f;
    if (target.cat) {
      had = !!a.cats[target.type][target.cat];
      if (had) delete a.cats[target.type][target.cat]; else a.cats[target.type][target.cat] = 1;
      A.toast(had ? T('Category removed from ') + p.name + T("'s profile") : T('Whole category added to ') + p.name + T("'s profile"));
    } else {
      f = A.favTarget(target);
      if (!f) return;
      k = A.itemKey(f);
      for (i = a.items.length - 1; i >= 0; i--) if (A.itemKey(a.items[i]) === k) { a.items.splice(i, 1); had = true; }
      if (!had) { f = A.itemCopy(f); if (target.r) f.r = target.r; a.items.push(f); }
      A.toast(had ? T('Removed from ') + p.name + T("'s profile") : T('Added to ') + p.name + T("'s profile"));
    }
    A.store.set(allowKey(p), a);
    reindex();
    A.touch();
    if (ui.sub && ui.sub.kind === 'detail') V.detailButtons(ui.sub);
    V.render();
  }
  A.toggleKid = function (target) {
    var k = A.kids(), rows = [], i;
    if (!A.canManage() || !target || target.set || target.act) return;
    if (!k.length) { A.toast(T('Create a kid profile first: Settings > Profiles')); return; }
    if (target.t === 'episode' && !target.sr) { A.toast(T('Open the series from the Series section to add it')); return; }
    if (k.length === 1) { toggleFor(k[0], target); return; }
    for (i = 0; i < k.length; i++) rows.push(k[i].name);
    A.pick(T('Whose profile?'), rows, function (n) { toggleFor(k[n], target); });
  };
  A.kidLabel = function (it) {
    var k = A.kids(), who = k.length === 1 ? k[0].name + T("'s profile") : T('a kid profile');
    return (A.kidMarked(it) ? T('Remove from ') : T('Add to ')) + who;
  };

  /* her list: picked items first, then everything in the allowed categories */
  A.kidItems = function () {
    var a = A.user.allow, out = [], seen = {}, i, t, d, c, list, j, k;
    for (i = 0; i < a.items.length; i++) { k = A.itemKey(a.items[i]); if (!seen[k]) { seen[k] = 1; out.push(a.items[i]); } }
    for (t = 0; t < TYPES.length; t++) {
      d = A.data[TYPES[t]];
      if (!d) continue;
      for (c in a.cats[TYPES[t]]) if (a.cats[TYPES[t]].hasOwnProperty(c)) {
        list = d.byCat[c] || [];
        for (j = 0; j < list.length; j++) { k = A.itemKey(list[j]); if (!seen[k]) { seen[k] = 1; out.push(list[j]); } }
      }
    }
    return out;
  };
  A.kidNeeds = function () {
    var a = A.user.allow, out = [], t, c;
    for (t = 0; t < TYPES.length; t++) for (c in a.cats[TYPES[t]]) if (a.cats[TYPES[t]].hasOwnProperty(c)) { out.push(TYPES[t]); break; }
    return out;
  };

  /* ---------- screen time ---------- */
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function usage(p) {
    var u = A.store.get('usage.' + p.id, null);
    if (!u || u.day !== today()) u = { day: today(), sec: 0, extra: 0 };
    return u;
  }
  A.timeLeft = function (p) {
    var u;
    p = p || A.profile;
    if (!p.kid || !p.limit) return Infinity;
    u = usage(p);
    return p.limit * 60 + (u.extra || 0) - u.sec;
  };
  A.tickUsage = function (sec) {
    var p = A.profile, u;
    if (!p.kid || !p.limit) return Infinity;
    u = usage(p); u.sec += sec;
    A.store.set('usage.' + p.id, u);
    return A.timeLeft(p);
  };
  A.showTimeUp = function () {
    ui.screen = 'timeup';
    show($('main'), false); show($('player'), false); show($('timeup'), true);
  };
  A.onKeyTimeUp = function (k) { if (k === K.OK) { A.showProfiles(); return true; } return k !== K.ESC && k !== K.BACK ? false : true; };
  $('timeupBtn').addEventListener('click', function () { A.showProfiles(); });

  /* ---------- small choice list ---------- */
  var pk = null;
  function renderPick() {
    var h, i;
    if (!pk) { show($('pick'), false); return; }
    h = '<div class="mtitle">' + esc(pk.title) + '</div>';
    for (i = 0; i < pk.rows.length; i++) h += '<div class="row' + (i === pk.sel ? ' sel foc' : '') + '" data-i="' + i + '"><span class="nm" dir="auto">' + esc(pk.rows[i]) + '</span></div>';
    A.setHtml($('pick'), h);
    show($('pick'), true);
  }
  A.pick = function (title, rows, cb) { pk = { title: title, rows: rows, sel: 0, cb: cb }; renderPick(); };
  A.pickOpen = function () { return !!pk; };
  function pickDone(i) { var p = pk; pk = null; renderPick(); if (i >= 0 && p) p.cb(i); }
  A.pickKey = function (k) {
    if (k === K.UP) { pk.sel = Math.max(0, pk.sel - 1); renderPick(); }
    else if (k === K.DOWN) { pk.sel = Math.min(pk.rows.length - 1, pk.sel + 1); renderPick(); }
    else if (k === K.OK) pickDone(pk.sel);
    else if (k === K.BACK || k === K.ESC || k === K.LEFT) pickDone(-1);
    return true;
  };
  $('pick').addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== this) { if (el.getAttribute('data-i') != null) return pickDone(parseInt(el.getAttribute('data-i'), 10)); el = el.parentNode; }
  });

  /* ---------- text prompt (profile names) ---------- */
  var pr = null;
  A.prompt = function (title, value, cb, opts) {
    pr = cb;
    $('promptIn').type = opts && opts.secret && !A.plat.showPassword ? 'password' : 'text';
    $('promptIn').maxLength = opts && opts.max ? opts.max : 24;
    $('promptTitle').textContent = title;
    $('promptIn').value = value || '';
    show($('prompt'), true);
    $('promptIn').focus();
  };
  A.promptOpen = function () { return !!pr; };
  A.promptDone = function (ok) {
    var cb = pr, v = A.trim($('promptIn').value);
    pr = null;
    $('promptIn').blur();
    show($('prompt'), false);
    if (ok && v && cb) cb(v);
  };
  $('promptOk').addEventListener('click', function () { A.promptDone(true); });
  $('promptCancel').addEventListener('click', function () { A.promptDone(false); });

  /* ---------- PIN pad ----------
     A.askPin(title, opts, cb): cb(pin) once four digits are in (and opts.check(pin) is true,
     when given). opts.forgot() adds "Forgot the PIN?"; opts.cancel() runs on Back / Cancel.
     Digits never go into the page: only filled dots are drawn. */
  var pp = null, pinFails = 0, pinLock = 0, pinTick = null;
  var PKEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'x'];
  function renderPin() {
    var h = '', i, lab, left = Math.ceil((pinLock - Date.now()) / 1000);
    show($('pinpad'), !!pp);
    if (!pp) { clearInterval(pinTick); pinTick = null; return; }
    $('pinTitle').textContent = pp.title;
    for (i = 0; i < 4; i++) h += '<span class="pdot' + (i < pp.buf.length ? ' on' : '') + '"></span>';
    A.setHtml($('pinDots'), h);
    $('pinMsg').textContent = left > 0 ? T('Too many wrong tries. Wait ') + left + T(' s.') : pp.msg;
    h = '';
    for (i = 0; i < PKEYS.length; i++) {
      lab = PKEYS[i] === 'del' ? T('Delete') : PKEYS[i] === 'x' ? T('Cancel') : PKEYS[i];
      h += '<span class="pkey' + (lab.length > 1 ? ' pword' : '') + (i === pp.sel ? ' foc' : '') + '" data-i="' + i + '">' + lab + '</span>';
    }
    if (pp.forgot) h += '<span class="pkey pforgot' + (pp.sel === 12 ? ' foc' : '') + T('" data-i="12">Forgot the PIN?</span>');
    A.setHtml($('pinKeys'), h);
    if (left > 0 && !pinTick) pinTick = setInterval(renderPin, 1000);
    if (left <= 0 && pinTick) { clearInterval(pinTick); pinTick = null; }
  }
  function pinClose(cancelled) {
    var p = pp;
    pp = null; renderPin();
    if (cancelled && p && p.cancel) p.cancel();
  }
  function pinSubmit() {
    var p = pp, pin;
    if (!p || p.buf.length < 4) return;
    pin = p.buf;
    if (p.check && !p.check(pin)) {
      p.buf = ''; p.msg = p.wrong || T('Wrong PIN');
      if (p.count !== false && ++pinFails >= 5) { pinFails = 0; pinLock = Date.now() + 30000; }
      renderPin();
      return;
    }
    if (p.count !== false) pinFails = 0;
    pp = null; renderPin();
    p.cb(pin);
  }
  function pinDigit(d) {
    if (Date.now() < pinLock || pp.buf.length >= 4) { renderPin(); return; }
    pp.buf += String(d); pp.msg = '';
    renderPin();
    if (pp.buf.length === 4) setTimeout(pinSubmit, 150);   /* let the fourth dot show */
  }
  function pinPress(i) {
    var f;
    if (i === 12) { f = pp.forgot; if (f) { pinClose(false); f(); } return; }
    if (PKEYS[i] === 'x') return pinClose(true);
    if (PKEYS[i] === 'del') { pp.buf = pp.buf.slice(0, -1); renderPin(); return; }
    pinDigit(PKEYS[i]);
  }
  A.askPin = function (title, opts, cb) {
    opts = opts || {};
    pp = { title: title, buf: '', sel: 4, msg: opts.msg || '', check: opts.check, wrong: opts.wrong, count: opts.count, forgot: opts.forgot, cancel: opts.cancel, cb: cb };
    renderPin();
  };
  A.pinOpen = function () { return !!pp; };
  A.pinKey = function (k) {
    var d = A.digit(k), s = pp.sel;
    if (d != null) { pinDigit(d); return true; }
    if (k === K.OK) pinPress(s);
    else if (k === K.BACK || k === K.ESC) pinClose(true);
    else if (k === K.DEL || k === 8) { pp.buf = pp.buf.slice(0, -1); renderPin(); }
    else if (k === K.LEFT) { if (s < 12 && s % 3 > 0) pp.sel--; renderPin(); }
    else if (k === K.RIGHT) { if (s < 12 && s % 3 < 2) pp.sel++; renderPin(); }
    else if (k === K.UP) { pp.sel = s === 12 ? 10 : (s >= 3 ? s - 3 : s); renderPin(); }
    else if (k === K.DOWN) { pp.sel = s < 9 ? s + 3 : (pp.forgot ? 12 : s); renderPin(); }
    return true;
  };
  $('pinKeys').addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== this) { if (el.getAttribute('data-i') != null) return pinPress(parseInt(el.getAttribute('data-i'), 10)); el = el.parentNode; }
  });
  /* a new PIN, typed twice */
  function newPin(title, cb) {
    A.askPin(title, {}, function (a) {
      A.askPin(T('Type it again'), { check: function (b) { return a === b; }, wrong: T('Not the same. Try again'), count: false }, function () { cb(a); });
    });
  }
  /* The main profile's PIN or the kid PIN is forgotten: the subscription password of a saved
     account proves it is the owner. */
  function forgotOwner(what, clear, then) {
    var i, has = false;
    for (i = 0; i < A.accounts.length; i++) if (A.accounts[i].password) has = true;
    if (!has) { A.toast(T('No subscription password is saved here. Reinstall Joudify to remove the PIN.')); return; }
    A.prompt(T('Forgot the ') + what + T('? Type your subscription password'), '', function (v) {
      var ok = false, j;
      for (j = 0; j < A.accounts.length; j++) if (A.accounts[j].password && A.accounts[j].password === v) ok = true;
      if (!ok) { A.toast(T('Wrong password')); return; }
      clear(); A.saveProfiles();
      A.toast(T('The ') + what + T(' was removed'));
      then();
    }, { secret: true, max: 200 });
  }

  /* ---------- switching ---------- */
  /* Goes into profile p, asking for a PIN where one is needed:
     - p has its own PIN: that one (not when simply returning to the profile already in use);
     - otherwise, when the parent PIN is on: going from a kid profile to a non-kid one, and
       choosing a non-kid profile when the app starts (or a child would just restart it). */
  A.enterProfile = function (p, first) {
    function go() { A.setProfile(p, first); }
    var fromKid = !p.kid && (first ? A.kids().length > 0 : !!A.profile.kid);
    if (p === A.profile && !first) return go();
    if (p.pin) {
      return A.askPin(T('PIN for ') + p.name, {
        check: function (pin) { return A.pinOk(p.pin, pin); },
        forgot: function () {
          if (p.id === 'p0') forgotOwner(T('PIN'), function () { delete p.pin; }, go);
          else A.toast(A.mainProfile().name + T(' can remove this PIN: Settings > Profiles'));
        }
      }, go);
    }
    if (fromKid && A.profiles.kidPin) {
      return A.askPin(T('Parent PIN'), {
        check: function (pin) { return A.pinOk(A.profiles.kidPin, pin); },
        forgot: function () { forgotOwner(T('parent PIN'), function () { delete A.profiles.kidPin; }, go); }
      }, go);
    }
    go();
  };
  A.setProfile = function (p, first) {
    A.profile = p;
    A.loadUser(A.userKey(A.account.id, p));
    A.loadKidMarks();
    A.setTabs();
    A.resetLists();
    ui.tab = 0;
    show($('profiles'), false); show($('timeup'), false);
    A.enterMain(!!first);
  };

  /* ---------- "Who's watching?" screen ---------- */
  var ps = { sel: 0, first: false, from: '' };
  function renderProfiles() {
    var l = A.profiles.list, h = '', i;
    for (i = 0; i < l.length; i++) {
      h += '<div class="pcard' + (l[i].kid ? ' kid' : '') + (i === ps.sel ? ' foc' : '') + '" data-i="' + i + '"><div class="pav">' +
        esc(l[i].name.charAt(0).toUpperCase()) + '</div><div class="pnm" dir="auto">' + esc(l[i].name) + '</div><div class="pk">' + (l[i].kid ? T('Kid profile') : '') + (l[i].kid && l[i].pin ? '  ·  ' : '') + (l[i].pin ? T('PIN') : '') + '</div></div>';
    }
    A.setHtml($('profCards'), h);
  }
  A.showProfiles = function (first) {
    if (A.player.active) A.stopPlay();
    ps.first = !!first; ps.from = ui.screen;
    ps.sel = Math.max(0, A.profiles.list.indexOf(A.profile));
    ui.screen = 'profiles';
    show($('login'), false); show($('main'), false); show($('timeup'), false); show($('profiles'), true);
    renderProfiles();
  };
  A.chooseProfile = function (i) { chooseProfile(i); };
  function chooseProfile(i) { var p = A.profiles.list[i]; if (p) { ps.sel = i; renderProfiles(); A.enterProfile(p, ps.first); } }
  A.onKeyProfiles = function (k) {
    var n = A.profiles.list.length;
    if (k === K.LEFT) { ps.sel = Math.max(0, ps.sel - 1); renderProfiles(); return true; }
    if (k === K.RIGHT) { ps.sel = Math.min(n - 1, ps.sel + 1); renderProfiles(); return true; }
    if (k === K.OK) { chooseProfile(ps.sel); return true; }
    if ((k === K.BACK || k === K.ESC) && !ps.first && ps.from === 'main') { A.setProfile(A.profile); return true; }
    return false;
  };
  $('profCards').addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== this) { if (el.getAttribute('data-i') != null) return chooseProfile(parseInt(el.getAttribute('data-i'), 10)); el = el.parentNode; }
  });
  $('profBtn').addEventListener('click', function () { if (ui.screen === 'main') A.showProfiles(); });

  /* ---------- Settings > Profiles ---------- */
  function mins(sec) { return Math.max(0, Math.round(sec / 60)) + T(' min'); }
  A.profileRows = function (sub) {
    var out = [], l = A.profiles.list, i, p, u, main = A.isMain(), own;
    if (sub.kind === 'profiles') {
      for (i = 0; i < l.length; i++) out.push({ set: 'prof', prof: l[i], n: l[i].name, v: [l[i].id === 'p0' ? T('Main') : l[i].kid ? T('Kid') : (l[i].manage !== false ? T('Normal') : T('Normal, watch only')), l[i].pin ? T('PIN') : '', l[i] === A.profile ? T('Active') : ''].filter(String).join('  ·  ') });
      out.push({ set: 'profAdd', n: T('Add a profile'), v: '' });
      out.push({ set: 'profAddKid', n: T('Add a kid profile'), v: '' });
      out.push({ set: 'kidPin', n: T('Parent PIN (asked when leaving a kid profile)'), v: A.profiles.kidPin ? T('On') : T('Off') });
      out.push({ set: 'info', n: A.kids().length ? T('To choose what a kid sees: press ') + (A.plat.label.kid || T('the green button')) + T(' on a channel, movie, series or category.') : T('A kid profile shows only what you add to it.'), v: '' });
    } else {
      p = sub.prof; own = p === A.profile;
      sub.title = T('Profile: ') + p.name;
      if (main && !own) out.push({ set: 'pSwitch', n: T('Switch to this profile'), v: '' });
      out.push({ set: 'pName', n: T('Name'), v: p.name });
      if (main && p.id !== 'p0') {
        out.push({ set: 'pKid', n: T('Role'), v: p.kid ? T('Kid (sees only what you add)') : T('Normal') });
        if (!p.kid) out.push({ set: 'pManage', n: T('Can change settings (accounts, options, what kids see)'), v: p.manage !== false ? T('On') : T('Off') });
      }
      if (main && p.kid) {
        u = usage(p);
        out.push({ set: 'pLimit', n: T('Daily screen time'), v: p.limit ? p.limit + T(' min') : T('No limit') });
        if (p.limit) {
          out.push({ set: 'pMore', n: T('Add 30 minutes for today'), v: '' });
          out.push({ set: 'info', n: T('Watched today: ') + mins(u.sec) + T('  ·  left: ') + mins(A.timeLeft(p)), v: '' });
        }
      }
      if (own) {
        out.push({ set: 'pPin', n: T('PIN for this profile (asked when switching to it)'), v: p.pin ? T('On') : T('Off') });
        if (p.pin) out.push({ set: 'pPinChange', n: T('Change the PIN'), v: '' });
      } else if (main && p.pin) out.push({ set: 'pPinRemove', n: T("Remove this profile's PIN"), v: '' });
      if (main) out.push({ set: 'pStart', n: T('Start the app in this profile'), v: A.profiles.startIn === p.id ? T('On') : T('Off') });
      if (main && p.id !== 'p0' && !own) out.push({ set: 'pDel', n: T('Delete this profile'), v: '' });
      if (!main) out.push({ set: 'info', n: A.mainProfile().name + T(' manages the profiles.'), v: '' });
    }
    sub.items = out;
    if (sub.itemSel >= out.length) sub.itemSel = out.length - 1;
  };
  /* Settings > Profiles for the main profile; "My profile" for everyone else */
  A.openProfiles = function () {
    var sub;
    if (!A.isMain()) return openEdit(A.profile, null);
    sub = { kind: 'profiles', title: T('Profiles'), items: [], itemSel: Math.max(0, A.profiles.list.indexOf(A.profile)), itemTop: 0 };
    A.profileRows(sub);
    ui.sub = sub; ui.zone = 'items'; V.render();
  };
  function openEdit(p, parent) {
    var sub = { kind: 'profedit', title: '', prof: p, parent: parent, items: [], itemSel: 0, itemTop: 0 };
    A.profileRows(sub);
    ui.sub = sub; ui.zone = 'items'; V.render();
  }
  function refresh(sub) {
    A.saveProfiles();
    A.profileRows(sub);
    if (sub.parent) A.profileRows(sub.parent);
    V.buildItems('settings');
    V.render();
  }
  function addProfile(kid, sub) {
    A.prompt(kid ? T("Kid's name") : T('Profile name'), '', function (name) {
      var p = { id: 'p' + Date.now().toString(36), name: name, kid: kid, limit: 0, manage: false };
      A.profiles.list.push(p);
      A.saveProfiles();
      A.loadKidMarks();
      A.profileRows(sub);
      A.touch();
      openEdit(p, sub);
    });
  }
  A.profileAction = function (row) {
    var sub = ui.sub, p = sub.prof, i, u, main = A.isMain();
    /* everyone may rename and lock their own profile; the rest is the main profile's */
    if (row.set === 'pPin') {
      if (p !== A.profile) return;
      if (p.pin) return A.askPin(T('Current PIN'), { check: function (pin) { return A.pinOk(p.pin, pin); } }, function () { delete p.pin; A.toast(T('PIN switched off')); refresh(sub); });
      return newPin(T('New PIN for ') + p.name, function (pin) { p.pin = A.pinMake(pin); A.toast(T('PIN switched on')); refresh(sub); });
    }
    if (row.set === 'pPinChange') {
      if (p !== A.profile || !p.pin) return;
      return A.askPin(T('Current PIN'), { check: function (pin) { return A.pinOk(p.pin, pin); } }, function () {
        newPin(T('New PIN for ') + p.name, function (pin) { p.pin = A.pinMake(pin); A.toast(T('PIN changed')); refresh(sub); });
      });
    }
    if (row.set === 'pName' && (main || p === A.profile)) return A.prompt(T('Profile name'), p.name, function (name) { p.name = name; refresh(sub); });
    if (!main) return;
    if (row.set === 'kidPin') {
      if (!A.profiles.kidPin) return newPin(T('New parent PIN'), function (pin) { A.profiles.kidPin = A.pinMake(pin); A.toast(T('Parent PIN switched on')); refresh(sub); });
      return A.pick(T('Parent PIN'), [T('Change it'), T('Switch it off'), T('Cancel')], function (n) {
        if (n === 0) newPin(T('New parent PIN'), function (pin) { A.profiles.kidPin = A.pinMake(pin); A.toast(T('Parent PIN changed')); refresh(sub); });
        else if (n === 1) { delete A.profiles.kidPin; A.toast(T('Parent PIN switched off')); refresh(sub); }
      });
    }
    if (row.set === 'pPinRemove') {
      return A.pick(T('Remove the PIN of ') + p.name + '?', [T('Remove it'), T('Cancel')], function (n) { if (n === 0) { delete p.pin; A.toast(T('PIN removed')); refresh(sub); } });
    }
    if (row.set === 'prof') return openEdit(row.prof, sub);
    if (row.set === 'profAdd') return addProfile(false, sub);
    if (row.set === 'profAddKid') return addProfile(true, sub);
    if (row.set === 'pSwitch') return A.enterProfile(p);
    if (row.set === 'pKid') {
      if (p === A.profile) { A.toast(T('Switch to another profile first')); return; }
      p.kid = !p.kid; A.loadKidMarks(); A.touch();
    } else if (row.set === 'pManage') {
      p.manage = p.manage === false;
    } else if (row.set === 'pLimit') {
      i = LIMITS.indexOf(p.limit || 0);
      p.limit = LIMITS[(i + 1) % LIMITS.length];
    } else if (row.set === 'pMore') {
      u = usage(p); u.extra = (u.extra || 0) + 1800;
      A.store.set('usage.' + p.id, u);
      A.toast(T('30 minutes added for today'));
    } else if (row.set === 'pStart') {
      A.profiles.startIn = A.profiles.startIn === p.id ? '' : p.id;
    } else if (row.set === 'pDel') {
      i = A.profiles.list.indexOf(p);
      if (i > 0) A.profiles.list.splice(i, 1);
      if (A.profiles.startIn === p.id) A.profiles.startIn = '';
      if (A.account) A.dropUser(A.userKey(A.account.id, p));
      A.store.del('usage.' + p.id);
      A.saveProfiles(); A.loadKidMarks(); A.touch();
      ui.sub = sub.parent; A.profileRows(ui.sub); V.buildItems('settings'); V.render();
      return;
    } else return;
    refresh(sub);
  };
})();
