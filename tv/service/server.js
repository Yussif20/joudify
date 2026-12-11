/* Phone remote for the TV: the HTTP server. Runs inside the TV app's JS service (service.js),
   which is Node 8 on webOS 6: keep this file to what Node 8 has (no global URL, no
   crypto.randomInt, no optional chaining). It speaks the same protocol as the PC's
   remote-main.js, so the phone page (remote/) and the Android app work with both.

   Safety rules (the same as on the PC):
   - Only clients with a private or loopback address are answered, and only requests whose
     Host header is a plain IP address or localhost.
   - Every API call needs the token; a phone gets it from the QR code or the 6-digit code.
     Five wrong codes make a new code and a 30 second pause.
   - Nothing here knows a stream address or a login: the app answers with names and keys only. */
'use strict';
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const URL = require('url').URL;

const CSP = "default-src 'self'; img-src * data:; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";
const TYPES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/remote.js': ['remote.js', 'text/javascript; charset=utf-8'],
  '/remote.css': ['remote.css', 'text/css; charset=utf-8'],
  '/icon.png': ['icon.png', 'image/png'],
  '/manifest.json': ['manifest.json', 'application/manifest+json'],
  '/joudify-remote.apk': ['joudify-remote.apk', 'application/vnd.android.package-archive']
};

function isPrivate(addr) {
  const a = String(addr || '').replace(/^::ffff:/, '');
  if (a === '::1' || a === '127.0.0.1') return true;
  if (/^fe80:/i.test(a) || /^f[cd][0-9a-f]{2}:/i.test(a)) return true;
  const m = a.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (!m) return false;
  const x = +m[1], y = +m[2];
  return x === 10 || x === 127 || (x === 192 && y === 168) || (x === 172 && y >= 16 && y <= 31) || (x === 169 && y === 254);
}
function hostOk(h) { return /^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:]+\])(:\d+)?$/i.test(String(h || '')); }
function goodToken(t) { return /^[0-9a-f]{32}$/.test(String(t || '')); }
function newToken() { return crypto.randomBytes(16).toString('hex'); }

/* opts: pageDir (the phone page and fonts/), qr (qrcode-generator, optional),
   onCall(m, p, cb) passes a phone's request to the app, onChange() when info() changed. */
