// 어디서든 단축키로 오늘 날짜(YYMMDD, 예: 261224)를 커서 자리에 넣기 (메인 프로세스)
const { globalShortcut } = require('electron');
const { typeDigits } = require('./coolmsg/capture');
const { ymd } = require('./filing/file-name');

const DEFAULT = 'Control+Alt+D';

function init({ ipcMain, getData, saveData }) {
  let on = ''; let busy = false;
  const wanted = () => { const v = getData().settings?.dateHotkey; return v === 'off' ? '' : v || DEFAULT; };
  async function press() {
    if (busy) return; // 누르고 있으면 되풀이해 불림
    busy = true;
    try { await typeDigits(ymd(new Date())); } finally { busy = false; }
  }
  function register(acc) {
    if (on) { try { globalShortcut.unregister(on); } catch {} on = ''; }
    if (!acc) return true;
    try { if (globalShortcut.register(acc, press)) on = acc; } catch { /* 쓸 수 없는 키 */ }
    return on === acc;
  }
  ipcMain.handle('dateKey:get', () => on);
  ipcMain.handle('dateKey:set', (_e, acc) => {
    const ok = register(acc);
    if (ok) { const d = getData(); d.settings = { ...(d.settings || {}), dateHotkey: acc || 'off' }; saveData(d); }
    else register(wanted()); // 실패하면 예전 단축키로 되돌림
    return { ok, current: on };
  });
  return { start: () => register(wanted()) };
}

module.exports = { init, DEFAULT };
