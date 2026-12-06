/* Profiles, the kid profile's allow list, screen time, the profile screen. */
(function () {
  'use strict';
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
  A.canMarkKids = function () { return !A.isKid() && A.kids().length > 0; };

  function toggleFor(p, target) {
    var a = marks[p.id] || (marks[p.id] = A.fixAllow(null)), k, i, had = false, f;
    if (target.cat) {
      had = !!a.cats[target.type][target.cat];
      if (had) delete a.cats[target.type][target.cat]; else a.cats[target.type][target.cat] = 1;
      A.toast(had ? 'Category removed from ' + p.name + "'s profile" : 'Whole category added to ' + p.name + "'s profile");
    } else {
      f = A.favTarget(target);
      if (!f) return;
      k = A.itemKey(f);
      for (i = a.items.length - 1; i >= 0; i--) if (A.itemKey(a.items[i]) === k) { a.items.splice(i, 1); had = true; }
      if (!had) { f = A.itemCopy(f); if (target.r) f.r = target.r; a.items.push(f); }
      A.toast(had ? 'Removed from ' + p.name + "'s profile" : 'Added to ' + p.name + "'s profile");
    }
    A.store.set(allowKey(p), a);
    reindex();
    A.touch();
    if (ui.sub && ui.sub.kind === 'detail') V.detailButtons(ui.sub);
    V.render();
  }
  A.toggleKid = function (target) {
    var k = A.kids(), rows = [], i;
    if (A.isKid() || !target || target.set || target.act) return;
    if (!k.length) { A.toast('Create a kid profile first: Settings > Profiles'); return; }
    if (target.t === 'episode' && !target.sr) { A.toast('Open the series from the Series section to add it'); return; }
    if (k.length === 1) { toggleFor(k[0], target); return; }
    for (i = 0; i < k.length; i++) rows.push(k[i].name);
    A.pick('Whose profile?', rows, function (n) { toggleFor(k[n], target); });
  };
  A.kidLabel = function (it) {
    var k = A.kids(), who = k.length === 1 ? k[0].name + "'s profile" : 'a kid profile';
    return (A.kidMarked(it) ? 'Remove from ' : 'Add to ') + who;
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
  A.prompt = function (title, value, cb) {
    pr = cb;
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

  /* ---------- switching ---------- */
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
        esc(l[i].name.charAt(0).toUpperCase()) + '</div><div class="pnm" dir="auto">' + esc(l[i].name) + '</div><div class="pk">' + (l[i].kid ? 'Kid profile' : '') + '</div></div>';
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
  function chooseProfile(i) { var p = A.profiles.list[i]; if (p) A.setProfile(p, ps.first); }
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
  function mins(sec) { return Math.max(0, Math.round(sec / 60)) + ' min'; }
  A.profileRows = function (sub) {
    var out = [], l = A.profiles.list, i, p, u;
    if (sub.kind === 'profiles') {
      for (i = 0; i < l.length; i++) out.push({ set: 'prof', prof: l[i], n: l[i].name, v: (l[i].kid ? 'Kid' : '') + (l[i] === A.profile ? (l[i].kid ? '  ·  ' : '') + 'Active' : '') });
      out.push({ set: 'profAdd', n: 'Add a profile', v: '' });
      out.push({ set: 'profAddKid', n: 'Add a kid profile', v: '' });
      out.push({ set: 'info', n: A.kids().length ? 'To choose what a kid sees: press ' + (A.plat.label.kid || 'the green button') + ' on a channel, movie, series or category.' : 'A kid profile shows only what you add to it.', v: '' });
    } else {
      p = sub.prof;
      sub.title = 'Profile: ' + p.name;
      if (p !== A.profile) out.push({ set: 'pSwitch', n: 'Switch to this profile', v: '' });
      out.push({ set: 'pName', n: 'Name', v: p.name });
      if (p.id !== 'p0') out.push({ set: 'pKid', n: 'Kid profile (shows only what you add)', v: p.kid ? 'On' : 'Off' });
      if (p.kid) {
        u = usage(p);
        out.push({ set: 'pLimit', n: 'Daily screen time', v: p.limit ? p.limit + ' min' : 'No limit' });
        if (p.limit) {
          out.push({ set: 'pMore', n: 'Add 30 minutes for today', v: '' });
          out.push({ set: 'info', n: 'Watched today: ' + mins(u.sec) + '  ·  left: ' + mins(A.timeLeft(p)), v: '' });
        }
      }
      out.push({ set: 'pStart', n: 'Start the app in this profile', v: A.profiles.startIn === p.id ? 'On' : 'Off' });
      if (p.id !== 'p0' && p !== A.profile) out.push({ set: 'pDel', n: 'Delete this profile', v: '' });
    }
    sub.items = out;
    if (sub.itemSel >= out.length) sub.itemSel = out.length - 1;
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
    A.prompt(kid ? "Kid's name" : 'Profile name', '', function (name) {
      var p = { id: 'p' + Date.now().toString(36), name: name, kid: kid, limit: 0 };
      A.profiles.list.push(p);
      A.saveProfiles();
      A.loadKidMarks();
      A.profileRows(sub);
      A.touch();
      openEdit(p, sub);
    });
  }
  A.profileAction = function (row) {
    var sub = ui.sub, p = sub.prof, i, u;
    if (row.set === 'prof') return openEdit(row.prof, sub);
    if (row.set === 'profAdd') return addProfile(false, sub);
    if (row.set === 'profAddKid') return addProfile(true, sub);
    if (row.set === 'pSwitch') return A.setProfile(p);
    if (row.set === 'pName') return A.prompt('Profile name', p.name, function (name) { p.name = name; refresh(sub); });
    if (row.set === 'pKid') {
      if (p === A.profile) { A.toast('Switch to another profile first'); return; }
      p.kid = !p.kid; A.loadKidMarks(); A.touch();
    } else if (row.set === 'pLimit') {
      i = LIMITS.indexOf(p.limit || 0);
      p.limit = LIMITS[(i + 1) % LIMITS.length];
    } else if (row.set === 'pMore') {
      u = usage(p); u.extra = (u.extra || 0) + 1800;
      A.store.set('usage.' + p.id, u);
      A.toast('30 minutes added for today');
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
