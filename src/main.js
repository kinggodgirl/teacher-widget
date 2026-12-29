const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, dialog, clipboard, shell } = require('electron');
const { importTimetable, writeTemplate, pickBestGrid } = require('./timetable-import');
const path = require('path');
const fs = require('fs');
const { createStore } = require('./store'); // 자료 파일 읽기·쓰기·백업
const { fitBounds, defaultBounds } = require('./window-bounds');
const neis = require('./neis'); // 급식·학사일정
require('./fonts').init(); // 설치된 글꼴 목록
const updater = require('./updater'); // 자동 업데이트 (설치형만)
require('./todo-links-main').init(() => win); // 할 일의 관련 파일·링크 열기

// ---------- 데이터 저장 (사용자 폴더의 JSON 파일) ----------
const exePath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
const loginOpts = { path: exePath };
// 쓰기는 잠깐 모아서 하고, 끌 때(will-quit·Windows 종료) 남은 것을 씁니다 (store.js)
const store = createStore({ file: path.join(app.getPath('userData'), 'data.json'), onError: (e) => console.error('자료를 저장하지 못함:', e.message) });
function saveData(data) {
  store.save(data);
  phone?.changed(); // 폰으로 보내기 (phone-sync.js)
  pcSync?.changed(); // 두 PC 자료 합치기 (pc-sync.js)
}
let phone = null;
let pcSync = null;

// ---------- 바탕화면 고정 (desktop-pin.js): 항상 맨 아래 + Win+D 때도 보이기 ----------
const desktopPin = require('./desktop-pin');

let win, tray;
// 작업 표시줄에서 설치 프로그램이 만든 바로 가기와 한 프로그램으로 묶이게 같은 이름을 씀 (package.json build.appId)
if (process.platform === 'win32') app.setAppUserModelId('kr.teacher.widget');
let data = {};

// 쿨메신저 → 할 일 (src/coolmsg/)
const coolmsg = require('./coolmsg/main').init({ getWin: () => win, getData: () => data, saveData });

// 클로드에게 묻기와 주간 업무 기록 (src/ai/)
const ai = require('./ai/main').init({ ipcMain, app, getData: () => data });
const record = require('./ai/record').init({
  ipcMain, app, shell, getData: () => data, roots: require('./phone-sync').oneDriveRoots,
  blank: (texts) => { const names = ai.names(); return names && require('./ai/mask').create(names, texts).blank; },
});

// 어디서든 단축키로 오늘 날짜(YYMMDD) 넣기
const dateKey = require('./date-key').init({ ipcMain, getData: () => data, saveData });

function createWindow() {
  const primary = screen.getPrimaryDisplay().workArea;
  const b = fitBounds(data.bounds, screen.getAllDisplays().map((d) => d.workArea), primary); // 그 모니터가 없어졌으면 주 모니터로

  win = new BrowserWindow({
    ...b,
    minWidth: 280,
    minHeight: 300,
    frame: false,
    backgroundColor: '#fbfaf7',
    resizable: true,
    minimizable: false,
    skipTaskbar: data.showInTaskbar === false, // 작업 표시줄 단추 (트레이 메뉴에서 끄기)
    icon: path.join(__dirname, 'icon.png'),
    alwaysOnTop: false,
    show: false,
    title: '교사 위젯',
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  if (process.platform === 'linux') win.setVisibleOnAllWorkspaces(true);

  if (data.settings?.opacity) win.setOpacity(data.settings.opacity);
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => {
    win.showInactive();
    desktopPin.start(win, () => data.settings?.pinBottom !== false);
    if (data.settings?.locked) { win.setResizable(false); win.setMovable(false); }
  });

  const saveBounds = () => { data.bounds = win.getBounds(); saveData(data); };
  win.on('moved', saveBounds);
  win.on('resized', saveBounds);
  win.on('session-end', () => store.flush()); // Windows 종료·로그아웃 때는 will-quit 이 오지 않음
  // 위젯 화면이 다른 페이지로 바뀌거나 새 창을 띄우지 못하게 (링크는 모두 기본 브라우저로 엶)
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

// 위젯을 앞으로 불러오기 (트레이 클릭, 다시 실행). 위젯에서 다른 창을 누르면 다시 바탕화면으로 내려감.
function bringFront() {
  if (!win || win.isDestroyed()) return;
  win.show(); win.focus();
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png'));
  tray = new Tray(icon);
  tray.setToolTip('교사 위젯');
  const rebuild = () => {
    const autoStart = app.getLoginItemSettings(loginOpts).openAtLogin;
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '위젯 보이기', click: () => bringFront() },
      { label: '위젯 숨기기', click: () => win.hide() },
      { type: 'separator' },
      { label: '작업 표시줄에 보이기', type: 'checkbox', checked: data.showInTaskbar !== false,
        click: (item) => { data.showInTaskbar = item.checked; saveData(data); win.setSkipTaskbar(!item.checked); rebuild(); } },
      { label: 'Windows 시작 시 자동 실행', type: 'checkbox', checked: autoStart,
        click: (item) => { app.setLoginItemSettings({ openAtLogin: item.checked, ...loginOpts }); rebuild(); } },
      { label: '위치 초기화', click: () => {
          win.setBounds(defaultBounds(screen.getPrimaryDisplay().workArea));
          data.bounds = win.getBounds(); saveData(data);
        } },
      { type: 'separator' },
      ...(updater.menuItem() ? [updater.menuItem()] : []),
      { label: '종료', click: () => app.quit() },
    ]));
  };
  rebuild();
  updater.init({ onChange: rebuild });
  tray.on('click', () => bringFront());
}

