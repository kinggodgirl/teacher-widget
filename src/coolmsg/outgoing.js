// 보낼 쪽지에 쓰는 것 (메인 프로세스): 받는 사람 후보와 붙일 파일
const { ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const reader = require('./reader');

// 붙일 파일 확인. 하나라도 못 쓰면 error 를 채움 (폴더, 사라진 파일, 빈 파일)
function checkFiles(paths) {
  const files = []; let error;
  for (const p of new Set((Array.isArray(paths) ? paths : []).map((x) => String(x || '')).filter(Boolean))) {
    const name = path.basename(p);
    let st = null;
    try { st = fs.statSync(p); } catch { /* 아래에서 알림 */ }
    if (!path.isAbsolute(p) || !st) error = `'${name}' 파일을 찾지 못했어요.`;
    else if (!st.isFile()) error = `'${name}'은(는) 폴더라서 붙일 수 없어요. 압축한 뒤 붙여 주세요.`;
    else if (!st.size) error = `'${name}'은(는) 빈 파일이라 붙일 수 없어요.`;
    else files.push({ path: p, name, size: st.size });
  }
  return { ok: !error, files, error };
}

function init({ customDir, getWin }) {
  ipcMain.handle('coolmsg:people', () => reader.people({ customDir: customDir() }));
  ipcMain.handle('coolmsg:checkFiles', (_e, paths) => checkFiles(paths));
  ipcMain.handle('coolmsg:pickFiles', async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: '쪽지에 붙일 파일', properties: ['openFile', 'multiSelections'] });
    return checkFiles(r.canceled ? [] : r.filePaths);
  });
}

module.exports = { init, checkFiles };
