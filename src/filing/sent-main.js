// 보낸 쪽지에 붙인 내 파일 정리 (메인 프로세스)
// 상대가 받은 파일은 그대로이고, 보낸 뒤 내 PC의 파일만 '[종류] 대상_내용_YYMMDD_보냄_받는 곳'으로 남깁니다.
// - 이미 업무 폴더(와 그 아래)에 있으면 이름만 바꿈. 다른 곳에 있으면 고른 업무 폴더에 복사
// - 파일 자리는 쿨메신저 보낸 기록(tbl_send FilePath)에서 읽고, 없으면 업무 폴더에서 이름·크기로 찾음
const fs = require('fs');
const path = require('path');
const { shell } = require('electron');
const reader = require('../coolmsg/reader');
const { coolDownPath, places } = require('../coolmsg/recv-files');
const FileName = require('./file-name');
const filing = require('./filing');

function init({ ipcMain, getData, saveData, memoDir }) {
  const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
  // data.json coolmsgSentFiled: [{ k: 보낸 쪽지 번호, i: 첨부 순서, to: 정리한 파일 }]
  const doneOf = (key, i) => (getData().coolmsgSentFiled || []).find((x) => x.k === Number(key) && x.i === i && isFile(x.to));

  function read(key) {
    if (!(Number(key) > 0)) return { ok: false, error: '쪽지를 찾지 못했어요.' };
    const r = reader.readSent({ customDir: memoDir(), key: Number(key), limit: 1 });
    if (!r.ok) return r;
    return r.messages[0] ? { ok: true, m: r.messages[0] } : { ok: false, error: '보낸 쪽지를 찾지 못했어요.' };
  }
  function where(f, work) {
    if (f.from && path.isAbsolute(f.from)) {
      const p = path.basename(f.from).normalize('NFC') === f.name.normalize('NFC') ? f.from : path.join(f.from, path.basename(f.name));
      if (isFile(p)) return p;
    }
    return work ? filing.findIn(work.yearDir, f.name, f.size) : '';
  }

  function detail(key) {
    const r = read(key);
    if (!r.ok) return r;
    const { m } = r;
    const work = places(coolDownPath());
    const dept = FileName.receivers(m.who);
    const files = m.fileInfo.map((f, i) => {
      const done = doneOf(key, i);
      const at = done ? done.to : where(f, work);
      return { name: f.name, found: !!at, now: at ? path.basename(at) : '', role: at && work ? filing.roleOf(work.yearDir, at) : '', done: !!done,
        parts: { ...FileName.guess(at ? path.basename(at) : f.name, { title: m.title, mark: '보냄' }), dept } };
    });
    return { ok: true, key: m.key, date: m.date, files, roles: filing.roles(work && work.yearDir), year: work ? path.basename(work.yearDir) : '', depts: dept ? [dept] : [] };
  }

  function tidy(key, idx, roleDir, parts) {
    const r = read(key);
    if (!r.ok) return r;
    const i = Number(idx); const f = r.m.fileInfo[i];
    const work = places(coolDownPath());
    if (!f || !work) return { ok: false, error: '업무 폴더를 찾지 못했어요.' };
    const src = doneOf(key, i)?.to || where(f, work);
    if (!src) return { ok: false, error: `'${f.name}' 파일을 찾지 못했어요. 이름이나 자리가 바뀌었을 수 있어요.` };
    const at = new Date(r.m.date || NaN);
    const date = isNaN(at) ? new Date() : at;
    const p = parts || {};
    try {
      let to; let role = filing.roleOf(work.yearDir, src);
      if (role) to = filing.rename(src, p, { date });
      else {
        role = roleDir;
        if (!filing.roles(work.yearDir).some((x) => x.dir === role)) return { ok: false, error: '어느 업무 폴더에 남길지 골라 주세요.' };
        to = filing.put(src, path.join(work.yearDir, role), p, { date, mark: '보냄' }).path;
      }
      const d = getData();
      d.coolmsgSentFiled = [...(d.coolmsgSentFiled || []).filter((x) => !(x.k === Number(key) && x.i === i)), { k: Number(key), i, to }].slice(-2000);
      // 받은 첨부의 작업본을 고쳐 보낸 것이면, 받은 쪽지의 📎도 새 이름을 열게
      if (!filing.samePath(src, to) && !fs.existsSync(src) && d.coolmsgFiled) d.coolmsgFiled = d.coolmsgFiled.map((x) => (filing.samePath(x.to, src) ? { ...x, to } : x));
      saveData(d);
      return { ok: true, where: role, name: path.basename(to), now: path.basename(to) };
    } catch (e) {
      const open = ['EBUSY', 'EPERM', 'EACCES'].includes(e.code);
      return { ok: false, error: open ? '파일이 열려 있어서 이름을 바꾸지 못했어요. 닫고 다시 눌러 주세요.' : `정리하지 못했어요: ${e.message}` };
    }
  }

  ipcMain.handle('coolmsg:sentFiles', (_e, key) => detail(key));
  ipcMain.handle('coolmsg:sentTidy', (_e, key, idx, role, parts) => tidy(key, idx, role, parts));
  ipcMain.handle('coolmsg:sentReveal', (_e, key, idx) => {
    const r = read(key); const f = r.ok && r.m.fileInfo[Number(idx)];
    const p = f && (doneOf(key, Number(idx))?.to || where(f, places(coolDownPath())));
    if (p) shell.showItemInFolder(p);
    return { ok: !!p };
  });
}

module.exports = { init };
