const { app, BrowserWindow, ipcMain } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

// Test hooks: a throw-away profile, and skip app/config.js auto-login.
if (process.env.IPTV_USER_DATA) app.setPath('userData', process.env.IPTV_USER_DATA);
const TEST = !!process.env.IPTV_TEST;

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 720, backgroundColor: '#0f1216', title: 'My IPTV',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'app', 'icon.png'),
    webPreferences: {
      // The app talks to the IPTV server directly from a local page, so the
      // browser's cross-origin checks are turned off for this window only.
      webSecurity: false,
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'app', 'index.html'), TEST ? { query: { test: '1' } } : undefined);
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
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

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
