// 쿨메신저 창을 대신 눌러 주기 (메인 프로세스)
// 쿨메신저는 공개 API가 없고, 읽음 확인은 쿨메신저가 쪽지를 직접 열 때 서버로 갑니다.
// 그래서 쪽지 파일(IsUnRead)을 고치지 않고, 쿨메신저 창에서 그 쪽지를 열게 합니다(cool-remote.ps1).
// - 읽음: 쪽지를 열어 읽음이 된 걸 확인한 뒤 쪽지 창을 닫음
// - 답장: 쪽지를 열고 '메시지 회신'을 눌러 답장창 본문에 글을 붙여 넣음. 바로 보내기(send)일 때만, 받는 사람과 본문을 확인한 뒤 보내기를 한 번 누름.
// - 첨부 받기: 쪽지를 열고 첨부 칸을 두 번 눌러 쿨메신저가 받게 함(→ 읽음 처리됨). 같은 이름이 있으면 덮어쓰지 않고 멈춤.
const { app, ipcMain } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const reader = require('./reader');
const readLater = require('./read-later');
const { checkFiles, resolveTo } = require('./outgoing');

let scriptPath = null;
function script() {
  // app.asar 안의 파일은 PowerShell 이 못 읽어서 임시 폴더로 꺼내 씀
  const src = fs.readFileSync(path.join(__dirname, 'cool-remote.ps1'), 'utf8');
  const dst = path.join(os.tmpdir(), 'tw-cool-remote.ps1');
  if (!scriptPath || !fs.existsSync(dst) || fs.readFileSync(dst, 'utf8') !== '\uFEFF' + src) {
    fs.writeFileSync(dst, '\uFEFF' + src, 'utf8'); // BOM: Windows PowerShell 5 가 한글을 바르게 읽게
  }
  scriptPath = dst;
  return dst;
}

// 조작 기록: 실패했을 때 어디서 멈췄는지 보려고 userData\coolmsg-remote.log 에 최근 것만 남김 (이름·제목·글은 적지 않음)
const LOG_MAX = 100 * 1024;
function log(action, ms, r) {
  try {
    const file = path.join(app.getPath('userData'), 'coolmsg-remote.log');
    const line = JSON.stringify({ at: new Date().toISOString(), action, ms, ok: !!r.ok, code: r.code, sent: r.sent, error: r.ok ? undefined : r.error, trace: r.trace });
    let old = '';
    try { old = fs.readFileSync(file, 'utf8'); } catch { /* 처음 */ }
    if (old.length > LOG_MAX) old = old.slice(old.indexOf('\n', old.length - LOG_MAX / 2) + 1);
    fs.writeFileSync(file, `${old}${line}\n`, 'utf8');
  } catch { /* 기록을 못 해도 조작에는 상관없음 */ }
}
async function runPs(action, msg, timeout) {
  const t = Date.now();
  const { trace, ...r } = await runScript(action, msg, timeout);
  log(action, Date.now() - t, { ...r, trace });
  return r;
}
function runScript(action, msg, timeout = 45000) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve({ ok: false, error: '쿨메신저 조작은 Windows 에서만 돼요.' });
    let file;
    try { file = script(); } catch (e) { return resolve({ ok: false, error: `조작 스크립트를 준비하지 못했어요: ${e.message}` }); }
    const arg = Buffer.from(JSON.stringify({ action, ...msg }), 'utf8').toString('base64');
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-STA', '-File', file, arg],
      { windowsHide: true, timeout, maxBuffer: 1024 * 1024, encoding: 'utf8' },
      (err, stdout, stderr) => {
        const line = String(stdout || '').split(/\r?\n/).map((s) => s.trim().replace(/^\uFEFF/, '')).filter((s) => s.startsWith('{')).pop();
        if (line) { try { return resolve(JSON.parse(line)); } catch {} }
        resolve({ ok: false, killed: !!(err && err.killed), error: err && err.killed ? '쿨메신저가 응답하지 않아요. 잠시 뒤 다시 해 주세요.' : `쿨메신저를 조작하지 못했어요. ${String(stderr || (err && err.message) || '').slice(0, 200)}` });
      });
  });
}

