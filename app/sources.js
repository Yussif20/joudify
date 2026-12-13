/* Accounts, the Xtream API, list loading with cache, EPG and details. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV, PARSE = window.IPTV_PARSE;
  var ACTIONS = {
    live: ['get_live_categories', 'get_live_streams'],
    vod: ['get_vod_categories', 'get_vod_streams'],
    series: ['get_series_categories', 'get_series']
  };
  var TYPES = ['live', 'vod', 'series'];
  var MAX_AGE = 12 * 3600 * 1000;

  A.accounts = [];
  A.account = null;
  A.accountInfo = '';
  A.gen = 0;                       /* bumped on account switch / reload; stale replies are dropped */
  A.data = { live: null, vod: null, series: null };
  A.onRefresh = null;              /* set by views: a list was refreshed in the background */
  var waiters = {}, m3uWait = null, epgCache = {}, infoCache = {}, infoKeys = [];
  /* bumped when parse.js keeps more of a list: an older saved list is shown, then replaced */
  var LIST_V = 3;

  A.isXtream = function () { return !!A.account && A.account.kind !== 'm3u'; };
  A.loading = function (type) { return !!waiters[type]; };

  A.normServer = function (s) {
    s = A.trim(s);
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
    return s.replace(/\/+$/, '');
  };
  A.apiUrl = function (acc, action, extra) {
    return acc.server + '/player_api.php?username=' + encodeURIComponent(acc.username) +
      '&password=' + encodeURIComponent(acc.password) + (action ? '&action=' + action : '') + (extra || '');
  };
  /* small JSON calls (login, series info, EPG) */
  A.api = function (acc, action, extra, cb) {
    var x = new XMLHttpRequest(), done = false;
    function fin(err, d) { if (done) return; done = true; cb(err, d); }
    try {
      x.open('GET', A.apiUrl(acc, action, extra), true);
      x.timeout = 30000;
      x.onload = function () {
        if (x.status < 200 || x.status >= 300) return fin(T('Server replied ') + x.status);
        var d;
        try { d = JSON.parse(x.responseText); } catch (e) { return fin(T('Unexpected reply from server')); }
        fin(null, d);
      };
      x.onerror = function () { fin(T('Cannot reach the server')); };
      x.ontimeout = function () { fin(T('Server took too long to reply')); };
      x.send();
    } catch (e) { fin(T('Cannot reach the server')); }
  };

  /* ---------- download jobs: worker first, main thread as fallback ---------- */
  var worker = null, workerBad = false, jobs = {}, jobSeq = 0;
  function runJob(job, cb) {
    if (!workerBad && !worker && window.Worker) {
      try {
        worker = new Worker('worker.js');
        worker.onmessage = function (e) {
          var j = jobs[e.data.id];
          if (!j) return;
          delete jobs[e.data.id];
          j.cb(typeof e.data.err === 'string' ? T(e.data.err) : e.data.err, e.data.d);
        };
        worker.onerror = function (e) {
          var old = jobs, k;
          if (e && e.preventDefault) e.preventDefault();
          workerBad = true; worker = null; jobs = {};
          for (k in old) if (old.hasOwnProperty(k)) PARSE.run(old[k].job, old[k].cb);
        };
      } catch (e) { workerBad = true; worker = null; }
    }
    if (!worker) { PARSE.run(job, cb); return; }
    job.id = ++jobSeq;
    jobs[job.id] = { job: job, cb: cb };
    worker.postMessage(job);
  }
  A.usesWorker = function () { return !!worker; };

  /* ---------- list cache in IndexedDB ---------- */
  var db = null, dbWait = null, dbBad = false;
  function openDb(cb) {
    if (db || dbBad) return cb(db);
    if (dbWait) { dbWait.push(cb); return; }
    dbWait = [cb];
    function fin(d) { var w = dbWait, i; db = d; dbBad = !d; dbWait = null; for (i = 0; i < w.length; i++) w[i](d); }
    try {
      var rq = window.indexedDB.open('iptv', 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore('lists'); };
      rq.onsuccess = function () { fin(rq.result); };
      rq.onerror = function () { fin(null); };
      rq.onblocked = function () { fin(null); };
    } catch (e) { fin(null); }
  }
  function cacheGet(key, cb) {
    openDb(function (d) {
      if (!d) return cb(null);
      try {
        var rq = d.transaction('lists', 'readonly').objectStore('lists').get(key);
        rq.onsuccess = function () { cb(rq.result || null); };
        rq.onerror = function () { cb(null); };
      } catch (e) { cb(null); }
    });
  }
  function cachePut(key, val) {
    openDb(function (d) {
      if (!d) return;
      try { d.transaction('lists', 'readwrite').objectStore('lists').put(val, key); } catch (e) {}
    });
  }
  function cacheDel(key) {
    openDb(function (d) {
      if (!d) return;
      try { d.transaction('lists', 'readwrite').objectStore('lists')['delete'](key); } catch (e) {}
    });
  }
  A.dropCache = function (accId) { for (var i = 0; i < TYPES.length; i++) cacheDel(accId + ':' + TYPES[i]); };

  /* ---------- lists ---------- */
  function index(d) {
    var i, it;
    d.byCat = {};
    for (i = 0; i < d.items.length; i++) { it = d.items[i]; (d.byCat[it.c] || (d.byCat[it.c] = [])).push(it); }
    return d;
  }

  function fetchType(acc, type, cb) {
    if (acc.kind !== 'm3u') {
      runJob({ kind: 'xtream', type: type, urls: [A.apiUrl(acc, ACTIONS[type][0]), A.apiUrl(acc, ACTIONS[type][1])] }, cb);
      return;
    }
    if (acc.file) return cb(T('This playlist came from a file. Add the file again to update it.'));
    /* one playlist holds every type: download it once, share the result */
    if (m3uWait && m3uWait.acc === acc) { m3uWait.cbs.push([type, cb]); return; }
    var w = m3uWait = { acc: acc, cbs: [[type, cb]] };
    runJob({ kind: 'm3u', url: acc.url }, function (err, all) {
      var i;
      if (m3uWait === w) m3uWait = null;
      if (!err) A.storeM3u(acc, all);
      for (i = 0; i < w.cbs.length; i++) w.cbs[i][1](err, err ? null : all[w.cbs[i][0]], true);
    });
  }
  A.storeM3u = function (acc, all) {
    for (var i = 0; i < TYPES.length; i++) cachePut(acc.id + ':' + TYPES[i], { at: Date.now(), v: LIST_V, d: all[TYPES[i]] });
  };
  A.parseM3u = function (job, cb) { runJob(job, cb); };

  A.loadType = function (type, cb) {
    var acc = A.account, gen = A.gen, key;
    if (!acc) { if (cb) cb(T('Not logged in')); return; }
    if (A.data[type]) { if (cb) cb(null); return; }
    if (waiters[type]) { if (cb) waiters[type].push(cb); return; }
    waiters[type] = cb ? [cb] : [];
    key = acc.id + ':' + type;
    function done(err, d) {
      var w, i;
      if (gen !== A.gen) return;
      if (d) A.data[type] = index(d);
      w = waiters[type] || []; waiters[type] = null;
      for (i = 0; i < w.length; i++) w[i](err);
    }
    cacheGet(key, function (rec) {
      if (gen !== A.gen) return;
      if (rec && rec.d && rec.d.items) {
        done(null, rec.d);
        if ((Date.now() - rec.at > MAX_AGE || rec.v !== LIST_V) && !acc.file) refresh(acc, type, gen);
        return;
      }
      fetchType(acc, type, function (err, d, stored) {
        if (!err && !stored && gen === A.gen) cachePut(key, { at: Date.now(), v: LIST_V, d: d });
        done(err, d);
      });
    });
  };
  function refresh(acc, type, gen) {
    fetchType(acc, type, function (err, d, stored) {
      if (err || gen !== A.gen) return;
      if (!stored) cachePut(acc.id + ':' + type, { at: Date.now(), v: LIST_V, d: d });
      A.data[type] = index(d);
      if (A.onRefresh) A.onRefresh(type);
    });
  }
  A.loadAll = function (cb) {
    var left = 3;
    function one() { left--; if (!left) cb(); }
    A.loadType('live', one); A.loadType('vod', one); A.loadType('series', one);
  };

  /* Forget everything loaded for the current account (switch, reload, logout). */
  A.resetData = function () {
    A.gen++;
    A.data = { live: null, vod: null, series: null };
    waiters = {}; m3uWait = null; epgCache = {}; infoCache = {}; infoKeys = [];
  };

  /* a finished download plays from the disk */
  A.streamUrl = function (it, fmt) { return (A.dlLocal && A.dlLocal(it)) || A.remoteUrl(it, fmt); };
  A.remoteUrl = function (it, fmt) {
    var a = A.account, b, u, p;
    if (it.u) return it.u;
    b = a.server; u = encodeURIComponent(a.username); p = encodeURIComponent(a.password);
    if (it.t === 'live') return b + '/live/' + u + '/' + p + '/' + it.id + '.' + fmt;
    if (it.t === 'vod') return b + '/movie/' + u + '/' + p + '/' + it.id + '.' + (it.x || 'mp4');
    return b + '/series/' + u + '/' + p + '/' + it.id + '.' + (it.x || 'mp4');
  };

  A.channelByNumber = function (n) {
    var d = A.data.live, i;
    if (!d) return null;
    if (!d.byNum) { d.byNum = {}; for (i = 0; i < d.items.length; i++) if (d.items[i].m && !d.byNum[d.items[i].m]) d.byNum[d.items[i].m] = i; }
    i = d.byNum[n];
    return i == null ? null : { list: d.items, idx: i };
  };

  /* ---------- EPG now / next ---------- */
  function b64(s) {
    var raw;
    try { raw = window.atob(String(s || '')); } catch (e) { return String(s || ''); }
    try { return decodeURIComponent(escape(raw)); } catch (e2) { return raw; }
  }
  function epgTime(stamp, text) {
    var n = parseInt(stamp, 10);
    if (n > 0) return n * 1000;
    n = Date.parse(String(text || '').replace(' ', 'T'));
    return isNaN(n) ? 0 : n;
  }
  A.epgPeek = function (it) {
    var c = epgCache[it.id];
    return c && c.list && c.until > Date.now() ? c.list : null;
  };
  A.epg = function (it, cb) {
    var acc = A.account, gen = A.gen, c, now = Date.now();
    if (!A.isXtream() || !it || it.t !== 'live') return cb(null);
    c = epgCache[it.id];
    if (c && c.list && c.until > now) return cb(c.list);
    if (c && c.wait) { c.wait.push(cb); return; }
    c = epgCache[it.id] = { wait: [cb] };
    A.api(acc, 'get_short_epg', '&stream_id=' + encodeURIComponent(it.id) + '&limit=4', function (err, d) {
      var rows = A.toArr(d && d.epg_listings), list = [], i, r, s, e, t = Date.now(), w;
      if (gen !== A.gen) return;
      for (i = 0; i < rows.length; i++) {
        r = rows[i]; if (!r) continue;
        s = epgTime(r.start_timestamp, r.start); e = epgTime(r.stop_timestamp, r.end || r.stop);
        if (!s || !e || e <= t) continue;
        list.push({ s: s, e: e, title: b64(r.title), desc: b64(r.description) });
      }
      list.sort(function (a, b) { return a.s - b.s; });
      w = c.wait;
      c.wait = null; c.list = list;
      c.until = list.length ? Math.min(list[0].e, t + 15 * 60000) : t + (err ? 60000 : 10 * 60000);
      for (i = 0; i < w.length; i++) w[i](list);
    });
  };
  A.epgNow = function (list) {
    var t = Date.now(), i, out = { now: null, next: null };
    for (i = 0; i < (list ? list.length : 0); i++) {
      if (list[i].e <= t) continue;
      if (list[i].s <= t && !out.now) out.now = list[i];
      else if (!out.next) { out.next = list[i]; break; }
    }
    return out;
  };

  /* ---------- movie / series details ---------- */
  function pick(o, names) {
    for (var i = 0; i < names.length; i++) if (o && o[names[i]] != null && o[names[i]] !== '') return String(o[names[i]]);
    return '';
  }
  function mins(secs) { return (secs >= 3600 ? Math.floor(secs / 3600) + 'h ' : '') + Math.floor((secs % 3600) / 60) + 'm'; }
  /* the wide picture: an array, or addresses separated by line breaks */
  function backdrop(o) {
    var b = o ? (o.backdrop_path != null && o.backdrop_path !== '' ? o.backdrop_path : o.backdrop) : '';
    if (b instanceof Array) b = b[0];
    return A.imgUrl(A.trim(String(b || '').split(/[\r\n]/)[0]));
  }
  /* what the list itself knows about a series: on screen at once, before the details arrive */
  A.listInfo = function (it) {
    if (!it || it.t !== 'series' || !(it.p || it.g || it.y || it.b)) return null;
    return { plot: it.p || '', year: it.y || '', rating: it.r || '', dur: '', cast: '', genre: it.g || '', director: '', img: A.imgUrl(it.i), back: A.imgUrl(it.b), trailer: A.ytId(it.tr) };
  };
  /* Trailers are on YouTube: the platform shows them (P.trailer), never for a kid profile */
  A.canTrailer = function (info) { return !!(A.plat.trailer && info && info.trailer && !A.isKid() && !A.offline); };
  A.openTrailer = function (info) {
    var r;
    if (!A.canTrailer(info)) return;
    r = A.plat.trailer(info.trailer);
    A.trailerShown = info.trailer;
    if (r && r.then) r.then(function (ok) { if (ok === false) A.toast(T('Could not open the trailer')); });
  };
  A.vodInfoPeek = function (it) { return infoCache['v' + it.id] || null; };
  function cleanInfo(o, fallbackImg) {
    var dur = pick(o, ['duration']), secs = parseInt(o && o.duration_secs, 10), year = pick(o, ['releasedate', 'releaseDate', 'release_date', 'year']);
    if (secs > 0) dur = mins(secs);
    return {
      plot: pick(o, ['plot', 'description']), year: year.slice(0, 4), rating: pick(o, ['rating']),
      dur: dur, cast: pick(o, ['cast', 'actors']), genre: pick(o, ['genre']), director: pick(o, ['director']),
      img: A.imgUrl(pick(o, ['movie_image', 'cover_big', 'cover'])) || fallbackImg || '', back: backdrop(o), trailer: A.ytId(pick(o, ['youtube_trailer', 'trailer']))
    };
  }
  A.vodInfo = function (it, cb) {
    var gen = A.gen, k = 'v' + it.id;
    if (infoCache[k]) return cb(infoCache[k]);
    A.api(A.account, 'get_vod_info', '&vod_id=' + encodeURIComponent(it.id), function (err, d) {
      if (gen !== A.gen) return;
      var info = cleanInfo(err ? null : d && d.info, A.imgUrl(it.i));
      if (!err) { infoCache[k] = info; infoKeys.push(k); if (infoKeys.length > 300) delete infoCache[infoKeys.shift()]; }
      cb(info);
    });
  };
  A.seriesInfo = function (it, cb) {
    var gen = A.gen;
    A.api(A.account, 'get_series_info', '&series_id=' + encodeURIComponent(it.id), function (err, d) {
      if (gen !== A.gen) return;
      if (err) return cb(err);
      var eps = d && d.episodes, seasons = [], k, i, j, list, e, o, ei, secs, out = [], parent = A.itemCopy(it), info, thumbs = false;
      if (eps) for (k in eps) if (eps.hasOwnProperty(k)) seasons.push(k);
      seasons.sort(function (a, b) { return (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0); });
      for (i = 0; i < seasons.length; i++) {
        list = A.toArr(eps[seasons[i]]);
        for (j = 0; j < list.length; j++) {
          e = list[j];
          if (!e || e.id == null) continue;
          o = {
            t: 'episode', id: e.id, x: e.container_extension || 'mp4', i: '', c: '', se: seasons[i], st: it.n, sr: parent,
            n: 'S' + seasons[i] + ' E' + (e.episode_num != null ? e.episode_num : (j + 1)) + (e.title ? '  ·  ' + e.title : '')
          };
          /* th, d, p are for the episode list only: A.itemCopy leaves them out of saved data */
          ei = e.info && !(e.info instanceof Array) ? e.info : null;
          if (ei) {
            if (A.imgUrl(ei.movie_image)) { o.th = ei.movie_image; thumbs = true; }
            secs = parseInt(ei.duration_secs, 10);
            if (secs > 0) o.d = mins(secs);
            if (ei.plot) o.p = String(ei.plot).slice(0, 400);
          }
          out.push(o);
        }
      }
      info = cleanInfo(d && d.info, A.imgUrl(it.i));
      if (!info.back) info.back = A.imgUrl(it.b);
      if (!info.trailer) info.trailer = A.ytId(it.tr);
      cb(null, { info: info, seasons: seasons, episodes: out, thumbs: thumbs });
    });
  };
})();
