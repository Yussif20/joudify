// Offline downloads (main process). One file at a time, written as .part and renamed when
// complete, resumed with a Range request after a pause or a restart.
const { app, dialog, ipcMain, protocol, safeStorage, shell } = require('electron');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const { Readable } = require('stream');

const SCHEME = 'iptv-file';
const TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/webm', ts: 'video/mp2t', avi: 'video/x-msvideo' };
let getWin = () => null;
let S = { dir: '', items: [] };     // saved in downloads.json
let cur = null;                     // { rec, req, out }
let hold = false;                   // paused while the app is streaming
let seq = 0, pushTimer = null, saveTimer = null;

const indexFile = () => path.join(app.getPath('userData'), 'downloads.json');
// downloads made before the app was renamed stay where they are
const defaultDir = () => {
  if (process.env.IPTV_DL_DIR) return process.env.IPTV_DL_DIR;
  const old = path.join(app.getPath('videos'), 'My IPTV');
  return fs.existsSync(old) ? old : path.join(app.getPath('videos'), 'Joudify');
};
const dir = () => S.dir || defaultDir();
// posters are kept next to the index, so the Downloads tab has pictures without a connection
const posterDir = () => path.join(app.getPath('userData'), 'dl-posters');
const posterFile = (id) => path.join(posterDir(), id + '.img');
function fetchPoster(rec, url, hops) {
  let u;
  if (typeof url !== 'string' || url.length > 2000 || !/^https?:\/\/\S+$/i.test(url)) return;
  try { u = new URL(url); } catch (e) { return; }
  const req = (u.protocol === 'https:' ? https : http).get(u, { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'image/*,*/*' } }, (res) => {
    const code = res.statusCode, bufs = []; let n = 0;
    if (code >= 300 && code < 400 && res.headers.location && (hops || 0) < 4) {
      res.resume();
      try { return fetchPoster(rec, new URL(res.headers.location, u).toString(), (hops || 0) + 1); } catch (e) { return; }
    }
    if (code !== 200) return res.resume();
    res.on('data', (b) => { n += b.length; if (n > 4 * 1024 * 1024) req.destroy(); else bufs.push(b); });
    res.on('end', () => {
      const b = Buffer.concat(bufs);
      if (!imageType(b) || !S.items.includes(rec)) return;
      try { fs.mkdirSync(posterDir(), { recursive: true }); fs.writeFileSync(posterFile(rec.id), b); rec.poster = 1; changed(true); } catch (e) {}
    });
    res.on('error', () => {});
  });
  req.setTimeout(20000, () => req.destroy());
  req.on('error', () => {});
}
function imageType(b) {
  if (b.length < 12) return '';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.toString('latin1', 0, 3) === 'GIF') return 'image/gif';
  return '';
}
const find = (id) => S.items.find((r) => r.id === id);

function seal(s) { return safeStorage.isEncryptionAvailable() ? '1' + safeStorage.encryptString(s).toString('base64') : '0' + Buffer.from(s, 'utf8').toString('base64'); }
function unseal(s) {
  try { const b = Buffer.from(String(s).slice(1), 'base64'); return s[0] === '1' ? safeStorage.decryptString(b) : b.toString('utf8'); }
  catch (e) { return ''; }
}
function load() {
  try { const j = JSON.parse(fs.readFileSync(indexFile(), 'utf8')); if (j && Array.isArray(j.items)) S = { dir: typeof j.dir === 'string' ? j.dir : '', items: j.items }; } catch (e) {}
  for (const r of S.items) {
    if (r.state === 'active') r.state = 'queued';
    if (r.state === 'done' && !fs.existsSync(r.path)) r.state = 'missing';
    else if (r.state === 'missing' && fs.existsSync(r.path)) r.state = 'done';
  }
}
function saveNow() { try { fs.writeFileSync(indexFile(), JSON.stringify(S)); } catch (e) {} }
function save() { if (!saveTimer) saveTimer = setTimeout(() => { saveTimer = null; saveNow(); }, 1000); }

// What the page may see: never the stream address (it contains the login).
function pub(r) { return { id: r.id, key: r.key, item: r.item, title: r.title, sub: r.sub, size: r.size, got: r.got, state: r.state, err: r.err || '', ext: r.ext, poster: r.poster ? 1 : 0 }; }
function snapshot() {
  let free = 0;
  try { const st = fs.statfsSync(fs.existsSync(dir()) ? dir() : path.dirname(dir())); free = st.bavail * st.bsize; } catch (e) {}
  return { items: S.items.map(pub), dir: dir(), free, hold };
}
function push(now) {
  const send = () => { pushTimer = null; const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('dl-change', snapshot()); };
  if (now) { clearTimeout(pushTimer); send(); } else if (!pushTimer) pushTimer = setTimeout(send, 500);
}
function changed(now) { if (now) { clearTimeout(saveTimer); saveTimer = null; saveNow(); } else save(); push(now); }

