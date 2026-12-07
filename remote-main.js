/* Phone remote (PC only, main process).
   A small HTTP server on the home network serves the phone page (remote/) and passes its
   commands to the app window. Off until switched on in Settings.

   Safety rules:
   - Only clients with a private or loopback address are answered, and only requests whose
     Host header is a plain IP address or localhost (stops DNS-rebinding web pages).
   - Every API call needs the token. A phone gets it by scanning the QR code (the token is in
     the URL fragment, which is never sent over the network) or by typing the 6-digit code
     shown on the PC. Five wrong codes make a new code and a 30 second pause.
   - The page never receives a stream address, server address or password: the app answers
     with names, pictures and keys only (see app/remote.js). */
const { app, ipcMain } = require('electron');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PAGE_DIR = path.join(__dirname, 'remote');
const FONT_DIR = path.join(__dirname, 'app', 'fonts');
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8', PAGE_DIR],
  '/remote.js': ['remote.js', 'text/javascript; charset=utf-8', PAGE_DIR],
  '/remote.css': ['remote.css', 'text/css; charset=utf-8', PAGE_DIR],
  '/icon.png': ['icon.png', 'image/png', path.join(__dirname, 'app')],
  '/manifest.json': ['manifest.json', 'application/manifest+json', PAGE_DIR],
  '/joudify-remote.apk': ['joudify-remote.apk', 'application/vnd.android.package-archive', PAGE_DIR]   // the Android app, if it was built (npm run apk)
};
const CSP = "default-src 'self'; img-src * data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";

let getWin = () => null;
let cfg = { enabled: false, port: 0, token: '' };
let server = null, port = 0, code = '', wrong = 0, lockedUntil = 0;
let streams = [];            // open event streams (phones)
let lastState = null;        // last state the app sent
let calls = {}, callId = 0;  // rpc calls waiting for the app's answer
const TEST = !!process.env.IPTV_TEST;
let testAuto = false;        // tests never touch the real Windows start-up list

// Start with Windows, minimized, so a phone can connect without anyone opening Joudify first.
const canAutostart = () => TEST || (app.isPackaged && process.platform === 'win32');
function autostart() {
  if (TEST) return testAuto;
  try { return canAutostart() && !!app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin; } catch (e) { return false; }
}
function setAutostart(on) {
  if (TEST) { testAuto = !!on; return; }
  if (!canAutostart()) return;
  try { app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] }); } catch (e) {}
}

const cfgFile = () => path.join(app.getPath('userData'), 'remote.json');
function load() {
  try { cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(cfgFile(), 'utf8'))); } catch (e) {}
  if (!/^[0-9a-f]{32}$/.test(cfg.token || '')) cfg.token = crypto.randomBytes(16).toString('hex');
}
function save() { try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg)); } catch (e) {} }
function newCode() { code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); wrong = 0; }

