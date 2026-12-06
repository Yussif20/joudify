/* My IPTV - a small Xtream Codes player for LG webOS.
   Plain ES5 on purpose so it also runs on older webOS versions. */
(function () {
  'use strict';

  var K = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, OK: 13, BACK: 461, ESC: 27,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406,
    PLAY: 415, PAUSE: 19, STOP: 413, FF: 417, RW: 412, CHUP: 33, CHDN: 34
  };
  var ROWS = 9;
  var PC = !!window.IPTV_PC;
  var TABS = [
    { id: 'live', name: 'Live TV' },
    { id: 'vod', name: 'Movies' },
    { id: 'series', name: 'Series' },
    { id: 'fav', name: 'Favorites' },
    { id: 'search', name: 'Search' },
    { id: 'settings', name: 'Settings' }
  ];
  var TYPE_LABEL = { live: 'Live', vod: 'Movie', series: 'Series', episode: 'Episode' };
  var ACTIONS = {
    live: ['get_live_categories', 'get_live_streams'],
    vod: ['get_vod_categories', 'get_vod_streams'],
    series: ['get_series_categories', 'get_series']
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function show(el, on) { if (on) el.classList.remove('hidden'); else el.classList.add('hidden'); }
  function toArr(x) {
    if (!x) return [];
    if (x instanceof Array) return x;
    var out = [], k;
    if (typeof x === 'object') for (k in x) if (x.hasOwnProperty(k)) out.push(x[k]);
    return out;
  }

  var store = {
    get: function (k, d) {
      try { var v = localStorage.getItem('iptv.' + k); return v == null ? d : JSON.parse(v); }
      catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem('iptv.' + k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ---------- state ---------- */
  var account = null;
  var accountInfo = '';
  var settings = store.get('settings', null) || { autoLast: true, showHidden: false, fmt: 'm3u8' };
  var hidden = store.get('hidden', null) || { live: {}, vod: {}, series: {} };
  var favs = store.get('favs', null) || [];
  var favIdx = {};
  var positions = store.get('pos', null) || {};
  var data = { live: null, vod: null, series: null };
  var waiters = {};
  var ui = { screen: 'login', tab: 0, zone: 'tabs', st: {}, sub: null, lsel: 0, backAt: 0 };
  var i0;
  for (i0 = 0; i0 < TABS.length; i0++) {
    ui.st[TABS[i0].id] = { catSel: 0, catTop: 0, itemSel: 0, itemTop: 0, cats: [], items: [] };
  }
  function favKey(it) { return it.t + ':' + it.id; }
  function rebuildFavIdx() { favIdx = {}; for (var i = 0; i < favs.length; i++) favIdx[favKey(favs[i])] = 1; }
  rebuildFavIdx();

  /* ---------- toast ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; show(t, true);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { show(t, false); }, 3000);
  }

  /* ---------- Xtream API ---------- */
  function normServer(s) {
    s = String(s || '').replace(/^\s+|\s+$/g, '');
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
    return s.replace(/\/+$/, '');
  }
  function api(acc, action, extra, cb) {
    var url = acc.server + '/player_api.php?username=' + encodeURIComponent(acc.username) +
      '&password=' + encodeURIComponent(acc.password) +
      (action ? '&action=' + action : '') + (extra || '');
    var x = new XMLHttpRequest(), done = false;
    function fin(err, d) { if (done) return; done = true; cb(err, d); }
    x.open('GET', url, true);
    x.timeout = 60000;
    x.onload = function () {
      if (x.status < 200 || x.status >= 300) return fin('Server replied ' + x.status);
      var d;
      try { d = JSON.parse(x.responseText); } catch (e) { return fin('Unexpected reply from server'); }
      fin(null, d);
    };
    x.onerror = function () { fin('Cannot reach the server'); };
    x.ontimeout = function () { fin('Server took too long to reply'); };
    try { x.send(); } catch (e) { fin('Cannot reach the server'); }
  }

  function norm(type, r) {
    if (!r) return null;
    var id = type === 'series' ? r.series_id : r.stream_id;
    if (id == null) return null;
    return {
      t: type, id: id, n: String(r.name || r.title || ('#' + id)),
      c: String(r.category_id == null ? '' : r.category_id),
      i: r.stream_icon || r.cover || '', x: r.container_extension || ''
    };
  }

  function loadType(type, cb) {
    if (data[type]) { if (cb) cb(null); return; }
    if (waiters[type]) { if (cb) waiters[type].push(cb); return; }
    waiters[type] = cb ? [cb] : [];
    function done(err) {
      var w = waiters[type]; waiters[type] = null;
      for (var i = 0; i < w.length; i++) w[i](err);
    }
    api(account, ACTIONS[type][0], '', function (err, cats) {
      if (err) return done(err);
      api(account, ACTIONS[type][1], '', function (err2, list) {
        if (err2) return done(err2);
        var d = { cats: [], items: [], byCat: {} }, i, it;
        cats = toArr(cats);
        for (i = 0; i < cats.length; i++) {
          if (!cats[i]) continue;
          d.cats.push({ id: String(cats[i].category_id), name: String(cats[i].category_name || '') });
        }
        list = toArr(list);
        for (i = 0; i < list.length; i++) {
          it = norm(type, list[i]);
          if (!it) continue;
          d.items.push(it);
          (d.byCat[it.c] || (d.byCat[it.c] = [])).push(it);
        }
        data[type] = d;
        done(null);
      });
    });
  }

  /* ---------- view model ---------- */
  function curTab() { return TABS[ui.tab].id; }
  function isLib(id) { return id === 'live' || id === 'vod' || id === 'series'; }
  function hasLeft(id) { return id !== 'settings'; }
  function anyHidden(type) { for (var k in hidden[type]) if (hidden[type].hasOwnProperty(k)) return true; return false; }

  function buildCats(id) {
    var s = ui.st[id], out = [], i, d, h;
    if (isLib(id)) {
      out.push({ id: '*', name: 'All' });
      d = data[id];
      if (d) for (i = 0; i < d.cats.length; i++) {
        h = !!hidden[id][d.cats[i].id];
        if (h && !settings.showHidden) continue;
        out.push({ id: d.cats[i].id, name: d.cats[i].name, hidden: h });
      }
    } else if (id === 'fav' || id === 'search') {
      out = [{ id: '*', name: 'All' }, { id: 'live', name: 'Live TV' },
             { id: 'vod', name: 'Movies' }, { id: 'series', name: 'Series' }];
    }
    s.cats = out;
    if (s.catSel >= out.length) s.catSel = Math.max(0, out.length - 1);
  }

  function settingsRows() {
    return [
      { set: 'autoLast', n: 'Open the last channel when the app starts', v: settings.autoLast ? 'On' : 'Off' },
      { set: 'showHidden', n: 'Show hidden categories (to un-hide them)', v: settings.showHidden ? 'On' : 'Off' },
      { set: 'fmt', n: 'Live stream format', v: settings.fmt === 'ts' ? 'MPEG-TS' : 'HLS' },
      { set: 'reload', n: 'Reload channel lists from the server', v: '' },
      { set: 'logout', n: 'Log out', v: '' },
      { set: 'info', n: accountInfo, v: '' }
    ];
  }

  function searchItems(catId) {
    var q = $('q').value.replace(/^\s+|\s+$/g, '').toLowerCase(), out = [], types = ['live', 'vod', 'series'], t, i, arr, it;
    if (q.length < 2) return out;
    for (t = 0; t < types.length; t++) {
      if (catId !== '*' && catId !== types[t]) continue;
      if (!data[types[t]]) continue;
      arr = data[types[t]].items;
      for (i = 0; i < arr.length; i++) {
        it = arr[i];
        if (it.l === undefined) it.l = it.n.toLowerCase();
        if (it.l.indexOf(q) >= 0) { out.push(it); if (out.length >= 500) return out; }
      }
    }
    return out;
  }

  function buildItems(id) {
    var s = ui.st[id], cat = s.cats[s.catSel], out = [], i, d, hid;
    if (isLib(id)) {
      d = data[id];
      if (d && cat) {
        if (cat.id !== '*') out = d.byCat[cat.id] || [];
        else if (settings.showHidden || !anyHidden(id)) out = d.items;
        else { hid = hidden[id]; for (i = 0; i < d.items.length; i++) if (!hid[d.items[i].c]) out.push(d.items[i]); }
      }
    } else if (id === 'fav') {
      for (i = 0; i < favs.length; i++) if (!cat || cat.id === '*' || cat.id === favs[i].t) out.push(favs[i]);
    } else if (id === 'search') {
      out = searchItems(cat ? cat.id : '*');
    } else if (id === 'settings') {
      out = settingsRows();
    }
    s.items = out;
    if (s.itemSel >= out.length) s.itemSel = Math.max(0, out.length - 1);
  }

  function rebuild(id, resetItems) {
    var s = ui.st[id];
    buildCats(id);
    if (resetItems) { s.itemSel = 0; s.itemTop = 0; }
    buildItems(id);
  }

  /* ---------- rendering ---------- */
  function win(state, selKey, topKey, len, rows) {
    var sel = state[selKey], top = state[topKey];
    if (sel < top) top = sel;
    if (sel >= top + rows) top = sel - rows + 1;
    if (top > len - rows) top = len - rows;
    if (top < 0) top = 0;
    state[topKey] = top;
    return top;
  }

  function catRow(c, i, sel, foc) {
    return '<div class="row' + (sel ? ' sel' : '') + (sel && foc ? ' foc' : '') + (c.hidden ? ' dim' : '') +
      '" data-i="' + i + '"><span class="nm" dir="auto">' + esc(c.name) + '</span>' +
      (c.hidden ? '<span class="badge">hidden</span>' : '') + '</div>';
  }

  function itemRow(it, i, sel, foc, mixed) {
    var cls = 'row' + (sel ? ' sel' : '') + (sel && foc ? ' foc' : '');
    if (it.set) {
      return '<div class="' + cls + (it.set === 'info' ? ' info' : '') + '" data-i="' + i + '"><span class="nm">' +
        esc(it.n) + '</span><span class="val">' + esc(it.v) + '</span></div>';
    }
    return '<div class="' + cls + '" data-i="' + i + '">' +
      (it.i ? '<img src="' + esc(it.i) + '" onerror="this.style.visibility=\'hidden\'">' : '<span class="noimg"></span>') +
      '<span class="nm" dir="auto">' + esc(it.n) + '</span>' +
      (mixed ? '<span class="badge">' + TYPE_LABEL[it.t] + '</span>' : '') +
      (favIdx[favKey(it)] ? '<span class="star">&#9733;</span>' : '') + '</div>';
  }

  function viewItems() { return ui.sub ? ui.sub.items : ui.st[curTab()].items; }
  function viewState() { return ui.sub ? ui.sub : ui.st[curTab()]; }

  function render() {
    if (ui.screen !== 'main') return;
    var id = curTab(), s = ui.st[id], h = '', i, top, end, list, vs, cat, mixed, head;

    for (i = 0; i < TABS.length; i++) {
      h += '<div class="tab' + (i === ui.tab ? ' cur' : '') + (ui.zone === 'tabs' && i === ui.tab ? ' foc' : '') +
        '" data-tab="' + i + '">' + TABS[i].name + '</div>';
    }
    $('tabs').innerHTML = h;

    if (hasLeft(id)) document.body.classList.remove('noleft'); else document.body.classList.add('noleft');
    show($('searchBox'), id === 'search');
    $('searchBox').className = (id === 'search' ? '' : 'hidden') + (ui.zone === 'input' ? ' foc' : '');

    /* categories */
    $('catsHead').textContent = id === 'search' ? 'Search in' : (id === 'fav' ? 'Show' : 'Categories');
    h = '';
    top = win(s, 'catSel', 'catTop', s.cats.length, ROWS);
    end = Math.min(s.cats.length, top + ROWS);
    for (i = top; i < end; i++) h += catRow(s.cats[i], i, i === s.catSel, ui.zone === 'cats');
    $('cats').innerHTML = h;

    /* items */
    list = viewItems(); vs = viewState();
    cat = s.cats[s.catSel];
    mixed = !ui.sub && (id === 'fav' || id === 'search');
    if (ui.sub) head = ui.sub.title;
    else if (id === 'settings') head = 'Settings';
    else head = (cat ? cat.name : '') + (list.length ? '  ·  ' + list.length : '');
    $('itemsHead').textContent = head;

    h = '';
    if (!list.length) {
      h = '<div class="empty">' + esc(emptyText(id)) + '</div>';
    } else {
      top = win(vs, 'itemSel', 'itemTop', list.length, ROWS);
      end = Math.min(list.length, top + ROWS);
      for (i = top; i < end; i++) h += itemRow(list[i], i, i === vs.itemSel, ui.zone === 'items', mixed);
    }
    $('items').innerHTML = h;

    $('hint').innerHTML = hintText(id);
  }

  function emptyText(id) {
    if (ui.sub) return ui.sub.loading ? 'Loading episodes...' : 'No episodes found';
    if (isLib(id)) return waiters[id] ? 'Loading...' : (data[id] ? 'Nothing in this category' : 'Could not load. Open Settings > Reload channel lists.');
    if (id === 'fav') return 'No favorites yet. Press ' + (PC ? 'F' : 'the yellow button') + ' on any channel, movie or series to add it.';
    if (id === 'search') {
      if (waiters.live || waiters.vod || waiters.series) return 'Loading lists...';
      return $('q').value.length < 2 ? 'Type at least 2 letters to search' : 'No results';
    }
    return '';
  }

  function hintText(id) {
    var y = PC ? '<b>F</b>' : '<span class="k-y">&#9632; Yellow</span>', b = PC ? '<b>H</b>' : '<span class="k-b">&#9632; Blue</span>';
    var pg = PC ? '<b>PgUp / PgDn</b>' : '<b>CH +/-</b>', bk = PC ? '<b>Esc</b>' : '<b>Back</b>';
    if (ui.zone === 'cats' && isLib(id)) return '<b>OK</b> open  ·  ' + b + ' hide / un-hide category  ·  ' + pg + ' page';
    if (ui.zone === 'items' && id !== 'settings') return '<b>OK</b> ' + (ui.sub ? 'play' : 'open') + '  ·  ' + y + ' favorite  ·  ' + pg + ' page  ·  ' + bk;
    if (ui.zone === 'input') return '<b>OK</b> type with the keyboard  ·  <b>Down</b> filters and results';
    if (ui.zone === 'tabs') return '<b>Left / Right</b> switch section  ·  <b>Down</b> enter  ·  ' + bk + ' twice to exit' + (PC ? '  ·  <b>F11</b> full screen' : '');
    return '<b>OK</b> select  ·  ' + bk;
  }

  /* ---------- tabs ---------- */
  function switchTab(i) {
    if (i < 0 || i >= TABS.length) return;
    ui.tab = i; ui.sub = null;
    var id = curTab();
    rebuild(id, false);
    if (isLib(id) && !data[id]) {
      loadType(id, function (err) {
        if (err) toast(err);
        rebuild(id, true);
        if (id === 'live') attachLastList();
        render();
      });
    } else if (id === 'search') {
      loadAll(function () { if (curTab() === 'search') { rebuild('search', false); render(); } });
    }
    render();
  }

  function loadAll(cb) {
    var left = 3;
    function one() { left--; if (!left) cb(); }
    loadType('live', one); loadType('vod', one); loadType('series', one);
  }

  /* ---------- favorites / hidden ---------- */
  function toggleFav(it) {
    if (!it || it.set || it.t === 'episode') return;
    var k = favKey(it), i;
    if (favIdx[k]) {
      for (i = favs.length - 1; i >= 0; i--) if (favKey(favs[i]) === k) favs.splice(i, 1);
      toast('Removed from favorites');
    } else {
      favs.push({ t: it.t, id: it.id, n: it.n, c: it.c, i: it.i, x: it.x });
      toast('Added to favorites');
    }
    store.set('favs', favs);
    rebuildFavIdx();
  }

  function toggleHidden(id, cat) {
    if (!cat || cat.id === '*') return;
    if (hidden[id][cat.id]) { delete hidden[id][cat.id]; toast('Category is visible again'); }
    else { hidden[id][cat.id] = 1; toast(settings.showHidden ? 'Category hidden' : 'Category hidden. Un-hide it from Settings.'); }
    store.set('hidden', hidden);
    rebuild(id, true);
  }

  /* ---------- series ---------- */
  function openSeries(it) {
    var sub = { title: it.n, items: [], itemSel: 0, itemTop: 0, loading: true };
    ui.sub = sub; ui.zone = 'items'; render();
    api(account, 'get_series_info', '&series_id=' + encodeURIComponent(it.id), function (err, d) {
      if (ui.sub !== sub) return;
      sub.loading = false;
      if (err) { toast(err); render(); return; }
      var eps = d && d.episodes, seasons = [], k, i, j, list, e;
      if (eps) for (k in eps) if (eps.hasOwnProperty(k)) seasons.push(k);
      seasons.sort(function (a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0); });
      for (i = 0; i < seasons.length; i++) {
        list = toArr(eps[seasons[i]]);
        for (j = 0; j < list.length; j++) {
          e = list[j];
          if (!e || e.id == null) continue;
          sub.items.push({
            t: 'episode', id: e.id, x: e.container_extension || 'mp4', i: '',
            n: 'S' + seasons[i] + ' E' + (e.episode_num != null ? e.episode_num : (j + 1)) + '  ·  ' + (e.title || '')
          });
        }
      }
      render();
    });
  }

  /* ---------- settings actions ---------- */
  function doSetting(row) {
    if (row.set === 'autoLast') settings.autoLast = !settings.autoLast;
    else if (row.set === 'showHidden') settings.showHidden = !settings.showHidden;
    else if (row.set === 'fmt') settings.fmt = settings.fmt === 'ts' ? 'm3u8' : 'ts';
    else if (row.set === 'reload') {
      data = { live: null, vod: null, series: null };
      toast('Lists will reload when you open each section');
    } else if (row.set === 'logout') {
      store.set('account', null);
      data = { live: null, vod: null, series: null };
      account = null;
      showLogin('Logged out');
      return;
    } else return;
    store.set('settings', settings);
    rebuild('settings', false);
    render();
  }

  function activateItem() {
    var list = viewItems(), vs = viewState(), it = list[vs.itemSel];
    if (!it) return;
    if (it.set) return doSetting(it);
    if (it.t === 'series') return openSeries(it);
    startPlay(list, vs.itemSel);
  }

  /* ---------- player ---------- */
  var video = $('video');
  var player = { active: false, list: null, idx: 0, item: null, fmt: 'm3u8', triedAlt: false, osdTimer: null, posTimer: null, retry: 0 };

  function streamUrl(it, fmt) {
    var b = account.server, u = encodeURIComponent(account.username), p = encodeURIComponent(account.password);
    if (it.t === 'live') return b + '/live/' + u + '/' + p + '/' + it.id + '.' + fmt;
    if (it.t === 'vod') return b + '/movie/' + u + '/' + p + '/' + it.id + '.' + (it.x || 'mp4');
    return b + '/series/' + u + '/' + p + '/' + it.id + '.' + (it.x || 'mp4');
  }
  function fmtTime(s) {
    s = Math.max(0, Math.floor(s || 0));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x;
  }
  function pmsg(t) { $('pmsg').textContent = t || ''; }

  var hls = null, mts = null;
  function killEngines() {
    if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
    if (mts) { try { mts.pause(); mts.unload(); mts.detachMediaElement(); mts.destroy(); } catch (e2) {} mts = null; }
  }
  function setSrc() {
    var it = player.item, url = streamUrl(it, player.fmt), gen;
    pmsg('Loading...');
    killEngines();
    player.gen = gen = (player.gen || 0) + 1;
    try {
      if (it.t === 'live' && player.fmt === 'm3u8' && window.Hls && window.Hls.isSupported()) {
        hls = new window.Hls();
        hls.on(window.Hls.Events.ERROR, function (ev, d) { if (d && d.fatal && gen === player.gen) playErr(); });
        hls.loadSource(url);
        hls.attachMedia(video);
      } else if (it.t === 'live' && player.fmt === 'ts' && window.mpegts && window.mpegts.isSupported()) {
        mts = window.mpegts.createPlayer({ type: 'mpegts', isLive: true, url: url });
        mts.on(window.mpegts.Events.ERROR, function () { if (gen === player.gen) playErr(); });
        mts.attachMediaElement(video);
        mts.load();
      } else {
        video.src = url;
        video.load();
      }
      var pr = video.play();
      if (pr && pr['catch']) pr['catch'](function () {});
    } catch (e) {}
  }

  function loadIdx(idx) {
    var it = player.list[idx];
    if (!it) return;
    savePos();
    player.idx = idx; player.item = it; player.triedAlt = false; player.retry = 0;
    player.fmt = settings.fmt === 'ts' ? 'ts' : 'm3u8';
    if (it.t === 'live') store.set('last', { t: it.t, id: it.id, n: it.n, c: it.c, i: it.i, x: it.x });
    setSrc();
    showOsd();
  }

  function startPlay(list, idx) {
    player.active = true; player.list = list;
    ui.screen = 'player';
    show($('main'), false); show($('player'), true);
    clearInterval(player.posTimer);
    player.posTimer = setInterval(savePos, 10000);
    loadIdx(idx);
  }

  function stopPlay() {
    savePos();
    player.active = false;
    clearInterval(player.posTimer); clearTimeout(player.osdTimer);
    killEngines();
    try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) {}
    pmsg('');
    show($('player'), false); show($('main'), true);
    ui.screen = 'main';
    if (player.list === viewItems()) viewState().itemSel = player.idx;
    render();
  }

  function posKey(it) { return it.t + ':' + it.id; }
  function savePos() {
    var it = player.item, k, keys, i;
    if (!player.active || !it || it.t === 'live') return;
    if (!(video.currentTime > 0)) return;
    positions[posKey(it)] = { s: Math.floor(video.currentTime), at: Date.now() };
    keys = [];
    for (k in positions) if (positions.hasOwnProperty(k)) keys.push(k);
    if (keys.length > 150) {
      keys.sort(function (a, b) { return positions[a].at - positions[b].at; });
      for (i = 0; i < keys.length - 150; i++) delete positions[keys[i]];
    }
    store.set('pos', positions);
  }

  function updateOsd() {
    var it = player.item, live, d, c;
    if (!it) return;
    live = it.t === 'live';
    $('osdTitle').innerHTML = esc(it.n) + (favIdx[favKey(it)] ? ' <span class="star">&#9733;</span>' : '');
    if (live) {
      $('osdSub').textContent = (player.idx + 1) + ' / ' + player.list.length;
      $('osdHint').textContent = PC ? 'Up / Down  change channel   ·   F  favorite   ·   V  open in VLC   ·   Esc  list'
        : 'Up / Down or CH +/-  change channel   ·   Yellow  favorite   ·   Back  list';
      show($('bar'), false);
    } else {
      d = video.duration; c = video.currentTime || 0;
      $('osdSub').textContent = fmtTime(c) + (d && isFinite(d) ? ' / ' + fmtTime(d) : '') + (video.paused ? '   ·   Paused' : '');
      $('osdHint').textContent = PC ? 'Enter / Space  play / pause   ·   Left / Right  30 sec   ·   V  open in VLC   ·   Esc  list'
        : 'OK  play / pause   ·   Left / Right  30 sec   ·   Back  list';
      show($('bar'), !!(d && isFinite(d)));
      if (d && isFinite(d)) $('barFill').style.width = Math.min(100, c / d * 100) + '%';
    }
  }
  function showOsd(keep) {
    updateOsd();
    show($('osd'), true);
    clearTimeout(player.osdTimer);
    if (!keep) player.osdTimer = setTimeout(function () { show($('osd'), false); }, 4500);
  }

  function zap(dir) {
    var n = player.list.length, j = player.idx, c;
    for (c = 0; c < n; c++) {
      j = (j + dir + n) % n;
      if (player.list[j].t === player.item.t) { if (j !== player.idx) loadIdx(j); return; }
    }
  }
  function seek(sec) {
    var d = video.duration, t = (video.currentTime || 0) + sec;
    if (d && isFinite(d)) t = Math.min(d - 2, t);
    try { video.currentTime = Math.max(0, t); } catch (e) {}
    showOsd();
  }
  function togglePause() {
    if (video.paused) { var pr = video.play(); if (pr && pr['catch']) pr['catch'](function () {}); showOsd(); }
    else { video.pause(); showOsd(true); }
  }

  video.addEventListener('error', function () { if (!hls && !mts) playErr(); });
  function playErr() {
    if (!player.active || !player.item) return;
    if (player.item.t === 'live' && !player.triedAlt) {
      player.triedAlt = true;
      player.fmt = player.fmt === 'ts' ? 'm3u8' : 'ts';
      setSrc();
      return;
    }
    killEngines();
    pmsg(player.item.t === 'live' ? 'This channel is not working right now' : (PC ? 'Cannot play this video here. Press V to open it in VLC.' : 'Cannot play this video on the TV'));
    showOsd(true);
  }
  function openVlc() {
    if (!PC || !window.pcBridge || !player.item) return;
    var it = player.item;
    try { video.pause(); } catch (e) {}
    window.pcBridge.openInVlc(streamUrl(it, it.t === 'live' ? 'ts' : player.fmt)).then(function (ok) {
      toast(ok ? 'Opened in VLC' : 'VLC was not found on this PC');
    });
  }
  video.addEventListener('playing', function () {
    if (!player.active) return;
    pmsg(''); player.retry = 0;
    if (player.item && player.item.t === 'live' && player.triedAlt && settings.fmt !== player.fmt) {
      settings.fmt = player.fmt; store.set('settings', settings);
    }
  });
  video.addEventListener('waiting', function () { if (player.active) pmsg('Buffering...'); });
  video.addEventListener('loadedmetadata', function () {
    var it = player.item, p;
    if (!player.active || !it || it.t === 'live') return;
    p = positions[posKey(it)];
    if (p && p.s > 60 && (!isFinite(video.duration) || p.s < video.duration - 60)) {
      try { video.currentTime = p.s; toast('Resumed from ' + fmtTime(p.s)); } catch (e) {}
    }
  });
  video.addEventListener('timeupdate', function () {
    if (player.active && !$('osd').classList.contains('hidden')) updateOsd();
  });
  video.addEventListener('ended', function () {
    var it = player.item;
    if (!player.active || !it) return;
    if (it.t === 'live') {
      if (player.retry < 3) { player.retry++; setTimeout(function () { if (player.active && player.item === it) setSrc(); }, 1500); }
      return;
    }
    delete positions[posKey(it)]; store.set('pos', positions);
    if (it.t === 'episode' && player.idx < player.list.length - 1) loadIdx(player.idx + 1);
    else stopPlay();
  });

  function onKeyPlayer(k) {
    var it = player.item, live = it && it.t === 'live';
    if (k === K.BACK || k === K.ESC || k === K.STOP) { stopPlay(); return true; }
    if (k === K.YELLOW) { toggleFav(it); showOsd(); return true; }
    if (k === 86) { openVlc(); return true; }
    if (live) {
      if (k === K.UP || k === K.CHUP) { zap(1); return true; }
      if (k === K.DOWN || k === K.CHDN) { zap(-1); return true; }
      if (k === K.OK) { showOsd(); return true; }
      return false;
    }
    if (k === K.OK || k === K.PLAY || k === K.PAUSE) { togglePause(); return true; }
    if (k === K.LEFT) { seek(-30); return true; }
    if (k === K.RIGHT) { seek(30); return true; }
    if (k === K.RW) { seek(-120); return true; }
    if (k === K.FF) { seek(120); return true; }
    if (k === K.CHUP && it.t === 'episode') { zap(1); return true; }
    if (k === K.CHDN && it.t === 'episode') { zap(-1); return true; }
    if (k === K.UP || k === K.DOWN) { showOsd(); return true; }
    return false;
  }

  /* When the app auto-opens the last channel before the lists have loaded,
     hook the full channel list in afterwards so channel up/down works. */
  function attachLastList() {
    var d = data.live, it = player.item, list, i;
    if (!d || !player.active || !it || it.t !== 'live' || player.list.length !== 1) return;
    list = d.byCat[it.c] || d.items;
    for (i = 0; i < list.length; i++) if (list[i].id === it.id) { player.list = list; player.idx = i; player.item = list[i]; return; }
  }

  /* ---------- main key handling ---------- */
  function moveSel(state, key, len, d) {
    var v = state[key] + d;
    if (v < 0) v = 0;
    if (v > len - 1) v = len - 1;
    if (v === state[key]) return false;
    state[key] = v; return true;
  }

  function enterBody() {
    var id = curTab();
    if (id === 'search') ui.zone = 'input';
    else if (!hasLeft(id) || ui.sub) ui.zone = 'items';
    else ui.zone = 'cats';
  }

  function onKeyMain(k, e) {
    var id = curTab(), s = ui.st[id], q = $('q'), vs, list, page;

    if (document.activeElement === q) {
      if (k === K.OK) { q.blur(); ui.zone = s.items.length ? 'items' : 'input'; render(); return true; }
      if (k === K.BACK || k === K.ESC) { q.blur(); render(); return true; }
      if (k === K.DOWN) { q.blur(); ui.zone = 'cats'; render(); return true; }
      return false;
    }

    if (ui.zone === 'tabs') {
      if (k === K.LEFT) { switchTab(ui.tab - 1); return true; }
      if (k === K.RIGHT) { switchTab(ui.tab + 1); return true; }
      if (k === K.DOWN || k === K.OK) { enterBody(); render(); return true; }
      if (k === K.BACK || k === K.ESC) {
        if (Date.now() - ui.backAt < 2500) { try { window.close(); } catch (er) {} }
        else { ui.backAt = Date.now(); toast('Press ' + (PC ? 'Esc' : 'Back') + ' again to exit'); }
        return true;
      }
      return false;
    }

    if (ui.zone === 'input') {
      if (k === K.OK) { q.focus(); return true; }
      if (k === K.UP || k === K.BACK || k === K.ESC) { ui.zone = 'tabs'; render(); return true; }
      if (k === K.DOWN) { ui.zone = 'cats'; render(); return true; }
      if (k === K.RIGHT && s.items.length) { ui.zone = 'items'; render(); return true; }
      return false;
    }

    if (ui.zone === 'cats') {
      page = k === K.CHUP ? -ROWS : (k === K.CHDN ? ROWS : 0);
      if (k === K.UP || k === K.DOWN || page) {
        if (k === K.UP && s.catSel === 0) { ui.zone = id === 'search' ? 'input' : 'tabs'; render(); return true; }
        if (moveSel(s, 'catSel', s.cats.length, page || (k === K.UP ? -1 : 1))) { s.itemSel = 0; s.itemTop = 0; buildItems(id); }
        render(); return true;
      }
      if (k === K.RIGHT || k === K.OK) { if (s.items.length) { ui.zone = 'items'; render(); } return true; }
      if (k === K.BLUE && isLib(id)) { toggleHidden(id, s.cats[s.catSel]); render(); return true; }
      if (k === K.BACK || k === K.ESC) { ui.zone = 'tabs'; render(); return true; }
      return false;
    }

    /* items */
    vs = viewState(); list = viewItems();
    page = k === K.CHUP ? -ROWS : (k === K.CHDN ? ROWS : 0);
    if (k === K.UP || k === K.DOWN || page) {
      if (k === K.UP && vs.itemSel === 0) { if (!ui.sub) ui.zone = 'tabs'; render(); return true; }
      moveSel(vs, 'itemSel', list.length, page || (k === K.UP ? -1 : 1));
      render(); return true;
    }
    if (k === K.OK) { activateItem(); return true; }
    if (k === K.YELLOW) { toggleFav(list[vs.itemSel]); if (id === 'fav' && !ui.sub) buildItems('fav'); if (!viewItems().length) ui.zone = 'cats'; render(); return true; }
    if (k === K.LEFT || k === K.BACK || k === K.ESC) {
      if (ui.sub) ui.sub = null;
      else ui.zone = hasLeft(id) ? 'cats' : 'tabs';
      render(); return true;
    }
    return false;
  }

  /* ---------- login ---------- */
  var L_INPUTS = ['fServer', 'fUser', 'fPass'];
  function renderLogin() {
    var f = document.querySelectorAll('#loginBox .field'), i;
    for (i = 0; i < f.length; i++) {
      if (i === ui.lsel) f[i].classList.add('foc'); else f[i].classList.remove('foc');
    }
  }
  function loginMsg(t, err) { var m = $('loginMsg'); m.textContent = t; m.className = err ? 'err' : ''; }
  function showLogin(msg, err) {
    ui.screen = 'login';
    show($('main'), false); show($('player'), false); show($('login'), true);
    var saved = store.get('lastLogin', null) || {};
    if (!$('fServer').value) $('fServer').value = saved.server || '';
    if (!$('fUser').value) $('fUser').value = saved.username || '';
    loginMsg(msg || 'Enter your subscription details', err);
    renderLogin();
  }
  function connect(acc, fromSaved) {
    if (!acc.server || !acc.username || !acc.password) { showLogin('Please fill in server, username and password', true); return; }
    if (ui.screen === 'login') loginMsg('Connecting...');
    api(acc, '', '', function (err, d) {
      var u = d && d.user_info, exp;
      if (err || !u || String(u.auth) !== '1') {
        if (fromSaved) { $('fServer').value = acc.server; $('fUser').value = acc.username; $('fPass').value = acc.password; }
        showLogin(err || 'Wrong username or password, or the subscription has expired', true);
        return;
      }
      account = acc;
      store.set('account', acc);
      store.set('lastLogin', { server: acc.server, username: acc.username });
      exp = parseInt(u.exp_date, 10);
      accountInfo = 'Account: ' + acc.username + (exp ? '  ·  valid until ' + new Date(exp * 1000).toISOString().slice(0, 10) : '');
      enterMain();
    });
  }
  function submitLogin() {
    connect({ server: normServer($('fServer').value), username: $('fUser').value.replace(/^\s+|\s+$/g, ''), password: $('fPass').value }, false);
  }
  function onKeyLogin(k) {
    var a = document.activeElement, isInput = a && a.tagName === 'INPUT';
    if (isInput) {
      if (k === K.OK) { a.blur(); ui.lsel = Math.min(3, ui.lsel + 1); renderLogin(); return true; }
      if (k === K.BACK || k === K.ESC) { a.blur(); return true; }
      if (k === K.UP || k === K.DOWN) { a.blur(); }
      else return false;
    }
    if (k === K.UP) { ui.lsel = Math.max(0, ui.lsel - 1); renderLogin(); return true; }
    if (k === K.DOWN) { ui.lsel = Math.min(3, ui.lsel + 1); renderLogin(); return true; }
    if (k === K.OK) { if (ui.lsel < 3) $(L_INPUTS[ui.lsel]).focus(); else submitLogin(); return true; }
    return false;
  }

  function enterMain() {
    var last;
    ui.screen = 'main'; ui.zone = 'tabs'; ui.sub = null;
    show($('login'), false); show($('player'), false); show($('main'), true);
    switchTab(0);
    last = store.get('last', null);
    if (settings.autoLast && last && last.t === 'live') startPlay([last], 0);
  }

  /* ---------- events ---------- */
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode, used = false, tg = e.target;
    if (PC && !(tg && tg.tagName === 'INPUT')) {
      if (k === 8) k = K.BACK; else if (k === 70) k = K.YELLOW; else if (k === 72) k = K.BLUE; else if (k === 32) k = K.PAUSE;
    }
    if (ui.screen === 'player') used = onKeyPlayer(k);
    else if (ui.screen === 'main') used = onKeyMain(k, e);
    else used = onKeyLogin(k);
    if (used) e.preventDefault();
  });

  var searchTimer = null;
  $('q').addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      var s = ui.st.search; s.itemSel = 0; s.itemTop = 0;
      buildItems('search'); render();
    }, 400);
  });
  $('q').addEventListener('focus', function () { ui.zone = 'input'; $('searchBox').classList.add('foc'); });

  /* pointer (Magic Remote / mouse) support */
  function rowIndex(e, attr) {
    var el = e.target;
    while (el && el !== document.body) {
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
    var i = rowIndex(e, 'data-i'), id = curTab(), s = ui.st[id]; if (i < 0) return;
    ui.sub = null; ui.zone = 'cats';
    if (s.catSel !== i) { s.catSel = i; s.itemSel = 0; s.itemTop = 0; buildItems(id); }
    render();
  });
  $('items').addEventListener('click', function (e) {
    var i = rowIndex(e, 'data-i'), vs = viewState(); if (i < 0) return;
    ui.zone = 'items';
    if (vs.itemSel === i) activateItem(); else { vs.itemSel = i; render(); }
  });
  function wheel(zone) {
    return function (e) {
      var id = curTab(), s = ui.st[id], d = e.deltaY > 0 ? 3 : -3;
      if (zone === 'cats') { if (moveSel(s, 'catSel', s.cats.length, d)) { s.itemSel = 0; s.itemTop = 0; buildItems(id); } }
      else moveSel(viewState(), 'itemSel', viewItems().length, d);
      render();
    };
  }
  $('cats').addEventListener('wheel', wheel('cats'));
  $('items').addEventListener('wheel', wheel('items'));
  $('loginBox').addEventListener('click', function (e) {
    var i = rowIndex(e, 'data-l'); if (i < 0) return;
    ui.lsel = i; renderLogin();
    if (i === 3) submitLogin();
  });
  $('player').addEventListener('click', function () { if (player.active) showOsd(); });

  /* ---------- start ---------- */
  function init() {
    var cfg = /[?&]test=1/.test(location.search) ? {} : (window.IPTV_CONFIG || {}), saved = store.get('account', null);
    if (!saved && cfg.server && cfg.username && cfg.password) {
      saved = { server: normServer(cfg.server), username: cfg.username, password: cfg.password };
    }
    if (saved && saved.server) { showLogin('Connecting...'); connect(saved, true); }
    else showLogin();
  }
  init();
})();
