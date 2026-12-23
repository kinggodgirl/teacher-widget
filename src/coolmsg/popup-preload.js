const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pop', {
  onView: (fn) => ipcRenderer.on('pop:view', (_e, v) => fn(v)),
  size: (h) => ipcRenderer.send('pop:size', h),
  open: (key) => ipcRenderer.send('pop:open', key),
  hover: (v) => ipcRenderer.send('pop:hover', v),
  close: () => ipcRenderer.send('pop:close'),
});