neis.register(ipcMain, app);
require('./flow/main').init({ ipcMain, app, dialog, clipboard, getWin: () => win }); // 업무 흐름 글 복사·저장
require('./search/main').init({ app, ipcMain, getWin: () => win, bringFront: () => bringFront() }); // 업무 폴더 맞춤 검색 (Everything)
updater.register(ipcMain, () => win); // ⚙ 설정의 업데이트 확인 단추
// 폰으로 보내기: OneDrive 폴더에 JSON 파일 쓰기 (phone-sync.js)
phone = require('./phone-sync').init({ ipcMain, app, dialog, getData: () => data, getWin: () => win });
// 폰에서 적은 할 일·체크 받기: OneDrive 폴더의 phone-inbox (phone-inbox.js)
require('./phone-inbox').init({ ipcMain, getData: () => data, getWin: () => win, flush: () => store.flush() }).start();
// 두 PC 자료 합치기: OneDrive 폴더로 다른 PC와 항목별로 합치기 (pc-sync.js)
pcSync = require('./pc-sync').init({ ipcMain, app, dialog, getData: () => data, saveData: (d) => { saveData(d); store.flush(); }, getWin: () => win });
ipcMain.handle('data:load', () => data);
ipcMain.handle('data:save', (_e, partial) => {
  if (!pcSync.onRendererSave()) return; // 다른 PC 자료를 넣고 화면을 다시 여는 중
  Object.assign(data, partial); saveData(data);
});
ipcMain.handle('win:hide', () => win.hide());

