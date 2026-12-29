// 폰으로 보내기 (메인 프로세스)
// - 설정에서 고른 폴더(보통 OneDrive 안)에 teacher-widget-phone.json 을 써 둡니다.
//   OneDrive가 이 파일을 클라우드로 올리면, 폰의 웹 화면(phone/ 폴더, GitHub Pages)이 읽어서 보여 줍니다.
// - 쿨메신저 쪽지 목록(coolmsg*), 할 일의 파일 경로(links), 스킨 그림 같은 것은 넣지 않습니다.
//   다만 쪽지에서 할 일로 넣은 것은 그 쪽지(보낸 사람·제목·받은 때·본문 글)를 할 일에 붙여 보냅니다(폰에서 ✉로 보기).
// - 데이터가 바뀌면 몇 초 뒤에, 그리고 30분마다(급식·일정 새로 받기) 다시 씁니다.
// 설정: data.settings.phoneSync = { on, dir, parts: { timetable, todos, progress, memos, meals, schedule } }
const path = require('path');
const fs = require('fs');
const neis = require('./neis');
const { evLine, evOrder } = require('./ui/dom');
const Flow = require('./flow/flow');
const Pumui = require('./flow/pumui');

const FILE_NAME = 'teacher-widget-phone.json';
const DEFAULT_SUBDIR = '교사위젯';
const PARTS = ['timetable', 'todos', 'progress', 'memos', 'meals', 'schedule'];

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

// 쪽지에서 온 할 일의 원래 쪽지 (PC 할 일 📨 자세히 창과 같은 규칙: coolmsg/panel.js msgFromTodo)
// src.t = '제목\n본문', src.b = 받은 때, note = 본문(2000자까지), from = 보낸 사람
function todoMsg(x) {
  if (!x || !(x.msgKey || x.from)) return null;
  const st = x.src && typeof x.src.t === 'string' ? x.src.t : '';
  const nl = st.indexOf('\n');
  const title = nl >= 0 ? st.slice(0, nl).trim() : '';
  const fromSrc = (nl >= 0 ? st.slice(nl + 1) : st).trim();
  const note = typeof x.note === 'string' ? x.note.trim() : '';
  const body = note.length > fromSrc.length ? note : fromSrc; // 둘 다 잘려 있을 수 있어 긴 쪽
  if (!body && !title) return null;
  const at = x.src && x.src.b != null ? String(x.src.b).slice(0, 40) : '';
  return {
    ...(x.from ? { from: str(x.from, 60) } : {}),
    ...(title ? { title: str(title, 200) } : {}),
    ...(at ? { at } : {}),
    body: str(body, 8000),
  };
}

// 이 컴퓨터의 OneDrive 폴더들 (학교/회사 계정이 먼저)
function oneDriveRoots(env = process.env) {
  const out = [];
  for (const k of ['OneDriveCommercial', 'OneDriveConsumer', 'OneDrive']) {
    const v = env[k];
    if (v && !out.some((o) => o.dir === v) && fs.existsSync(v)) out.push({ kind: k === 'OneDriveConsumer' ? 'personal' : k === 'OneDriveCommercial' ? 'school' : 'onedrive', dir: v });
  }
  return out;
}

// 폴더가 OneDrive 안이면, OneDrive 맨 위에서부터의 경로 ("교사위젯/teacher-widget-phone.json")
function cloudPath(dir, roots = oneDriveRoots()) {
  for (const r of roots) {
    const rel = path.relative(r.dir, dir);
    if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
      return { root: r, path: [...rel.split(/[\\/]+/).filter(Boolean), FILE_NAME].join('/') };
    }
  }
  return null;
}

const partOn = (ps, k) => !ps || !ps.parts || ps.parts[k] !== false;
const str = (v, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');

// 반마다 최근 수업의 ○△✕(이번 주와 지난주)와 수업 메모(최근 6개). 칸 이름은 progress.js 와 같은 '2026-12-22#2'
function classSlots(c, now = new Date()) {
  const from = `${addDays(now, -14).getFullYear()}-${pad(addDays(now, -14).getMonth() + 1)}-${pad(addDays(now, -14).getDate())}`;
  const ok = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}#\d{1,2}$/.test(s);
  const marks = {};
  for (const s of c.skip || []) if (ok(s) && s >= from) marks[s] = { k: 'X' };
  c.lessons.forEach((l, i) => {
    for (const s of l.part || []) if (ok(s) && s >= from) marks[s] = { k: 'T', i };
    if (l.done && ok(l.slot) && l.slot >= from) marks[l.slot] = { k: 'O', i };
  });
  const notes = {};
  for (const s of Object.keys(c.notes || {}).filter(ok).sort().slice(-6)) notes[s] = str(c.notes[s], 1000);
  return { marks, notes };
}