function isPrivate(addr) {
  let a = String(addr || '').replace(/^::ffff:/, '');
  if (a === '::1' || a === '127.0.0.1') return true;
  if (/^fe80:/i.test(a) || /^f[cd][0-9a-f]{2}:/i.test(a)) return true;
  const m = a.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (!m) return false;
  const x = +m[1], y = +m[2];
  return x === 10 || x === 127 || (x === 192 && y === 168) || (x === 172 && y >= 16 && y <= 31) || (x === 169 && y === 254);
}
function hostOk(h) { return /^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:]+\])(:\d+)?$/i.test(String(h || '')); }
function sameToken(t) {
  const a = Buffer.from(String(t || '')), b = Buffer.from(cfg.token);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function addresses() {
  const out = [], nets = os.networkInterfaces();
  Object.keys(nets).forEach((n) => nets[n].forEach((i) => {
    if (i.family === 'IPv4' && !i.internal && isPrivate(i.address) && !/^169\.254\./.test(i.address)) out.push(i.address);
  }));
  // the usual home ranges first
  out.sort((a, b) => (/^192\.168\./.test(b) ? 1 : 0) - (/^192\.168\./.test(a) ? 1 : 0));
  return out;
}

function qrDataUrl(text) {
  try {
    const qr = require('qrcode-generator')(0, 'M');
    qr.addData(text); qr.make();
    const n = qr.getModuleCount(), q = 3;   // quiet zone, in modules
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + (c + q) + ' ' + (r + q) + 'h1v1h-1z';
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (n + 2 * q) + ' ' + (n + 2 * q) + '" shape-rendering="crispEdges">' +
      '<rect width="100%" height="100%" fill="#fff"/><path fill="#120d1f" d="' + d + '"/></svg>';
    return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  } catch (e) { return ''; }
}

function info() {
  const ips = addresses(), on = !!server && port > 0;
  const url = on && ips.length ? 'http://' + ips[0] + ':' + port + '/' : '';
  return {
    enabled: cfg.enabled, running: on, url: url, others: ips.slice(1), code: on ? code : '',
    qr: url ? qrDataUrl(url + '#t=' + cfg.token) : '', phones: streams.length,
    canAutostart: canAutostart(), autostart: autostart(),
    error: cfg.enabled && !on ? 'Could not open the remote port' : (on && !ips.length ? 'This PC is not on a home network' : '')
  };
}
function tellApp() { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('remote-info', info()); }

function send(res, status, body, type) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  res.writeHead(status, {
    'Content-Type': type || 'application/json; charset=utf-8', 'Content-Length': buf.length,
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': CSP, 'X-Frame-Options': 'DENY'
  });
  res.end(buf);
}
function readJson(req, cb) {
  let n = 0; const parts = [];
  req.on('data', (c) => { n += c.length; if (n > 65536) { req.destroy(); return; } parts.push(c); });
  req.on('end', () => { try { cb(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch (e) { cb(null); } });
}

function callApp(m, p, cb) {
  const w = getWin();
  if (!w || w.isDestroyed()) return cb({ error: 'Joudify is not open' });
  const id = ++callId;
  const timer = setTimeout(() => { delete calls[id]; cb({ error: 'Joudify did not answer' }); }, 20000);
  calls[id] = (r) => { clearTimeout(timer); delete calls[id]; cb(r); };
  if (w.isMinimized() && /^(play|key|text)$/.test(m)) w.restore();   // show what the phone is doing
  w.webContents.send('remote-call', { id: id, m: String(m || ''), p: p && typeof p === 'object' ? p : {} });
}

function handle(req, res) {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  if (!isPrivate(req.socket.remoteAddress) || !hostOk(req.headers.host)) { req.socket.destroy(); return; }

  if (req.method === 'GET' && STATIC[p]) {
    const s = STATIC[p];
    return fs.readFile(path.join(s[2], s[0]), (err, buf) => err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, buf, s[1]));
  }
  if (req.method === 'GET' && /^\/fonts\/[a-z0-9-]+\.woff2$/.test(p)) {
    return fs.readFile(path.join(FONT_DIR, path.basename(p)), (err, buf) => err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, buf, 'font/woff2'));
  }

  // The Android app looks for the PC with this. It tells nothing but "Joudify is here"; `proof`
  // lets an already paired phone check it is the same PC before it hands over its token.
  if (req.method === 'GET' && p === '/api/ping') {
    const n = String(u.searchParams.get('n') || '');
    return send(res, 200, { joudify: 1, proof: /^[0-9a-f]{16,64}$/.test(n) ? crypto.createHmac('sha256', cfg.token).update(n).digest('hex') : '' });
  }
  if (req.method === 'HEAD' && p === '/joudify-remote.apk') {
    return fs.access(path.join(PAGE_DIR, 'joudify-remote.apk'), (err) => { res.writeHead(err ? 404 : 200, { 'Cache-Control': 'no-store' }); res.end(); });
  }

  if (req.method === 'POST' && p === '/api/pair') {
    return readJson(req, (b) => {
      const now = Date.now();
      if (now < lockedUntil) return send(res, 429, { error: 'Too many tries. Wait a moment, then use the new code shown on the PC.' });
      if (b && typeof b.code === 'string' && b.code.length === 6 && b.code === code) { newCode(); tellApp(); return send(res, 200, { token: cfg.token }); }
      if (++wrong >= 5) { newCode(); lockedUntil = now + 30000; tellApp(); }
      send(res, 403, { error: 'Wrong code' });
    });
  }

  if (req.method === 'GET' && p === '/api/events') {
    if (!sameToken(u.searchParams.get('t'))) return send(res, 401, { error: 'Not paired' });
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    if (lastState) res.write('data: ' + lastState + '\n\n');
    streams.push(res); tellApp();
    req.on('close', () => { streams = streams.filter((s) => s !== res); tellApp(); });
    return;
  }

  if (req.method === 'POST' && p === '/api/rpc') {
    if (!sameToken(req.headers['x-token'])) return send(res, 401, { error: 'Not paired' });
    return readJson(req, (b) => {
      if (!b || typeof b.m !== 'string') return send(res, 400, { error: 'Bad request' });
      callApp(b.m, b.p, (r) => send(res, 200, r || {}));
    });
  }
  send(res, 404, 'Not found', 'text/plain');
}

function stop() {
  streams.forEach((s) => { try { s.end(); } catch (e) {} });
  streams = [];
  if (server) { try { server.close(); } catch (e) {} }
  server = null; port = 0;
}
function start(done) {
  stop();
  newCode();
  const first = +process.env.IPTV_REMOTE_PORT || cfg.port || 8730;
  let tries = 0;
  const attempt = (pt) => {
    const s = http.createServer(handle);
    s.on('error', () => { if (++tries < 12) attempt(pt + 1); else { server = null; port = 0; done(); } });
    s.listen(pt, '0.0.0.0', () => { server = s; port = pt; if (cfg.port !== pt) { cfg.port = pt; save(); } done(); });
  };
  attempt(first);
}
// keep idle phones connected through routers that drop silent connections
setInterval(() => streams.forEach((s) => { try { s.write(': ping\n\n'); } catch (e) {} }), 25000).unref();

exports.init = function (winGetter) {
  getWin = winGetter;
  load();
  ipcMain.handle('remote-info', () => info());
  ipcMain.handle('remote-set', (e, on) => new Promise((resolve) => {
    cfg.enabled = !!on; save();
    if (cfg.enabled) start(() => resolve(info())); else { stop(); setAutostart(false); resolve(info()); }
  }));
  ipcMain.handle('remote-reset', () => {      // forget every paired phone
    cfg.token = crypto.randomBytes(16).toString('hex'); save();
    streams.forEach((s) => { try { s.end(); } catch (er) {} }); streams = [];
    newCode();
    return info();
  });
  ipcMain.handle('remote-autostart', (e, on) => { setAutostart(!!on); return info(); });
  ipcMain.on('remote-reply', (e, id, result) => { if (calls[id]) calls[id](result); });
  ipcMain.on('remote-state', (e, json) => {
    if (typeof json !== 'string' || json.length > 20000) return;
    lastState = json;
    streams.forEach((s) => { try { s.write('data: ' + json + '\n\n'); } catch (er) {} });
  });
  if (cfg.enabled) start(tellApp);
  app.on('before-quit', stop);
};