function cleanName(s) { return String(s || 'video').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim().slice(0, 80) || 'video'; }

function stopCurrent() {
  if (!cur) return;
  const c = cur; cur = null;
  c.stopped = true;
  try { c.req.destroy(); } catch (e) {}
  try { if (c.out) c.out.destroy(); } catch (e) {}
}
function fail(c, msg) {
  if (c.stopped) return;
  stopCurrent();
  c.rec.state = 'error'; c.rec.err = msg;
  changed(true); pump();
}
function pump() {
  if (cur || hold) return;
  const rec = S.items.find((r) => r.state === 'queued');
  if (!rec) return;
  const url = unseal(rec.u);
  if (!/^https?:\/\//i.test(url)) { rec.state = 'error'; rec.err = 'No address'; changed(true); return pump(); }
  try { fs.mkdirSync(path.dirname(rec.path), { recursive: true }); } catch (e) {}
  const part = rec.path + '.part';
  let have = 0;
  try { have = fs.statSync(part).size; } catch (e) {}
  rec.state = 'active'; rec.err = ''; rec.got = have;
  const c = cur = { rec, req: null, out: null, stopped: false };
  changed(true);
  request(c, url, have, 0);
}
function request(c, url, have, hops) {
  let u;
  try { u = new URL(url); } catch (e) { return fail(c, 'Bad address'); }
  const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36', Accept: '*/*' };
  if (have > 0) headers.Range = 'bytes=' + have + '-';
  const req = c.req = (u.protocol === 'https:' ? https : http).get(u, { headers }, (res) => {
    if (c.stopped) return res.destroy();
    const code = res.statusCode;
    if (code >= 300 && code < 400 && res.headers.location) {
      res.resume();
      if (hops > 5) return fail(c, 'Too many redirects');
      let next;
      try { next = new URL(res.headers.location, u).toString(); } catch (e) { return fail(c, 'Bad redirect'); }
      if (!/^https?:/i.test(next)) return fail(c, 'Bad redirect');
      return request(c, next, have, hops + 1);
    }
    if (code === 416 && have > 0) { res.resume(); try { fs.unlinkSync(c.rec.path + '.part'); } catch (e) {} return request(c, url, 0, hops); }
    if (code !== 200 && code !== 206) { res.resume(); return fail(c, 'Server answered ' + code); }
    const append = code === 206 && have > 0;
    if (!append) have = 0;
    const len = parseInt(res.headers['content-length'], 10);
    c.rec.got = have;
    c.rec.size = isFinite(len) ? have + len : 0;
    const out = c.out = fs.createWriteStream(c.rec.path + '.part', { flags: append ? 'a' : 'w' });
    res.on('data', (b) => { c.rec.got += b.length; push(false); });
    res.on('aborted', () => fail(c, 'Connection lost'));
    res.on('error', () => fail(c, 'Connection lost'));
    out.on('error', (e) => fail(c, e && e.code === 'ENOSPC' ? 'The disk is full' : 'Cannot write the file'));
    out.on('finish', () => {
      if (c.stopped || cur !== c) return;
      if (c.rec.size && c.rec.got < c.rec.size) return fail(c, 'Connection lost');
      try { fs.renameSync(c.rec.path + '.part', c.rec.path); } catch (e) { return fail(c, 'Cannot write the file'); }
      cur = null;
      c.rec.state = 'done'; c.rec.size = c.rec.got; delete c.rec.u;
      changed(true); pump();
    });
    res.pipe(out);
  });
  req.setTimeout(30000, () => fail(c, 'The server stopped answering'));
  req.on('error', () => fail(c, 'Cannot reach the server'));
}

function removeFiles(rec) { for (const f of [rec.path, rec.path + '.part', posterFile(rec.id)]) try { fs.unlinkSync(f); } catch (e) {} }

function start(o) {
  if (!o || typeof o.url !== 'string' || !/^https?:\/\/\S+$/i.test(o.url) || o.url.length > 4000) return null;
  if (typeof o.key !== 'string' || !o.key || o.key.length > 300) return null;
  let item;
  try { item = JSON.parse(JSON.stringify(o.item)); } catch (e) { return null; }
  if (!item || typeof item !== 'object' || JSON.stringify(item).length > 20000) return null;
  const old = S.items.find((r) => r.key === o.key);
  if (old) {
    if (old.state === 'error' || old.state === 'paused' || old.state === 'missing') { old.u = seal(o.url); old.state = 'queued'; old.err = ''; changed(true); pump(); }
    if (!old.poster) fetchPoster(old, o.poster);
    return old.id;
  }
  const ext = /^[a-z0-9]{2,4}$/i.test(o.ext || '') ? String(o.ext).toLowerCase() : 'mp4';
  const id = 'd' + Date.now().toString(36) + (seq++).toString(36);
  const title = cleanName(o.title), sub = o.sub ? cleanName(o.sub) : '';
  // the file name is built here; the page only supplies display text
  const file = path.join(dir(), sub || '', (sub ? title : title) + ' [' + id + '].' + ext);
  S.items.push({ id, key: o.key, item, title: String(o.title || '').slice(0, 200), sub: String(o.sub || '').slice(0, 200), ext, path: file, size: 0, got: 0, state: 'queued', u: seal(o.url) });
  fetchPoster(S.items[S.items.length - 1], o.poster);
  changed(true); pump();
  return id;
}

function serve(request) {
  let id = '';
  try { id = new URL(request.url).hostname; } catch (e) {}
  const rec = find(id);
  if (rec && /^\/p(\.|$)/.test(new URL(request.url).pathname)) {
    let b;
    try { b = fs.readFileSync(posterFile(rec.id)); } catch (e) { return new Response('', { status: 404 }); }
    return new Response(b, { status: 200, headers: { 'Content-Type': imageType(b) || 'image/jpeg', 'Cache-Control': 'max-age=86400' } });
  }
  if (!rec || rec.state !== 'done') return new Response('', { status: 404 });
  let st;
  try { st = fs.statSync(rec.path); } catch (e) { return new Response('', { status: 404 }); }
  const m = /bytes=(\d*)-(\d*)/.exec(request.headers.get('range') || '');
  let s = 0, e = st.size - 1, status = 200;
  if (m && (m[1] || m[2])) {
    if (m[1]) { s = +m[1]; if (m[2]) e = Math.min(e, +m[2]); } else s = Math.max(0, st.size - +m[2]);
    if (s > e || s >= st.size) return new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + st.size } });
    status = 206;
  }
  const headers = { 'Content-Type': TYPES[rec.ext] || 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': String(e - s + 1) };
  if (status === 206) headers['Content-Range'] = 'bytes ' + s + '-' + e + '/' + st.size;
  return new Response(st.size ? Readable.toWeb(fs.createReadStream(rec.path, { start: s, end: e })) : '', { status, headers });
}

exports.registerScheme = () => protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }]);

exports.init = (windowGetter) => {
  getWin = windowGetter;
  load();
  protocol.handle(SCHEME, serve);
  ipcMain.handle('dl-list', () => snapshot());
  ipcMain.handle('dl-start', (e, o) => start(o));
  ipcMain.handle('dl-poster', (e, id, url) => { const r = find(id); if (r && !r.poster) fetchPoster(r, url); return !!r; });
  ipcMain.handle('dl-pause', (e, id) => {
    const r = find(id); if (!r || (r.state !== 'active' && r.state !== 'queued')) return false;
    if (cur && cur.rec === r) stopCurrent();
    r.state = 'paused'; changed(true); pump(); return true;
  });
  ipcMain.handle('dl-resume', (e, id) => {
    const r = find(id); if (!r || (r.state !== 'paused' && r.state !== 'error') || !r.u) return false;
    r.state = 'queued'; r.err = ''; changed(true); pump(); return true;
  });
  ipcMain.handle('dl-remove', (e, id) => {
    const r = find(id); if (!r) return false;
    if (cur && cur.rec === r) stopCurrent();
    removeFiles(r);
    S.items.splice(S.items.indexOf(r), 1);
    changed(true); pump(); return true;
  });
  ipcMain.handle('dl-hold', (e, on) => {
    on = !!on;
    if (on === hold) return hold;
    hold = on;
    if (hold && cur) { const r = cur.rec; stopCurrent(); r.state = 'queued'; }
    changed(true); pump(); return hold;
  });
  ipcMain.handle('dl-folder', async () => {
    const w = getWin(); if (!w) return null;
    const r = await dialog.showOpenDialog(w, { title: 'Download folder', defaultPath: dir(), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    S.dir = r.filePaths[0]; changed(true);
    return S.dir;
  });
  ipcMain.handle('dl-open-folder', () => { try { fs.mkdirSync(dir(), { recursive: true }); } catch (e) {} return shell.openPath(dir()); });
  app.on('before-quit', () => { stopCurrent(); for (const r of S.items) if (r.state === 'active') r.state = 'queued'; saveNow(); });
  pump();
};
