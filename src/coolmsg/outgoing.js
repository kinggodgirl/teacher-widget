// 새 쪽지에 쓰는 것 (메인 프로세스): 받는 사람 확인과 붙일 파일
const { ipcMain, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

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

// 화면에서 온 사람 번호를 사람 목록(people.js)의 이름·부서로 바꿈. dup: 같은 이름이 또 있어 부서까지 맞아야 하는 사람
function resolveTo(ids, people) {
  const to = [];
  for (const id of new Set((Array.isArray(ids) ? ids : []).map(String))) {
    const p = people.find((x) => x.id === id);
    if (!p) return { ok: false, error: '받는 사람 중에 쿨메신저 사람 목록에 없는 분이 있어요. 빼고 다시 골라 주세요.' };
    to.push({ name: p.name, dept: p.dept, no: p.no, dup: people.some((x) => x !== p && x.name === p.name) });
  }
  return to.length ? { ok: true, to } : { ok: false, error: '받는 사람을 넣어 주세요.' };
}

function init({ getWin }) {
  ipcMain.handle('coolmsg:checkFiles', (_e, paths) => checkFiles(paths));
  ipcMain.handle('coolmsg:pickFiles', async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: '쪽지에 붙일 파일', properties: ['openFile', 'multiSelections'] });
    return checkFiles(r.canceled ? [] : r.filePaths);
  });
}

module.exports = { init, checkFiles, resolveTo };
