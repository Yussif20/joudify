/* Offline downloads. Only where the platform has them (P.hasDownloads): the platform does
   the downloading, this file is the Downloads tab, the buttons and the local playback hook. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV, P = A.plat, K = A.K, ui = A.ui, V = A.V;
  var D = { items: [], byKey: {}, dir: '', free: 0, hold: false, want: false, asked: {} };
  if (!P.hasDownloads) return;

  function key(it) { return A.account.id + '|' + A.itemKey(it); }
  function recOf(it) { return it && it.id != null && A.account ? D.byKey[key(it)] : null; }
  function canDl(it) {
    return !!it && (it.t === 'vod' || it.t === 'episode') && !A.isKid() && !A.offline && !/\.m3u8(\?|$)/i.test(it.u || '');
  }
  function extOf(it) {
    var m = it.u ? /\.([a-z0-9]{2,4})(\?|$)/i.exec(it.u) : null;
    return (m ? m[1] : it.x || 'mp4').toLowerCase();
  }
  function size(n) { return n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1048576)) + ' MB'; }
  function pct(r) { return r.size ? Math.floor(r.got * 100 / r.size) + '%' : size(r.got); }
  /* the short text on a poster */
  function badge(r) {
    var i, n = 0;
    if (r.recs) {
      for (i = 0; i < r.recs.length; i++) if (r.recs[i].state === 'done') n++;
      return (n < r.recs.length ? n + ' / ' : '') + r.recs.length + (r.recs.length > 1 ? T(' episodes') : T(' episode'));
    }
    if (r.state === 'done') return size(r.size);
    if (r.state === 'active') return '\u2193 ' + pct(r);
    if (r.state === 'queued') return T('Waiting');
    if (r.state === 'paused') return T('Paused') + '  ·  ' + pct(r);
    if (r.state === 'missing') return T('The file is missing');
    return T('Failed');
  }
  function posterOf(r) {
    var it = r.item || {}, u;
    if (r.poster) return P.dlPoster(r.id);
    u = A.imgUrl(it.sr && it.sr.i ? it.sr.i : it.i);
    return A.offline ? '' : u;
  }
  /* episodes in order: season, then episode number (names are "S1 E2 · title") */
  function epNo(r) { var m = /^S(\d+)\s*E(\d+)/.exec(r.title || ''); return m ? parseInt(m[1], 10) * 10000 + parseInt(m[2], 10) : 0; }
  function seriesKey(r) { var it = r.item || {}; return it.t === 'episode' ? r.key.split('|')[0] + '|' + (it.sr && it.sr.id != null ? 's' + it.sr.id : 'n' + (r.sub || it.st || '')) : ''; }
  function shown(r) { return !A.isKid() || (r.state === 'done' && kidAllows(r.item)); }
  function groupRecs(gkey) {
    var out = [], i;
    for (i = 0; i < D.items.length; i++) if (seriesKey(D.items[i]) === gkey && shown(D.items[i])) out.push(D.items[i]);
    out.sort(function (a, b) { return epNo(a) - epNo(b); });
    return out;
  }
  function subRows(sub) {
    var recs = groupRecs(sub.gkey), out = [], i;
    for (i = 0; i < recs.length; i++) out.push({ set: 'dl', dl: recs[i], n: recs[i].title, v: status(recs[i]) });
    sub.items = out;
    if (sub.itemSel >= out.length) sub.itemSel = Math.max(0, out.length - 1);
    return out.length;
  }
  function openGroup(g) {
    var sub = { kind: 'dleps', title: g.title, gkey: g.key, items: [], itemSel: 0, itemTop: 0 }, i, p, at = 0;
    if (!subRows(sub)) return;
    /* start on the episode watched most recently */
    for (i = 0; i < sub.items.length; i++) { p = A.user.pos[A.itemKey(sub.items[i].dl.item)]; if (p && p.at > at) { at = p.at; sub.itemSel = i; } }
    ui.sub = sub; ui.zone = 'items'; V.render();
  }
  function status(r) {
    if (r.state === 'done') return T('Downloaded  ·  ') + size(r.size);
    if (r.state === 'active') return T('Downloading ') + pct(r) + (r.size ? T(' of ') + size(r.size) : '');
    if (r.state === 'queued') return D.hold ? T('Waiting (paused while you watch)') : T('Waiting');
    if (r.state === 'paused') return T('Paused  ·  ') + pct(r);
    if (r.state === 'missing') return T('The file is missing');
    return T('Failed: ') + (r.err || 'error');
  }
  /* in a kid profile: only downloads of things she is allowed to watch */
  function kidAllows(it) {
    var f = A.favTarget(it) || it, a = A.user.allow, i, k;
    if (!a) return false;
    if (a.cats[f.t] && a.cats[f.t][f.c]) return true;
    k = A.itemKey(f);
    for (i = 0; i < a.items.length; i++) if (A.itemKey(a.items[i]) === k) return true;
    return false;
  }

  function apply(s) {
    var i, sig, rows, els, v;
    if (!s) return;
    D.items = s.items || []; D.dir = s.dir; D.free = s.free; D.hold = !!s.hold;
    D.byKey = {};
    sig = D.dir + (D.hold ? '|h' : '|');
    for (i = 0; i < D.items.length; i++) {
      D.byKey[D.items[i].key] = D.items[i]; sig += '|' + D.items[i].id + D.items[i].state + (D.items[i].poster ? 'p' : '');
      /* a download from before posters were kept: fetch its picture once */
      v = D.items[i];
      if (!v.poster && !D.asked[v.id] && !A.offline && A.imgUrl(v.item && v.item.sr && v.item.sr.i ? v.item.sr.i : v.item && v.item.i)) { D.asked[v.id] = 1; P.dl.poster(v.id, A.imgUrl(v.item.sr && v.item.sr.i ? v.item.sr.i : v.item.i)); }
    }
    if (sig === D.sig) {
      /* only progress moved: change the numbers in place, so a click in progress is not lost to a redraw */
      if (ui.screen === 'main' && V.curTab() === 'dl' && (!ui.sub || ui.sub.kind === 'dleps')) {
        rows = V.viewItems(); els = document.querySelectorAll('#items .row, #items .cell');
        for (i = 0; i < els.length; i++) {
          v = rows[parseInt(els[i].getAttribute('data-i'), 10)];
          if (!v || !v.dl || v.dl === true) continue;
          if (v.dl.recs) { for (sig = 0; sig < v.dl.recs.length; sig++) if (D.byKey[v.dl.recs[sig].key]) v.dl.recs[sig] = D.byKey[v.dl.recs[sig].key]; }
          else if (D.byKey[v.dl.key]) { v.dl = D.byKey[v.dl.key]; v.v = status(v.dl); }
          if (els[i].querySelector('.val')) els[i].querySelector('.val').textContent = v.v;
          if (els[i].querySelector('.dlst')) els[i].querySelector('.dlst').textContent = badge(v.dl);
        }
      }
      return;
    }
    D.sig = sig;
    A.touch();
    if (ui.screen !== 'main') return;
    if (ui.sub && ui.sub.kind === 'detail') V.detailButtons(ui.sub);
    else if (ui.sub && ui.sub.kind === 'dleps') { V.buildItems('dl'); if (!subRows(ui.sub)) ui.sub = null; }
    else if (!ui.sub && V.curTab() === 'dl') V.buildItems('dl');
    else if (!ui.sub && V.curTab() === 'settings') V.buildItems('settings');
    V.render();
  }
  P.dl.onChange(apply);
  P.dl.list().then(apply);

  function start(it) {
    var c = A.itemCopy(it);
    if (it.st) c.st = it.st;
    if (it.sr) c.sr = A.itemCopy(it.sr);
    if (it.r) c.r = it.r;
    P.dl.start({ url: A.remoteUrl(it, 'file'), key: key(it), item: c, title: it.n, sub: it.st || '', ext: extOf(it), poster: A.imgUrl(it.sr && it.sr.i ? it.sr.i : it.i) });
  }
  function confirmDelete(r) {
    A.pick(T('Delete "') + r.title + '"?', [T('Delete the download'), T('Keep it')], function (i) { if (i === 0) P.dl.remove(r.id); });
  }
  /* A movie plays alone. An episode plays with the other downloaded episodes of its series, in
     order, so the player goes on to the next downloaded one by itself. */
  function deleteGroup(g) {
    A.pick(T('Delete "') + g.title + '"?', [T('Delete all its downloaded episodes') + ' (' + g.recs.length + ')', T('Keep it')], function (i) {
      var j;
      if (i === 0) for (j = 0; j < g.recs.length; j++) P.dl.remove(g.recs[j].id);
    });
  }
  function playRow(row) {
    var rows = ui.sub && ui.sub.kind === 'dleps' ? V.viewItems() : [row], list = [], idx = 0, i, o, k;
    for (i = 0; i < rows.length; i++) {
      if (!rows[i].dl || rows[i].dl.state !== 'done') continue;
      o = {}; for (k in rows[i].dl.item) o[k] = rows[i].dl.item[k];
      o.lid = rows[i].dl.id; o.lx = rows[i].dl.ext;
      if (rows[i] === row) idx = list.length;
      list.push(o);
    }
    A.startPlay(list, idx);
  }
  function menu(r, row) {
    var o, s = r.state;
    if (s === 'done') o = row ? [T('Play'), T('Delete the download')] : [T('Delete the download'), T('Keep it')];
    else if (s === 'active' || s === 'queued') o = [T('Pause'), T('Cancel and delete')];
    else if (s === 'missing') o = [T('Remove from the list')];
    else o = [T('Resume'), T('Delete')];
    A.pick(r.title, o, function (i) {
      if (s === 'done') { if (row && i === 0) playRow(row); else if (i === (row ? 1 : 0)) P.dl.remove(r.id); }
      else if (i === 0 && (s === 'active' || s === 'queued')) P.dl.pause(r.id);
      else if (i === 0 && s !== 'missing') P.dl.resume(r.id);
      else P.dl.remove(r.id);
    });
  }

  /* ---------- hooks used by the shared code ---------- */
  A.dlLocal = function (it) {
    var r;
    if (it.lid) return P.dlUrl(it.lid, it.lx);
    r = recOf(it);
    return r && r.state === 'done' ? P.dlUrl(r.id, r.ext) : '';
  };
  A.dlHasDone = function () { for (var i = 0; i < D.items.length; i++) if (D.items[i].state === 'done') return true; return false; };
  A.dlHold = function (url) {
    var want = !!url && A.settings.dlPause !== false && url.indexOf('http') === 0;
    if (want === D.want) return;
    D.want = want;
    P.dl.hold(want);
  };
  A.dlOpen = function () { P.dl.list().then(apply); };

  A.dlCats = function () {
    return [{ id: '*', name: T('All downloads') }, { id: 'vod', name: T('Movies') }, { id: 'series', name: T('Series') }, { id: 'prog', name: T('In progress') }];
  };
  /* One poster per movie and one per series (its episodes are inside). "In progress" lists
     every file that is not complete yet, each on its own. Newest first. */
  A.dlRows = function (cat) {
    var out = [], seen = {}, i, r, g, ep;
    if (A.offline) out.push({ set: 'online', dl: true, n: T('Try to connect again'), v: T('You are offline') });
    if (A.offline || A.isKid()) cat = '*';
    for (i = D.items.length - 1; i >= 0; i--) {
      r = D.items[i];
      if (!shown(r)) continue;
      ep = r.item && r.item.t === 'episode';
      if (cat === 'prog') { if (r.state !== 'done') out.push({ set: 'dl', dl: r, n: (r.sub ? r.sub + '  ·  ' : '') + r.title, v: status(r) }); continue; }
      if (cat === 'vod' ? ep : cat === 'series' ? !ep : false) continue;
      if (!ep) { out.push({ set: 'dl', dl: r, n: r.title, v: status(r) }); continue; }
      g = seriesKey(r);
      if (seen[g]) continue;
      seen[g] = 1;
      out.push({ set: 'dl', dl: { recs: groupRecs(g), key: g, title: r.sub || (r.item.sr && r.item.sr.n) || r.title }, n: r.sub || r.title, v: '' });
    }
    return out;
  };
  A.dlCell = function (it, i) {
    var d = it.dl, img, esc = A.esc;
    if (d === true) return '<div class="cell dlc" data-i="' + i + '"><div class="ph"><span class="phname">' + esc(it.v) + '</span></div><div class="ct">' + esc(it.n) + '</div></div>';
    img = posterOf(d.recs ? d.recs[0] : d);
    return '<div class="cell dlc' + (d.recs ? ' dlg' : '') + '" data-i="' + i + '"><div class="ph"><span class="phname" dir="auto">' + esc(it.n) + '</span>' +
      (img ? '<img decoding="async" src="' + esc(img) + '">' : '') +
      '<span class="ctype dlst' + (d.recs || d.state === 'done' ? '' : ' st-' + d.state) + '">' + esc(badge(d)) + '</span></div><div class="ct" dir="auto">' + esc(it.n) + '</div></div>';
  };
  A.dlHead = function () { return (D.items.length ? '  ·  ' + D.items.length : '') + (D.free && !A.isKid() ? T('  ·  free space ') + size(D.free) : ''); };
  A.dlHint = function () {
    var L = P.label;
    var it = ui.zone === 'items' ? V.viewItems()[V.viewState().itemSel] : null;
    if (it && it.dl && it.dl.recs) return '<b>' + (L.ok || 'OK') + T('</b> open the episodes  ·  <b>Del</b> delete  ·  <b>') + (L.back || 'Back') + '</b>';
    return '<b>' + (L.ok || 'OK') + T('</b> play / pause or resume  ·  <b>Del</b> delete  ·  <b>') + (L.back || 'Back') + '</b>';
  };
  A.dlActivate = function (row) {
    if (row.set === 'online') return A.goOnline();
    if (row.dl.recs) return openGroup(row.dl);
    if (A.isKid() || (A.offline && row.dl.state === 'done')) { if (row.dl.state === 'done') playRow(row); return; }
    if (row.dl.state === 'done') return playRow(row);
    menu(row.dl, row);
  };
  /* Download / manage from a movie page, an episode row or the D key */
  A.dlAction = function (it) {
    var r = recOf(it);
    if (it && it.dl) { if (it.dl.id && !A.isKid()) menu(it.dl, it); return; }
    if (r) return menu(r, null);
    if (!canDl(it)) { if (it && !A.isKid()) A.toast(T('This cannot be downloaded')); return; }
    start(it);
    A.toast(T('Download started: ') + it.n);
  };
  A.dlKey = function (k, it) {
    if (!it) return false;
    if (it.dl) {
      if (k === K.DEL && it.dl.id && !A.isKid()) confirmDelete(it.dl);
      else if (k === K.DEL && it.dl.recs && !A.isKid()) deleteGroup(it.dl);
      return k === K.DEL || k === K.YELLOW || k === K.DL;
    }
    if (k === K.DL && (canDl(it) || recOf(it))) { A.dlAction(it); return true; }
    return false;
  };
  A.dlSeason = function (sub) {
    var list = V.viewItems(), n = 0, i;
    for (i = 0; i < list.length; i++) if (canDl(list[i]) && !recOf(list[i])) { start(list[i]); n++; }
    A.toast(n ? n + (n > 1 ? T(' episodes') : T(' episode')) + T(' added to downloads') : T('These episodes are already in downloads'));
  };
  A.dlSeasonBtn = function (sub) {
    var c = sub.cats && sub.cats[sub.catSel];
    if (A.isKid() || A.offline || !sub.items || !sub.items.length) return '';
    return '<span class="sfav" data-dls="1">&#8681; ' + (c && c.id !== '*' ? T('Download this season') : T('Download all episodes')) + '</span>';
  };
  A.dlMark = function (it) {
    var r, s;
    if (it.set || it.act || A.isKid() || (it.t !== 'vod' && it.t !== 'episode')) return '';
    r = recOf(it);
    if (!r && !canDl(it)) return '';
    s = r ? r.state : '';
    return '<span class="dlb' + (s ? ' on st-' + s : '') + '" data-dlb="1" title="' + (r ? A.esc(status(r)) : T('Download (') + P.label.dl + ')') + '">' +
      (s === 'done' ? '&#10003;' : s === 'active' ? '&#8595;' : s === 'error' || s === 'missing' ? '!' : s ? '&#8230;' : '&#8681;') + '</span>';
  };
  A.dlButton = function (sub, out) {
    var r = recOf(sub.item);
    if (!r && !canDl(sub.item)) return;
    out.push({ act: 'dl', n: !r ? T('Download') : r.state === 'done' ? T('Downloaded (delete)') : r.state === 'active' ? T('Downloading...') : status(r) });
  };
  A.dlSettings = function (rows) {
    rows.push({ set: 'dlPause', n: T('Pause downloads while watching'), v: A.settings.dlPause !== false ? T('On') : T('Off') });
    rows.push({ set: 'dlDir', n: T('Download folder (for new downloads)'), v: D.dir });
    rows.push({ set: 'dlShow', n: T('Open the download folder'), v: '' });
  };
  A.dlSetting = function (row) {
    if (row.set === 'dlPause') { A.settings.dlPause = A.settings.dlPause === false; return true; }
    if (row.set === 'dlDir') { P.dl.folder(); return true; }
    if (row.set === 'dlShow') { P.dl.openFolder(); return true; }
    return false;
  };
})();
