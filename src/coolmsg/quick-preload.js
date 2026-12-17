const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('quick', {
  onInit: (fn) => ipcRenderer.on('quick:init', (_e, p) => fn(p)),
  submit: (item) => ipcRenderer.invoke('quick:submit', item),
  close: () => ipcRenderer.invoke('quick:close'),
});
