// Joudify updating itself from its GitHub releases (main process).
//
// Every release carries a small latest.json naming the new version, its installer, the
// installer's SHA-256 and an Ed25519 signature made with the key in
// %USERPROFILE%\.joudify\update.key (build/release.ps1 writes it). An installer is run only
// when its hash matches and the signature checks out against PUBLIC_KEY below, so only
// releases made with that key are ever installed. Lose the key and installed copies can no
// longer update themselves: they need one installer run by hand.
//
// The page asks: info(), check(), install(), setAuto(on); it is told every change through
// 'update-info'. Settings: userData/update.json {auto}.

const { app, ipcMain, net } = require('electron');
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { signed } = require('./update-format');

const REPO = 'Yussif20/joudify';
const MANIFEST = process.env.IPTV_UPDATE_URL || `https://github.com/${REPO}/releases/latest/download/latest.json`;
const PUBLIC_KEY = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEANjOGuj+pBtHXCXYZ7uJMnypjvt30BE68TAnaPT4Tcxk=\n-----END PUBLIC KEY-----\n';
const FIRST_CHECK = 10 * 1000;
const EVERY = 12 * 60 * 60 * 1000;

let getWin = () => null;
let conf = { auto: true };
// state: idle | checking | latest | available | downloading | installing | error
const info = { current: app.getVersion(), auto: true, state: 'idle', version: '', notes: '', done: 0, total: 0, error: '', canUpdate: false };
let manifest = null;

const confFile = () => path.join(app.getPath('userData'), 'update.json');
function load() {
  try { conf = Object.assign(conf, JSON.parse(fs.readFileSync(confFile(), 'utf8'))); } catch (e) {}
  info.auto = conf.auto !== false;
}
function save() { try { fs.writeFileSync(confFile(), JSON.stringify(conf)); } catch (e) {} }

function send() {
  const w = getWin();
  if (w && !w.isDestroyed()) w.webContents.send('update-info', Object.assign({}, info));
}
function set(o) { Object.assign(info, o); send(); return Object.assign({}, info); }

// 1.10.0 > 1.9.2; anything after a '-' is ignored.
function newer(a, b) {
  const pa = String(a).split('-')[0].split('.').map(Number), pb = String(b).split('-')[0].split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

function verify(m) {
  try { return crypto.verify(null, signed(m), PUBLIC_KEY, Buffer.from(String(m.sig || ''), 'base64')); }
  catch (e) { return false; }
}

async function check() {
  if (info.state === 'checking' || info.state === 'downloading' || info.state === 'installing') return Object.assign({}, info);
  set({ state: 'checking', error: '' });
  try {
    const res = await net.fetch(MANIFEST, { cache: 'no-store' });
    if (res.status === 404) throw new Error('No version has been published yet');
    if (!res.ok) throw new Error('The update server answered ' + res.status);
    const m = await res.json();
    if (!m || typeof m.version !== 'string' || !/^[\w .()-]+\.exe$/i.test(String(m.file || '')) || !/^[0-9a-f]{64}$/i.test(String(m.sha256 || ''))) {
      throw new Error('The update information is damaged');
    }
    if (!verify(m)) throw new Error('This update is not signed with the Joudify key, so it will not be installed');
    if (!newer(m.version, info.current)) { manifest = null; return set({ state: 'latest', version: '', notes: '' }); }
    manifest = m;
    return set({ state: 'available', version: m.version, notes: String(m.notes || '').slice(0, 2000) });
  } catch (e) {
    return set({ state: 'error', error: /fetch|net::|ENOTFOUND|ECONN/i.test(String(e && e.message)) ? 'Could not reach the update server, check the internet connection' : String((e && e.message) || e) });
  }
}

async function install() {
  if (!manifest || info.state !== 'available') return Object.assign({}, info);
  const m = manifest;
  const dir = path.join(os.tmpdir(), 'joudify-update');
  const file = path.join(dir, 'Joudify-' + m.version.replace(/[^\w.-]/g, '') + '-setup.exe');
  set({ state: 'downloading', done: 0, total: Number(m.size) || 0, error: '' });
  try {
    fs.mkdirSync(dir, { recursive: true });
    const url = m.url || `https://github.com/${REPO}/releases/download/v${m.version}/${encodeURIComponent(m.file)}`;
    if (!/^https:\/\/(github\.com|objects\.githubusercontent\.com|release-assets\.githubusercontent\.com)\//.test(url) && !process.env.IPTV_UPDATE_URL) {
      throw new Error('The update points somewhere other than GitHub');
    }
    const res = await net.fetch(url, { cache: 'no-store' });
    if (!res.ok || !res.body) throw new Error('Download failed (' + res.status + ')');
    const total = Number(res.headers.get('content-length')) || info.total;
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(file);
    const reader = res.body.getReader();
    let done = 0, last = 0;
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) break;
      hash.update(value);
      if (!out.write(value)) await new Promise((r) => out.once('drain', r));
      done += value.length;
      if (Date.now() - last > 250) { last = Date.now(); set({ done, total }); }
    }
    await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
    set({ done, total: total || done });
    if (hash.digest('hex') !== m.sha256.toLowerCase()) {
      try { fs.unlinkSync(file); } catch (e) {}
      throw new Error('The downloaded file does not match the signed one, so it was not installed');
    }
    set({ state: 'installing' });
    // Silent per-user install; --force-run opens Joudify again when it is done.
    await new Promise((resolve, reject) => {
      const child = spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' });
      child.once('error', () => reject(new Error('The installer could not be started')));
      child.once('spawn', () => { child.unref(); resolve(); });
    });
    setTimeout(() => app.quit(), 500);
    return Object.assign({}, info);
  } catch (e) {
    return set({ state: 'available', error: String((e && e.message) || e) });
  }
}

function init(win) {
  getWin = win;
  load();
  // Only an installed copy can replace itself (not `npm start`, not the portable .exe, not tests).
  info.canUpdate = app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE && !process.env.IPTV_TEST || !!process.env.IPTV_UPDATE_URL;
  ipcMain.handle('update-info', () => Object.assign({}, info));
  ipcMain.handle('update-check', () => (info.canUpdate ? check() : Object.assign({}, info)));
  ipcMain.handle('update-install', () => (info.canUpdate ? install() : Object.assign({}, info)));
  ipcMain.handle('update-auto', (e, on) => { conf.auto = !!on; save(); return set({ auto: conf.auto }); });
  if (!info.canUpdate) return;
  const auto = () => { if (conf.auto !== false && (info.state === 'idle' || info.state === 'latest' || info.state === 'error')) check(); };
  setTimeout(auto, FIRST_CHECK);
  setInterval(auto, EVERY);
}

module.exports = { init, newer, verify };