// 시간표 파일 불러오기
ipcMain.handle('tt:import', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '시간표 파일 불러오기',
    filters: [{ name: '시간표 파일', extensions: ['xlsx', 'csv'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return { canceled: true };
  try {
    const res = await importTimetable(r.filePaths[0]);
    const ok = await dialog.showMessageBox(win, {
      type: 'question', buttons: ['바꾸기', '취소'], defaultId: 0, cancelId: 1,
      title: '시간표 불러오기',
      message: `${res.periods}교시, ${res.filled}칸을 찾았어요. 지금 시간표를 이 내용으로 바꿀까요?`,
    });
    if (ok.response !== 0) return { canceled: true };
    return res;
  } catch (e) {
    await dialog.showMessageBox(win, { type: 'warning', title: '불러오기 실패', message: e.message });
    return { canceled: true };
  }
});

// ---------- 컴시간알리미에서 가져오기 (comci.js) ----------
const comci = require('./comci').init({
  getData: () => data,
  saveData: (d) => { data = d; saveData(data); },
  getWin: () => win,
  pickBestGrid,
});
ipcMain.handle('comci:sync', (_e, opts) => comci.sync({ interactive: true, ...(opts || {}) }));
ipcMain.handle('comci:board', () => comci.board()); // 전교 시간표 (who-now.js)
ipcMain.handle('comci:manual', () => comci.openManual());

// ---------- 스킨: 그림 고르기 · 스킨 파일 저장/불러오기 ----------
const IMG_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'];
ipcMain.handle('skin:pickImage', async (_e, kind) => {
  const r = await dialog.showOpenDialog(win, {
    title: kind === 'bg' ? '배경 그림 고르기' : '캐릭터 그림 고르기',
    filters: [{ name: '그림 파일', extensions: IMG_EXT }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const file = r.filePaths[0];
  const buf = fs.readFileSync(file);
  // 움직이는 GIF는 그대로 (너무 크지 않으면)
  if (/\.gif$/i.test(file) && buf.length < 3 * 1024 * 1024) return `data:image/gif;base64,${buf.toString('base64')}`;
  let img = nativeImage.createFromBuffer(buf);
  if (img.isEmpty()) { dialog.showMessageBox(win, { type: 'warning', message: '그림 파일을 열지 못했어요.' }); return null; }
  // 크기를 줄여 저장 (배경 1400px, 캐릭터 400px 이하)
  const max = kind === 'bg' ? 1400 : 400;
  const { width, height } = img.getSize();
  if (Math.max(width, height) > max) {
    img = width >= height ? img.resize({ width: max, quality: 'best' }) : img.resize({ height: max, quality: 'best' });
  }
  const jpg = kind === 'bg' && /\.jpe?g$/i.test(file);
  return jpg ? `data:image/jpeg;base64,${img.toJPEG(88).toString('base64')}` : img.toDataURL();
});

ipcMain.handle('skin:export', async (_e, skin) => {
  const r = await dialog.showSaveDialog(win, {
    title: '스킨 파일로 저장',
    defaultPath: path.join(app.getPath('documents'), '내 스킨.tskin'),
    filters: [{ name: '교사 위젯 스킨', extensions: ['tskin'] }],
  });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, JSON.stringify({ type: 'teacher-widget-skin', version: 1, skin }), 'utf8');
  return true;
});

ipcMain.handle('skin:import', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '스킨 파일 불러오기',
    filters: [{ name: '교사 위젯 스킨', extensions: ['tskin', 'json'] }],
    properties: ['openFile'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  try {
    const obj = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
    const s = obj && obj.type === 'teacher-widget-skin' ? obj.skin : null;
    if (!s || typeof s !== 'object') throw new Error();
    // 알려진 값만 받기
    const color = (v) => typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s]+\))$/i.test(v);
    const img = (v) => typeof v === 'string' && /^data:image\/(png|jpeg|gif|webp|bmp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '';
    const custom = {};
    for (const [k, v] of Object.entries(s.custom || {})) if (/^[a-zA-Z]{1,12}$/.test(k) && color(v)) custom[k] = v;
    return {
      preset: typeof s.preset === 'string' ? s.preset : 'green',
      custom,
      panelAlpha: typeof s.panelAlpha === 'number' ? Math.min(1, Math.max(0, s.panelAlpha)) : null,
      bgImage: img(s.bgImage),
      charImage: img(s.charImage),
      charPos: s.charPos === 'corner' ? 'corner' : 'header',
      font: typeof s.font === 'string' ? s.font : 'default',
    };
  } catch {
    dialog.showMessageBox(win, { type: 'warning', message: '스킨 파일을 읽지 못했어요.' });
    return null;
  }
});

// 시간표 양식(현재 시간표 포함) 저장
ipcMain.handle('tt:export', async (_e, times, cells) => {
  const r = await dialog.showSaveDialog(win, {
    title: '시간표 양식 저장',
    defaultPath: path.join(app.getPath('documents'), '시간표.xlsx'),
    filters: [{ name: '엑셀 파일', extensions: ['xlsx'] }, { name: 'CSV', extensions: ['csv'] }],
  });
  if (r.canceled || !r.filePath) return false;
  await writeTemplate(r.filePath, times, cells);
  return true;
});
ipcMain.handle('win:opacity', (_e, v) => win.setOpacity(v));
ipcMain.handle('win:lock', (_e, locked) => { win.setResizable(!locked); win.setMovable(!locked); });

// 켤 때 자료 읽기. 읽을 수 없으면 빈 자료로 시작하지 않고 끝냄 (원래 자료를 덮어쓰지 않게)
function openData() {
  let r;
  try { r = store.load(); } catch (e) {
    dialog.showErrorBox('교사 위젯', `자료 파일을 읽지 못했어요. 잠시 뒤 다시 켜 주세요.\n\n${e.message}`);
    app.exit(1);
    return false;
  }
  data = r.data;
  if (r.status !== 'ok') pcSync.resetMeta(); // 없어진 항목을 다른 PC에서까지 지우지 않게
  if (pcSync.ensureIds(data)) saveData(data); // 합치기용 항목 번호
  const [, m, d] = (r.from || '').split('-').map(Number);
  const note = r.status === 'restored' ? `자료 파일이 깨져 있어서 ${m}월 ${d}일에 백업해 둔 자료로 되돌렸어요. 그 뒤에 적은 것은 빠져 있을 수 있어요.`
    : r.status === 'lost' ? '자료 파일이 깨져 있고 백업도 없어서 빈 자료로 시작해요.' : '';
  if (note) dialog.showMessageBox({ type: 'warning', title: '교사 위젯', message: note, detail: `깨진 파일은 지우지 않고 남겨 두었어요.\n${app.getPath('userData')}`, noLink: true });
  return true;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => bringFront()); // 작업 표시줄에 고정한 아이콘을 다시 눌렀을 때 등
  app.whenReady().then(() => {
    if (!openData()) return;
    updater.migrateAutoStart(data, saveData); // 포터블 → 설치형 옮길 때 자동 실행 경로 바꾸기
    // 처음 실행할 때 자동 실행을 켜 둠 (트레이 메뉴에서 끌 수 있음)
    if (app.isPackaged && !data.autoStartInitialized) {
      app.setLoginItemSettings({ openAtLogin: true, ...loginOpts });
      data.autoStartInitialized = true; saveData(data);
    }
    createWindow();
    createTray();
    coolmsg.start();
    dateKey.start();
    comci.startAuto();
    phone.start();
    pcSync.start();
    record.start();
  });
  app.on('window-all-closed', (e) => e.preventDefault?.());
  app.on('will-quit', () => { record.tick(); coolmsg.stop(); store.flush(); });
}
module.exports = { comci }; // 테스트용
