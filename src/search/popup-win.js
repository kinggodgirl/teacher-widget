// 검색 전용 창: 어디서든 Ctrl+Alt+F 로 화면 가운데에 뜨는 검색 막대 (메인 프로세스 쪽)
// 화면은 popup.html + search.js (위젯 안의 검색과 같은 코드). 다른 곳을 누르거나 Esc·파일 열기를 하면 숨음.
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');

const W = 720, H = 600; // 투명한 창의 크기. 보이는 막대는 그 안에서 결과만큼 늘어남

function init() {
  let win = null, ready = null, timer = 0;
  let quitting = false;
  app.on('before-quit', () => { quitting = true; });
  let hold = 0; // 메뉴를 열었거나 파일을 끄는 중에는 숨기지 않음

  function create() {
    if (win && !win.isDestroyed()) return ready;
    win = new BrowserWindow({
      width: W, height: H, show: false, frame: false, transparent: true, hasShadow: false, resizable: false, movable: false,
      minimizable: false, maximizable: false, fullscreenable: false, alwaysOnTop: true, skipTaskbar: true, title: '파일 검색',
      webPreferences: { preload: path.join(__dirname, '..', 'preload.js'), backgroundThrottling: false },
    });
    const w = win;
    ready = new Promise((resolve) => w.webContents.once('did-finish-load', resolve));
    w.loadFile(path.join(__dirname, 'popup.html'));
    w.webContents.on('will-navigate', (e) => e.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.on('blur', () => { if (!hold) hide(); });
    w.on('close', (e) => { if (!quitting) { e.preventDefault(); hide(); } }); // Alt+F4 도 숨기기만
    w.on('closed', () => { if (win === w) win = null; });
    return ready;
  }

  async function show() {
    await create();
    if (!win || win.isDestroyed()) return;
    clearTimeout(timer); timer = 0;
    const wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea; // 마우스가 있는 모니터
    const width = Math.min(W, wa.width), height = Math.min(H, wa.height);
    win.setBounds({ width, height, x: Math.round(wa.x + (wa.width - width) / 2), y: Math.round(wa.y + Math.min(wa.height * 0.2, wa.height - height)) });
    win.webContents.send('search:open');
    win.show(); win.focus();
  }
  // 화면을 빈 막대로 되돌린 뒤 숨김 (다음에 열 때 지난 결과가 번쩍이지 않게)
  function hide() {
    if (!win || win.isDestroyed() || !win.isVisible() || timer) return;
    win.webContents.send('search:reset');
    timer = setTimeout(() => { timer = 0; if (win && !win.isDestroyed()) win.hide(); }, 60);
  }
  const toggle = () => (win && !win.isDestroyed() && win.isVisible() && !timer ? hide() : show());
  // fn 을 하는 동안은 숨기지 않고, 끝났을 때 다른 창으로 가 있으면 숨김
  async function holding(fn) {
    hold++;
    try { return await fn(); } finally { hold--; if (!hold && win && !win.isDestroyed() && !win.isFocused()) hide(); }
  }
  return { create, toggle, show, hide, holding };
}
module.exports = { init };
