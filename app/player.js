/* The player: engines, recovery, OSD, control bar, tracks, resume. */
(function () {
  'use strict';
  var T = window.IPTV.t;
  var A = window.IPTV, $ = A.$, esc = A.esc, show = A.show, setHtml = A.setHtml, P = A.plat, K = A.K, ui = A.ui, V = A.V;
  var video = $('video');
  var pl = A.player = {
    active: false, list: null, idx: 0, item: null, fmt: 'm3u8', triedAlt: false, played: false,
    failed: false, retry: 0, gen: 0, eng: null, menu: null, noResume: null, stalls: 0
  };
  var osdTimer = null, posTimer = null, stableTimer = null, stallTimer = null, retryTimer = null, lastOsd = 0, lastSave = 0;
  var ASPECTS = ['fit', 'fill', 'stretch'], ASPECT_NAME = { fit: T('Fit'), fill: T('Fill'), stretch: T('Stretch') };

  var LOCK_SVG = $('lockBtn').innerHTML.replace(/\s*Lock\s*$/, '');

  /* ---------- buffer cushion ----------
     After a stall a browser resumes as soon as it has a fraction of a second, so a weak
     connection stutters again and again. Instead the picture is held until a few seconds are
     buffered; each further stall on the same stream asks for a little more (4, 6, 8, 10 s). */
  var hold = { on: false, goal: 0, since: 0, timer: null, last: 0, lastAt: 0 };
  function ahead() {
    var b = video.buffered, t = video.currentTime, i;
    try { for (i = 0; i < b.length; i++) if (b.start(i) <= t + 0.5 && b.end(i) > t) return b.end(i) - t; } catch (e) {}
    return 0;
  }
  function endHold() {
    if (!hold.on) return;
    hold.on = false; clearInterval(hold.timer);
    try { video.playbackRate = 1; } catch (e) {}
  }
  function startHold() {
    if (!P.canHold || hold.on || !pl.played || pl.failed || pl.livePaused || video.paused || video.seeking) return;
    pl.stalls++;
    hold.goal = Math.min(10, 2 + 2 * pl.stalls);
    hold.on = true; hold.since = Date.now(); hold.last = ahead(); hold.lastAt = hold.since;
    try { video.playbackRate = 0; } catch (e) { hold.on = false; return; }
    clearInterval(hold.timer);
    hold.timer = setInterval(function () {
      var a = ahead(), now = Date.now(), d = video.duration;
      if (!pl.active || video.paused) { endHold(); return; }
      if (a > hold.last + 0.05) { hold.last = a; hold.lastAt = now; }
      /* enough buffered, the end of the video is buffered, or nothing has arrived for a while (let the stall watchdog decide) */
      if (a >= hold.goal || (isFinite(d) && d - video.currentTime - a < 0.5) || now - hold.lastAt > 8000 || now - hold.since > 45000) {
        endHold();
        if (a > 0.3) { clearTimeout(stallTimer); pmsg(''); }
        return;
      }
      pmsg(T('Buffering... ') + Math.min(99, Math.floor(a * 100 / hold.goal)) + '%');
    }, 250);
  }

  /* ---------- stream info (key I) ---------- */
  var infoTimer = null;
  function kbps(b) { return b >= 1e6 ? (b / 1e6).toFixed(1) + T(' Mbit/s') : Math.round(b / 1000) + T(' kbit/s'); }
  function drawInfo() {
    var s = pl.eng && pl.eng.stats ? pl.eng.stats() : { name: T('Direct'), bps: 0 }, q = video.getVideoPlaybackQuality ? video.getVideoPlaybackQuality() : null, a = ahead();
    A.setHtml($('pinfo'),
      T('<b>Picture</b>  ') + (video.videoWidth ? video.videoWidth + ' x ' + video.videoHeight : '-') + '\n' +
      T('<b>Player</b>   ') + A.esc(s.name) + '\n' +
      T('<b>Buffer</b>   ') + a.toFixed(1) + T(' s ahead') + (hold.on ? T('  (refilling to ') + hold.goal + ' s)' : '') + '\n' +
      (s.bps ? T('<b>Speed</b>    ') + kbps(s.bps) + '\n' : '') +
      T('<b>Stalls</b>   ') + pl.stalls + (q ? T('     <b>Dropped frames</b>  ') + q.droppedVideoFrames : ''));
  }
  function toggleInfo(on) {
    clearInterval(infoTimer);
    show($('pinfo'), on);
    if (on) { drawInfo(); infoTimer = setInterval(drawInfo, 1000); }
  }

  function pmsg(t) { $('pmsg').textContent = t || ''; }
  function killEngine() { if (pl.eng) { pl.eng.destroy(); pl.eng = null; } }
  function clearTimers() { clearTimeout(stableTimer); clearTimeout(stallTimer); clearTimeout(retryTimer); }

  function firstFmt(it) {
    if (it.u) {
      if (/\.m3u8(\?|$)/i.test(it.u)) return 'm3u8';
      return it.t === 'live' ? 'ts' : 'file';
    }
    if (it.t !== 'live') return 'file';
    return A.settings.fmt === 'ts' ? 'ts' : 'm3u8';
  }
  function applyVolume() {
    if (!P.hasVolume) return;
    try { video.volume = A.settings.vol; video.muted = !!A.settings.muted; } catch (e) {}
  }
  function applyAspect() { video.className = 'a-' + A.settings.aspect; }

  function setSrc() {
    var it = pl.item, url = A.streamUrl(it, pl.fmt), gen, pr;
    if (A.dlHold) A.dlHold(url);
    pmsg(T('Loading...'));
    pl.failed = false;
    endHold();
    killEngine(); clearTimers();
    gen = ++pl.gen;
    try {
      pl.eng = P.createEngine(video, url, pl.fmt, it.t === 'live',
        function () { return pl.played; },
        function () { if (gen === pl.gen) playErr(); });
      if (!pl.eng) { video.src = url; video.load(); }
      applyVolume();
      pr = video.play();
      if (pr && pr['catch']) pr['catch'](function (e) {
        if (gen === pl.gen && e && e.name === 'NotAllowedError') pmsg(T('Press ') + (P.label.ok || 'OK') + T(' to play'));
      });
    } catch (e) {
      setTimeout(function () { if (gen === pl.gen) playErr(); }, 0);
    }
  }

  function loadIdx(idx, opts) {
    var it = pl.list[idx];
    if (!it) return;
    savePos();
    closeMenu();
    pl.idx = idx; pl.item = it; pl.triedAlt = false; pl.played = false; pl.retry = 0; pl.livePaused = false; pl.stalls = 0;
    pl.noResume = opts && opts.fromStart ? it : null;
    pl.fmt = firstFmt(it);
    setOpen(it);
    if (it.t === 'live') { A.user.last = A.itemCopy(it); A.saveUser('last'); A.epg(it, function () { if (pl.item === it && pl.active) updateOsd(); }); }
    setSrc();
    showOsd();
  }

  function tick() {
    savePos();
    /* screen time for a kid profile counts only while something is really playing */
    if (pl.active && pl.played && !pl.failed && !video.paused && A.tickUsage(10) <= 0) { A.stopPlay(); A.showTimeUp(); }
  }
  A.startPlay = function (list, idx, opts) {
    if (A.isKid() && A.timeLeft() <= 0) { A.showTimeUp(); return; }
    pl.active = true; pl.list = list;
    ui.screen = 'player';
    show($('main'), false); show($('player'), true);
    applyAspect();
    clearInterval(posTimer);
    posTimer = setInterval(tick, 10000);
    loadIdx(idx, opts);
  };

  A.stopPlay = function () {
    var id;
    savePos();
    setOpen(null);
    pl.active = false;
    if (A.dlHold) A.dlHold('');
    endHold(); toggleInfo(false);
    clearInterval(posTimer); clearTimeout(osdTimer); clearTimers();
    closeMenu(); A.numCancel();
    killEngine();
    try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) {}
    pmsg('');
    show($('player'), false); show($('main'), true);
    ui.screen = 'main';
    if (pl.list === V.viewItems()) V.viewState().itemSel = pl.idx;
    id = V.curTab();
    if (ui.sub && ui.sub.kind === 'detail') V.detailButtons(ui.sub);
    else if (!ui.sub && (id === 'fav' || id === 'kcont')) V.buildItems(id);
    A.touch();
    V.render();
  };

  function savePos() {
    var it = pl.item, pos = A.user.pos, k, keys, i;
    if (!pl.active || !it || it.t === 'live') return;
    if (!(video.currentTime > 0)) return;
    lastSave = Date.now();
    pos[A.itemKey(it)] = { s: Math.floor(video.currentTime), at: Date.now() };
    keys = [];
    for (k in pos) if (pos.hasOwnProperty(k)) keys.push(k);
    if (keys.length > 150) {
      keys.sort(function (a, b) { return pos[a].at - pos[b].at; });
      for (i = 0; i < keys.length - 150; i++) delete pos[keys[i]];
    }
    A.saveUser('pos');
  }

  /* Remember what is on screen, so closing the app (or switching the TV off) mid-video
     can continue there next time. Cleared when the viewer leaves the player themself. */
  function setOpen(it) {
    var c = null;
    if (it && it.t !== 'live') {
      c = A.itemCopy(it);
      if (it.st) c.st = it.st;
      if (it.sr) c.sr = it.sr;
      if (it.lid) { c.lid = it.lid; c.lx = it.lx; }
    }
    if (!c && !A.user.open) return;
    A.user.open = c; A.saveUser('open');
  }
  A.resumeOpen = function () {
    var it = A.user.open;
    if (!it || !A.settings.autoResume) return false;
    if (A.offline && !(A.dlLocal && A.dlLocal(it))) return false;
    A.startPlay([it], 0);
    return pl.active;
  };
  function addRecent(it) {
    var r = A.user.recent, k = A.itemKey(it), i, c;
    for (i = r.length - 1; i >= 0; i--) if (A.itemKey(r[i]) === k) r.splice(i, 1);
    c = A.itemCopy(it);
    if (it.st) c.st = it.st;
    if (it.sr) c.sr = it.sr;
    r.unshift(c);
    if (r.length > 30) r.length = 30;
    A.saveUser('recent');
  }

  /* ---------- OSD and control bar ---------- */
  function multi() {
    var it = pl.item;
    return !!it && pl.list.length > 1 && (it.t === 'live' || it.t === 'episode');
  }
  function renderCtl() {
    var it = pl.item, live = it.t === 'live', b = [['back', T('&#8249; Back')]], h = '', i, off = video.muted || !video.volume;
    if (multi()) b.push(['prev', live ? 'CH -' : T('Previous')]);
    if (!live) b.push(['play', video.paused ? T('Play') : T('Pause')]);
    if (multi()) b.push(['next', live ? 'CH +' : T('Next')]);
    if (P.hasVolume) b.push(['mute', off ? T('Unmute') : T('Mute')]);
    for (i = 0; i < b.length; i++) h += '<span class="cb" data-a="' + b[i][0] + '">' + b[i][1] + '</span>';
    if (P.hasVolume) h += '<span id="vol"><span id="volFill"></span></span>';
    h += '<span class="grow"></span>';
    b = A.isKid() ? [] : [['fav', '&#9733; ' + (A.isFav(it) ? T('In favorites') : T('Favorite'))]];
    b = b.concat([['audio', T('Audio')], ['subs', T('Subtitles')], ['aspect', T('Picture: ') + ASPECT_NAME[A.settings.aspect]]]);
    if (P.hasExternal && !A.isKid()) b.push(['ext', P.externalName]);
    if (P.hasFullscreen) b.push(['full', T('Full screen')]);
    if (P.hasLock) b.push(['lock', LOCK_SVG + T(' Lock')]);
    for (i = 0; i < b.length; i++) h += '<span class="cb" data-a="' + b[i][0] + '">' + b[i][1] + '</span>';
    setHtml($('ctl'), h);
    if (P.hasVolume) $('volFill').style.width = (off ? 0 : Math.round(video.volume * 100)) + '%';
  }
  function hintLine(live) {
    var L = P.label, p = [];
    if (A.isKid()) return (live ? T('Up / Down  change channel') : (L.ok || 'OK') + T('  play / pause   ·   Left / Right  30 sec')) + '   ·   ' + (L.back || 'Back') + T('  my shows');
    if (live) p.push((L.page ? T('Up / Down') : T('Up / Down or CH +/-')) + T('  change channel'), T('0-9  channel number'));
    if (live && L.fav) p.push(T('Space  pause'));
    else p.push((L.ok || 'OK') + (L.fav ? T(' / Space') : '') + T('  play / pause'), T('Left / Right  30 sec'));
    p.push((L.fav || T('Yellow')) + T('  favorite'), (L.audio || T('Red')) + T('  audio'), (L.subs || T('Green')) + T('  subtitles'));
    if (P.hasExternal) p.push(L.ext + T('  open in ') + P.externalName);
    p.push((L.back || 'Back') + T('  list'));
    if (P.help) p.push(T('F1  all keys'));
    return p.join('   ·   ');
  }
  function updateOsd() {
    var it = pl.item, live, d, c, e, h = '';
    if (!it) return;
    lastOsd = Date.now();
    live = it.t === 'live';
    setHtml($('osdTitle'), (live && it.m ? '<span class="no">' + esc(it.m) + '</span>' : '') + esc(it.st ? it.st + '  ·  ' + it.n : it.n) +
      (A.isFav(it) ? ' <span class="star">&#9733;</span>' : ''));
    if (live) {
      $('osdSub').textContent = (pl.idx + 1) + ' / ' + pl.list.length;
      e = A.epgNow(A.epgPeek(it));
      if (e.now) h = T('<b>Now</b> ') + esc(e.now.title) + ' <span class="dimtxt">' + A.clock(e.now.s) + ' - ' + A.clock(e.now.e) + '</span>';
      if (e.next) h += (h ? '<span class="sep"></span>' : '') + T('<b>Next</b> ') + esc(e.next.title) + ' <span class="dimtxt">' + A.clock(e.next.s) + '</span>';
      setHtml($('osdEpg'), h);
      show($('bar'), !!e.now);
      A.setCls($('bar'), 'seek', false);
      if (e.now) $('barFill').style.width = Math.max(0, Math.min(100, (Date.now() - e.now.s) / (e.now.e - e.now.s) * 100)) + '%';
    } else {
      d = video.duration; c = video.currentTime || 0;
      $('osdSub').textContent = A.fmtTime(c) + (d && isFinite(d) ? ' / ' + A.fmtTime(d) : '') + (video.paused ? T('   ·   Paused') : '');
      setHtml($('osdEpg'), '');
      show($('bar'), !!(d && isFinite(d)));
      A.setCls($('bar'), 'seek', true);
      if (d && isFinite(d)) $('barFill').style.width = Math.min(100, c / d * 100) + '%';
    }
    renderCtl();
    $('osdHint').textContent = hintLine(live);
  }
  function showOsd(keep) {
    updateOsd();
    show($('osd'), true);
    A.setCls($('player'), 'idle', false);
    clearTimeout(osdTimer);
    if (!keep && !pl.menu) osdTimer = setTimeout(function () { show($('osd'), false); A.setCls($('player'), 'idle', true); }, 4500);
  }
  A.showOsd = showOsd;
  /* for callers outside the player (the phone remote) */
  A.playerCtl = {
    toggle: function () { if (pl.item && pl.item.t === 'live') toggleLivePause(); else togglePause(); },
    seek: function (sec) { if (seekable()) seek(sec); },
    seekTo: seekTo, setVolume: setVolume, toggleMute: toggleMute, zap: zap
  };

  /* ---------- actions ---------- */
  function zap(dir) {
    var n = pl.list.length, j = pl.idx, c;
    for (c = 0; c < n; c++) {
      j = (j + dir + n) % n;
      if (pl.list[j].t === pl.item.t) { if (j !== pl.idx) loadIdx(j); return; }
    }
  }
  function seekable() { var d = video.duration; return pl.item && pl.item.t !== 'live' && d && isFinite(d); }
  function seek(sec) {
    var d = video.duration, t = (video.currentTime || 0) + sec;
    if (d && isFinite(d)) t = Math.min(d - 2, t);
    try { video.currentTime = Math.max(0, t); } catch (e) {}
    showOsd();
  }
  function seekTo(ratio) {
    if (!seekable()) return;
    try { video.currentTime = Math.max(0, Math.min(video.duration - 2, video.duration * ratio)); } catch (e) {}
    showOsd();
  }
  function togglePause() {
    if (video.paused) { var pr = video.play(); if (pr && pr['catch']) pr['catch'](function () {}); showOsd(); }
    else { video.pause(); showOsd(true); }
  }
  function setVolume(v) {
    if (!P.hasVolume) return;
    v = Math.max(0, Math.min(1, Math.round(v * 20) / 20));
    A.settings.vol = v; A.settings.muted = false;
    A.saveSettings(); applyVolume(); showOsd();
  }
  function toggleMute() {
    if (!P.hasVolume) return;
    A.settings.muted = !A.settings.muted;
    if (!A.settings.muted && !A.settings.vol) A.settings.vol = 0.5;
    A.saveSettings(); applyVolume(); showOsd();
  }
  function cycleAspect() {
    var i = ASPECTS.indexOf(A.settings.aspect);
    A.settings.aspect = ASPECTS[(i + 1) % ASPECTS.length];
    A.saveSettings(); applyAspect(); showOsd();
  }
  function openExt() {
    var it = pl.item;
    if (!P.hasExternal || !it) return;
    try { video.pause(); } catch (e) {}
    P.openExternal(A.remoteUrl(it, it.t === 'live' ? 'ts' : pl.fmt), function (ok) {
      A.toast(ok ? T('Opened in ') + P.externalName : P.externalName + T(' was not found on this device'));
    });
  }
  function retryNow() { pl.retry = 0; pl.triedAlt = false; pl.played = false; pl.fmt = firstFmt(pl.item); setSrc(); showOsd(); }

  /* ---------- audio / subtitle tracks ---------- */
  function tracks(kind) {
    var e = pl.eng, l, names = [], map = [], sel = -1, i;
    if (kind === 'audio') {
      if (e && e.audio) { l = e.audio(); if (l.length) return { names: l, sel: e.audioSel(), set: e.setAudio }; }
      l = video.audioTracks;
      if (!l || !l.length) return null;
      for (i = 0; i < l.length; i++) { names.push(l[i].label || l[i].language || (T('Track ') + (i + 1))); if (l[i].enabled) sel = i; }
      return { names: names, sel: sel, set: function (j) { for (var n = 0; n < l.length; n++) l[n].enabled = n === j; } };
    }
    if (e && e.subs) { l = e.subs(); if (l.length) return { names: l, sel: e.subSel(), set: e.setSub }; }
    l = video.textTracks;
    for (i = 0; i < (l ? l.length : 0); i++) {
      if (l[i].kind !== 'subtitles' && l[i].kind !== 'captions') continue;
      if (l[i].mode === 'showing') sel = map.length;
      map.push(l[i]); names.push(l[i].label || l[i].language || (T('Subtitle ') + (map.length + 1)));
    }
    if (!map.length) return null;
    return { names: names, sel: sel, set: function (j) { for (var n = 0; n < map.length; n++) map[n].mode = n === j ? 'showing' : 'disabled'; } };
  }
  function renderMenu() {
    var m = pl.menu, h, i;
    if (!m) { show($('pmenu'), false); return; }
    h = '<div class="mtitle">' + m.title + '</div>';
    for (i = 0; i < m.rows.length; i++) {
      h += '<div class="row' + (i === m.sel ? ' sel foc' : '') + '" data-i="' + i + '"><span class="nm" dir="auto">' + esc(m.rows[i].n) +
        '</span>' + (m.rows[i].i === m.cur ? '<span class="val">&#10003;</span>' : '') + '</div>';
    }
    setHtml($('pmenu'), h);
    show($('pmenu'), true);
  }
  function openMenu(kind) {
    var t = tracks(kind), rows = [], i, sel = 0;
    if (!t || (kind === 'audio' && t.names.length < 2)) {
      A.toast(kind === 'audio' ? T('This stream has no other audio tracks') : T('This stream has no subtitles'));
      return;
    }
    if (kind === 'subs') rows.push({ n: T('Off'), i: -1 });
    for (i = 0; i < t.names.length; i++) rows.push({ n: t.names[i], i: i });
    for (i = 0; i < rows.length; i++) if (rows[i].i === t.sel) sel = i;
    pl.menu = { title: kind === 'audio' ? T('Audio') : T('Subtitles'), rows: rows, sel: sel, cur: t.sel, set: t.set };
    renderMenu();
  }
  function closeMenu() { if (pl.menu) { pl.menu = null; renderMenu(); } }
  function menuPick(i) {
    var m = pl.menu, r = m && m.rows[i];
    if (!r) return;
    try { m.set(r.i); } catch (e) {}
    A.toast(m.title + ': ' + r.n);
    closeMenu();
  }
  function menuKey(k) {
    var m = pl.menu;
    if (k === K.UP) { m.sel = Math.max(0, m.sel - 1); renderMenu(); }
    else if (k === K.DOWN) { m.sel = Math.min(m.rows.length - 1, m.sel + 1); renderMenu(); }
    else if (k === K.OK) menuPick(m.sel);
    else if (k === K.BACK || k === K.ESC || k === K.LEFT || k === K.RED || k === K.GREEN) closeMenu();
    return true;
  }

  /* ---------- errors and recovery ---------- */
  function fail(msg) {
    killEngine(); clearTimers();
    pl.failed = true;
    pmsg(msg);
    showOsd(true);
  }
  function playErr() {
    var it = pl.item, gen;
    if (!pl.active || !it || pl.failed || pl.livePaused) return;
    if (it.t !== 'live') { fail(P.cantPlay); return; }
    /* never started: the other format may work */
    if (!pl.played && !pl.triedAlt && P.formats.length > 1) {
      pl.triedAlt = true;
      pl.fmt = pl.fmt === 'ts' ? 'm3u8' : 'ts';
      setSrc();
      return;
    }
    /* was playing and dropped: reconnect in the same format */
    if (pl.played && pl.retry < 3) {
      pl.retry++;
      killEngine(); clearTimers();
      pmsg(T('Reconnecting...'));
      gen = ++pl.gen;
      retryTimer = setTimeout(function () { if (pl.active && pl.item === it && gen === pl.gen) setSrc(); }, 1500 * pl.retry);
      return;
    }
    fail(T('This channel is not working right now. Press ') + (P.label.ok || 'OK') + T(' to try again.'));
  }

  video.addEventListener('error', function () { if (!pl.eng) playErr(); });
  video.addEventListener('playing', function () {
    var it = pl.item, gen = pl.gen;
    if (!pl.active || !it) return;
    pmsg('');
    clearTimeout(stallTimer);
    if (!pl.played) { pl.played = true; addRecent(it); }
    clearTimeout(stableTimer);
    stableTimer = setTimeout(function () {
      if (!pl.active || gen !== pl.gen) return;
      pl.retry = 0;
      /* remember the other format only once it has proved itself */
      if (it.t === 'live' && !it.u && pl.triedAlt && A.settings.fmt !== pl.fmt) { A.settings.fmt = pl.fmt; A.saveSettings(); }
    }, 10000);
  });
  video.addEventListener('waiting', function () {
    var gen = pl.gen;
    if (!pl.active) return;
    pmsg(T('Buffering...'));
    startHold();
    clearTimeout(stallTimer);
    if (pl.item && pl.item.t === 'live') {
      stallTimer = setTimeout(function () { if (pl.active && gen === pl.gen) { pl.played = true; playErr(); } }, 20000);
    }
  });
  video.addEventListener('loadedmetadata', function () {
    var it = pl.item, p;
    if (!pl.active || !it || it.t === 'live' || pl.noResume === it) return;
    p = A.user.pos[A.itemKey(it)];
    if (p && p.s > A.RESUME_MIN && (!isFinite(video.duration) || p.s < video.duration - 60)) {
      try { video.currentTime = p.s; A.toast(T('Resumed from ') + A.fmtTime(p.s)); } catch (e) {}
    }
  });
  video.addEventListener('timeupdate', function () {
    if (pl.active && Date.now() - lastSave > 5000) savePos();
    if (pl.active && Date.now() - lastOsd > 900 && !$('osd').classList.contains('hidden')) updateOsd();
  });
  /* save at every moment the app may be about to go away */
  video.addEventListener('seeking', endHold);
  video.addEventListener('pause', savePos);
  video.addEventListener('seeked', savePos);
  window.addEventListener('pagehide', savePos);
  window.addEventListener('beforeunload', savePos);
  document.addEventListener('visibilitychange', function () { if (document.hidden) savePos(); });
  video.addEventListener('ended', function () {
    var it = pl.item;
    if (!pl.active || !it) return;
    if (it.t === 'live') { pl.played = true; playErr(); return; }
    delete A.user.pos[A.itemKey(it)]; A.saveUser('pos');
    if (it.t === 'episode' && pl.idx < pl.list.length - 1) loadIdx(pl.idx + 1);
    else A.stopPlay();
  });

  /* ---------- keys ---------- */
  /* live TV cannot really be paused: hold the picture, then rejoin the live stream */
  function toggleLivePause() {
    if (pl.livePaused) { pl.livePaused = false; retryNow(); return; }
    endHold();
    if (pl.failed || !pl.played) return;
    pl.livePaused = true;
    try { video.pause(); } catch (e) {}
    clearTimers();
    pmsg(T('Paused  ·  ') + (P.label.fav ? 'Space' : T('Play')) + T(' to go back to live'));
    showOsd(true);
  }
  A.onKeyPlayer = function (k, e) {
    var it = pl.item, live = it && it.t === 'live', d, step = e && e.shiftKey ? 10 : e && e.ctrlKey ? 300 : 30;
    if (pl.menu) return menuKey(k);
    if (A.num.buf) {
      if (k === K.OK) { A.numCommit(); return true; }
      if (k === K.BACK || k === K.ESC) { A.numCancel(); return true; }
    }
    d = A.digit(k);
    if (d != null && live && !A.isKid()) { A.numDigit(d); return true; }
    if (k === K.BACK || k === K.ESC || k === K.STOP) { A.stopPlay(); return true; }
    if (k === K.YELLOW) { A.toggleFav(it); showOsd(); return true; }
    if (k === K.EXT) { if (!A.isKid()) openExt(); return true; }
    if (k === K.RED) { openMenu('audio'); return true; }
    if (k === K.GREEN) { openMenu('subs'); return true; }
    if (k === K.ASPECT || k === K.BLUE) { cycleAspect(); return true; }
    if (k === K.MUTE) { toggleMute(); return true; }
    if (k === K.INFO) { toggleInfo($('pinfo').classList.contains('hidden')); return true; }
    if (k === K.VOLUP) { setVolume(A.settings.vol + 0.05); return true; }
    if (k === K.VOLDN) { setVolume(A.settings.vol - 0.05); return true; }
    if (live) {
      if (k === K.UP || k === K.CHUP) { zap(1); return true; }
      if (k === K.DOWN || k === K.CHDN) { zap(-1); return true; }
      if (k === K.PLAY || k === K.PAUSE) { toggleLivePause(); return true; }
      if (k === K.OK) { if (pl.failed) retryNow(); else if (pl.livePaused) toggleLivePause(); else showOsd(); return true; }
      if (k === K.LEFT || k === K.RIGHT) { showOsd(); return true; }
      return false;
    }
    if (k === K.OK || k === K.PLAY || k === K.PAUSE) { togglePause(); return true; }
    if (k === K.LEFT) { seek(-step); return true; }
    if (k === K.RIGHT) { seek(step); return true; }
    d = A.digit(k);
    if (d != null && seekable()) { seekTo(d / 10); showOsd(); return true; }   /* 0-9: jump to 0% ... 90% */
    if (k === K.HOME && seekable()) { seekTo(0); showOsd(); return true; }
    if (k === K.RW) { seek(-120); return true; }
    if (k === K.FF) { seek(120); return true; }
    if (k === K.CHUP && it.t === 'episode') { zap(1); return true; }
    if (k === K.CHDN && it.t === 'episode') { zap(-1); return true; }
    if (k === K.UP) { if (P.hasVolume) setVolume(A.settings.vol + 0.05); else showOsd(); return true; }
    if (k === K.DOWN) { if (P.hasVolume) setVolume(A.settings.vol - 0.05); else showOsd(); return true; }
    return false;
  };

  /* Play a live channel picked by number. */
  A.playChannel = function (hit) {
    if (pl.active) { pl.list = hit.list; loadIdx(hit.idx); }
    else A.startPlay(hit.list, hit.idx);
  };

  /* When the app auto-opens the last channel before the lists have loaded,
     hook the full channel list in afterwards so channel up/down works. */
  A.attachLastList = function () {
    var d = A.data.live, it = pl.item, list, i;
    if (!d || !pl.active || !it || it.t !== 'live' || pl.list.length !== 1) return;
    list = d.byCat[it.c] || d.items;
    for (i = 0; i < list.length; i++) if (list[i].id === it.id) { pl.list = list; pl.idx = i; pl.item = list[i]; return; }
  };

  /* ---------- pointer (mouse / Magic Remote) ---------- */
  function ratioIn(el, e) {
    var r = el.getBoundingClientRect();
    return r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0;
  }
  function attrUp(e, attr, stop) {
    var el = e.target;
    while (el && el !== stop) {
      if (el.getAttribute && el.getAttribute(attr) != null) return el.getAttribute(attr);
      el = el.parentNode;
    }
    return null;
  }
  var drag = null, lastMove = 0, lastX = -1, lastY = -1;
  $('ctl').addEventListener('click', function (e) {
    var a = attrUp(e, 'data-a', $('ctl'));
    e.stopPropagation();
    if (a === 'back') { A.stopPlay(); return; }
    if (a === 'lock') { A.setLock(true); return; }
    if (a === 'fav') { A.toggleFav(pl.item); showOsd(); return; }
    if (a === 'prev') zap(-1); else if (a === 'next') zap(1);
    else if (a === 'play') togglePause(); else if (a === 'mute') toggleMute();
    else if (a === 'audio') openMenu('audio'); else if (a === 'subs') openMenu('subs');
    else if (a === 'aspect') cycleAspect(); else if (a === 'ext') openExt();
    else if (a === 'full') P.toggleFullscreen();
  });
  $('ctl').addEventListener('mousedown', function (e) {
    var v = $('vol');
    if (v && (e.target === v || e.target.parentNode === v)) { drag = 'vol'; setVolume(ratioIn(v, e)); e.preventDefault(); }
  });
  $('bar').addEventListener('mousedown', function (e) {
    if (!seekable()) return;
    drag = 'seek'; seekTo(ratioIn($('barTrack'), e)); e.preventDefault();
  });
  /* Picture of the moment under the pointer. A second, silent video element seeks in the same
     file, so only for downloaded videos (P.seekPreview): for a stream it would be a second
     connection to the provider, and most subscriptions allow one. */
  var pv = $('barPv'), pvSrc = '', pvWant = 0, pvTimer = null, pvBad = '';
  function pvSeek() {
    pvTimer = null;
    if (!pvSrc || pv.readyState < 1 || pv.seeking) return;
    if (Math.abs(pv.currentTime - pvWant) > 0.5) { try { pv.currentTime = pvWant; } catch (e) {} }
  }
  function pvOff() {
    clearTimeout(pvTimer); pvTimer = null;
    if (pvSrc) { pvSrc = ''; pv.removeAttribute('src'); try { pv.load(); } catch (e) {} }
    show(pv, false); A.setCls($('barTip'), 'pic', false);
  }
  function pvShow(t) {
    var src = video.currentSrc || '';
    /* a stream only when the user switched it on (Settings), and not again after it failed */
    if (!P.seekPreview || src === pvBad || !(src.indexOf('iptv-file:') === 0 || (A.settings.pvStream && /^https?:/.test(src)))) { if (pvSrc) pvOff(); return; }
    if (pvSrc !== src) { pvSrc = src; pv.src = src; }
    pvWant = t;
    show(pv, true); A.setCls($('barTip'), 'pic', true);
    if (!pvTimer) pvTimer = setTimeout(pvSeek, 60);
  }
  pv.addEventListener('error', function () { if (pvSrc) { pvBad = pvSrc; pvOff(); } });
  pv.addEventListener('loadedmetadata', pvSeek);
  pv.addEventListener('seeked', pvSeek);
  video.addEventListener('emptied', pvOff);
  $('bar').addEventListener('mousemove', function (e) {
    var tip = $('barTip'), r, w, half;
    if (!seekable()) { show(tip, false); return; }
    r = ratioIn($('barTrack'), e);
    $('barTime').textContent = A.fmtTime(video.duration * r);
    pvShow(video.duration * r);
    show(tip, true);
    /* keep the whole box inside the bar */
    w = $('barTrack').getBoundingClientRect().width; half = tip.offsetWidth / 2;
    tip.style.left = (w > 2 * half ? Math.max(half / w, Math.min(1 - half / w, r)) * 100 : 50) + '%';
  });
  $('bar').addEventListener('mouseleave', function () { show($('barTip'), false); });
  $('bar').addEventListener('click', function (e) { e.stopPropagation(); });
  document.addEventListener('mousemove', function (e) {
    /* a browser also sends moves when the page changes under a still pointer: track the
       real position all the time (not only while playing) so those can be told apart */
    var moved = e.screenX !== lastX || e.screenY !== lastY;
    lastX = e.screenX; lastY = e.screenY;
    if (!pl.active || A.locked) return;
    if (drag === 'vol') setVolume(ratioIn($('vol'), e));
    else if (drag === 'seek') seekTo(ratioIn($('barTrack'), e));
    else if (moved && Date.now() - lastMove > 250) { lastMove = Date.now(); showOsd(); }
  });
  document.addEventListener('mouseup', function () { drag = null; });
  $('pmenu').addEventListener('click', function (e) {
    var i = attrUp(e, 'data-i', $('pmenu'));
    e.stopPropagation();
    if (i != null) menuPick(parseInt(i, 10));
  });
  $('player').addEventListener('click', function () {
    if (!pl.active) return;
    if (pl.menu) { closeMenu(); return; }
    if (pl.item && pl.item.t !== 'live') togglePause(); else if (pl.failed) retryNow(); else showOsd();
  });
  $('player').addEventListener('dblclick', function (e) {
    if (attrUp(e, 'data-a', $('player')) == null && P.hasFullscreen) P.toggleFullscreen();
  });
  $('osd').addEventListener('dblclick', function (e) { e.stopPropagation(); });
  $('player').addEventListener('wheel', function (e) {
    if (pl.active && !pl.menu && P.hasVolume) setVolume(A.settings.vol + (e.deltaY < 0 ? 0.05 : -0.05));
  });
})();