exports.create = function (opts) {
  let token = '', server = null, port = 0, wanted = false;
  let code = '', wrong = 0, lockedUntil = 0;
  let streams = [], lastState = null;
  let sockets = [];           // open connections, so stop() really ends them (kept-alive ones too)

  function newCode() {
    code = String(crypto.randomBytes(4).readUInt32BE(0) % 1000000).padStart(6, '0');
    wrong = 0;
  }
  function sameToken(t) {
    const a = Buffer.from(String(t || '')), b = Buffer.from(token);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  function addresses() {
    const out = [], nets = os.networkInterfaces();
    Object.keys(nets).forEach((n) => nets[n].forEach((i) => {
      if (i.family === 'IPv4' && !i.internal && isPrivate(i.address) && !/^169\.254\./.test(i.address)) out.push(i.address);
    }));
    out.sort((a, b) => (/^192\.168\./.test(b) ? 1 : 0) - (/^192\.168\./.test(a) ? 1 : 0));
    return out;
  }
  function qrDataUrl(text) {
    try {
      const qr = opts.qr(0, 'M');
      qr.addData(text); qr.make();
      const n = qr.getModuleCount(), q = 3;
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
      enabled: wanted, running: on, url: url, others: ips.slice(1), code: on ? code : '',
      qr: url ? qrDataUrl(url + '#t=' + token) : '', phones: streams.length,
      canAutostart: false, autostart: false, port: port,
      error: wanted && !on ? 'Could not open the remote port' : (on && !ips.length ? 'This TV is not on a home network' : '')
    };
  }
  function changed() { if (opts.onChange) opts.onChange(); }

  function send(res, status, body, type) {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    res.writeHead(status, {
      'Content-Type': type || 'application/json; charset=utf-8', 'Content-Length': buf.length,
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': CSP, 'X-Frame-Options': 'DENY'
    });
    res.end(buf);
  }
  function sendFile(res, file, type) {
    fs.readFile(file, (err, buf) => err ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, buf, type));
  }
  function readJson(req, cb) {
    let n = 0; const parts = [];
    req.on('data', (c) => { n += c.length; if (n > 65536) { req.destroy(); return; } parts.push(c); });
    req.on('end', () => { let b = null; try { b = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch (e) {} cb(b); });
  }

  function handle(req, res) {
    let u;
    try { u = new URL(req.url, 'http://x'); } catch (e) { req.socket.destroy(); return; }
    const p = u.pathname;
    if (!isPrivate(req.socket.remoteAddress) || !hostOk(req.headers.host)) { req.socket.destroy(); return; }

    if (req.method === 'GET' && TYPES[p]) return sendFile(res, path.join(opts.pageDir, TYPES[p][0]), TYPES[p][1]);
    if (req.method === 'GET' && /^\/fonts\/[a-z0-9-]+\.woff2$/.test(p)) return sendFile(res, path.join(opts.pageDir, 'fonts', path.basename(p)), 'font/woff2');

    /* "Joudify is here", for the Android app. `kind` tells it this one is a TV; `proof` lets an
       already paired phone check it is the same TV before it hands over its token. */
    if (req.method === 'GET' && p === '/api/ping') {
      const n = String(u.searchParams.get('n') || '');
      return send(res, 200, { joudify: 1, kind: 'tv', proof: /^[0-9a-f]{16,64}$/.test(n) ? crypto.createHmac('sha256', token).update(n).digest('hex') : '' });
    }
    if (req.method === 'HEAD' && p === '/joudify-remote.apk') {
      return fs.access(path.join(opts.pageDir, 'joudify-remote.apk'), (err) => { res.writeHead(err ? 404 : 200, { 'Cache-Control': 'no-store' }); res.end(); });
    }

    if (req.method === 'POST' && p === '/api/pair') {
      return readJson(req, (b) => {
        const now = Date.now();
        if (now < lockedUntil) return send(res, 429, { error: 'Too many tries. Wait a moment, then use the new code shown on the TV.' });
        if (b && typeof b.code === 'string' && b.code.length === 6 && b.code === code) { newCode(); changed(); return send(res, 200, { token: token }); }
        if (++wrong >= 5) { newCode(); lockedUntil = now + 30000; changed(); }
        send(res, 403, { error: 'Wrong code' });
      });
    }

    if (req.method === 'GET' && p === '/api/events') {
      if (!sameToken(u.searchParams.get('t'))) return send(res, 401, { error: 'Not paired' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 2000\n\n');
      if (lastState) res.write('data: ' + lastState + '\n\n');
      streams.push(res); changed();
      req.on('close', () => { const n = streams.length; streams = streams.filter((s) => s !== res); if (streams.length !== n) changed(); });
      return;
    }

    if (req.method === 'POST' && p === '/api/rpc') {
      if (!sameToken(req.headers['x-token'])) return send(res, 401, { error: 'Not paired' });
      return readJson(req, (b) => {
        if (!b || typeof b.m !== 'string') return send(res, 400, { error: 'Bad request' });
        let done = false;
        const timer = setTimeout(() => { if (!done) { done = true; send(res, 200, { error: 'Joudify did not answer' }); } }, 20000);
        opts.onCall(b.m, b.p && typeof b.p === 'object' ? b.p : {}, (r) => {
          if (done) return;
          done = true; clearTimeout(timer); send(res, 200, r || {});
        });
      });
    }
    send(res, 404, 'Not found', 'text/plain');
  }

  function dropPhones() {
    streams.forEach((s) => { try { s.end(); } catch (e) {} });
    streams = [];
  }
  function stop() {
    wanted = false;
    dropPhones();
    if (server) { try { server.close(); } catch (e) {} }
    sockets.forEach((s) => { try { s.destroy(); } catch (e) {} });
    sockets = [];
    server = null; port = 0; lastState = null;
  }
  /* Starts on `first` (default 8730), or the next free port above it. Calls done() either way. */
  function start(o, done) {
    const sameServer = server && wanted;
    if (goodToken(o && o.token) && o.token !== token) { token = o.token; dropPhones(); }
    if (!goodToken(token)) token = newToken();
    if (sameServer) return done();
    stop();
    wanted = true;
    newCode();
    let tries = 0;
    const attempt = (pt) => {
      const s = http.createServer(handle);
      s.on('connection', (sock) => { sockets.push(sock); sock.on('close', () => { sockets = sockets.filter((x) => x !== sock); }); });
      s.on('error', () => { if (++tries < 12) attempt(pt + 1); else { server = null; port = 0; done(); } });
      s.listen(pt, '0.0.0.0', () => { if (!wanted) { s.close(); return done(); } server = s; port = pt; done(); });
    };
    attempt((o && +o.port) || 8730);
  }
  const ping = setInterval(() => streams.forEach((s) => { try { s.write(': ping\n\n'); } catch (e) {} }), 25000);
  if (ping.unref) ping.unref();

  return {
    start: start,
    stop: stop,
    info: info,
    token: () => token,
    /* forget every paired phone */
    reset: () => { token = newToken(); dropPhones(); if (server) newCode(); },
    state: (json) => {
      if (typeof json !== 'string' || json.length > 20000) return;
      lastState = json;
      streams.forEach((s) => { try { s.write('data: ' + json + '\n\n'); } catch (e) {} });
    }
  };
};
