const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickVault: () => ipcRenderer.invoke('vault:pick'),
  openVault: (dir) => ipcRenderer.invoke('vault:open', dir),
  reload: () => ipcRenderer.invoke('vault:reload'),
  lastVault: () => ipcRenderer.invoke('vault:last'),
  recent: () => ipcRenderer.invoke('vault:recent'),
  readNote: (rel) => ipcRenderer.invoke('note:read', rel),
  search: (q, limit) => ipcRenderer.invoke('index:search', q, limit),
  snippets: (target, sources) => ipcRenderer.invoke('index:snippets', target, sources),
  graphLayout: (args) => ipcRenderer.invoke('graph:layout', args),
  graphRaster: (args) => ipcRenderer.invoke('graph:raster', args),
  graphPutLayout: (args) => ipcRenderer.invoke('graph:putLayout', args),
  onIndexEvent: (fn) => ipcRenderer.on('index:event', (_e, m) => fn(m)),
  reveal: (rel) => ipcRenderer.invoke('file:reveal', rel),
  openExternal: (url) => ipcRenderer.invoke('shell:external', url),
  getSetting: (k) => ipcRenderer.invoke('settings:get', k),
  setSetting: (k, v) => ipcRenderer.invoke('settings:set', k, v),
  onChanged: (fn) => ipcRenderer.on('vault:changed', (_e, info) => fn(info)),
  onMenu: (fn) => ipcRenderer.on('menu', (_e, cmd) => fn(cmd)),
});
