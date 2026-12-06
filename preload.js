const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pcBridge', {
  openInVlc: (url) => ipcRenderer.invoke('open-in-vlc', url),
  vaultGet: () => ipcRenderer.invoke('vault-get'),
  vaultSet: (str) => ipcRenderer.invoke('vault-set', str),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  onFullscreen: (cb) => ipcRenderer.on('fullscreen', (e, on) => cb(!!on))
});
