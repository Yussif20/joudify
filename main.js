const { app, BrowserWindow, ipcMain, Menu, safeStorage, screen, session } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const downloads = require('./dl-main');
const remote = require('./remote-main');
const updater = require('./update-main');

// Test hooks: a throw-away profile, and skip app/config.js auto-login.
if (process.env.IPTV_USER_DATA) app.setPath('userData', process.env.IPTV_USER_DATA);
// Same data folder for `npm start` and the packaged .exe, so the login and favorites carry over.
else app.setPath('userData', path.join(app.getPath('appData'), 'my-iptv-pc'));
const TEST = !!process.env.IPTV_TEST;
// Started by Windows at sign-in (Settings > Start Joudify with Windows): minimized, plays nothing.
const HIDDEN = process.argv.indexOf('--hidden') >= 0 || (TEST && !!process.env.IPTV_HIDDEN);

downloads.registerScheme();
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let win = null;
const stateFile = () => path.join(app.getPath('userData'), 'window.json');
const vaultFile = () => path.join(app.getPath('userData'), 'accounts.bin');

function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    const ok = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return s.x >= a.x - 50 && s.y >= a.y - 50 && s.x + 200 <= a.x + a.width && s.y + 100 <= a.y + a.height;
    });
    if (s.width >= 640 && s.height >= 360) return ok ? s : { width: s.width, height: s.height, maximized: s.maximized };
  } catch (e) {}
  return { width: 1280, height: 720 };
}
function saveState() {
  if (!win) return;
  try {
    const b = win.getNormalBounds();
    fs.writeFileSync(stateFile(), JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized() }));
  } catch (e) {}
}

function createWindow() {
  const s = readState();
  win = new BrowserWindow({
    x: s.x, y: s.y, width: s.width, height: s.height, minWidth: 640, minHeight: 360,
    backgroundColor: '#120d1f', title: 'Joudify', autoHideMenuBar: true, show: !HIDDEN,
    icon: path.join(__dirname, 'app', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      enableBlinkFeatures: 'AudioVideoTracks',   // audio track choice for plain video files
      preload: path.join(__dirname, 'preload.js')
    }
  });
  if (HIDDEN) { win.minimize(); if (s.maximized) win.once('restore', () => win.maximize()); }
  else if (s.maximized) win.maximize();
  win.loadFile(path.join(TEST && process.env.IPTV_APP_DIR ? process.env.IPTV_APP_DIR : path.join(__dirname, 'app'), 'index.html'), (TEST || HIDDEN) ? { query: Object.assign({}, TEST ? { test: '1' } : {}, HIDDEN ? { quiet: '1' } : {}) } : undefined);
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12' && !app.isPackaged) win.webContents.toggleDevTools();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // the page may reload itself (language change) but never go anywhere else
  win.webContents.on('will-navigate', (e, url) => { if (url !== win.webContents.getURL()) e.preventDefault(); });
  win.on('enter-full-screen', () => win.webContents.send('fullscreen', true));
  win.on('leave-full-screen', () => win.webContents.send('fullscreen', false));
  win.on('close', () => { saveState(); try { win.webContents.session.flushStorageData(); } catch (e) {} });
  win.on('closed', () => { win = null; });
}

// The page is a local file that talks to the IPTV server. Instead of switching
// the browser's cross-origin checks off, mark the server's replies as readable.
function allowCrossOriginReads() {
  session.defaultSession.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (details, cb) => {
    const h = details.responseHeaders || {};
    for (const k of Object.keys(h)) if (/^access-control-allow-(origin|credentials)$/i.test(k)) delete h[k];
    h['Access-Control-Allow-Origin'] = ['*'];
    cb({ responseHeaders: h });
  });
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(false));
}

ipcMain.handle('open-in-vlc', (event, url) => {
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false;
  const candidates = [
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'VideoLAN', 'VLC', 'vlc.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'VideoLAN', 'VLC', 'vlc.exe'),
    '/usr/bin/vlc', '/Applications/VLC.app/Contents/MacOS/VLC'
  ];
  const exe = candidates.find((p) => fs.existsSync(p));
  if (!exe) return false;
  try { spawn(exe, [url], { detached: true, stdio: 'ignore' }).unref(); return true; }
  catch (e) { return false; }
});

// Saved accounts (they include passwords) are encrypted with the Windows user's key.
ipcMain.handle('vault-get', () => {
  try {
    const buf = fs.readFileSync(vaultFile());
    if (buf[0] === 1) return safeStorage.decryptString(buf.subarray(1));
    return buf.subarray(1).toString('utf8');
  } catch (e) { return null; }
});
ipcMain.handle('vault-set', (event, str) => {
  if (typeof str !== 'string' || str.length > 5e6) return false;
  try {
    const enc = safeStorage.isEncryptionAvailable();
    const body = enc ? safeStorage.encryptString(str) : Buffer.from(str, 'utf8');
    fs.writeFileSync(vaultFile(), Buffer.concat([Buffer.from([enc ? 1 : 0]), body]));
    return true;
  } catch (e) { return false; }
});
// A trailer is a YouTube page in its own small window with its own storage: it shares nothing
// with the app's page, cannot open further windows and cannot leave YouTube / Google.
let trailerWin = null;
ipcMain.handle('trailer', (event, id) => {
  if (!/^[A-Za-z0-9_-]{11}$/.test(String(id)) || !win) return false;
  if (TEST) return true;
  if (trailerWin) { trailerWin.destroy(); trailerWin = null; }
  const t = trailerWin = new BrowserWindow({
    parent: win, width: 1100, height: 700, minWidth: 480, minHeight: 320, backgroundColor: '#000000', title: 'Trailer',
    autoHideMenuBar: true, icon: path.join(__dirname, 'app', 'icon.png'),
    webPreferences: { partition: 'persist:trailer', contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  t.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  t.webContents.on('will-navigate', (e, url) => {
    let h = '';
    try { h = new URL(url).hostname; } catch (err) {}
    if (!/(^|\.)(youtube\.com|google\.com|youtube-nocookie\.com)$/.test(h)) e.preventDefault();
  });
  t.webContents.session.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'fullscreen'));
  t.webContents.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && input.key === 'Escape' && !t.isFullScreen()) t.close(); });
  t.on('closed', () => { if (trailerWin === t) trailerWin = null; if (win) win.focus(); });
  t.loadURL('https://www.youtube.com/watch?v=' + id).catch(() => {});
  return true;
});
ipcMain.handle('toggle-fullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); });

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    allowCrossOriginReads();
    downloads.init(() => win);
    remote.init(() => win);
    updater.init(() => win);
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
