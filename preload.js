const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pcBridge', {
  openInVlc: (url) => ipcRenderer.invoke('open-in-vlc', url),
  vaultGet: () => ipcRenderer.invoke('vault-get'),
  vaultSet: (str) => ipcRenderer.invoke('vault-set', str),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  trailer: (id) => ipcRenderer.invoke('trailer', id),
  dl: {
    list: () => ipcRenderer.invoke('dl-list'),
    start: (o) => ipcRenderer.invoke('dl-start', o),
    pause: (id) => ipcRenderer.invoke('dl-pause', id),
    resume: (id) => ipcRenderer.invoke('dl-resume', id),
    remove: (id) => ipcRenderer.invoke('dl-remove', id),
    poster: (id, url) => ipcRenderer.invoke('dl-poster', id, url),
    hold: (on) => ipcRenderer.invoke('dl-hold', on),
    folder: () => ipcRenderer.invoke('dl-folder'),
    openFolder: () => ipcRenderer.invoke('dl-open-folder'),
    onChange: (cb) => ipcRenderer.on('dl-change', (e, s) => cb(s))
  },
  remote: {
    info: () => ipcRenderer.invoke('remote-info'),
    set: (on) => ipcRenderer.invoke('remote-set', !!on),
    reset: () => ipcRenderer.invoke('remote-reset'),
    autostart: (on) => ipcRenderer.invoke('remote-autostart', !!on),
    onInfo: (cb) => ipcRenderer.on('remote-info', (e, i) => cb(i)),
    onCall: (cb) => ipcRenderer.on('remote-call', (e, c) => cb(c)),
    reply: (id, result) => ipcRenderer.send('remote-reply', id, result),
    state: (json) => ipcRenderer.send('remote-state', json)
  },
  update: {
    info: () => ipcRenderer.invoke('update-info'),
    check: () => ipcRenderer.invoke('update-check'),
    install: () => ipcRenderer.invoke('update-install'),
    setAuto: (on) => ipcRenderer.invoke('update-auto', !!on),
    onInfo: (cb) => ipcRenderer.on('update-info', (e, i) => cb(i))
  },
  onFullscreen: (cb) => ipcRenderer.on('fullscreen', (e, on) => cb(!!on))
});
