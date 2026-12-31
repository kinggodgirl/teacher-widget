// 쿨메신저 → 할 일: 메인 프로세스 쪽 (IPC, 전역 단축키, 빠른 추가 창, 새 쪽지 확인)
// main.js 에서 require('./coolmsg/main').init({ getWin, getData, saveData }) 한 줄로 붙입니다.
const { app, BrowserWindow, ipcMain, globalShortcut, powerMonitor, screen, shell } = require('electron');
const path = require('path');
const reader = require('./reader');
const dbCopy = require('./db-copy');
const { captureText } = require('./capture');
const notify = require('./notify');
const autoGet = require('./auto-get');
const sample = require('./title-sample');
const titleLog = require('./title-log');

const DEFAULT_HOTKEY = 'Control+Alt+T';
const POLL_MS = 15 * 1000; // 파일이 바뀌었는지만 보고, 바뀌었을 때만 읽음

function init({ getWin, getData, saveData }) {
  const settings = () => getData().settings || {};
  const customDir = () => settings().coolmsgDir || undefined;
  const seen = require('./seen').create({ getData, saveData });
  let quickWin = null;
  let currentHotkey = null;

  // ---------- 빠른 추가 창 ----------
  function openQuick(payload) {
    if (quickWin && !quickWin.isDestroyed()) quickWin.close();
    const pt = screen.getCursorScreenPoint();
    const wa = screen.getDisplayNearestPoint(pt).workArea;
    const W = 460, H = 380; // 제목 추천이 두세 줄이어도 단추가 안 잘리게
    quickWin = new BrowserWindow({
      width: W, height: H,
      x: Math.min(Math.max(pt.x - W / 2, wa.x), wa.x + wa.width - W),
      y: Math.min(Math.max(pt.y + 12, wa.y), wa.y + wa.height - H),
      frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, show: false,
      minimizable: false, maximizable: false, title: '할 일로 추가',
      webPreferences: { preload: path.join(__dirname, 'quick-preload.js'), sandbox: true, contextIsolation: true },
    });
    quickWin.loadFile(path.join(__dirname, 'quickadd.html'));
    quickWin.webContents.once('did-finish-load', () => {
      quickWin.webContents.send('quick:init', { ...payload, periods: settings().times || null, eventModel: getData().eventModel || null, titleModel: getData().titleModel || null }); // 일정 뽑기: '6교시'를 시각으로, 고쳐서 배운 것
      quickWin.show(); quickWin.focus();
    });
    quickWin.on('blur', () => { /* 다른 창을 눌러도 바로 닫지 않음: 원문을 다시 보며 고칠 수 있게 */ });
    quickWin.on('closed', () => { quickWin = null; });
  }
  // 쪽지와 정한 제목 기록 (title-log.js): 할 일을 지워도 남게 따로 모음. 이 PC 안에서만
  let tlog = null;
  const titles = () => { if (!tlog) { tlog = titleLog.create(app.getPath('userData')); tlog.backfill(getData().checklist); } return tlog; };
  ipcMain.handle('coolmsg:titleLog', () => { const s = titles().stat(); return { n: s.n, edited: s.edited }; });
  ipcMain.handle('coolmsg:titleLogClear', () => titles().clear());
  ipcMain.handle('coolmsg:titleLogShow', () => { shell.showItemInFolder(titles().file); return true; });
  ipcMain.handle('quick:submit', (_e, item) => {
    const win = getWin();
    const ok = win && item && typeof item.text === 'string' && item.text.trim();
    if (ok) win.webContents.send('todo:add', item);
    if (ok && item.kind !== 'event' && item.msgKey && item.learn?.t && settings().titleLog !== false) titles().add({ t: item.learn.t, c: item.text, s: item.sug, k: item.msgKey });
    if (quickWin && !quickWin.isDestroyed()) quickWin.close();
  });
  ipcMain.handle('quick:close', () => { if (quickWin && !quickWin.isDestroyed()) quickWin.close(); });
  ipcMain.handle('coolmsg:quick', (_e, payload) => openQuick(payload || {}));

  // ---------- 전역 단축키: 할 일 적기 ----------
  // 고른 글이 있으면 그 글을 채워서, 없으면 빈 칸으로 엽니다.
  async function onHotkey() {
    const t = String(await captureText() || '').trim();
    openQuick({ text: t.slice(0, 4000), date: new Date().toISOString(), dueModel: getData().dueModel || null });
  }
  function registerHotkey(acc) {
    if (currentHotkey) { try { globalShortcut.unregister(currentHotkey); } catch {} currentHotkey = null; }
    if (!acc) return { ok: true, hotkey: '' };
    let ok = false;
    try { ok = globalShortcut.register(acc, onHotkey); } catch { ok = false; }
    if (ok) currentHotkey = acc;
    return { ok, hotkey: ok ? acc : '' };
  }
  ipcMain.handle('coolmsg:setHotkey', (_e, acc) => {
    const r = registerHotkey(acc);
    const d = getData();
    if (r.ok) { d.settings = { ...(d.settings || {}), coolmsgHotkey: acc || 'off' }; saveData(d); }
    else registerHotkey(hotkeySetting()); // 실패하면 예전 단축키로 되돌림
    return { ...r, current: currentHotkey || '' };
  });
  ipcMain.handle('coolmsg:getHotkey', () => currentHotkey || '');
  const hotkeySetting = () => {
    const v = settings().coolmsgHotkey;
    return v === 'off' ? '' : v || DEFAULT_HOTKEY;
  };

  // ---------- 쪽지 목록 / 새 쪽지 ----------
  ipcMain.handle('coolmsg:list', () => {
    const d = getData();
    // 최근 60개 + 그보다 오래됐어도 coolmsgFrom(아직 분류 안 한 가장 오래된 쪽지)부터. 남길 것은 sort.js 의 trim 이 고릅니다.
    const r = reader.readRecent({ customDir: customDir(), limit: 60, sinceKey: Number(d.coolmsgFrom) || 0 });
    if (r.ok) { r.seenKey = d.coolmsgSeen || 0; seen.mark(r.messages); }
    return r;
  });
  // 보낸 쪽지 (sent.js: 답을 기다리는 일로 만들기)
  ipcMain.handle('coolmsg:sent', () => reader.readSent({ customDir: customDir(), limit: 60 }));
  // 마이리스트와 사람 목록 (people.js)
  const people = () => require('./people').read({ customDir: customDir(), docs: [app.getPath('documents'), path.join(app.getPath('home'), 'Documents')] });
  ipcMain.handle('coolmsg:people', people);
  require('./outgoing').init({ getWin }); // 새 쪽지에 붙일 파일
  // 클로드가 써 준 쪽지 (handoff.js)
  const handoff = require('./handoff').create({
    getData, saveData, people, roots: require('../phone-sync').oneDriveRoots, hasDb: () => !!reader.findDb(customDir()),
    send: (n) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('coolmsg:handoff', n); },
  });
  ipcMain.handle('coolmsg:handoffCount', () => handoff.count());
  ipcMain.handle('coolmsg:handoffTake', () => handoff.take());
  // 지난 쪽지까지 검색 (받은 쪽지 전체)
  ipcMain.handle('coolmsg:search', (_e, q, offset) => {
    const r = reader.search(String(q || '').slice(0, 200), { customDir: customDir(), offset: Math.max(0, Number(offset) || 0) });
    if (r.ok) { r.seenKey = getData().coolmsgSeen || 0; r.messages = seen.mark(r.messages.map((m) => ({ ...m }))); } // 검색용 목록은 메모리에 두고 다시 쓰므로 고치지 않음
    return r;
  });
  // 제목 규칙을 다듬을 때 볼 글: 이름·숫자·드문 말을 가려서 (title-sample.js). 화면에 보여 주기만 하고 보내지 않음
  ipcMain.handle('coolmsg:titleSample', () => {
    const r = reader.everything({ customDir: customDir() });
    if (!r.ok) return r;
    const d = getData();
    const mine = String(settings().teacherName || '').trim();
    return { ok: true, ...sample.make(r.messages, { names: [...r.names, mine], todos: d.checklist, model: d.titleModel }) };
  });
  ipcMain.handle('coolmsg:seen', (_e, key) => {
    const d = getData();
    if (Number(key) > (d.coolmsgSeen || 0)) { d.coolmsgSeen = Number(key); saveData(d); }
  });

  // 쪽지 원래 모양 보기·첨부파일 열기 (attach.js)
  const attach = require('./attach').init({ getWin, getData, saveData });
  // 쿨메신저 창을 대신 눌러 읽음 처리·답장창 열기 (remote.js)
  require('./remote').init({ customDir, getWin, getData, saveData, seen, people });
  ipcMain.handle('coolmsg:opened', (_e, key) => seen.open(key)); // 위젯에서 쪽지를 열어 봄
  // 새 쪽지의 첨부 미리 받기 (auto-get.js)
  const getter = autoGet.create({
    getData, saveData,
    on: () => settings().coolmsgAutoGet !== false,
    quiet: () => powerMonitor.getSystemIdleTime() >= 10 && !notify.inClass(getData()),
    get: (key) => { seen.touch([key]); return attach.prefetch(key); },
  });

  let lastStamp = '';
  const popup = notify.create({ getData, onOpen: openFromPopup });
  function poll() {
    const win = getWin();
    if (!win || win.isDestroyed() || settings().coolmsgWatch === false) return;
    const file = reader.findDb(customDir());
    if (!file) return;
    const stamp = reader.fileStamp(file);
    if (stamp === lastStamp) return;
    lastStamp = stamp;
    const d = getData();
    if (!d.coolmsgSeen) { // 처음 켤 때는 지금까지 받은 쪽지를 '본 것'으로
      const r = reader.readRecent({ customDir: customDir(), limit: 1 });
      if (r.ok) { d.coolmsgSeen = r.maxKey; d.coolmsgNotified = r.maxKey; saveData(d); getter.add([], r.maxKey); }
      return;
    }
    // 목록에서 이미 본 쪽지라도 첨부는 아직 안 살펴봤을 수 있어 그 번호부터 읽음
    const r = reader.readRecent({ customDir: customDir(), limit: 50, afterKey: Math.min(d.coolmsgSeen, getter.last() ?? d.coolmsgSeen) });
    if (!r.ok) { lastStamp = ''; return; } // 쿨메신저가 쓰는 중이라 못 읽었으면 다음 번에 다시
    getter.add(r.messages, r.maxKey, d.coolmsgSort?.rules);
    r.messages = seen.mark(r.messages.filter((m) => m.key > d.coolmsgSeen));
    win.webContents.send('coolmsg:new', { count: r.messages.length });
    popup.keepUnread(new Set(r.messages.filter((m) => m.unread).map((m) => m.key)));
    const after = Math.max(d.coolmsgNotified || 0, d.coolmsgSeen);
    if (r.maxKey > after) {
      const items = settings().coolmsgNotify === false ? [] : notify.plan(r.messages, { after, rules: d.coolmsgSort?.rules });
      d.coolmsgNotified = r.maxKey; saveData(d);
      popup.add(items);
    }
  }
  function openFromPopup(key) {
    const win = getWin();
    if (!win || win.isDestroyed()) return;
    win.show(); win.moveTop(); win.focus();
    win.webContents.send('coolmsg:open', key);
  }

  return {
    start() {
      registerHotkey(hotkeySetting());
      dbCopy.cleanOldCopies();
      setTimeout(poll, 5000);
      setInterval(poll, POLL_MS);
      setInterval(handoff.tick, 5000);
      if (process.platform === 'win32') setInterval(() => getter.tick(), POLL_MS);
      attach.keepMonth(); // 저장 폴더를 이번 달로. 켜 둔 채 달이 바뀔 수 있어 10분마다 다시 봄
      setInterval(() => attach.keepMonth(), 10 * 60 * 1000);
    },
    stop() { popup.close(); globalShortcut.unregisterAll(); dbCopy.dropCopy(); },
    poll,
  };
}

module.exports = { init, DEFAULT_HOTKEY };
