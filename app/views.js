/* View model and rendering for the main screen: tabs, categories, list / grid,
   details, the EPG strip and the hint bar. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV, $ = A.$, esc = A.esc, show = A.show, setHtml = A.setHtml, P = A.plat, ui = A.ui;
  var TYPE_LABEL = { live: T('Live'), vod: T('Movie'), series: T('Series'), episode: T('Episode') };
  var V = A.V = {};

  function curTab() { return A.TABS[ui.tab].id; }
  function isLib(id) { return id === 'live' || id === 'vod' || id === 'series'; }
  function subKind() { return ui.sub ? ui.sub.kind : ''; }
  function kidTab(id) { return id === 'kshows' || id === 'kcont'; }
  /* kid screens use fewer, larger posters */
  /* 7 posters per row in 3 rows (userCols() is 0 then), unless the user chose fewer (P.gridCols):
     6, 5 and 4 per row show 2 rows, 3 per row shows 1. The CSS classes c6..c3 match. */
  function userCols() { var P2 = A.plat, c = A.settings.cols || P2.gridDefault || 0; return P2.gridCols && P2.gridCols.indexOf(c) >= 0 && c < 7 ? c : 0; }
  function cols(id) { return kidTab(id || curTab()) ? 5 : (userCols() || 7); }
  function grows(id) { var c = userCols(); return kidTab(id || curTab()) ? 2 : !c ? 3 : c > 3 ? 2 : 1; }
  V.userCols = userCols;
  V.cols = cols; V.grows = grows; V.kidTab = kidTab;
  function hasLeft(id) { var k = subKind(); return k ? k === 'episodes' : (id !== 'settings' && (id !== 'dl' || !A.offline && !A.isKid()) && id !== 'kswitch' && !kidTab(id)); }
  function anyHidden(type) { var h = A.user.hidden[type], k; for (k in h) if (h.hasOwnProperty(k)) return true; return false; }
  function viewState() { return ui.sub ? ui.sub : ui.st[curTab()]; }
  function viewItems() { return viewState().items; }
  function catState() { return ui.sub && ui.sub.cats ? ui.sub : ui.st[curTab()]; }
  /* posters for movies and series, and for search / favorites unless filtered to live TV */
  function gridOn(id) {
    var s, c;
    if (kidTab(id)) return !ui.sub;
    if (id === 'dl') return !ui.sub;
    if (ui.sub || !A.settings.grid) return false;
    if (id === 'vod' || id === 'series') return true;
    if (id !== 'search' && id !== 'fav') return false;
    s = ui.st[id]; c = s.cats[s.catSel];
    return !c || c.id !== 'live';
  }
  function epgOn(id) { return !ui.sub && id === 'live' && A.isXtream(); }
  function rowsFor(id) {
    if (subKind() === 'episodes' && ui.sub.info) return 7;
    return epgOn(id) ? 8 : 9;
  }
  V.curTab = curTab; V.isLib = isLib; V.hasLeft = hasLeft; V.viewState = viewState; V.viewItems = viewItems;
  V.catState = catState; V.gridOn = gridOn; V.rowsFor = rowsFor;
  V.query = function () { return A.trim($('q').value).toLowerCase(); };

  /* ---------- view model ---------- */
  function buildCats(id) {
    var s = ui.st[id], out = [], i, d, h;
    if (isLib(id)) {
      out.push({ id: '*', name: T('All') });
      d = A.data[id];
      if (d) for (i = 0; i < d.cats.length; i++) {
        h = !!A.user.hidden[id][d.cats[i].id];
        if (h && !A.settings.showHidden) continue;
        out.push({ id: d.cats[i].id, name: d.cats[i].name, hidden: h });
      }
    } else if (id === 'fav') {
      out = [{ id: '*', name: T('All favorites') }, { id: 'recent', name: T('Recently watched') }, { id: 'live', name: T('Live TV') },
             { id: 'vod', name: T('Movies') }, { id: 'series', name: T('Series') }];
    } else if (id === 'dl' && A.dlCats) {
      out = A.dlCats();
    } else if (id === 'search') {
      out = [{ id: '*', name: T('All') }, { id: 'live', name: T('Live TV') }, { id: 'vod', name: T('Movies') }, { id: 'series', name: T('Series') }];
    }
    s.cats = out;
    if (s.catSel >= out.length) s.catSel = Math.max(0, out.length - 1);
  }

  /* both names in the label, so it can be found from either language */
  var LANG_ROW = { set: 'lang', n: 'Language  ·  \u0627\u0644\u0644\u063a\u0629', v: A.rtl ? '\u0627\u0644\u0639\u0631\u0628\u064a\u0629' : 'English' };
  function settingsRows() {
    var S = A.settings, rows;
    /* a profile that may not change settings: its own profile and the way out, nothing else */
    if (!A.canManage()) {
      rows = [{ set: 'profiles', n: T('My profile (name, PIN)'), v: A.profile.name }];
      if (A.profiles.list.length > 1) rows.push({ set: 'switchProf', n: T('Switch profile'), v: '' });
      rows.push({ set: 'info', n: T('Other settings are managed by ') + A.mainProfile().name + '.', v: '' });
      rows.push(LANG_ROW);
      return rows;
    }
    rows = [
      { set: 'autoLast', n: T('Open the last channel when the app starts'), v: S.autoLast ? T('On') : T('Off') },
      { set: 'autoResume', n: T('Continue the movie or episode that was playing when the app closed'), v: S.autoResume ? T('On') : T('Off') },
      { set: 'grid', n: T('Movies and series view'), v: S.grid ? T('Posters') : T('List') },
      { set: 'motion', n: T('Animations'), v: S.motion ? T('On') : T('Off') },
      { set: 'showHidden', n: T('Show hidden categories (to un-hide them)'), v: S.showHidden ? T('On') : T('Off') }
    ];
    if (A.plat.seekPreview) rows.push({ set: 'pvStream', n: T('Preview picture on the play bar for streamed movies'), v: S.pvStream ? T('On') : T('Off') });
    if (A.plat.gridCols) rows.splice(3, 0, { set: 'cols', n: T('Posters per row'), v: String(userCols() || 7) });
    if (A.plat.textSizes) rows.splice(3, 0, { set: 'text', n: T('Text size'), v: [T('Normal'), T('Large'), T('Extra large')][S.text || 0] });
    if (A.isXtream()) rows.push({ set: 'fmt', n: T('Live stream format'), v: S.fmt === 'ts' ? 'MPEG-TS' : 'HLS' });
    rows.push({ set: 'reload', n: T('Reload channel lists from the server'), v: '' });
    if (A.dlSettings) A.dlSettings(rows);
    if (A.remoteSettings) A.remoteSettings(rows);
    if (A.updateSettings) A.updateSettings(rows);
    rows.push({ set: 'accounts', n: T('Accounts and playlists'), v: A.accounts.length + T(' saved') });
    rows.push({ set: 'profiles', n: A.isMain() ? T('Profiles (roles, PINs, kid profile, screen time)') : T('My profile (name, PIN)'), v: A.profile.name });
    if (A.profiles.list.length > 1) rows.push({ set: 'switchProf', n: T('Switch profile'), v: '' });
    rows.push(LANG_ROW);
    rows.push({ set: 'info', n: A.accountInfo, v: '' });
    return rows;
  }

  function searchItems(catId) {
    var q = V.query(), out = [], types = ['live', 'vod', 'series'], t, i, arr, it;
    if (q.length < 2) return out;
    for (t = 0; t < types.length; t++) {
      if (catId !== '*' && catId !== types[t]) continue;
      if (!A.data[types[t]]) continue;
      arr = A.data[types[t]].items;
      for (i = 0; i < arr.length; i++) {
        it = arr[i];
        if (it.l === undefined) it.l = it.n.toLowerCase();
        if (it.l.indexOf(q) >= 0) { out.push(it); if (out.length >= 500) return out; }
      }
    }
    return out;
  }

  function buildItems(id) {
    var s = ui.st[id], cat = s.cats[s.catSel], out = [], i, d, hid, f = A.user.favs;
    if (isLib(id)) {
      d = A.data[id];
      if (d && cat) {
        if (cat.id !== '*') out = d.byCat[cat.id] || [];
        else if (A.settings.showHidden || !anyHidden(id)) out = d.items;
        else { hid = A.user.hidden[id]; for (i = 0; i < d.items.length; i++) if (!hid[d.items[i].c]) out.push(d.items[i]); }
      }
    } else if (id === 'fav') {
      if (cat && cat.id === 'recent') out = A.user.recent.slice(0);
      else for (i = 0; i < f.length; i++) if (!cat || cat.id === '*' || cat.id === f[i].t) out.push(f[i]);
    } else if (id === 'search') {
      out = searchItems(cat ? cat.id : '*');
    } else if (id === 'settings') {
      out = settingsRows();
    } else if (id === 'kshows') {
      out = A.kidItems();
    } else if (id === 'kcont') {
      out = A.user.recent.slice(0);
    } else if (id === 'dl' && A.dlRows) {
      out = A.dlRows(cat ? cat.id : '*');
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
  V.buildCats = buildCats; V.buildItems = buildItems; V.rebuild = rebuild;

  /* ---------- sub views: episodes, movie details, accounts ---------- */
  V.buildSubItems = function (sub) {
    var cat = sub.cats[sub.catSel], out = [], i;
    for (i = 0; i < sub.all.length; i++) if (!cat || cat.id === '*' || sub.all[i].se === cat.id) out.push(sub.all[i]);
    sub.items = out;
    if (sub.itemSel >= out.length) sub.itemSel = Math.max(0, out.length - 1);
  };
  V.detailButtons = function (sub) {
    var p = A.user.pos[A.itemKey(sub.item)], out = [];
    if (p && p.s > A.RESUME_MIN) out.push({ act: 'resume', n: T('Resume from ') + A.fmtTime(p.s) });
    out.push({ act: 'play', n: out.length ? T('Play from the start') : T('Play') });
    out.push({ act: 'fav', n: A.favIdx[A.itemKey(sub.item)] ? T('Remove from favorites') : T('Add to favorites') });
    if (A.canMarkKids()) out.push({ act: 'kid', n: A.kidLabel(sub.item) });
    if (A.dlButton) A.dlButton(sub, out);
    /* last: it appears when the details arrive, and must not move the buttons already there */
    if (A.canTrailer(sub.info)) out.push({ act: 'trailer', n: T('Trailer') });
    sub.items = out;
    if (sub.itemSel >= out.length) sub.itemSel = out.length - 1;
  };
  V.accountRows = function (sub) {
    var out = [], i, a;
    for (i = 0; i < A.accounts.length; i++) {
      a = A.accounts[i];
      out.push({ set: 'acc', acc: a, n: a.name, v: a === A.account ? T('Active') : (a.kind === 'm3u' ? T('Playlist') : 'Xtream') });
    }
    out.push({ set: 'addAcc', n: T('Add another account or playlist'), v: '' });
    out.push({ set: 'delAcc', n: T('Remove the active one from this device (log out)'), v: '' });
    sub.items = out;
    if (sub.itemSel >= out.length) sub.itemSel = out.length - 1;
  };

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
  function winGrid(vs, len) {
    var COLS = cols(), GROWS = grows();
    var selRow = Math.floor(vs.itemSel / COLS), topRow = Math.floor(vs.itemTop / COLS), rows = Math.ceil(len / COLS);
    if (selRow < topRow) topRow = selRow;
    if (selRow >= topRow + GROWS) topRow = selRow - GROWS + 1;
    if (topRow > rows - GROWS) topRow = rows - GROWS;
    if (topRow < 0) topRow = 0;
    vs.itemTop = topRow * COLS;
    return vs.itemTop;
  }

  function catRow(c, i, sel, foc, type) {
    return '<div class="row' + (sel ? ' sel' : '') + (sel && foc ? ' foc' : '') + (c.hidden ? ' dim' : '') +
      '" data-i="' + i + '"><span class="nm" dir="auto">' + esc(c.name) + '</span>' +
      (c.hidden ? T('<span class="badge">hidden</span>') : '') +
      (type && c.id !== '*' && A.canMarkKids() ? '<span class="kidb' + (A.kidCatMarked(type, c.id) ? ' on' : '') + T('" data-kid="1" title="Kid profile: whole category">&#9786;</span>') : '') + '</div>';
  }
  function itemRow(it, i, mixed, nums) {
    var img = A.imgUrl(it.i), ep = false;
    if (it.set || it.act) {
      return '<div class="row' + (it.set === 'info' ? ' info' : '') + '" data-i="' + i + '"><span class="nm" dir="auto">' +
        esc(it.n) + '</span><span class="val">' + esc(it.v || '') + '</span></div>';
    }
    if (it.t === 'episode' && ui.sub && ui.sub.thumbs) { ep = true; img = A.imgUrl(it.th); }
    return '<div class="row' + (ep ? ' ep' : '') + '" data-i="' + i + '">' +
      (nums && it.m ? '<span class="no">' + esc(it.m) + '</span>' : '') +
      (img ? '<img src="' + esc(img) + '">' : '<span class="noimg"></span>') +
      '<span class="nm" dir="auto">' + esc(it.st && mixed ? it.st + '  ·  ' + it.n : it.n) + '</span>' +
      (mixed ? '<span class="badge">' + TYPE_LABEL[it.t] + '</span>' : '') +
      (it.t === 'episode' || A.isKid() ? '' : '<span class="favb' + (A.isFav(it) ? ' on star' : '') + T('" data-fav="1" title="Favorite">&#9733;</span>') + (A.canMarkKids() ? '<span class="kidb' + (A.kidMarked(it) ? ' on' : '') + T('" data-kid="1" title="Kid profile">&#9786;</span>') : '') + '') +
      (it.t === 'episode' && it.d && ui.sub ? '<span class="edur">' + esc(it.d) + '</span>' : '') +
      (A.dlMark ? A.dlMark(it) : '') + '</div>';
  }
  function cell(it, i, mixed) {
    var img = A.imgUrl(it.i);
    if (it.dl && A.dlCell) return A.dlCell(it, i);
    return '<div class="cell" data-i="' + i + '"><div class="ph' + (it.t === 'live' ? ' logo' : '') + '">' +
      (img && it.t === 'live' ? '' : '<span class="phname" dir="auto">' + esc(it.n) + '</span>') +      /* shows until the poster has arrived */
      (img ? '<img decoding="async" src="' + esc(img) + '">' : '') +
      (it.r ? '<span class="rate">&#9733; ' + esc(it.r) + '</span>' : '') +
      (A.isKid() ? '' : '<span class="favb' + (A.isFav(it) ? ' on cstar' : '') + T('" data-fav="1" title="Favorite">&#9733;</span>') + (A.canMarkKids() ? '<span class="kidb' + (A.kidMarked(it) ? ' on' : '') + T('" data-kid="1" title="Kid profile">&#9786;</span>') : '') + '') +
      (mixed ? '<span class="ctype">' + TYPE_LABEL[it.t] + '</span>' : '') +
      '</div><div class="ct" dir="auto">' + esc(it.st ? it.st + '  ·  ' + it.n : it.n) + '</div></div>';
  }

  function metaLine(info) {
    var p = [];
    if (info.year) p.push(esc(info.year));
    if (info.dur) p.push(esc(info.dur));
    if (info.rating && parseFloat(info.rating) > 0) p.push('&#9733; ' + esc(info.rating));
    if (info.genre) p.push(esc(info.genre));
    return p.join('  ·  ');
  }
  function detailHtml(sub) {
    var info = sub.info || {}, img = info.img || A.imgUrl(sub.item.i), h, i, b;
    h = '<div class="detail"><div class="dposter">' + (img ? '<img src="' + esc(img) + '">' : '') + '</div><div class="dbody">' +
      '<div class="dtitle" dir="auto">' + esc(sub.item.n) + '</div>' +
      '<div class="dmeta">' + (sub.loading ? T('Loading details...') : metaLine(info)) + '</div>' +
      '<div class="dplot" dir="auto">' + esc(info.plot || '') + '</div>' +
      '<div class="dcast" dir="auto">' + (info.director ? T('Director: ') + esc(info.director) + '<br>' : '') + (info.cast ? T('Cast: ') + esc(info.cast) : '') + '</div>' +
      '<div class="dbtns">';
    for (i = 0; i < sub.items.length; i++) {
      b = i === sub.itemSel;
      h += '<div class="dbtn' + (b ? ' sel' : '') + (b && ui.zone === 'items' ? ' foc' : '') + '" data-i="' + i + '">' + esc(sub.items[i].n) + '</div>';
    }
    return h + '</div></div></div>';
  }

  function emptyText(id) {
    var k = subKind(), w;
    if (k === 'episodes') return ui.sub.loading ? T('Loading episodes...') : T('No episodes found');
    if (id === 'kshows') return T('Nothing here yet. A parent can add shows from their own profile.');
    if (id === 'kcont') return T('Nothing watched yet.');
    if (id === 'dl') return T('No downloads yet. Use Download on a movie or an episode.');
    if (isLib(id)) return A.loading(id) ? T('Loading...') : (A.data[id] ? T('Nothing in this category') : T('Could not load. Open Settings > Reload channel lists.'));
    if (id === 'fav') {
      if (ui.st.fav.cats[ui.st.fav.catSel] && ui.st.fav.cats[ui.st.fav.catSel].id === 'recent') return T('Nothing watched yet.');
      return T('No favorites yet. ') + P.favHelp;
    }
    if (id === 'search') {
      w = A.loading('live') || A.loading('vod') || A.loading('series');
      if (V.query().length < 2) return T('Type at least 2 letters to search');
      return w ? T('Loading lists...') : T('No results');
    }
    return '';
  }

  function hintText(id) {
    var L = P.label, k = subKind();
    var y = L.fav ? '<b>' + L.fav + '</b>' : T('<span class="k-y">&#9632; Yellow</span>');
    var b = L.hide ? '<b>' + L.hide + '</b>' : T('<span class="k-b">&#9632; Blue</span>');
    var pg = '<b>' + L.page + '</b>', bk = '<b>' + L.back + '</b>', ok = '<b>OK</b>', left;
    var kd = A.canMarkKids() ? '  ·  ' + (L.kid ? '<b>' + L.kid + '</b>' : T('<span class="k-g">&#9632; Green</span>')) + T(' kid profile') : '';
    if (A.isKid()) {
      left = A.timeLeft();
      return ok + T(' watch') + (left === Infinity ? '' : T('  ·  Time left today: <b>') + Math.max(0, Math.ceil(left / 60)) + T(' min</b>'));
    }
    if (id === 'dl' && A.dlHint) return A.dlHint();
    if (k === 'detail') return ok + T(' select  ·  <b>Left / Right</b> choose  ·  ') + y + T(' favorite') + kd + '  ·  ' + bk;
    if (k === 'accounts') return ok + T(' switch / select  ·  ') + bk;
    if (k === 'episodes' && A.canTrailer(ui.sub.info)) kd += '  ·  ' + (L.trailer ? '<b>' + L.trailer + '</b>' : T('<span class="k-r">&#9632; Red</span>')) + T(' trailer');
    if (ui.zone === 'cats' && k === 'episodes') return ok + T(' open season  ·  ') + bk;
    if (ui.zone === 'cats' && isLib(id)) return ok + T(' open  ·  ') + b + T(' hide / un-hide category') + kd + '  ·  ' + pg + T(' page');
    if (ui.zone === 'items' && id === 'live' && !k) return ok + T(' watch  ·  ') + y + (P.clickOpens ? T(' or right-click') : '') + T(' favorite') + kd + T('  ·  <b>0-9</b> channel number  ·  ') + bk;
    if (ui.zone === 'items' && id !== 'settings') return ok + (k ? T(' play') : T(' open')) + '  ·  ' + y + (P.clickOpens ? T(' or right-click') : '') + T(' favorite') + kd + (A.dlKey && L.dl && id !== 'live' ? '  ·  <b>' + L.dl + T('</b> download') : '') + '  ·  ' + bk;
    if (ui.zone === 'input') return ok + T(' type with the keyboard  ·  <b>Down</b> filters and results');
    if (ui.zone === 'tabs') return T('<b>Left / Right</b> switch section  ·  <b>Down</b> enter  ·  ') + bk + T(' twice to exit') + (P.hasLock && P.label.lock ? '  ·  <b>' + P.label.lock + T('</b> lock') : '') + (P.tabsHint || '');
    return ok + T(' select  ·  ') + bk;
  }

  /* ---------- wide picture behind a movie page / episode list ---------- */
  var backNow = '';
  function setBackdrop(u) {
    var im = $('backImg');
    u = u || '';
    if (u === backNow) return;
    backNow = u;
    im.className = ''; im.style.visibility = '';
    show($('backdrop'), !!u);
    if (!u) { im.removeAttribute('src'); return; }
    im.onload = function () { if (backNow === u) im.className = 'on'; };
    im.src = u;
  }

  /* ---------- the selected movie or series, in one line next to the list title ---------- */
  var headFor = null, headTimer = null;
  function infoLine(info) {
    var m = metaLine(info);
    /* the description is its own box, so a right-to-left one is cut at its end, not its start */
    return (m ? '<b>' + m + '</b>' : '') + '<span class="hplot" dir="auto">' + esc((info.plot || '').slice(0, 200)) + '</span>';
  }
  function headInfo(it) {
    var info = null;
    clearTimeout(headTimer); headFor = null;
    if (!it || A.isKid() || A.offline) return '';
    if (it.t === 'series') info = A.listInfo(it);
    else if (it.t === 'vod' && !it.u && A.isXtream()) {
      info = A.vodInfoPeek(it);
      if (!info) {
        /* asked only once the selection has rested on it */
        headFor = it;
        headTimer = setTimeout(function () {
          A.vodInfo(it, function (inf) {
            var el;
            if (headFor !== it || ui.screen !== 'main' || ui.sub) return;
            el = $('itemsHead').querySelector('.hinfo');
            if (el) setHtml(el, infoLine(inf));
          });
        }, 700);
        return '<span class="hinfo"></span>';
      }
    }
    return info ? '<span class="hinfo">' + infoLine(info) + '</span>' : '';
  }

  /* ---------- EPG / series info strip above the list ---------- */
  var stripFor = null, epgTimer = null;
  function epgHtml(list) {
    var e = A.epgNow(list);
    if (!e.now && !e.next) return T('<span class="dimtxt">No programme information</span>');
    return (e.now ? T('<b>Now</b> ') + esc(e.now.title) + ' <span class="dimtxt">' + A.clock(e.now.s) + ' - ' + A.clock(e.now.e) + '</span>' : '') +
      (e.next ? T('<span class="sep"></span><b>Next</b> ') + esc(e.next.title) + ' <span class="dimtxt">' + A.clock(e.next.s) + '</span>' : '');
  }
  function updateStrip(id) {
    var el = $('strip'), sub = ui.sub, it, cached, ep;
    if (sub && sub.kind === 'episodes' && sub.info) {
      show(el, true); el.className = 'tall'; stripFor = null;
      /* the selected episode's own description when it has one, else the series' */
      ep = ui.zone === 'items' ? sub.items[sub.itemSel] : null;
      setHtml(el, '<div class="smeta"><span class="sfav' + (A.isFav(sub.item) ? ' on' : '') + '" data-fav="1">&#9733; ' +
        (A.isFav(sub.item) ? T('In favorites') : T('Add series to favorites')) + '</span>' +
        (A.canMarkKids() ? '<span class="skid' + (A.kidMarked(sub.item) ? ' on' : '') + '" data-kid="1">&#9786; ' + esc(A.kidLabel(sub.item)) + '</span>' : '') +
        (A.canTrailer(sub.info) ? T('<span class="sfav" data-trailer="1">&#9654; Trailer</span>') : '') +
        (A.dlSeasonBtn ? A.dlSeasonBtn(sub) : '') + metaLine(sub.info) + '</div><div class="splot" dir="auto">' + esc(ep && ep.p ? ep.p : (sub.info.plot || '')) + '</div>');
      return;
    }
    if (!epgOn(id)) { show(el, false); stripFor = null; clearTimeout(epgTimer); return; }
    show(el, true); el.className = '';
    it = viewItems()[viewState().itemSel];
    if (!it) { setHtml(el, ''); stripFor = null; return; }
    cached = A.epgPeek(it);
    if (cached) { stripFor = it; clearTimeout(epgTimer); setHtml(el, epgHtml(cached)); return; }
    if (stripFor === it) return;
    stripFor = it;
    setHtml(el, '<span class="dimtxt">&nbsp;</span>');
    clearTimeout(epgTimer);
    epgTimer = setTimeout(function () {
      A.epg(it, function (list) { if (stripFor === it && ui.screen === 'main') setHtml($('strip'), epgHtml(list)); });
    }, 300);
  }

  /* Posters and logos. The loaded pictures of the newest 120 addresses are held in memory, so a
     redraw (every scroll step rebuilds the window) does not start their download again, and the
     rows just outside the window are fetched while the user is still looking at this one. */
  var held = {}, heldList = [], aheadTimer = null;
  function hold(u) {
    var im;
    if (!u || held[u] || u.charAt(0) === 'd') return;
    im = new Image(); im.src = u; held[u] = im; heldList.push(u);
    if (heldList.length > 120) delete held[heldList.shift()];
  }
  function loadAhead(list, top, end, per) {
    clearTimeout(aheadTimer);
    aheadTimer = setTimeout(function () {
      var i, a = Math.max(0, top - per), b = Math.min(list.length, end + 3 * per);
      if (ui.screen !== 'main') return;
      for (i = top; i < end; i++) hold(A.imgUrl(list[i].i));
      for (i = end; i < b; i++) hold(A.imgUrl(list[i].i));
      for (i = a; i < top; i++) hold(A.imgUrl(list[i].i));
    }, 120);
  }
  V.heldCount = function () { return heldList.length; };

  function renderItems(id, list, vs, mixed) {
    var box = $('items'), grid = gridOn(id), rows = rowsFor(id), top, end, h = '', i, sig, foc = ui.zone === 'items', kids;
    if (subKind() === 'detail') { box.className = ''; box._list = null; setHtml(box, detailHtml(ui.sub)); return; }
    if (!list.length) { box.className = ''; box._list = null; setHtml(box, '<div class="empty">' + esc(emptyText(id)) + '</div>'); return; }
    if (grid) top = winGrid(vs, list.length); else top = win(vs, 'itemSel', 'itemTop', list.length, rows);
    end = Math.min(list.length, top + (grid ? cols(id) * grows(id) : rows));
    sig = [A.ver, top, end, mixed ? 1 : 0, grid ? 1 : 0, id, userCols()].join(',');
    if (box._list !== list || box._sig !== sig) {
      for (i = top; i < end; i++) h += grid ? cell(list[i], i, mixed) : itemRow(list[i], i, mixed, id === 'live' && !ui.sub);
      box.className = grid ? (kidTab(id) ? 'grid kidgrid' : userCols() ? 'grid c' + userCols() : 'grid') : '';
      box.innerHTML = h; box._h = null; box._list = list; box._sig = sig;
      loadAhead(list, top, end, grid ? cols(id) : rows);
    }
    /* selection only toggles classes, so logos are not reloaded on every key */
    kids = box.children;
    for (i = 0; i < kids.length; i++) {
      A.setCls(kids[i], 'sel', top + i === vs.itemSel);
      A.setCls(kids[i], 'foc', foc && top + i === vs.itemSel);
    }
  }

  function render() {
    if (ui.screen !== 'main') return;
    var id = curTab(), s = ui.st[id], cs = catState(), h = '', i, top, end, list, vs, cat, mixed, head, k = subKind(), it;

    for (i = 0; i < A.TABS.length; i++) {
      h += '<div class="tab' + (i === ui.tab ? ' cur' : '') + (ui.zone === 'tabs' && i === ui.tab ? ' foc' : '') +
        '" data-tab="' + i + '">' + A.TABS[i].name + '</div>';
    }
    setHtml($('tabs'), h);

    A.setCls(document.body, 'noleft', !hasLeft(id));
    A.setCls($('backBtn'), 'off', ui.zone === 'tabs' && !ui.sub);
    show($('profBtn'), A.profiles.list.length > 1);
    $('profBtn').textContent = A.profile.name;
    $('searchBox').className = (id === 'search' && !k ? '' : 'hidden') + (ui.zone === 'input' ? ' foc' : '');

    /* categories (or seasons) */
    $('catsHead').textContent = k === 'episodes' ? T('Seasons') : (id === 'search' ? T('Search in') : (id === 'fav' || id === 'dl' ? T('Show') : T('Categories')));
    h = '';
    top = win(cs, 'catSel', 'catTop', cs.cats.length, 9);
    end = Math.min(cs.cats.length, top + 9);
    for (i = top; i < end; i++) h += catRow(cs.cats[i], i, i === cs.catSel, ui.zone === 'cats', !ui.sub && isLib(id) ? id : '');
    setHtml($('cats'), h);

    /* items */
    list = viewItems(); vs = viewState();
    cat = s.cats[s.catSel];
    mixed = !ui.sub && (id === 'fav' || id === 'search');
    if (ui.sub) head = ui.sub.title;
    else if (id === 'settings') head = T('Settings');
    else if (kidTab(id) || id === 'dl') head = A.TABS[ui.tab].name + (id === 'dl' && A.dlHead ? A.dlHead() : (list.length ? '  ·  ' + list.length : ''));
    else head = (cat ? cat.name : '') + (list.length ? '  ·  ' + list.length : '');
    it = !ui.sub && ui.zone === 'items' ? list[vs.itemSel] : null;
    setHtml($('itemsHead'), '<span class="htitle" dir="auto">' + esc(head) + '</span>' + headInfo(it));
    setBackdrop((k === 'detail' || k === 'episodes') && ui.sub.info ? ui.sub.info.back : '');

    updateStrip(id);
    renderItems(id, list, vs, mixed);
    setHtml($('hint'), hintText(id));
  }
  V.render = render;

  /* a list was refreshed in the background */
  A.onRefresh = function (type) {
    var id = curTab();
    if (ui.sub) return;
    if (id === type || id === 'search') { rebuild(id, false); A.touch(); render(); }
  };
})();