// 이어진 할 일: 앞의 일(prev), 미리 적은 다음 할 일(next·nextDue), 이미 나온 다음 일(after),
// 품의면 끝낼 때 저절로 나올 단계(step)와 결제 방법(pay: 'online'|'visit'|'' 아직 안 고름)
function todoFlow(list, x) {
  const parent = Flow.parentOf(list, x);
  const after = Flow.childrenOf(list, x.id).slice(-5).map((c) => str(c.text, 300));
  const step = !x.done && !x.next && !after.length ? Pumui.after(x) : null;
  return {
    ...(parent ? { prev: str(parent.text, 300) } : {}),
    ...(typeof x.next === 'string' && x.next ? { next: str(x.next, 300), ...(typeof x.nextDue === 'string' ? { nextDue: x.nextDue.slice(0, 10) } : {}) } : {}),
    ...(after.length ? { after } : {}),
    ...(step ? { step: str(step.text, 300) } : {}),
    ...(!x.done && !x.next && Pumui.canPick(x) ? { pay: Pumui.wayOf(x) || '' } : {}),
  };
}

// data.json → 폰에 보낼 내용 (필요한 것만 골라 담기)
function buildSnapshot(data, extra = {}) {
  const s = data.settings || {};
  const ps = s.phoneSync || {};
  const snap = {
    type: 'teacher-widget-phone',
    version: 4, // 2: 할 일에 id·gtd·who (폰에서 적기), 3: 반에 id·marks·notes (폰에서 ○△✕·메모·분류), 4: 이어진 할 일·끝낸 때 (폰에서 다음 할 일·결제 방법·마감)
    generatedAt: new Date().toISOString(),
    appVersion: extra.appVersion || '',
    teacher: str(s.teacherName, 40),
    school: str((s.neisSchool && s.neisSchool.name) || s.schoolName, 60),
  };
  if (partOn(ps, 'timetable')) {
    const cells = {};
    for (const [k, v] of Object.entries(data.timetable || {})) if (/^\d-\d{1,2}$/.test(k)) cells[k] = str(v, 80);
    snap.timetable = {
      cells,
      times: Array.isArray(s.times) ? s.times.map((t) => [str(t[0], 5), str(t[1], 5)]) : [],
      showSat: !!s.showSat,
      changed: Array.isArray(data.ttChanged) ? data.ttChanged.filter((k) => typeof k === 'string') : [],
    };
  }
  if (partOn(ps, 'todos')) {
    // 완료 보관함은 계속 쌓이니 폰에는 최근에 끝낸 30개만 보냅니다
    const all = (data.checklist || []).filter((x) => x && typeof x.text === 'string');
    const doneKeep = new Set(all.filter((x) => x.done).sort((p, q) => (q.doneAt || 0) - (p.doneAt || 0)).slice(0, 30));
    snap.todos = all.filter((x) => !x.done || doneKeep.has(x)).map((x) => ({
      ...(typeof x.id === 'number' ? { id: x.id } : {}), // 폰에서 체크할 때 씀 (phone-inbox.js)
      ...(['in', 'wait', 'some'].includes(x.gtd) ? { gtd: x.gtd } : {}),
      ...(x.who ? { who: str(x.who, 40) } : {}),
      text: str(x.text, 500),
      done: !!x.done,
      ...(x.done && x.doneAt ? { doneAt: x.doneAt } : {}),
      ...todoFlow(all, x),
      ...(x.fav ? { fav: true } : {}),
      ...(x.hr ? { hr: true } : {}),
      ...(Number.isFinite(x.ord) ? { ord: x.ord } : {}), // PC에서 끌어서 바꾼 순서
      ...(typeof x.due === 'string' ? { due: x.due.slice(0, 10) } : {}),
      ...(todoMsg(x) ? { msg: todoMsg(x) } : {}),
    }));
    snap.events = (data.calEvents || []).filter((e) => e && typeof e.date === 'string').sort(evOrder)
      .map((e) => ({ date: e.date.slice(0, 10), text: str(evLine(e), 300) })); // 시간·장소까지 한 줄로 (원래 쪽지 글은 안 보냄)
  }
  if (partOn(ps, 'progress')) {
    snap.progress = ((data.progress && data.progress.classes) || []).filter((c) => c && Array.isArray(c.lessons)).map((c) => {
      const lessons = c.lessons.map((l) => ({ t: str(l.t, 200), done: !!l.done, ...(l.date ? { date: str(l.date, 10) } : {}) }));
      const next = lessons.findIndex((l) => !l.done);
      return { ...(Number.isSafeInteger(c.id) && c.id > 0 ? { id: c.id } : {}), name: str(c.name, 40), subject: str(c.subject, 40), lessons, next, ...classSlots(c) };
    });
  }
  if (partOn(ps, 'memos')) {
    snap.memos = (data.memos || []).filter((m) => m && typeof m.text === 'string' && m.text.trim())
      .map((m) => ({ text: str(m.text, 5000), color: str(m.color, 12) || 'yellow', ...(m.pin ? { pin: true } : {}), at: str(m.at, 30) }));
  }
  if (partOn(ps, 'meals') && extra.meals) snap.meals = extra.meals;
  if (partOn(ps, 'schedule') && extra.schedule) snap.schedule = extra.schedule;
  return snap;
}

