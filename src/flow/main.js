// 업무 흐름 글을 복사하거나 파일로 저장 (메인 프로세스). 인터넷으로 보내는 일은 하지 않습니다.
const path = require('path');
const fs = require('fs');

function init({ ipcMain, app, dialog, clipboard, getWin }) {
  ipcMain.handle('flow:copy', async (_e, text) => {
    try { await clipboard.writeText(String(text)); return true; } catch { return false; }
  });
  // 저장한 파일 이름, 그만뒀으면 '', 못 썼으면 { error }
  ipcMain.handle('flow:save', async (_e, text, name) => {
    const r = await dialog.showSaveDialog(getWin(), {
      title: '업무 흐름 저장',
      defaultPath: path.join(app.getPath('documents'), path.basename(String(name))),
      filters: [{ name: '글 파일', extensions: ['md', 'txt'] }],
    });
    if (r.canceled || !r.filePath) return '';
    try { fs.writeFileSync(r.filePath, String(text), 'utf8'); } catch (e) { return { error: e.message }; }
    return path.basename(r.filePath);
  });
}
module.exports = { init };
