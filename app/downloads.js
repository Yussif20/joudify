/* Offline downloads. Only where the platform has them (P.hasDownloads): the platform does
   the downloading, this file is the Downloads tab, the buttons and the local playback hook. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV, P = A.plat, K = A.K, ui = A.ui, V = A.V;
  var D = { items: [], byKey: {}, dir: '', free: 0, hold: false, want: false };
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
    for (i = 0; i < D.items.length; i++) { D.byKey[D.items[i].key] = D.items[i]; sig += '|' + D.items[i].id + D.items[i].state; }
    if (sig === D.sig) {
      /* only progress moved: change the numbers in place, so a click in progress is not lost to a redraw */
      if (ui.screen === 'main' && !ui.sub && V.curTab() === 'dl') {
        rows = V.viewItems(); els = document.querySelectorAll('#items .row');
        for (i = 0; i < els.length; i++) {
          v = rows[parseInt(els[i].getAttribute('data-i'), 10)];
          if (v && v.dl && v.dl.id && D.byKey[v.dl.key]) { v.dl = D.byKey[v.dl.key]; v.v = status(v.dl); els[i].querySelector('.val').textContent = v.v; }
        }
      }
      return;
    }
    D.sig = sig;
    A.touch();
    if (ui.screen !== 'main') return;
    if (ui.sub && ui.sub.kind === 'detail') V.detailButtons(ui.sub);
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
    P.dl.start({ url: A.remoteUrl(it, 'file'), key: key(it), item: c, title: it.n, sub: it.st || '', ext: extOf(it) });
  }
  function confirmDelete(r) {
    A.pick(T('Delete "') + r.title + '"?', [T('Delete the download'), T('Keep it')], function (i) { if (i === 0) P.dl.remove(r.id); });
  }
  function playRow(row) {
    var rows = V.viewItems(), list = [], idx = 0, i, o, k;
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

  A.dlRows = function () {
    var out = [], i, r;
    if (A.offline) out.push({ set: 'online', dl: true, n: T('Try to connect again'), v: T('You are offline') });
    for (i = 0; i < D.items.length; i++) {
      r = D.items[i];
      if (A.isKid() && (r.state !== 'done' || !kidAllows(r.item))) continue;
      out.push({ set: 'dl', dl: r, n: (r.sub ? r.sub + '  ·  ' : '') + r.title, v: status(r) });
    }
    return out;
  };
  A.dlHead = function () { return (D.items.length ? '  ·  ' + D.items.length : '') + (D.free && !A.isKid() ? T('  ·  free space ') + size(D.free) : ''); };
  A.dlHint = function () {
    var L = P.label;
    return '<b>' + (L.ok || 'OK') + T('</b> play / pause or resume  ·  <b>Del</b> delete  ·  <b>') + (L.back || 'Back') + '</b>';
  };
  A.dlActivate = function (row) {
    if (row.set === 'online') return A.goOnline();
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
      return k === K.DEL || k === K.YELLOW || k === K.DL;
    }
    if (k === K.DL && (canDl(it) || recOf(it))) { A.dlAction(it); return true; }
    return false;
  };
  A.dlSeason = function (sub) {
    var list = V.viewItems(), n = 0, i;
    for (i = 0; i < list.length; i++) if (canDl(list[i]) && !recOf(list[i])) { start(list[i]); n++; }
    A.toast(n ? n + T(' episode') + (n > 1 ? 's' : '') + T(' added to downloads') : T('These episodes are already in downloads'));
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
