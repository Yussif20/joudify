/* Joudify phone remote: the page a phone opens from the PC (served by remote-main.js) or from
   the TV (served by tv/service/server.js, same protocol). It talks to that device only: POST /api/rpc (commands), GET /api/events (what is on screen).
   It never gets a stream address or a login, only names, pictures and item keys. */
(function () {
  'use strict';
  /* ---------- language ----------
     Arabic or English. The page follows the language of the app it controls (hello / state
     carry it); until it knows, the phone's own language. A change reloads the page once. */
  var LKEY = 'joudify.remote.lang', LANG = null;
  try { LANG = window.localStorage.getItem(LKEY); } catch (e) {}
  if (LANG !== 'ar' && LANG !== 'en') LANG = /^ar\b/i.test(navigator.language || '') ? 'ar' : 'en';
  var AR = {
    'Remote': 'التحكم', 'Live': 'مباشر', 'Movies': 'أفلام', 'Series': 'مسلسلات', 'Favs': 'المفضلة', 'Recent': 'الأخيرة', 'My shows': 'برامجي',
    'The code has 6 digits': 'الرمز مكوّن من 6 أرقام', 'Wrong code': 'رمز خاطئ', 'Cannot reach the': 'تعذر الوصول إلى', '. Is Joudify open?': '. هل Joudify مفتوح؟',
    'This phone was disconnected. Type the new code.': 'تم فصل هذا الهاتف. اكتب الرمز الجديد.', 'Connected': 'متصل', 'Not connected': 'غير متصل',
    'Could not play': 'تعذر التشغيل', 'Starting...': 'جارٍ البدء...', 'Paused': 'متوقف مؤقتاً', 'Playing': 'يعمل الآن',
    'Previous channel': 'القناة السابقة', 'Back 30 seconds': 'رجوع 30 ثانية', 'Next channel': 'القناة التالية', 'Forward 30 seconds': 'تقديم 30 ثانية',
    'PIN: move with the arrows, OK on each digit': 'الرمز: تحرك بالأسهم واضغط OK على كل رقم', 'Sign in on the': 'سجّل الدخول على',
    'Who is watching? Choose with the arrows and OK': 'من يشاهد؟ اختر بالأسهم ثم OK', 'Screen time is over for today': 'انتهى وقت المشاهدة لليوم',
    'Now playing': 'يعمل الآن', 'Unmute': 'تشغيل الصوت', 'Mute (': 'كتم (', 'Mute': 'كتم', 'Switch account (now: Account': 'تبديل الحساب (الحالي: الحساب',
    'Type on the': 'اكتب على', 'Type on the PC': 'اكتب على الكمبيوتر', 'Loading...': 'جارٍ التحميل...', 'Nothing found': 'لا توجد نتائج', 'Nothing here yet': 'لا يوجد شيء هنا بعد',
    'Live TV': 'البث المباشر', 'Movie': 'فيلم', 'Episode': 'حلقة', 'Watched to': 'شوهد حتى', 'Favorite': 'مفضلة', 'Playing on the': 'يعمل الآن على',
    'Cancel': 'إلغاء', 'Close': 'إغلاق', 'Resume from': 'متابعة من', 'Play from the start': 'تشغيل من البداية', 'Play on the': 'تشغيل على',
    'Remove from favorites': 'إزالة من المفضلة', 'Add to favorites': 'إضافة إلى المفضلة', 'Season': 'الموسم', 'No episodes': 'لا توجد حلقات',
    'Install the Joudify Remote app': 'تثبيت تطبيق Joudify Remote', 'Download the app': 'تنزيل التطبيق', 'The app opens even when the': 'التطبيق يفتح حتى لو كان',
    ' is off and finds it by itself.\n\n1. Tap Download, then open the downloaded file.\n2. Android asks to allow installing from this browser: allow it once.\n3. Tap Install, then open Joudify Remote.': ' مطفأً ويعثر عليه بنفسه.\n\n1. اضغط «تنزيل» ثم افتح الملف الذي تم تنزيله.\n2. سيطلب أندرويد السماح بالتثبيت من هذا المتصفح: اسمح مرة واحدة.\n3. اضغط «تثبيت» ثم افتح Joudify Remote.',
    'Put Joudify Remote on the home screen': 'ضع Joudify Remote على الشاشة الرئيسية',
    '1. Open this page in Safari.\n2. Tap the Share button.\n3. Tap "Add to Home Screen".\n\nIt then opens from its own icon, like an app.': '1. افتح هذه الصفحة في Safari.\n2. اضغط زر المشاركة.\n3. اضغط «إضافة إلى الشاشة الرئيسية».\n\nبعدها يفتح من أيقونته مثل أي تطبيق.',
    '1. Tap the \u22EE menu of the browser (top right).\n2. Tap "Add to Home screen" (or "Install app").\n3. Tap Add.\n\nIt then opens from its own icon, like an app, and connects by itself.': '1. اضغط قائمة \u22EE في المتصفح (أعلى اليمين).\n2. اضغط «إضافة إلى الشاشة الرئيسية» (أو «تثبيت التطبيق»).\n3. اضغط «إضافة».\n\nبعدها يفتح من أيقونته مثل أي تطبيق ويتصل بنفسه.',
    'PC': 'الكمبيوتر', 'TV': 'التلفزيون', 'Switch account': 'تبديل الحساب', 'Switch profile': 'تبديل الملف الشخصي', 'Switch profile (now:': 'تبديل الملف الشخصي (الحالي:', 'Choose a profile': 'اختر ملفاً شخصياً',
    'Kid': 'طفل', 'Type the PIN with the arrows and OK': 'اكتب الرمز بالأسهم ثم OK', 'Switching to': 'جارٍ التبديل إلى', 'Numbered as in Settings > Accounts and playlists on the': 'الترقيم كما في الإعدادات > الحسابات والقوائم على',
    /* index.html */
    'Type the 6-digit code shown on the': 'اكتب الرمز المكوّن من 6 أرقام الظاهر على', '(Settings > Connect a phone).': '(الإعدادات > ربط هاتف).',
    'Connect': 'اتصال', 'Connecting': 'جارٍ الاتصال', 'Install': 'تثبيت', 'Switch': 'تبديل', 'Looking for Joudify on the': 'جارٍ البحث عن Joudify على',
    'Turn the': 'شغّل', 'on and open Joudify. This page connects by itself.': 'وافتح Joudify. هذه الصفحة تتصل بنفسها.', 'Back': 'رجوع',
    'Page \u25b2': 'صفحة \u25b2', 'Page \u25bc': 'صفحة \u25bc', 'Send': 'إرسال', 'Vol \u2212': 'الصوت \u2212', 'Vol +': 'الصوت +', 'Search': 'بحث',
    'Category': 'التصنيف', 'Down': 'أسفل', 'Forward': 'تقديم', 'Left': 'يسار', 'Pairing code': 'رمز الربط', 'Play or pause': 'تشغيل أو إيقاف',
    'Position': 'الموضع', 'Right': 'يمين', 'Stop': 'إيقاف', 'Up': 'أعلى', 'Volume down': 'خفض الصوت', 'Volume up': 'رفع الصوت'
  };
  function T(s) {
    var m, v;
    if (LANG !== 'ar' || typeof s !== 'string' || !s) return s;
    v = AR[s];
    if (v != null) return v;
    m = /^([\s\u00b7]*)([\s\S]*?)([\s\u00b7]*)$/.exec(s);
    v = AR[m[2]];
    return v == null ? s : m[1] + v + m[3];
  }
  function useLang(l) {
    if ((l !== 'ar' && l !== 'en') || l === LANG) return;
    try { window.localStorage.setItem(LKEY, l); } catch (e) { return; }   /* cannot remember it: do not loop */
    location.reload();
  }
  (function () {
    function walk(el) {
      var n, i, a = ['placeholder', 'title', 'aria-label'];
      for (n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) n.nodeValue = T(n.nodeValue);
        else if (n.nodeType === 1 && n.tagName !== 'SCRIPT') {
          for (i = 0; i < a.length; i++) if (n.getAttribute(a[i])) n.setAttribute(a[i], T(n.getAttribute(a[i])));
          walk(n);
        }
      }
    }
    document.documentElement.lang = LANG;
    if (LANG !== 'ar') return;
    document.documentElement.dir = 'rtl';
    walk(document.body);
  })();
  var $ = function (id) { return document.getElementById(id); };
  var KEY = 'joudify.remote.token';
  var LABELS = { remote: T('Remote'), live: T('Live'), vod: T('Movies'), series: T('Series'), fav: T('Favs'), recent: T('Recent'), kid: T('My shows') };
  var PAGE = 60;

  var token = '', es = null, state = null, connected = false;
  var view = 'remote';
  var list = { type: '', cat: '*', q: '', sig: '', total: 0, items: [], loading: false, req: 0, done: false };
  var eps = { sig: '', items: [], seasons: [], season: '' };
  var APP = window.JoudifyApp || null;   /* set when this page runs inside the Android app (android/) */
  var wasLost = false, lostFor = 0;
  var lastGen = null;
  var DEV = T('PC');   /* what this page controls: 'PC', or 'TV' when the TV's service says so */
  var seeking = false, toastTimer = null, qTimer = null, typeTimer = null, navSig = '';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function show(e, on) { e.classList.toggle('hidden', !on); }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; show(t, true);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { show(t, false); }, 2600);
  }
  function setDev(name) {
    var n = document.querySelectorAll('.dev'), i;
    DEV = T(name === 'TV' ? 'TV' : 'PC');
    for (i = 0; i < n.length; i++) n[i].textContent = DEV;
  }
  function buzz() { try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) {} }
  function clock(s) {
    s = Math.max(0, s | 0);
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x;
  }
  function bg(node, url) { node.style.backgroundImage = url ? 'url("' + String(url).replace(/["\\\n]/g, '') + '")' : ''; }

  /* ---------- pairing ---------- */
  function readToken() {
    var m = /[#&]t=([0-9a-f]{32})/.exec(location.hash || '');
    if (m) {
      token = m[1];
      try { localStorage.setItem(KEY, token); } catch (e) {}
      try { history.replaceState(null, '', location.pathname); } catch (e) { location.hash = ''; }
      if (APP) APP.paired(token);
    } else {
      try { token = localStorage.getItem(KEY) || ''; } catch (e) { token = ''; }
    }
  }
  function unpair(msg) {
    token = '';
    try { localStorage.removeItem(KEY); } catch (e) {}
    if (APP) APP.forget();
    if (es) { es.close(); es = null; }
    connected = false;
    show($('app'), false); show($('eps'), false); show($('sheet'), false); show($('pair'), true);
    $('pairMsg').textContent = msg || '';
  }
  function pair() {
    var code = $('code').value.replace(/\D/g, '');
    if (code.length !== 6) { $('pairMsg').textContent = T('The code has 6 digits'); return; }
    $('pairMsg').textContent = '';
    fetch('/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: code }) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (!r.token) { $('pairMsg').textContent = r.error || T('Wrong code'); return; }
        token = r.token;
        try { localStorage.setItem(KEY, token); } catch (e) {}
        if (APP) APP.paired(token);
        $('code').value = '';
        start();
      })
      .catch(function () { $('pairMsg').textContent = T('Cannot reach the ') + DEV + T('. Is Joudify open?'); });
  }

  /* ---------- talking to the PC ---------- */
  function rpc(m, p) {
    return fetch('/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Token': token }, body: JSON.stringify({ m: m, p: p || {} }) })
      .then(function (r) {
        if (r.status === 401) { unpair(T('This phone was disconnected. Type the new code.')); throw new Error('unpaired'); }
        return r.json();
      });
  }
  /* a command whose only answer is "ok" or an error to show */
  function cmd(m, p) {
    return rpc(m, p).then(function (r) { if (r && r.error) toast(r.error); return r; })
      .catch(function (e) { if (e.message !== 'unpaired') toast(T('Cannot reach the ') + DEV); return { error: 1 }; });
  }
  function setStatus() {
    var s = $('status');
    s.className = 'status ' + (connected ? 'on' : 'off');
    s.textContent = connected ? (state && state.profile ? state.profile : T('Connected')) : T('Not connected');
    show($('offline'), !connected);
  }
  function listen() {
    if (es) es.close();
    es = new EventSource('/api/events?t=' + token);
    es.onopen = function () {
      var back = wasLost;
      connected = true; wasLost = false; setStatus();
      if (back && view !== 'remote') openList(view);   /* the PC came back: its lists may have changed */
    };
    es.onmessage = function (e) {
      try { state = JSON.parse(e.data); } catch (er) { return; }
      connected = true; draw();
    };
    es.onerror = function () {
      connected = false; wasLost = true; setStatus();
      /* was it the token? (the event stream cannot tell us) */
      if (token) rpc('hello').catch(function () {});
    };
  }
  function start() {
    show($('pair'), false); show($('app'), true);
    listen();
    rpc('hello').then(function (r) {
      if (r && r.lang) useLang(r.lang);
      if (!state && r && r.types) { state = { types: r.types, kid: r.kid ? 1 : 0, profile: r.profile, screen: '' }; draw(); }
    }).catch(function () {});
  }

  /* ---------- drawing the state ---------- */
  function drawNav() {
    var types = ['remote'].concat(state && state.types ? state.types : []), sig = types.join(','), nav = $('nav');
    if (types.indexOf(view) < 0) setView('remote');
    if (sig !== navSig) {
      navSig = sig; nav.textContent = '';
      types.forEach(function (t) {
        var b = el('button', '', LABELS[t] || t);
        b.setAttribute('data-view', t);
        nav.appendChild(b);
      });
    }
    Array.prototype.forEach.call(nav.children, function (b) { b.classList.toggle('on', b.getAttribute('data-view') === view); });
  }
  function drawNow() {
    var n = state && state.now, sub;
    show($('now'), !!n);
    if (!n) return;
    $('nowTitle').textContent = n.n;
    sub = n.failed ? T('Could not play') : !n.started ? T('Starting...') : n.paused ? T('Paused') : n.live ? T('Live') : T('Playing');
    if (n.st) sub = n.st + '  ·  ' + sub;
    $('nowSub').textContent = sub;
    bg($('nowImg'), n.i);
    $('bPlay').textContent = n.paused ? '▶' : '❚❚';
    $('bPrev').textContent = n.live ? 'CH−' : '−30';
    $('bNext').textContent = n.live ? 'CH+' : '+30';
    $('bPrev').setAttribute('aria-label', n.live ? T('Previous channel') : T('Back 30 seconds'));
    $('bNext').setAttribute('aria-label', n.live ? T('Next channel') : T('Forward 30 seconds'));
    show($('nowSeek'), !n.live && n.dur > 0);
    if (!n.live && n.dur > 0 && !seeking) {
      $('seek').value = Math.round(n.pos / n.dur * 1000);
      $('nowPos').textContent = clock(n.pos); $('nowDur').textContent = clock(n.dur);
    }
  }
  function drawRemote() {
    var s = state || {}, hint = '', inp = s.input, box = $('typeIn');
    if (s.pin) hint = T('PIN: move with the arrows, OK on each digit');
    else if (s.screen === 'login') hint = T('Sign in on the ') + DEV;
    else if (s.screen === 'profiles') hint = T('Who is watching? Choose with the arrows and OK');
    else if (s.screen === 'timeup') hint = T('Screen time is over for today');
    else if (s.screen === 'player') hint = T('Now playing');
    else if (s.tab) hint = s.tab;
    $('hint').textContent = hint;
    show($('volRow'), s.vol != null);
    if (s.vol != null) $('bMute').textContent = s.muted ? T('Unmute') : T('Mute (') + s.vol + '%)';
    show($('profBtn'), s.profs > 1 && s.screen !== 'login' && !s.pin);
    if (s.profs > 1) $('profBtn').textContent = s.screen === 'profiles' || !s.profile ? T('Choose a profile') : T('Switch profile (now: ') + s.profile + ')';
    show($('accBtn'), s.accs > 1 && s.screen !== 'login');
    if (s.accs > 1) $('accBtn').textContent = T('Switch account (now: Account ') + (s.acc + 1) + ')';
    show($('typeForm'), !!inp);
    if (inp) {
      $('typeLabel').textContent = T('Type on the ') + DEV + (inp.ph ? ': ' + inp.ph : '');
      box.type = inp.secret ? 'password' : 'text';
      if (document.activeElement !== box && !inp.secret) box.value = inp.v;
    }
  }
  function draw() {
    if (state && state.lang) useLang(state.lang);
    setStatus(); drawNav(); drawNow(); drawRemote(); markCurrent();
    /* another account or profile on the device: the lists on the phone are no longer its lists */
    if (state && lastGen !== null && state.gen !== lastGen && state.screen === 'main' && view !== 'remote') openList(view);
    if (state && state.screen === 'main') lastGen = state.gen;
    if (APP) APP.playing(!!(state && state.now && state.vol != null));
  }
  function markCurrent() {
    var k = state && state.now ? state.now.k : '';
    Array.prototype.forEach.call(document.querySelectorAll('[data-k]'), function (n) {
      n.classList.toggle('cur', !!k && n.getAttribute('data-k') === k);
    });
  }

  /* ---------- views ---------- */
  function setView(v) {
    view = v;
    show($('vRemote'), v === 'remote'); show($('vList'), v !== 'remote');
    drawNav();
    if (v !== 'remote') openList(v);
  }
  function openList(type) {
    var sel = $('cat');
    list.type = type; list.cat = '*'; list.q = ''; $('q').value = '';
    sel.textContent = ''; show(sel, false);
    $('items').textContent = ''; $('count').textContent = '';
    load(true);
    if (type === 'live' || type === 'vod' || type === 'series' || type === 'fav') {
      rpc('cats', { type: type }).then(function (r) {
        if (list.type !== type || !r.cats || r.cats.length < 2) return;
        r.cats.forEach(function (c) { var o = el('option', '', c.name); o.value = c.id; sel.appendChild(o); });
        show(sel, true);
      }).catch(function () {});
    }
  }
  function isGrid() { return list.type === 'vod' || list.type === 'series' || list.type === 'kid'; }
  function load(fresh) {
    var req, off;
    if (fresh) { list.items = []; list.done = false; list.sig = ''; list.loading = false; $('items').textContent = ''; document.querySelector('main').scrollTop = 0; }
    if (list.loading || list.done) return;
    list.loading = true; req = ++list.req; off = list.items.length;
    $('more').textContent = T('Loading...');
    rpc('list', { type: list.type, cat: list.cat, q: list.q, offset: off, limit: PAGE }).then(function (r) {
      if (req !== list.req) return;
      list.loading = false;
      if (r.error) { $('more').textContent = r.error; list.done = true; return; }
      if (list.sig && r.sig !== list.sig) { load(true); return; }   /* the list changed on the PC */
      list.sig = r.sig; list.total = r.total;
      $('items').className = isGrid() ? 'grid' : '';
      r.items.forEach(function (it, i) { $('items').appendChild(isGrid() ? cell(it, off + i) : row(it, off + i, list)); });
      list.items = list.items.concat(r.items);
      list.done = list.items.length >= r.total || !r.items.length;
      $('count').textContent = r.total + (r.total === 1 ? ' item' : ' items');
      $('more').textContent = '';
      if (!r.total) $('items').appendChild(el('div', 'empty', list.q ? T('Nothing found') : T('Nothing here yet')));
      markCurrent();
      if (!list.done && nearEnd()) load(false);
    }).catch(function (e) {
      if (req !== list.req) return;
      list.loading = false;
      $('more').textContent = e.message === 'unpaired' ? '' : T('Cannot reach the ') + DEV;
    });
  }
  function nearEnd() { var m = document.querySelector('main'); return m.scrollHeight - m.scrollTop - m.clientHeight < 600; }

  var TYPE_NAME = { live: T('Live TV'), vod: T('Movie'), series: T('Series'), episode: T('Episode') };
  function row(it, idx, from) {
    var r = el('div', 'row'), logo = el('div', 'logo'), txt = el('div', 'nm'), star;
    r.setAttribute('data-k', it.k); r.setAttribute('data-idx', idx); r.setAttribute('role', 'button'); r.tabIndex = 0;
    bg(logo, it.i);
    txt.setAttribute('dir', 'auto'); txt.textContent = it.n;
    if (from === list && (list.type === 'fav' || list.type === 'recent')) {
      txt.textContent = '';
      txt.appendChild(el('div', '', it.n));
      txt.appendChild(el('div', 'sub', (it.st ? it.st + '  ·  ' : '') + (TYPE_NAME[it.t] || '')));
    }
    if (from === eps && it.p) { txt.textContent = ''; txt.appendChild(el('div', '', it.n)); txt.appendChild(el('div', 'sub', T('Watched to ') + clock(it.p))); }
    r.appendChild(logo); r.appendChild(txt);
    if (from === list && it.t !== 'episode' && !(state && state.kid)) {
      star = el('button', 'star' + (it.f ? ' on' : ''), '★');
      star.setAttribute('aria-label', T('Favorite'));
      r.appendChild(star);
    }
    if (from === eps) r.removeChild(logo);
    return r;
  }
  function cell(it, idx) {
    var c = el('div', 'cell'), ph = el('div', 'ph', it.n), img;
    c.setAttribute('data-k', it.k); c.setAttribute('data-idx', idx); c.setAttribute('role', 'button'); c.tabIndex = 0;
    ph.setAttribute('dir', 'auto');
    if (it.i) {
      img = el('img'); img.loading = 'lazy'; img.decoding = 'async'; img.alt = ''; img.referrerPolicy = 'no-referrer';
      img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
      img.src = it.i; ph.appendChild(img);
    }
    if (it.r && +it.r > 0) ph.appendChild(el('span', 'rate', '★ ' + (Math.round(+it.r * 10) / 10)));
    if (it.p) ph.appendChild(el('span', 'res'));
    c.appendChild(ph);
    c.appendChild(el('div', 'ct', it.n)).setAttribute('dir', 'auto');
    return c;
  }

  function play(from, idx, fromStart) {
    var it = from.items[idx];
    buzz();
    cmd('play', { sig: from.sig, idx: idx, k: it.k, fromStart: !!fromStart }).then(function (r) {
      if (r && r.ok) toast(T('Playing on the ') + DEV + ': ' + it.n);
    });
  }
  function toggleFav(idx, node) {
    var it = list.items[idx];
    cmd('fav', { sig: list.sig, idx: idx, k: it.k }).then(function (r) {
      if (!r || r.error) return;
      it.f = r.f;
      if (node) node.classList.toggle('on', !!r.f);
      if (list.type === 'fav') load(true);
    });
  }
  function sheet(title, buttons, note) {
    var box = $('sheetBtns');
    $('sheetTitle').textContent = title; box.textContent = '';
    $('sheetNote').textContent = note || ''; show($('sheetNote'), !!note);
    buttons.forEach(function (b, i) {
      var btn = el('button', i === 0 ? 'primary' : '', b[0]);
      btn.addEventListener('click', function () { show($('sheet'), false); b[1](); });
      box.appendChild(btn);
    });
    box.appendChild(el('button', '', buttons.length ? T('Cancel') : T('Close'))).addEventListener('click', function () { show($('sheet'), false); });
    show($('sheet'), true);
  }
  function openItem(idx) {
    var it = list.items[idx], btns = [];
    if (!it) return;
    if (it.t === 'series') return openSeries(idx);
    if (it.t === 'live') return play(list, idx);
    if (it.p) { btns.push([T('Resume from ') + clock(it.p), function () { play(list, idx); }]); btns.push([T('Play from the start'), function () { play(list, idx, true); }]); }
    else btns.push([T('Play on the ') + DEV, function () { play(list, idx); }]);
    if (!(state && state.kid) && isGrid()) btns.push([it.f ? T('Remove from favorites') : T('Add to favorites'), function () { toggleFav(idx); }]);
    sheet(it.n, btns);
  }
  function openSeries(idx) {
    var it = list.items[idx];
    $('epsTitle').textContent = it.n; $('seasons').textContent = ''; $('epsList').textContent = '';
    $('epsList').appendChild(el('div', 'empty', T('Loading...')));
    show($('eps'), true);
    rpc('episodes', { sig: list.sig, idx: idx, k: it.k }).then(function (r) {
      if (r.error) { $('epsList').textContent = ''; $('epsList').appendChild(el('div', 'empty', r.error)); return; }
      eps.sig = r.sig; eps.items = r.items; eps.seasons = r.seasons || [];
      eps.season = eps.seasons.length ? String(eps.seasons[0]) : '';
      eps.seasons.forEach(function (s) {
        var b = el('button', '', T('Season ') + s);
        b.setAttribute('data-season', s);
        $('seasons').appendChild(b);
      });
      show($('seasons'), eps.seasons.length > 1);
      drawEps();
    }).catch(function () { $('epsList').textContent = ''; $('epsList').appendChild(el('div', 'empty', T('Cannot reach the ') + DEV)); });
  }
  function drawEps() {
    var box = $('epsList'), n = 0;
    box.textContent = '';
    Array.prototype.forEach.call($('seasons').children, function (b) { b.classList.toggle('on', b.getAttribute('data-season') === eps.season); });
    eps.items.forEach(function (it, i) {
      if (eps.season && String(it.se) !== eps.season) return;
      box.appendChild(row(it, i, eps)); n++;
    });
    if (!n) box.appendChild(el('div', 'empty', T('No episodes')));
    markCurrent();
  }

  /* ---------- events ---------- */
  function hit(e, sel) { return e.target.closest ? e.target.closest(sel) : null; }

  $('pairGo').addEventListener('click', pair);
  $('code').addEventListener('keydown', function (e) { if (e.key === 'Enter') pair(); });

  $('nav').addEventListener('click', function (e) {
    var b = hit(e, 'button');
    if (b) setView(b.getAttribute('data-view'));
  });

  /* pad and key buttons: a held arrow repeats */
  var holdTimer = null;
  function stopHold() { clearTimeout(holdTimer); holdTimer = null; }
  function sendKey(name) { buzz(); cmd('key', { name: name }); }
  $('vRemote').addEventListener('pointerdown', function (e) {
    var b = hit(e, 'button[data-key]'), name, repeat;
    if (!b) return;
    name = b.getAttribute('data-key');
    b.setAttribute('data-down', '1');
    sendKey(name);
    stopHold();
    if (/^(up|down|left|right|pgup|pgdn)$/.test(name)) {
      repeat = function () { sendKey(name); holdTimer = setTimeout(repeat, 140); };
      holdTimer = setTimeout(repeat, 450);
    }
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { $('vRemote').addEventListener(n, stopHold, true); });
  window.addEventListener('blur', stopHold);
  $('vRemote').addEventListener('contextmenu', function (e) { if (hit(e, 'button')) e.preventDefault(); });
  $('vRemote').addEventListener('click', function (e) {
    var k = hit(e, 'button[data-key]'), c = hit(e, 'button[data-ctl]');
    /* keyboard / assistive "click" (no pointerdown came first) */
    if (k) { if (k.getAttribute('data-down')) k.removeAttribute('data-down'); else sendKey(k.getAttribute('data-key')); }
    if (c) { buzz(); cmd('ctl', { a: c.getAttribute('data-ctl'), v: c.getAttribute('data-v') }); }
  });

  $('typeForm').addEventListener('submit', function (e) {
    e.preventDefault();
    clearTimeout(typeTimer);
    cmd('text', { value: $('typeIn').value, enter: true }).then(function (r) { if (r && r.ok) $('typeIn').blur(); });
  });
  $('typeIn').addEventListener('input', function () {
    clearTimeout(typeTimer);
    typeTimer = setTimeout(function () { rpc('text', { value: $('typeIn').value }).catch(function () {}); }, 250);
  });

  $('bPlay').addEventListener('click', function () { buzz(); cmd('ctl', { a: 'toggle' }); });
  $('nowStop').addEventListener('click', function () { buzz(); cmd('ctl', { a: 'stop' }); });
  $('bPrev').addEventListener('click', function () { var n = state && state.now; buzz(); if (n) cmd('ctl', n.live ? { a: 'prev' } : { a: 'seek', v: -30 }); });
  $('bNext').addEventListener('click', function () { var n = state && state.now; buzz(); if (n) cmd('ctl', n.live ? { a: 'next' } : { a: 'seek', v: 30 }); });
  $('seek').addEventListener('input', function () {
    var n = state && state.now;
    seeking = true;
    if (n && n.dur) $('nowPos').textContent = clock($('seek').value / 1000 * n.dur);
  });
  $('seek').addEventListener('change', function () {
    cmd('ctl', { a: 'seekTo', v: $('seek').value / 1000 }).then(function () { setTimeout(function () { seeking = false; }, 1200); });
  });

  $('cat').addEventListener('change', function () { list.cat = $('cat').value; load(true); });
  $('q').addEventListener('input', function () {
    clearTimeout(qTimer);
    qTimer = setTimeout(function () { list.q = $('q').value.trim(); load(true); }, 300);
  });
  document.querySelector('main').addEventListener('scroll', function () { if (view !== 'remote' && nearEnd()) load(false); }, { passive: true });

  function itemClick(e) {
    var star = hit(e, '.star'), node = hit(e, '[data-idx]'), idx;
    if (!node) return;
    idx = +node.getAttribute('data-idx');
    if (star) { buzz(); toggleFav(idx, star); return; }
    openItem(idx);
  }
  $('items').addEventListener('click', itemClick);
  $('items').addEventListener('keydown', function (e) { if (e.key === 'Enter') itemClick(e); });

  $('epsBack').addEventListener('click', function () { show($('eps'), false); });
  $('seasons').addEventListener('click', function (e) {
    var b = hit(e, 'button');
    if (b) { eps.season = b.getAttribute('data-season'); drawEps(); }
  });
  $('epsList').addEventListener('click', function (e) {
    var node = hit(e, '[data-idx]'), idx, it;
    if (!node) return;
    idx = +node.getAttribute('data-idx'); it = eps.items[idx];
    if (it.p) sheet(it.n, [[T('Resume from ') + clock(it.p), function () { play(eps, idx); }], [T('Play from the start'), function () { play(eps, idx, true); }]]);
    else play(eps, idx);
  });
  $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet')) show($('sheet'), false); });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && token && (!es || es.readyState !== 1)) listen();
  });

  /* keep trying while the PC is off or Joudify is closed (a phone browser gives up after a while) */
  setInterval(function () {
    if (connected || !token) { lostFor = 0; return; }
    if (document.hidden) return;
    if (!es || es.readyState !== 1) listen();
    /* in the app: after 10 s let it look for the PC again (its address may have changed) */
    if (APP && ++lostFor === 2) APP.lost();
  }, 5000);

  /* called by the Android app: the phone's volume buttons and Back button */
  window.joudifyVol = function (d) { if (state && state.now) cmd('ctl', { a: 'volBy', v: d }); };
  window.joudifyBack = function () {
    if (!$('sheet').classList.contains('hidden')) { show($('sheet'), false); return true; }
    if (!$('eps').classList.contains('hidden')) { show($('eps'), false); return true; }
    if (!$('app').classList.contains('hidden') && view !== 'remote') { setView('remote'); return true; }
    return false;
  };

  /* "Install": a page on the home network cannot install itself, so say how */
  var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
  var hasApk = false;
  show($('addBtn'), !standalone && !APP);
  if (!APP && /Android/.test(navigator.userAgent)) {
    fetch('/joudify-remote.apk', { method: 'HEAD' }).then(function (r) { hasApk = r.ok; }).catch(function () {});
  }
  $('addBtn').addEventListener('click', function () {
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    if (hasApk) {
      sheet(T('Install the Joudify Remote app'), [[T('Download the app'), function () { location.href = '/joudify-remote.apk'; }]],
        T('The app opens even when the ') + DEV + T(' is off and finds it by itself.\n\n1. Tap Download, then open the downloaded file.\n2. Android asks to allow installing from this browser: allow it once.\n3. Tap Install, then open Joudify Remote.'));
      return;
    }
    sheet(T('Put Joudify Remote on the home screen'), [], ios
      ? T('1. Open this page in Safari.\n2. Tap the Share button.\n3. Tap "Add to Home Screen".\n\nIt then opens from its own icon, like an app.')
      : T('1. Tap the \u22EE menu of the browser (top right).\n2. Tap "Add to Home screen" (or "Install app").\n3. Tap Add.\n\nIt then opens from its own icon, like an app, and connects by itself.'));
  });

  /* profiles: a PIN, when one is wanted, is typed on the device's own pad (with these arrows too) */
  $('profBtn').addEventListener('click', function () {
    rpc('profiles').then(function (r) {
      if (!r || !r.profiles) { toast((r && r.error) || T('Cannot reach the ') + DEV); return; }
      sheet(T('Switch profile'), r.profiles.filter(function (a) { return !a.on; }).map(function (a) {
        var idx = r.profiles.indexOf(a);
        return [a.n + (a.kid ? ' · ' + T('Kid') : '') + (a.lock ? ' · PIN' : ''), function () {
          cmd('profile', { idx: idx, total: r.profiles.length, n: a.n }).then(function (x) {
            if (x && x.ok && x.pin) toast(T('Type the PIN with the arrows and OK'));
            else if (x && x.ok && !x.same) toast(T('Switching to ') + a.n + '...');
          });
        }];
      }));
    }).catch(function (e) { if (e.message !== 'unpaired') toast(T('Cannot reach the ') + DEV); });
  });

  /* accounts: the phone sees them by number only, never their names (those hold the login) */
  $('accBtn').addEventListener('click', function () {
    rpc('accounts').then(function (r) {
      if (!r || !r.accounts) { toast((r && r.error) || T('Cannot reach the ') + DEV); return; }
      sheet(T('Switch account'), r.accounts.filter(function (a) { return !a.on; }).map(function (a) {
        var idx = r.accounts.indexOf(a);
        return [a.n, function () {
          cmd('account', { idx: idx, total: r.accounts.length }).then(function (x) { if (x && x.ok) toast(T('Switching to ') + a.n + '...'); });
        }];
      }), T('Numbered as in Settings > Accounts and playlists on the ') + DEV + '.');
    }).catch(function (e) { if (e.message !== 'unpaired') toast(T('Cannot reach the ') + DEV); });
  });

  /* inside the Android app: "Switch" looks for another Joudify (the PC and the TV can both have one) */
  show($('swBtn'), !!(APP && APP.switchDevice));
  $('swBtn').addEventListener('click', function () { if (APP && APP.switchDevice) APP.switchDevice(); });

  /* PC or TV? Only the TV's service names itself; no answer means PC. */
  fetch('/api/ping').then(function (r) { return r.json(); }).then(function (r) { if (r && r.kind === 'tv') setDev('TV'); }).catch(function () {});

  /* ---------- go ---------- */
  readToken();
  if (token) start(); else unpair('');
})();