function writeAtomic(dir, obj) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, FILE_NAME);
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj), 'utf8');
  fs.renameSync(tmp, file);
  return file;
}

function init({ ipcMain, app, dialog, getData, getWin }) {
  let timer = null, every = null, last = { at: null, error: '', file: '' };
  let neisCache = { at: 0, key: '', meals: null, schedule: null };

  const ps = () => (getData().settings || {}).phoneSync || {};
  const enabled = () => ps().on && ps().dir;

  async function fetchNeis() {
    const s = getData().settings || {};
    const school = s.neisSchool;
    if (!school || !school.code) return { meals: null, schedule: null };
    const key = typeof s.neisKey === 'string' && /^[A-Za-z0-9]{1,64}$/.test(s.neisKey.trim()) ? s.neisKey.trim() : '';
    const ck = `${school.code}:${ymd(new Date())}`;
    if (neisCache.key === ck && Date.now() - neisCache.at < 60 * 60 * 1000) return neisCache;
    const today = new Date();
    const from = addDays(today, -((today.getDay() + 6) % 7)); // 이번 주 월요일
    const next = { at: Date.now(), key: ck, meals: neisCache.meals, schedule: neisCache.schedule };
    try {
      next.meals = (await neis.meals(school, ymd(from), ymd(addDays(from, 13)), key))
        .map((m) => ({ date: m.date, kind: m.kind, dishes: m.dishes.map((d) => d.name), cal: m.cal }));
    } catch {}
    try {
      const mStart = new Date(today.getFullYear(), today.getMonth(), 1);
      const mEnd = new Date(today.getFullYear(), today.getMonth() + 2, 0);
      next.schedule = (await neis.schedule(school, ymd(mStart), ymd(mEnd), key))
        .filter((e) => e.name && e.name !== '토요휴업일')
        .map((e) => ({ date: e.date, name: e.name, holiday: e.kind === '휴업일' }));
    } catch {}
    neisCache = next;
    return next;
  }

  async function exportNow() {
    if (!enabled()) return { ok: false, error: '꺼져 있어요.' };
    try {
      const n = await fetchNeis();
      const snap = buildSnapshot(getData(), { appVersion: app.getVersion(), meals: n.meals, schedule: n.schedule });
      const file = writeAtomic(ps().dir, snap);
      last = { at: Date.now(), error: '', file };
    } catch (e) {
      last = { at: Date.now(), error: e.message, file: '' };
    }
    getWin()?.webContents.send('phone:status', status());
    return { ok: !last.error, ...status() };
  }

  function status() {
    const p = ps();
    const cp = p.dir ? cloudPath(p.dir) : null;
    return {
      on: !!p.on, dir: p.dir || '', lastAt: last.at, error: last.error,
      cloudPath: cp ? cp.path : '', cloudKind: cp ? cp.root.kind : '',
      inOneDrive: !!cp, roots: oneDriveRoots().map((r) => r.kind),
    };
  }

  // 데이터가 바뀌면 5초 뒤 한 번 쓰기
  function changed() {
    if (!enabled()) return;
    clearTimeout(timer);
    timer = setTimeout(exportNow, 5000);
  }
  function start() {
    clearInterval(every);
    every = setInterval(() => { if (enabled()) exportNow(); }, 30 * 60 * 1000);
    if (enabled()) setTimeout(exportNow, 8000);
  }

  ipcMain.handle('phone:status', () => status());
  ipcMain.handle('phone:exportNow', () => exportNow());
  ipcMain.handle('phone:suggest', () => {
    const r = oneDriveRoots()[0];
    return r ? path.join(r.dir, DEFAULT_SUBDIR) : '';
  });
  ipcMain.handle('phone:pickFolder', async () => {
    const r0 = oneDriveRoots()[0];
    const r = await dialog.showOpenDialog(getWin(), {
      title: '폰으로 보낼 파일을 둘 폴더 (OneDrive 안)',
      defaultPath: r0 ? r0.dir : app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    });
    return r.canceled || !r.filePaths[0] ? '' : r.filePaths[0];
  });
  ipcMain.handle('phone:open', () => { const p = ps(); if (p.dir) require('electron').shell.openPath(p.dir); });

  return { changed, start, exportNow };
}

module.exports = { init, buildSnapshot, cloudPath, oneDriveRoots, FILE_NAME, PARTS };
