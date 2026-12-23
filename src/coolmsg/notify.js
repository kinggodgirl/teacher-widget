// 새 쪽지 팝업 (메인 프로세스): 쿨메신저처럼 화면 오른쪽 아래에 위젯이 직접 띄우는 작은 창
// - 쪽지를 누르면 위젯이 앞으로 나와 그 쪽지를 엽니다(panel.js 의 openKey).
// - Windows 알림을 쓰지 않는 까닭: '방해 금지'면 안 보이고, 알림 센터에 쌓인 것은 눌러도 쪽지가 열리지 않음 (1.28.0에서 확인)
// - '늘 넘김' 규칙을 둔 사람과, 그 사이 이미 읽은 쪽지는 알리지 않습니다.
// - 내 수업 시간에는 TV에 보일 수 있어 보낸 사람과 제목을 가리고 개수만 보여 줍니다.
// - 자리를 비운 동안 온 것도 볼 수 있게, 컴퓨터를 쓰고 있을 때만 시간을 세어 사라집니다(수업 중에는 늘 셈).
const { BrowserWindow, ipcMain, screen, powerMonitor } = require('electron');
const path = require('path');

const W = 340, GAP = 12;
const MAX_ROWS = 3;
const SHOW_SEC = 20;      // 컴퓨터를 쓰는 동안 보이는 시간
const SHOW_SEC_CLASS = 8; // 수업 중에는 짧게
const IDLE_SEC = 15;      // 이만큼 손을 떼면 자리를 비운 것으로 봄

// 알릴 쪽지 고르기. messages: readRecent 결과(최근 것부터), after: 마지막으로 알린 쪽지 번호
function plan(messages, { after = 0, rules = {} } = {}) {
  const ruleOf = (m) => rules[(m.senderId || m.sender || '').trim()]?.a;
  return messages.filter((m) => m.key > after && m.unread && ruleOf(m) !== 'skip').map((m) => ({
    key: m.key,
    sender: m.sender || '보낸 사람 모름',
    title: (m.title || m.text || '').replace(/\s+/g, ' ').trim().slice(0, 120),
    files: m.files.length,
  }));
}

// 지금이 내 수업 시간인지. timetable: { '요일(월=1)-교시(0부터)': '글자' }, times: [['09:00','09:45'], …]
function inClass({ timetable = {}, settings = {} }, now = new Date()) {
  const min = now.getHours() * 60 + now.getMinutes();
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  return (settings.times || []).some(([s, e], p) => min >= toMin(s) && min < toMin(e) && !!String(timetable[`${now.getDay()}-${p}`] || '').trim());
}

// 화면에 그릴 내용
function view(items, hide) {
  if (hide) return { head: `새 쪽지 ${items.length}개`, rows: [], more: '눌러서 보기' };
  const rest = items.length - MAX_ROWS;
  return { head: items.length > 1 ? `새 쪽지 ${items.length}개` : '새 쪽지', rows: items.slice(0, MAX_ROWS), more: rest > 0 ? `${rest}개 더 보기` : '' };
}

function create({ getData, onOpen }) {
  let win = null, ready = false, items = [], left = 0, timer = null, hover = false, hidden = false;

  function close() {
    clearInterval(timer); timer = null; items = []; hover = false;
    if (win && !win.isDestroyed()) win.destroy();
    win = null; ready = false;
  }
  function tick() {
    // 쉬는 시간에 뜬 팝업이 남은 채 수업이 시작되면 바로 이름을 가림
    const cls = inClass(getData());
    if (cls !== hidden) { if (cls) left = Math.min(left, SHOW_SEC_CLASS); paint(); }
    if (hover || (!cls && powerMonitor.getSystemIdleTime() >= IDLE_SEC)) return;
    if (--left <= 0) close();
  }
  const paint = () => { hidden = inClass(getData()); if (win && ready) win.webContents.send('pop:view', view(items, hidden)); };
  function place(h) {
    const wa = screen.getPrimaryDisplay().workArea;
    const height = Math.min(Math.max(Math.round(h), 60), wa.height - GAP * 2);
    win.setBounds({ x: wa.x + wa.width - W - GAP, y: wa.y + wa.height - height - GAP, width: W, height });
  }
  function open() {
    win = new BrowserWindow({
      width: W, height: 120, show: false, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false,
      skipTaskbar: true, alwaysOnTop: true, title: '새 쪽지', backgroundColor: '#ffffff',
      webPreferences: { preload: path.join(__dirname, 'popup-preload.js'), sandbox: true, contextIsolation: true },
    });
    win.on('closed', () => { if (win && win.isDestroyed()) close(); });
    win.webContents.once('did-finish-load', () => { ready = true; paint(); });
    win.loadFile(path.join(__dirname, 'popup.html'));
  }

  const mine = (e) => win && !win.isDestroyed() && e.sender === win.webContents;
  ipcMain.on('pop:size', (e, h) => {
    if (!mine(e) || !(h > 0)) return;
    place(h);
    if (!win.isVisible()) win.showInactive(); // 쓰던 창의 입력을 빼앗지 않음
  });
  ipcMain.on('pop:hover', (e, v) => { if (mine(e)) hover = !!v; });
  ipcMain.on('pop:close', (e) => { if (mine(e)) close(); });
  // key 0: 목록 열기. 하나뿐이면 그 쪽지를 바로
  ipcMain.on('pop:open', (e, key) => {
    if (!mine(e)) return;
    const k = items.some((x) => x.key === key) ? key : items.length === 1 ? items[0].key : 0;
    onOpen(k); // 팝업이 앞에 있는 동안 불러야 Windows가 위젯을 앞으로 내보내 줌
    close();
  });

  return {
    add(fresh) {
      if (!fresh.length) return;
      items = [...fresh, ...items.filter((x) => !fresh.some((f) => f.key === x.key))];
      left = inClass(getData()) ? SHOW_SEC_CLASS : SHOW_SEC;
      if (!timer) timer = setInterval(tick, 1000);
      if (win) paint(); else open();
    },
    // 그 사이 읽은 쪽지는 팝업에서도 뺌. unread: 아직 안 읽은 쪽지 번호들
    keepUnread(unread) {
      if (!win) return;
      const n = items.length;
      items = items.filter((x) => unread.has(x.key));
      if (!items.length) close(); else if (items.length !== n) paint();
    },
    close,
  };
}

module.exports = { plan, inClass, view, create };
