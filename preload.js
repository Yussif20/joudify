const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pcBridge', {
  openInVlc: (url) => ipcRenderer.invoke('open-in-vlc', url)
});
