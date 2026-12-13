/* List download and parsing. Loaded by the page and by worker.js, so it must
   not touch the DOM. */
(function (G) {
  'use strict';

  function toArr(x) {
    if (!x) return [];
    if (x instanceof Array) return x;
    var out = [], k;
    if (typeof x === 'object') for (k in x) if (x.hasOwnProperty(k)) out.push(x[k]);
    return out;
  }
  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function hash(s) {
    var h = 5381, i;
    s = String(s);
    for (i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function norm(type, r, pos) {
    if (!r) return null;
    var id = type === 'series' ? r.series_id : r.stream_id, it, y, b;
    if (id == null) return null;
    it = {
      t: type, id: id, n: String(r.name || r.title || ('#' + id)),
      c: String(r.category_id == null ? '' : r.category_id),
      i: r.stream_icon || r.cover || '', x: r.container_extension || ''
    };
    if (type === 'live') it.m = parseInt(r.num, 10) || pos;
    else if (r.rating && parseFloat(r.rating) > 0) it.r = String(Math.round(parseFloat(r.rating) * 10) / 10);
    /* a series list already carries its description: kept short, there can be 15,000 of them */
    if (type === 'series') {
      if (r.plot) it.p = String(r.plot).slice(0, 220);
      if (r.genre) it.g = String(r.genre).slice(0, 40);
      y = String(r.releaseDate || r.release_date || r.year || '').slice(0, 4);
      if (/^(19|20)\d\d$/.test(y)) it.y = y;
      b = r.backdrop_path instanceof Array ? r.backdrop_path[0] : r.backdrop_path;
      if (b && typeof b === 'string') it.b = b;
      if (r.youtube_trailer) it.tr = String(r.youtube_trailer).slice(0, 120);
    }
    return it;
  }

  function xtream(type, cats, list) {
    var d = { cats: [], items: [] }, i, it;
    cats = toArr(cats);
    for (i = 0; i < cats.length; i++) {
      if (!cats[i]) continue;
      d.cats.push({ id: String(cats[i].category_id), name: String(cats[i].category_name || '') });
    }
    list = toArr(list);
    for (i = 0; i < list.length; i++) {
      it = norm(type, list[i], d.items.length + 1);
      if (it) d.items.push(it);
    }
    return d;
  }

  var VOD_EXT = { mp4: 1, mkv: 1, avi: 1, mov: 1, webm: 1, flv: 1, wmv: 1, m4v: 1, mpg: 1, mpeg: 1 };

  function m3u(text) {
    var lines = String(text || '').split(/\r?\n/), i, ln, inf = null, q, c, t, ext, m, d, grp = '';
    var out = { live: { cats: [], items: [] }, vod: { cats: [], items: [] }, series: { cats: [], items: [] } };
    var seen = { live: {}, vod: {} };
    function attr(s, name) { var r = new RegExp(name + '="([^"]*)"', 'i').exec(s); return r ? r[1] : ''; }
    for (i = 0; i < lines.length; i++) {
      ln = trim(lines[i]);
      if (!ln) continue;
      if (ln.indexOf('#EXTINF') === 0) {
        q = ln.lastIndexOf('"'); c = ln.indexOf(',', q < 0 ? 0 : q);
        inf = { n: c < 0 ? '' : trim(ln.slice(c + 1)), g: attr(ln, 'group-title'), i: attr(ln, 'tvg-logo'), m: parseInt(attr(ln, 'tvg-chno'), 10) || 0 };
        continue;
      }
      if (ln.indexOf('#EXTGRP:') === 0) { grp = trim(ln.slice(8)); continue; }
      if (ln.charAt(0) === '#') continue;
      if (!/^https?:\/\//i.test(ln)) { inf = null; continue; }
      m = /\.([a-z0-9]{2,4})(?:\?.*)?$/i.exec(ln);
      ext = m ? m[1].toLowerCase() : '';
      t = (VOD_EXT[ext] || /\/(movie|series)\//i.test(ln)) ? 'vod' : 'live';
      d = out[t];
      c = (inf && inf.g) || grp || 'Other';
      if (!seen[t][c]) { seen[t][c] = 1; d.cats.push({ id: c, name: c }); }
      d.items.push({ t: t, id: hash(ln), n: (inf && inf.n) || ('#' + (d.items.length + 1)), c: c, i: (inf && inf.i) || '', x: ext, u: ln });
      if (t === 'live') d.items[d.items.length - 1].m = (inf && inf.m) || d.items.length;
      inf = null;
    }
    return out;
  }

  function get(url, cb) {
    var x = new XMLHttpRequest(), done = false;
    function fin(err, d) { if (done) return; done = true; cb(err, d); }
    try {
      x.open('GET', url, true);
      x.timeout = 120000;
      x.onload = function () {
        if (x.status < 200 || x.status >= 300) return fin('Server replied ' + x.status);
        fin(null, x.responseText);
      };
      x.onerror = function () { fin('Cannot reach the server'); };
      x.ontimeout = function () { fin('Server took too long to reply'); };
      x.send();
    } catch (e) { fin('Cannot reach the server'); }
  }

  /* One download job: { kind: 'xtream', type, urls: [cats, list] } or
     { kind: 'm3u', url } or { kind: 'm3u', text }. */
  function run(job, cb) {
    var left, res = [], failed = false;
    function part(i) {
      get(job.urls[i], function (err, txt) {
        if (failed) return;
        if (err) { failed = true; return cb(err); }
        try { res[i] = JSON.parse(txt); } catch (e) { failed = true; return cb('Unexpected reply from server'); }
        if (!--left) cb(null, xtream(job.type, res[0], res[1]));
      });
    }
    if (job.kind === 'xtream') { left = 2; part(0); part(1); return; }
    if (job.text != null) return cb(null, m3u(job.text));
    get(job.url, function (err, txt) {
      if (err) return cb(err);
      if (txt.indexOf('#EXTINF') < 0) return cb('This address is not an M3U playlist');
      cb(null, m3u(txt));
    });
  }

  G.IPTV_PARSE = { toArr: toArr, trim: trim, hash: hash, xtream: xtream, m3u: m3u, run: run };
})(typeof self !== 'undefined' ? self : this);
