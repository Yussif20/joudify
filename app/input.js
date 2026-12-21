/* Actions and input for the main screen: keys, pointer, channel numbers. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV, $ = A.$, show = A.show, P = A.plat, K = A.K, ui = A.ui, V = A.V;

  /* ---------- tabs ---------- */
  function switchTab(i) {
    if (i < 0 || i >= A.TABS.length) return;
    var id, gen = A.gen, need, n;
    if (A.TABS[i].id === 'kswitch') { A.showProfiles(); return; }
    ui.tab = i; ui.sub = null;
    id = V.curTab();
    V.rebuild(id, false);
    if (id === 'kshows') {
      /* allowed categories need the lists they belong to */
      need = A.kidNeeds();
      for (n = 0; n < need.length; n++) if (!A.data[need[n]]) A.loadType(need[n], function () {
        if (gen === A.gen && V.curTab() === 'kshows' && !ui.sub) { V.rebuild('kshows', false); V.render(); }
      });
    }
    if (id === 'dl' && A.dlOpen) A.dlOpen();
    if (V.isLib(id) && !A.data[id]) {
      A.loadType(id, function (err) {
        if (gen !== A.gen) return;
        if (err) A.toast(err);
        V.rebuild(id, true);
        if (id === 'live') A.attachLastList();
        V.render();
      });
    } else if (id === 'search') {
      A.loadAll(function () { if (gen === A.gen && V.curTab() === 'search' && !ui.sub) { V.rebuild('search', false); V.render(); } });
    }
    V.render();
  }
  A.switchTab = switchTab;

  /* ---------- favorites / hidden ---------- */
  function findSeries(ep, cb) {
    var gen = A.gen;
    if (!ep.st) return cb(null);
    A.loadType('series', function () {
      var d = A.data.series, i;
      if (gen !== A.gen) return;
      for (i = 0; i < (d ? d.items.length : 0); i++) if (d.items[i].n === ep.st) { ep.sr = A.itemCopy(d.items[i]); return cb(ep.sr); }
      cb(null);
    });
  }
  A.toggleFav = function (it) {
    var f = A.user.favs, k, i, ep = it && it.t === 'episode';
    if (A.isKid()) return;
    if (ep && !it.sr) {
      /* an episode saved by an older version: find its series by name */
      findSeries(it, function (sr) {
        if (!sr) { A.toast(T('Could not find this series in the list')); return; }
        A.toggleFav(it);
        if (A.player.active) A.showOsd(); else V.render();
      });
      return;
    }
    it = A.favTarget(it);
    if (!it) return;
    k = A.itemKey(it);
    if (A.favIdx[k]) {
      for (i = f.length - 1; i >= 0; i--) if (A.itemKey(f[i]) === k) f.splice(i, 1);
      A.toast(ep ? T('Series removed from favorites') : T('Removed from favorites'));
    } else {
      f.push(A.itemCopy(it));
      A.toast(ep ? T('Series added to favorites') : T('Added to favorites'));
    }
    A.saveUser('favs');
    A.rebuildFavIdx();
    A.touch();
  };
  function toggleHidden(id, cat) {
    var h = A.user.hidden[id];
    if (!cat || cat.id === '*' || !A.canManage()) return;
    if (h[cat.id]) { delete h[cat.id]; A.toast(T('Category is visible again')); }
    else { h[cat.id] = 1; A.toast(A.settings.showHidden ? T('Category hidden') : T('Category hidden. Un-hide it from Settings.')); }
    A.saveUser('hidden');
    V.rebuild(id, true);
  }

  /* ---------- sub views ---------- */
  function closeSub() {
    ui.sub = ui.sub.parent || null;
    if (ui.sub && ui.sub.kind === 'profiles') A.profileRows(ui.sub);
    ui.zone = 'items'; A.touch(); V.render();
  }

  function openSeries(it) {
    var sub = {
      kind: 'episodes', title: it.n, item: it, info: A.listInfo(it), loading: true,
      cats: [{ id: '*', name: T('All seasons') }], catSel: 0, catTop: 0, all: [], items: [], itemSel: 0, itemTop: 0
    };
    ui.sub = sub; ui.zone = 'items'; V.render();
    A.seriesInfo(it, function (err, d) {
      var i, best = -1, at = 0, p;
      if (ui.sub !== sub) return;
      sub.loading = false;
      if (err) { A.toast(err); A.touch(); V.render(); return; }
      sub.info = d.info; sub.all = d.episodes; sub.thumbs = d.thumbs;
      for (i = 0; i < d.seasons.length; i++) sub.cats.push({ id: d.seasons[i], name: T('Season ') + d.seasons[i] });
      V.buildSubItems(sub);
      /* start on the episode watched most recently */
      for (i = 0; i < sub.items.length; i++) { p = A.user.pos[A.itemKey(sub.items[i])]; if (p && p.at > at) { at = p.at; best = i; } }
      if (best >= 0) sub.itemSel = best;
      A.touch(); V.render();
    });
  }

  function openDetail(list, idx) {
    var it = list[idx], sub = { kind: 'detail', title: it.n, item: it, list: list, idx: idx, info: null, loading: true, items: [], itemSel: 0, itemTop: 0 };
    V.detailButtons(sub);
    ui.sub = sub; ui.zone = 'items'; V.render();
    A.vodInfo(it, function (info) {
      if (ui.sub !== sub) return;
      sub.loading = false; sub.info = info;
      V.detailButtons(sub);   /* the trailer button depends on the details */
      V.render();
    });
  }
  function detailAction(sub, b) {
    if (!b) return;
    if (b.act === 'fav') { A.toggleFav(sub.item); V.detailButtons(sub); V.render(); return; }
    if (b.act === 'trailer') { A.openTrailer(sub.info); return; }
    if (b.act === 'kid') { A.toggleKid(sub.item); return; }
    if (b.act === 'dl') { A.dlAction(sub.item); return; }
    A.startPlay(sub.list, sub.idx, { fromStart: b.act === 'play' });
  }

  /* ---------- settings ---------- */
  function doSetting(row) {
    var S = A.settings, i, id, sub;
    if (row.set === 'lang') {
      A.pick('Language  ·  \u0627\u0644\u0644\u063a\u0629', ['English', '\u0627\u0644\u0639\u0631\u0628\u064a\u0629', T('Cancel')], function (n) { if (n < 2 && (n === 1) !== A.rtl) A.setLang(n === 1 ? 'ar' : 'en'); });
      return;
    }
    if (!A.canManage() && row.set !== 'profiles' && row.set !== 'switchProf') return;
    if (row.set === 'autoLast') S.autoLast = !S.autoLast;
    else if (row.set === 'autoResume') S.autoResume = !S.autoResume;
    else if (row.set === 'motion') S.motion = !S.motion;
    else if (row.set === 'pvStream') {
      S.pvStream = !S.pvStream;
      if (S.pvStream) A.toast(T('This opens a second connection to your provider. If movies stop when you point at the bar, turn it off.'));
    }
    else if (row.set === 'cols') { S.cols = P.gridCols[(P.gridCols.indexOf(V.userCols() || 7) + 1) % P.gridCols.length]; }
    else if (row.set === 'text') S.text = ((S.text || 0) + 1) % 3;
    else if (row.set === 'showHidden') S.showHidden = !S.showHidden;
    else if (row.set === 'grid') S.grid = !S.grid;
    else if (row.set === 'fmt') S.fmt = S.fmt === 'ts' ? 'm3u8' : 'ts';
    else if (row.set === 'reload') {
      if (A.account.file) { A.toast(T('This playlist came from a file. Add the file again to update it.')); return; }
      A.dropCache(A.account.id);
      A.resetData();
      for (i = 0; i < A.ALL_TABS.length; i++) {
        id = A.ALL_TABS[i].id;
        if (id !== 'settings') ui.st[id] = { catSel: 0, catTop: 0, itemSel: 0, itemTop: 0, cats: [], items: [] };
      }
      A.toast(T('Lists will reload when you open each section'));
      return;
    } else if (row.set === 'accounts') {
      sub = { kind: 'accounts', title: T('Accounts and playlists'), items: [], itemSel: Math.max(0, A.accounts.indexOf(A.account)), itemTop: 0 };
      V.accountRows(sub);
      ui.sub = sub; ui.zone = 'items'; V.render();
      return;
    } else if (row.set === 'profiles') {
      A.openProfiles();
      return;
    } else if (row.set === 'switchProf') { A.showProfiles(); return; }
    else if (A.dlSetting && A.dlSetting(row)) { /* handled by downloads.js */ }
    else if (A.remoteSetting && A.remoteSetting(row)) { return; /* handled by remote.js */ }
    else if (A.updateSetting && A.updateSetting(row)) { return; /* handled by update.js */ }
    else return;
    A.saveSettings();
    V.rebuild('settings', false);
    V.render();
  }

  function activateItem() {
    var list = V.viewItems(), vs = V.viewState(), it = list[vs.itemSel], sub = ui.sub;
    if (!it) return;
    if (sub && sub.kind === 'detail') return detailAction(sub, it);
    if (sub && sub.kind === 'accounts') return A.accountAction(it);
    if (sub && (sub.kind === 'profiles' || sub.kind === 'profedit')) return A.profileAction(it);
    if (it.dl) return A.dlActivate(it);
    if (it.set) return doSetting(it);
    if (it.t === 'series') return openSeries(it);
    if (it.t === 'vod' && !it.u && A.isXtream() && !A.isKid() && !A.offline) return openDetail(list, vs.itemSel);
    A.startPlay(list, vs.itemSel);
  }

  /* ---------- channel number entry ---------- */
  var numTimer = null;
  A.num = { buf: '' };
  A.digit = function (k) {
    if (k >= 48 && k <= 57) return k - 48;
    if (k >= 96 && k <= 105) return k - 96;
    return null;
  };
  A.numCancel = function () { clearTimeout(numTimer); A.num.buf = ''; show($('num'), false); };
  A.numDigit = function (d) {
    if (A.num.buf.length >= 5) return;
    A.num.buf += d;
    $('num').textContent = A.num.buf;
    show($('num'), true);
    clearTimeout(numTimer);
    numTimer = setTimeout(A.numCommit, 1500);
  };
  A.numCommit = function () {
    var n = parseInt(A.num.buf, 10), hit, s, i;
    A.numCancel();
    if (!n) return;
    if (!A.data.live) { A.toast(T('The channel list is still loading')); return; }
    hit = A.channelByNumber(n);
    if (!hit) { A.toast(T('No channel ') + n); return; }
    if (ui.screen === 'player') { A.playChannel(hit); return; }
    /* in the list: jump to the channel */
    s = ui.st.live;
    if (s.cats[s.catSel] && s.cats[s.catSel].id !== '*') { s.catSel = 0; V.buildItems('live'); }
    for (i = 0; i < s.items.length; i++) if (s.items[i].id === hit.list[hit.idx].id) { s.itemSel = i; ui.zone = 'items'; V.render(); return; }
    A.playChannel(hit);   /* in a hidden category: just play it */
  };

  /* ---------- main key handling ---------- */
  function moveSel(state, key, len, d) {
    var v = state[key] + d;
    if (v > len - 1) v = len - 1;
    if (v < 0) v = 0;
    if (v === state[key]) return false;
    state[key] = v; return true;
  }
  function enterBody() {
    var id = V.curTab();
    if (id === 'search') ui.zone = 'input';
    else if (!V.hasLeft(id) || ui.sub) ui.zone = 'items';
    else ui.zone = 'cats';
  }
  function catChanged(id, cs) {
    if (cs === ui.sub) { cs.itemSel = 0; cs.itemTop = 0; V.buildSubItems(cs); }
    else { cs.itemSel = 0; cs.itemTop = 0; V.buildItems(id); }
  }

  var searchTimer = null;
  function runSearch() {
    var s = ui.st.search;
    clearTimeout(searchTimer); searchTimer = null;
    s.itemSel = 0; s.itemTop = 0;
    V.buildItems('search');
  }

  function onKeyMain(k) {
    var id = V.curTab(), s = ui.st[id], q = $('q'), cs = V.catState(), sub = ui.sub, kind = sub ? sub.kind : '';
    var vs, list, page, d, cols, len, step;

    if (document.activeElement === q) {
      if (k === K.OK) { q.blur(); if (searchTimer) runSearch(); ui.zone = s.items.length ? 'items' : 'input'; V.render(); return true; }
      if (k === K.BACK || k === K.ESC) { q.blur(); V.render(); return true; }
      if (k === K.DOWN) { q.blur(); if (searchTimer) runSearch(); ui.zone = 'cats'; V.render(); return true; }
      return false;
    }

    if (A.pickOpen()) return A.pickKey(k);
    /* trailer of the open series or movie: its own key, or the red button where there is none */
    if ((k === K.TRAILER || (k === K.RED && !P.label.trailer)) && sub && (kind === 'episodes' || kind === 'detail') && A.canTrailer(sub.info)) { A.openTrailer(sub.info); return true; }
    if (k === K.PROF && A.profiles.list.length > 1) { A.showProfiles(); return true; }
    if (A.num.buf) {
      if (k === K.OK) { A.numCommit(); return true; }
      if (k === K.BACK || k === K.ESC) { A.numCancel(); return true; }
    }
    d = A.digit(k);
    if (d != null && id === 'live' && !sub && ui.zone !== 'input') { A.numDigit(d); return true; }

    if (ui.zone === 'tabs') {
      if (k === K.LEFT) { switchTab(ui.tab - 1); return true; }
      if (k === K.RIGHT) { switchTab(ui.tab + 1); return true; }
      if (k === K.DOWN || k === K.OK) { enterBody(); V.render(); return true; }
      if (k === K.BACK || k === K.ESC) {
        if (Date.now() - ui.backAt < 2500) P.exit();
        else { ui.backAt = Date.now(); A.toast(T('Press ') + P.label.back + T(' again to exit')); }
        return true;
      }
      return false;
    }

    if (ui.zone === 'input') {
      if (k === K.OK) { q.focus(); return true; }
      if (k === K.UP || k === K.BACK || k === K.ESC) { ui.zone = 'tabs'; V.render(); return true; }
      if (k === K.DOWN) { ui.zone = 'cats'; V.render(); return true; }
      if (k === K.RIGHT && s.items.length) { ui.zone = 'items'; V.render(); return true; }
      return false;
    }

    if (ui.zone === 'cats') {
      len = cs.cats.length;
      step = k === K.CHUP ? -9 : k === K.CHDN ? 9 : k === K.HOME ? -len : k === K.END ? len : k === K.UP ? -1 : k === K.DOWN ? 1 : 0;
      if (step) {
        if (k === K.UP && cs.catSel === 0) { if (!sub) { ui.zone = id === 'search' ? 'input' : 'tabs'; } V.render(); return true; }
        if (moveSel(cs, 'catSel', len, step)) catChanged(id, cs);
        V.render(); return true;
      }
      if (k === K.RIGHT || k === K.OK) { if (V.viewItems().length) { ui.zone = 'items'; V.render(); } return true; }
      if (k === K.BLUE && V.isLib(id) && !sub) { toggleHidden(id, s.cats[s.catSel]); V.render(); return true; }
      if ((k === K.KID || k === K.GREEN) && V.isLib(id) && !sub && s.cats[s.catSel] && s.cats[s.catSel].id !== '*') {
        A.toggleKid({ cat: s.cats[s.catSel].id, type: id }); return true;
      }
      if (k === K.BACK || k === K.ESC || k === K.LEFT) {
        if (sub) closeSub(); else if (k !== K.LEFT) { ui.zone = 'tabs'; V.render(); }
        return true;
      }
      return false;
    }

    /* items */
    vs = V.viewState(); list = V.viewItems(); len = list.length;

    if (kind === 'detail') {
      if (k === K.LEFT && vs.itemSel > 0) { vs.itemSel--; V.render(); return true; }
      if (k === K.RIGHT) { moveSel(vs, 'itemSel', len, 1); V.render(); return true; }
      if (k === K.OK) { activateItem(); return true; }
      if (k === K.YELLOW) { A.toggleFav(sub.item); V.detailButtons(sub); V.render(); return true; }
      if (k === K.KID || k === K.GREEN) { A.toggleKid(sub.item); return true; }
      if (k === K.DL && A.dlAction) { A.dlAction(sub.item); return true; }
      if (k === K.LEFT || k === K.BACK || k === K.ESC) { closeSub(); return true; }
      return k === K.UP || k === K.DOWN;
    }

    if (V.gridOn(id)) {
      cols = V.cols(id); page = cols * V.grows(id);
      if (k === K.LEFT) { if (vs.itemSel % cols === 0) ui.zone = 'cats'; else vs.itemSel--; V.render(); return true; }
      if (k === K.RIGHT) { if (vs.itemSel % cols < cols - 1) moveSel(vs, 'itemSel', len, 1); V.render(); return true; }
      if (k === K.UP) { if (vs.itemSel < cols) ui.zone = 'tabs'; else vs.itemSel -= cols; V.render(); return true; }
      if (k === K.DOWN) { if (Math.floor(vs.itemSel / cols) < Math.floor((len - 1) / cols)) moveSel(vs, 'itemSel', len, cols); V.render(); return true; }
      step = k === K.CHUP ? -page : k === K.CHDN ? page : k === K.HOME ? -len : k === K.END ? len : 0;
      if (step) { moveSel(vs, 'itemSel', len, step); V.render(); return true; }
    } else {
      page = V.rowsFor(id);
      step = k === K.CHUP ? -page : k === K.CHDN ? page : k === K.HOME ? -len : k === K.END ? len : k === K.UP ? -1 : k === K.DOWN ? 1 : 0;
      if (step) {
        if (k === K.UP && vs.itemSel === 0) { if (!sub) ui.zone = 'tabs'; V.render(); return true; }
        moveSel(vs, 'itemSel', len, step);
        V.render(); return true;
      }
    }
    if (k === K.OK) { activateItem(); return true; }
    if ((k === K.KID || k === K.GREEN) && list[vs.itemSel] && !list[vs.itemSel].set) { A.toggleKid(list[vs.itemSel]); return true; }
    if (A.dlKey && A.dlKey(k, list[vs.itemSel])) return true;
    if (k === K.YELLOW) {
      A.toggleFav(list[vs.itemSel]);
      if (id === 'fav' && !sub) V.buildItems('fav');
      if (!V.viewItems().length) ui.zone = 'cats';
      V.render(); return true;
    }
    if (k === K.LEFT || k === K.BACK || k === K.ESC) {
      if (kind === 'episodes' && k === K.LEFT) ui.zone = 'cats';
      else if (sub) { closeSub(); return true; }
      else ui.zone = V.hasLeft(id) ? 'cats' : 'tabs';
      V.render(); return true;
    }
    return false;
  }

  /* ---------- lock: ignore keyboard and pointer until the lock icon is clicked ---------- */
  var lockTimer = null;
  A.locked = false;
  function lockFlash(bump) {
    var ic = $('lockIcon');
    A.setCls(ic, 'faded', false);
    A.setCls(ic, 'bump', !!bump);
    clearTimeout(lockTimer);
    lockTimer = setTimeout(function () { A.setCls(ic, 'faded', true); A.setCls(ic, 'bump', false); }, 4000);
  }
  A.setLock = function (on) {
    if (ui.screen === 'login') return;
    A.locked = !!on && !!P.hasLock;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    show($('lock'), A.locked);
    if (A.locked) lockFlash(); else { clearTimeout(lockTimer); A.toast(T('Unlocked')); }
  };
  (function () {
    var box = $('lock'), names = ['click', 'dblclick', 'mousedown', 'mouseup', 'wheel', 'contextmenu'], i;
    function eat(e) {
      e.stopPropagation(); e.preventDefault();
      if (e.type === 'click' && (e.target === $('lockIcon') || $('lockIcon').contains(e.target))) { A.setLock(false); return; }
      if (e.type !== 'mouseup') lockFlash(e.type === 'click');
    }
    for (i = 0; i < names.length; i++) box.addEventListener(names[i], eat);
    var mx = -1, my = -1;
    /* Any real pointer movement wakes the icon. Listened for on the window, before anything
       else, so no element (the video, a hidden cursor) can keep the move from arriving. */
    function moved(e) {
      var same = e.screenX === mx && e.screenY === my;   /* the browser also sends moves when the page changes under a still pointer */
      mx = e.screenX; my = e.screenY;
      if (!A.locked) return;
      e.stopPropagation();
      if (!same) lockFlash();
    }
    window.addEventListener('mousemove', moved, true);
    window.addEventListener('pointermove', moved, true);
  })();
  $('lockBtn').addEventListener('click', function () { A.setLock(true); });
  $('backBtn').addEventListener('click', function () { if (ui.screen === 'main') { $('q').blur(); onKeyMain(K.BACK); } });

  /* ---------- key list and keyboard-only shortcuts (platforms that have a keyboard) ---------- */
  var helpOpen = false;
  function showHelp(on) {
    var H = P.help, h, i, j, half;
    helpOpen = !!on && !!H;
    if (helpOpen) {
      h = T('<div id="helpBox"><h1>Keys</h1><div class="hcol">');
      half = Math.floor(H.length / 2);
      for (i = 0; i < H.length; i++) {
        if (i === half) h += '</div><div class="hcol">';
        h += '<h2>' + A.esc(H[i][0]) + '</h2>';
        for (j = 0; j < H[i][1].length; j++) h += '<div class="hrow"><b>' + A.esc(H[i][1][j][0]) + '</b>' + A.esc(H[i][1][j][1]) + '</div>';
      }
      A.setHtml($('help'), h + T('</div><div class="hnote">Press any key or click to close</div></div>'));
    }
    show($('help'), helpOpen);
  }
  $('help').addEventListener('click', function () { showHelp(false); });
  function tabIndex(id) { for (var i = 0; i < A.TABS.length; i++) if (A.TABS[i].id === id) return i; return -1; }
  function doShortcut(sc) {
    var i;
    if (sc === 'help') { showHelp(true); return; }
    if (ui.screen !== 'main' && ui.screen !== 'player') return;
    i = sc === 'search' ? tabIndex('search') : parseInt(sc.slice(3), 10) - 1;
    if (!A.TABS[i] || A.TABS[i].id === 'kswitch') return;
    if (ui.screen === 'player') A.stopPlay();
    $('q').blur();
    ui.zone = 'tabs';
    switchTab(i);
    if (A.TABS[i].id === 'search') { ui.zone = 'input'; $('q').focus(); $('q').select(); }
    V.render();
  }

  /* ---------- events ---------- */
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode, used = false, tg = e.target, inInput = tg && tg.tagName === 'INPUT', sc;
    if (A.locked) { e.preventDefault(); lockFlash(true); return; }
    /* the PIN pad takes every key (not while its "forgot" text box is open) */
    if (A.pinOpen() && !A.promptOpen()) { A.pinKey(inInput ? k : P.mapKey(k, e)); e.preventDefault(); return; }
    if (A.promptOpen()) {
      if (k === 13) { A.promptDone(true); e.preventDefault(); }
      else if (k === 27) { A.promptDone(false); e.preventDefault(); }
      return;
    }
    if (helpOpen) { showHelp(false); e.preventDefault(); return; }
    if (A.remoteBoxOpen && A.remoteBoxOpen()) { A.remoteBoxKey(); e.preventDefault(); return; }
    if (P.ownKey && P.ownKey(k)) { e.preventDefault(); return; }
    sc = P.shortcut && ui.screen !== 'login' && !A.pickOpen() ? P.shortcut(k, e, inInput) : '';
    if (sc) { e.preventDefault(); doShortcut(sc); return; }
    if (!inInput) k = P.mapKey(k, e);
    /* right-to-left: the screens are mirrored, so Left and Right swap (the player is not mirrored) */
    if (A.rtl && !inInput && ui.screen !== 'player') k = k === K.LEFT ? K.RIGHT : (k === K.RIGHT ? K.LEFT : k);
    if (k === 9 && ui.screen !== 'login') { e.preventDefault(); return; }
    if (k === K.LOCK && ui.screen !== 'login') { A.setLock(true); e.preventDefault(); return; }   /* Tab would move the browser focus */
    if (ui.screen === 'player') used = A.onKeyPlayer(k, e);
    else if (ui.screen === 'main') used = onKeyMain(k);
    else if (ui.screen === 'profiles') used = A.onKeyProfiles(k);
    else if (ui.screen === 'timeup') used = A.onKeyTimeUp(k);
    else used = A.onKeyLogin(k);
    if (used) e.preventDefault();
  });

  $('q').addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { runSearch(); V.render(); }, 400);
  });
  $('q').addEventListener('focus', function () { ui.zone = 'input'; $('searchBox').classList.add('foc'); });

  /* pointer (mouse / Magic Remote) */
  function rowIndex(e, attr, stop) {
    var el = e.target;
    while (el && el !== stop && el !== document.body) {
      if (el.getAttribute && el.getAttribute(attr) != null) return parseInt(el.getAttribute(attr), 10);
      el = el.parentNode;
    }
    return -1;
  }
  $('tabs').addEventListener('click', function (e) {
    var i = rowIndex(e, 'data-tab'); if (i < 0) return;
    ui.zone = 'tabs'; switchTab(i);
  });
  $('cats').addEventListener('click', function (e) {
    var i = rowIndex(e, 'data-i'), id = V.curTab(), cs = V.catState(); if (i < 0) return;
    if (e.target.getAttribute && e.target.getAttribute('data-kid') && cs.cats[i]) { A.toggleKid({ cat: cs.cats[i].id, type: id }); return; }
    if (ui.sub && cs !== ui.sub) ui.sub = null;
    ui.zone = 'cats';
    if (cs.catSel !== i) { cs.catSel = i; catChanged(id, cs); }
    V.render();
  });
  function favAt(i) {
    var vs = V.viewState(), id = V.curTab(), list = V.viewItems();
    if (A.isKid()) return;
    if (i < 0 || (ui.sub && ui.sub.kind !== 'episodes') || !list[i] || list[i].set) return;
    ui.zone = 'items'; vs.itemSel = i;
    A.toggleFav(list[i]);
    if (id === 'fav' && !ui.sub) V.buildItems('fav');
    if (!V.viewItems().length) ui.zone = 'cats';
    V.render();
  }
  $('strip').addEventListener('click', function (e) {
    if (!ui.sub || ui.sub.kind !== 'episodes') return;
    if (e.target.getAttribute('data-fav')) { A.toggleFav(ui.sub.item); V.render(); }
    else if (e.target.getAttribute('data-kid')) A.toggleKid(ui.sub.item);
    else if (e.target.getAttribute('data-trailer')) A.openTrailer(ui.sub.info);
    else if (e.target.getAttribute('data-dls') && A.dlSeason) A.dlSeason(ui.sub);
  });
  $('items').addEventListener('click', function (e) {
    var i = rowIndex(e, 'data-i', $('items')), vs = V.viewState(), same; if (i < 0) return;
    if (e.target.getAttribute && e.target.getAttribute('data-fav')) { favAt(i); return; }   /* the star on a row or poster */
    if (e.target.getAttribute && e.target.getAttribute('data-kid')) { ui.zone = 'items'; vs.itemSel = i; A.toggleKid(V.viewItems()[i]); return; }
    if (e.target.getAttribute && e.target.getAttribute('data-dlb') && A.dlAction) { ui.zone = 'items'; vs.itemSel = i; A.dlAction(V.viewItems()[i]); return; }
    same = vs.itemSel === i;
    ui.zone = 'items'; vs.itemSel = i;
    if (P.clickOpens || same) activateItem(); else V.render();
  });
  /* right-click: favorite without opening */
  $('items').addEventListener('contextmenu', function (e) {
    e.preventDefault();
    favAt(rowIndex(e, 'data-i', $('items')));
  });
  function wheel(zone) {
    var acc = 0;
    return function (e) {
      var id = V.curTab(), cs = V.catState(), d, vs = V.viewState();
      acc += e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      d = acc > 0 ? Math.floor(acc / 50) : Math.ceil(acc / 50);
      if (!d) return;
      acc -= d * 50;
      if (zone === 'cats') { if (moveSel(cs, 'catSel', cs.cats.length, d)) catChanged(id, cs); }
      else if (ui.sub && ui.sub.kind === 'detail') return;
      else moveSel(vs, 'itemSel', V.viewItems().length, V.gridOn(id) ? (d > 0 ? V.cols(id) : -V.cols(id)) : d);
      V.render();
    };
  }
  $('cats').addEventListener('wheel', wheel('cats'));
  $('items').addEventListener('wheel', wheel('items'));
})();
