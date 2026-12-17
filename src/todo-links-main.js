// 할 일에 붙인 관련 파일·링크 열기 (메인 프로세스 쪽). main.js 에서 require('./todo-links-main').init(getWin)
const { ipcMain, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

const isWeb = (s) => /^https?:\/\//i.test(s);
// "C:\...", "\\서버\공유\...", "/home/..." , file:///C:/...
function toPath(s) {
  if (/^file:\/\//i.test(s)) { try { return require('url').fileURLToPath(s); } catch { return null; } }
  if (/^[a-zA-Z]:[\\/]/.test(s) || /^\\\\[^\\]/.test(s) || s.startsWith('/')) return path.normalize(s);
  return null;
}

function init(getWin) {
  ipcMain.handle('links:open', async (_e, target) => {
    const s = String(target || '').trim();
    if (isWeb(s)) { await shell.openExternal(s); return { ok: true }; }
    const p = toPath(s);
    if (!p) return { ok: false, error: '파일 주소(C:\\… 또는 \\\\서버\\…)나 웹 주소(https://…)만 열 수 있어요.' };
    if (!fs.existsSync(p)) return { ok: false, error: '파일이 없어요. 옮겨졌거나 이름이 바뀌었을 수 있어요.' };
    const err = await shell.openPath(p); // 그 파일에 맞는 프로그램으로 열기 (폴더면 탐색기)
    return err ? { ok: false, error: err } : { ok: true };
  });
  ipcMain.handle('links:reveal', (_e, target) => {
    const p = toPath(String(target || '').trim());
    if (p && fs.existsSync(p)) { shell.showItemInFolder(p); return { ok: true }; }
    return { ok: false, error: '파일이 없어요.' };
  });
  ipcMain.handle('links:pick', async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: '할 일에 붙일 파일', properties: ['openFile', 'multiSelections'] });
    return r.canceled ? [] : r.filePaths;
  });
}
module.exports = { init };
