const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (partial) => ipcRenderer.invoke('data:save', partial),
  opacity: (v) => ipcRenderer.invoke('win:opacity', v),
  lock: (v) => ipcRenderer.invoke('win:lock', v),
  importTimetable: () => ipcRenderer.invoke('tt:import'),
  exportTimetable: (times, cells) => ipcRenderer.invoke('tt:export', times, cells),
  comciSync: (opts) => ipcRenderer.invoke('comci:sync', opts),
  comciManual: () => ipcRenderer.invoke('comci:manual'),
  onComciStatus: (fn) => ipcRenderer.on('comci:status', (_e, v) => fn(v)),
  onTimetableImported: (fn) => ipcRenderer.on('tt:imported', (_e, res) => fn(res)),
  pickImage: (kind) => ipcRenderer.invoke('skin:pickImage', kind),
  exportSkin: (skin) => ipcRenderer.invoke('skin:export', skin),
  importSkin: () => ipcRenderer.invoke('skin:import'),
  onSettingsChanged: (fn) => ipcRenderer.on('settings:changed', (_e, v) => fn(v)),
  hide: () => ipcRenderer.invoke('win:hide'),
  listFonts: (refresh) => ipcRenderer.invoke('fonts:list', refresh), // 설치된 글꼴 (fonts.js)
  // 쿨메신저 → 할 일 (src/coolmsg/)
  coolList: () => ipcRenderer.invoke('coolmsg:list'),
  coolSeen: (key) => ipcRenderer.invoke('coolmsg:seen', key),
  coolQuick: (payload) => ipcRenderer.invoke('coolmsg:quick', payload),
  coolGetHotkey: () => ipcRenderer.invoke('coolmsg:getHotkey'),
  coolSetHotkey: (acc) => ipcRenderer.invoke('coolmsg:setHotkey', acc),
  onCoolNew: (fn) => ipcRenderer.on('coolmsg:new', (_e, v) => fn(v)),
  onTodoAdd: (fn) => ipcRenderer.on('todo:add', (_e, item) => fn(item)),
  links: { // 할 일의 관련 파일·링크 (todo-links.js)
    open: (s) => ipcRenderer.invoke('links:open', s),
    reveal: (s) => ipcRenderer.invoke('links:reveal', s),
    pick: () => ipcRenderer.invoke('links:pick'),
    pathForFile: (f) => { try { return webUtils.getPathForFile(f); } catch { return ''; } },
  },
  neis: { // 급식·학사일정 (school.js)
    searchSchool: (name, key) => ipcRenderer.invoke('neis:searchSchool', name, key),
    schedule: (school, from, to, key) => ipcRenderer.invoke('neis:schedule', school, from, to, key),
    meals: (school, from, to, key) => ipcRenderer.invoke('neis:meals', school, from, to, key),
    openKeyPage: () => ipcRenderer.invoke('neis:openKeyPage'),
  },
});