// 한 번에 하나씩만 (두 조작이 겹치면 창이 꼬임)
let chain = Promise.resolve();
const queue = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

const clean = (m) => ({
  key: Number(m && m.key) || 0,
  title: String((m && m.title) || '').slice(0, 200),
  sender: String((m && m.sender) || '').slice(0, 60),
  senderId: String((m && m.senderId) || '').slice(0, 60),
  date: String((m && m.date) || ''),
});

let download = async () => ({ ok: false, error: '아직 준비되지 않았어요.' });

function init({ customDir, getWin, getData, saveData, seen, people }) {
  const unread = (key) => reader.isUnread(key, { customDir: customDir() });
  // 쿨메신저 관리함에서 찾을 단서: 파일에 적힌 그대로의 받은 시각 앞 19자('2026/12/21 12:29:00')와 제목
  const locate = (key) => {
    const r = reader.readOne(key, { customDir: customDir() });
    if (!r.ok) return r;
    const recvAt = String(r.receiveRaw || '').slice(0, 19);
    if (!/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(recvAt)) return { ok: false, error: '쪽지 받은 시각을 읽지 못했어요.' };
    const who = String(r.sender || '').match(/^\s*(.*?)\s*\(([^()]*)\)\s*$/); // '이름(id)'
    return { ok: true, sender: who ? who[1] : r.sender, senderId: who ? who[2] : '', find: { recvAt, title: r.title } };
  };

  // 쿨메신저 조작 한 번. 관리함을 새로 열면 가장 최근의 안 읽은 쪽지가 저절로 읽음이 되므로, 위젯에서는 안 읽음으로 남게 미리 적어 둠
  async function operate(...args) {
    const before = reader.unreadKeys({ customDir: customDir() }) || [];
    if (before.length) seen.touch([Math.max(...before)]);
    const r = await runPs(...args);
    // 그 밖에 읽음이 된 것이 있는지, 쿨메신저가 파일에 적을 틈을 두고 다시 봄
    if (before.length) {
      setTimeout(() => {
        const after = reader.unreadKeys({ customDir: customDir() });
        if (after) seen.touch(before.filter((k) => !after.includes(k)));
      }, 5000);
    }
    return r;
  }

  // 쿨메신저에서 열어 읽음으로
  async function readInCool(key) {
    const raw = locate(key);
    if (!raw.ok) return raw;
    const r = await operate('read', raw.find);
    if (!r.ok) return r;
    // 쿨메신저가 파일에 읽음을 쓰기까지 잠깐 걸릴 수 있음
    for (let i = 0; i < 6 && unread(key) === true; i++) await new Promise((res) => setTimeout(res, 500));
    if (unread(key) === true) return { ok: false, error: '쿨메신저에서 쪽지를 열었지만 아직 읽음으로 안 바뀌었어요.' };
    return { ok: true };
  }
  const later = readLater.create({
    get: () => getData().coolmsgReadLater,
    set: (v) => { const d = getData(); d.coolmsgReadLater = v; saveData(d); },
    isUnread: unread,
    read: readInCool,
  });
  // 관리함이 열린 뒤: 미뤄 둔 읽음 이어서 (이번 조작의 답을 먼저 돌려주고 뒤에서)
  const flushLater = () => {
    if (!later.list().length) return;
    queue(async () => {
      const keys = await later.flush();
      const win = getWin();
      if (keys.length && win && !win.isDestroyed()) win.webContents.send('coolmsg:read', keys);
    });
  };

  // attach.js 가 부름. f: { name, size }, fileCount: 그 쪽지의 첨부 개수, alsoDirs: 쿨메신저가 아직 쓰고 있을지 모르는 예전 저장 폴더
  download = (key, f, fileCount, alsoDirs = []) => queue(async () => {
    const raw = locate(key);
    if (!raw.ok) return raw;
    const r = await operate('download', { ...raw.find, file: f.name, size: f.size || 0, fileCount, alsoDirs }, 6 * 60 * 1000);
    if (r.ok) flushLater();
    return r;
  });

  ipcMain.handle('coolmsg:markRead', (_e, m) => queue(async () => {
    const msg = clean(m);
    if (!msg.key) return { ok: false, error: '쪽지 번호가 없어요.' };
    if (unread(msg.key) === false) return { ok: true, already: true };
    const r = await readInCool(msg.key);
    if (r.ok) { later.remove(msg.key); flushLater(); }
    else if (unread(msg.key) === true) later.add(msg.key); // 다음에 읽음 처리가 될 때 한 번 더 해 봄
    return r;
  }));

  // 보낸 쪽지가 늘었는지 6번까지 봄 (늘었으면 r.sent = true)
  async function waitSent(r, before) {
    for (let i = 0; before != null && i < 6; i++) {
      if (reader.countSent({ customDir: customDir() }) > before) { r.sent = true; return true; }
      await new Promise((res) => setTimeout(res, 500));
    }
    return false;
  }

  // 새 쪽지: 쿨메신저 새 쪽지 창에 받는 사람·제목·글·파일을 넣음. opts.send 면 받는 사람을 확인한 뒤 보내기까지
  ipcMain.handle('coolmsg:compose', (_e, m, opts) => queue(async () => {
    const text = String((m && m.text) || '').slice(0, 9000); // 글자마다 창 신호 하나라 한 번에 만 개를 넘지 않게
    if (!text.trim()) return { ok: false, error: '내용을 써 주세요.' };
    const list = people();
    if (!list.ok) return list;
    const who = resolveTo(m.to, list.people);
    if (!who.ok) return who;
    const chk = checkFiles(m.files);
    if (!chk.ok) return chk;
    const send = !!(opts && opts.send === true);
    const before = send ? reader.countSent({ customDir: customDir() }) : null;
    const r = await runPs('compose', { to: who.to, title: String(m.title || '').slice(0, 200), text, files: chk.files, send }, 3 * 60 * 1000);
    if (send && !r.ok && r.killed) r.sent = 'unknown';
    // 창에 신호로 넣은 글이라, 보낸 뒤 쪽지 기록의 글이 쓴 글과 같은지 한 번 봄
    if (r.sent && await waitSent(r, before)) {
      const got = reader.readSent({ customDir: customDir(), limit: 1 });
      const flat = (s) => String(s || '').replace(/\s+/g, '');
      if (got.ok && got.messages[0] && !flat(got.messages[0].full || got.messages[0].text).startsWith(flat(text))) r.differs = true;
    }
    return r;
  }));

  ipcMain.handle('coolmsg:reply', (_e, m, text, opts) => queue(async () => {
    const msg = clean(m);
    const body = String(text || '').slice(0, 20000);
    if (!msg.key || !body.trim()) return { ok: false, error: '답장할 글이 없어요.' };
    const raw = locate(msg.key);
    if (!raw.ok) return raw;
    // 바로 보내기: 받는 사람(그 쪽지를 보낸 사람 한 명)과 본문이 맞을 때만 스크립트가 보내기를 누름
    if (opts && opts.send === true) {
      const before = reader.countSent({ customDir: customDir() });
      const r = await operate('reply', { ...raw.find, text: body, send: true, sender: raw.sender, senderId: raw.senderId }, 90000);
      if (!r.ok) return r.killed ? { ...r, sent: 'unknown' } : r; // 도중에 멈췄으면 보내졌을 수도 있음
      // 답장창이 안 닫혔어도 보낸 쪽지가 늘었으면 보낸 것
      if (r.sent === 'unknown') await waitSent(r, before);
      if (r.sent === true) flushLater();
      return r;
    }
    // 클립보드는 스크립트가 저장했다가 되돌림. 붙여 넣지 못하면 답장 글을 클립보드에 남겨 둠(pasted:false)
    return operate('reply', { ...raw.find, text: body });
  }));
}

module.exports = { init, download: (...a) => download(...a) };
