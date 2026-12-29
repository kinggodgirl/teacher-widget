// 폰에서 적은 것 받기 (메인 프로세스)
// 폰 화면(phone/)은 할 일 추가·체크를 OneDrive의 <폰으로 보기 폴더>\phone-inbox\ 에 작은 파일 하나씩으로 올립니다.
// (폰은 이 폴더에 새 파일만 만들고, PC는 읽은 파일을 지우기만 하니 서로 덮어쓸 일이 없습니다.)
// 이 파일은 켤 때와 10분마다 그 폴더를 읽어 화면(renderer)에 넘기고, 화면이 반영했다고 알려 오면 파일을 지웁니다.
// 파일 내용: { type: 'teacher-widget-op', op: 'add', id, text, due?, at } | { type, op: 'done', id, done, at }
//   { op: 'mark', id: 반 번호, slot: '2026-12-22#2', mark: 'O'|'T'|'X'|'' } 수업 뒤 ○△✕ | { op: 'note', id: 반 번호, slot, text } 수업 메모
//   { op: 'due', id, due: '2026-12-22'|'' } 마감 바꾸기 | { op: 'next', id, text } 다음 할 일 | { op: 'pay', id, way: 'online'|'visit' } 품의 결제 방법
//   (add 의 auto: 폰에서 마감 단추를 누르지 않았음 → 글 속 날짜가 있으면 그 날짜로)
//   { op: 'sort', id, to: 'next'|'done'|'wait'|'some'|'drop', who?, due? } 수집함 분류 | { op: 'hr', id, hr } 담임 표시
// 같은 OneDrive를 쓰는 두 PC가 같은 파일을 함께 읽어도, 할 일 번호(id)를 폰이 정해 보내므로 두 PC 합치기에서 하나로 합쳐집니다.
const path = require('path');
const fs = require('fs');

const SUBDIR = 'phone-inbox';
const MAX_FILES = 200;

// 파일 하나를 읽어 다듬기. 이상하면 null
function parseOp(raw) {
  let o;
  try { o = JSON.parse(raw); } catch { return null; }
  if (!o || o.type !== 'teacher-widget-op') return null;
  const id = Number(o.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const at = typeof o.at === 'string' ? o.at.slice(0, 30) : '';
  if (o.op === 'add') {
    const text = typeof o.text === 'string' ? o.text.trim().slice(0, 300) : '';
    if (!text) return null;
    const due = typeof o.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.due) ? o.due : undefined;
    return { op: 'add', id, text, ...(due ? { due } : {}), ...(o.auto === true ? { auto: true } : {}), at };
  }
  if (o.op === 'done') return { op: 'done', id, done: o.done !== false, at };
  if (o.op === 'mark' || o.op === 'note') {
    if (typeof o.slot !== 'string' || !/^\d{4}-\d{2}-\d{2}#\d{1,2}$/.test(o.slot)) return null;
    if (o.op === 'note') return typeof o.text === 'string' ? { op: 'note', id, slot: o.slot, text: o.text.trim().slice(0, 1000), at } : null;
    return ['O', 'T', 'X', ''].includes(o.mark) ? { op: 'mark', id, slot: o.slot, mark: o.mark, at } : null;
  }
  if (o.op === 'sort') {
    if (!['next', 'done', 'wait', 'some', 'drop'].includes(o.to)) return null;
    const due = typeof o.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.due) ? o.due : undefined;
    const who = typeof o.who === 'string' ? o.who.trim().slice(0, 40) : '';
    return { op: 'sort', id, to: o.to, ...(o.to === 'wait' ? { ...(who ? { who } : {}), ...(due ? { due } : {}) } : {}), at };
  }
  if (o.op === 'due') return o.due === '' || (typeof o.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.due)) ? { op: 'due', id, due: o.due, at } : null;
  if (o.op === 'next') return typeof o.text === 'string' ? { op: 'next', id, text: o.text.replace(/\s+/g, ' ').trim().slice(0, 300), at } : null;
  if (o.op === 'pay') return ['online', 'visit'].includes(o.way) ? { op: 'pay', id, way: o.way, at } : null;
  if (o.op === 'hr') return { op: 'hr', id, hr: o.hr !== false, at };
  return null;
}

function readInbox(dir) {
  const inbox = path.join(dir, SUBDIR);
  let names = [];
  try { names = fs.readdirSync(inbox).filter((n) => /\.json$/i.test(n)).sort().slice(0, MAX_FILES); } catch { return []; }
  const out = [];
  for (const name of names) {
    let raw = '';
    try { raw = fs.readFileSync(path.join(inbox, name), 'utf8'); } catch { continue; } // OneDrive가 아직 받는 중
    out.push({ name, op: parseOp(raw) });
  }
  return out;
}

function removeFiles(dir, names) {
  const inbox = path.join(dir, SUBDIR);
  for (const n of names || []) {
    if (typeof n !== 'string' || n !== path.basename(n) || !/\.json$/i.test(n)) continue;
    try { fs.unlinkSync(path.join(inbox, n)); } catch {}
  }
}

// flush: 자료 파일에 지금 쓰기 (store.js). 썼으면 true
function init({ ipcMain, getData, getWin, flush }) {
  let every = null, busy = false;
  const dir = () => { const p = (getData().settings || {}).phoneSync || {}; return p.on && p.dir ? p.dir : ''; };

  function check() {
    const d = dir();
    const win = getWin();
    if (!d || busy || !win || win.isDestroyed()) return;
    const files = readInbox(d);
    if (!files.length) return;
    const bad = files.filter((f) => !f.op).map((f) => f.name);
    removeFiles(d, bad); // 알아볼 수 없는 파일은 버림
    const good = files.filter((f) => f.op);
    if (!good.length) return;
    busy = true;
    setTimeout(() => { busy = false; }, 30000); // 화면이 답을 못 하면 30초 뒤 다시
    win.webContents.send('phoneInbox:ops', good);
  }
  ipcMain.handle('phoneInbox:applied', (_e, names) => {
    busy = false;
    const d = dir();
    if (d && flush()) removeFiles(d, names); // 못 썼으면 남겨 두고 다음에 다시 (번호가 같아 두 번 들어가지 않음)
  });
  ipcMain.handle('phoneInbox:check', () => check());

  function start() {
    clearInterval(every);
    every = setInterval(check, 10 * 60 * 1000) /* 자주 볼 필요 없음 (사용자 결정, 2026-12-29) */;
    setTimeout(check, 10 * 1000);
  }
  return { start, check };
}

module.exports = { init, parseOp, readInbox, removeFiles, SUBDIR };
