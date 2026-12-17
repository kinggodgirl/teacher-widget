// 바탕화면 고정 (Windows)
// - 평소: 창을 항상 맨 아래(다른 창 뒤, 바탕화면 바로 위)에 둡니다.
// - Win+D(바탕화면 보기)를 누르면 Windows가 바탕화면을 모든 창 위로 올려서 위젯도 가려집니다.
//   그때는 바탕화면이 앞에 나온 것을 알아채고 위젯을 잠깐 '항상 위'로 올려 계속 보이게 하고,
//   다른 프로그램 창으로 돌아가면 다시 맨 아래로 내립니다.
let api = null;
if (process.platform === 'win32') {
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    api = {
      SetWindowPos: user32.func('bool __stdcall SetWindowPos(intptr hWnd, intptr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags)'),
      GetForegroundWindow: user32.func('intptr __stdcall GetForegroundWindow()'),
      GetClassNameW: user32.func('int __stdcall GetClassNameW(intptr hWnd, void *lpClassName, int nMaxCount)'),
    };
  } catch (e) {
    console.error('바탕화면 고정 기능을 불러오지 못했습니다:', e);
  }
}

const HWND_BOTTOM = 1, HWND_TOPMOST = -1, HWND_NOTOPMOST = -2;
const FLAGS = 0x0001 | 0x0002 | 0x0010; // NOSIZE | NOMOVE | NOACTIVATE
// 바탕화면 자체 (Win+D 뒤에 앞으로 나오는 창)
const DESKTOP = new Set(['WorkerW', 'Progman']);
// 작업 표시줄·시작 메뉴·알림 등: 이런 것이 앞에 있을 때는 지금 상태를 그대로 둠
const SHELL = new Set(['Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'NotifyIconOverflowWindow', 'TopLevelWindowForOverflowXamlIsland',
  'Windows.UI.Core.CoreWindow', 'XamlExplorerHostIslandWindow', 'MultitaskingViewFrame', 'TaskListThumbnailWnd', 'ForegroundStaging', 'Shell_InputSwitchTopLevelWindow']);

function start(win, isEnabled) {
  if (!api) return { refresh() {} };
  const hwndOf = () => {
    const buf = win.getNativeWindowHandle();
    return buf.length >= 8 ? Number(buf.readBigUInt64LE(0)) : buf.readUInt32LE(0);
  };
  const className = (h) => {
    const buf = Buffer.alloc(512);
    const n = api.GetClassNameW(h, buf, 255);
    return n > 0 ? buf.toString('utf16le', 0, n * 2) : '';
  };
  let mode = 'bottom'; // 'bottom' | 'top'
  const apply = () => {
    if (win.isDestroyed()) return;
    const h = hwndOf();
    if (mode === 'top') api.SetWindowPos(h, HWND_TOPMOST, 0, 0, 0, 0, FLAGS);
    else { api.SetWindowPos(h, HWND_NOTOPMOST, 0, 0, 0, 0, FLAGS); api.SetWindowPos(h, HWND_BOTTOM, 0, 0, 0, 0, FLAGS); }
  };
  const tick = () => {
    if (win.isDestroyed()) return;
    if (!isEnabled()) {
      if (mode === 'top') { mode = 'bottom'; api.SetWindowPos(hwndOf(), HWND_NOTOPMOST, 0, 0, 0, 0, FLAGS); }
      return;
    }
    try {
      const fg = Number(api.GetForegroundWindow());
      if (!fg || fg === hwndOf()) return;          // 위젯을 쓰는 중이면 그대로
      const cls = className(fg);
      let next = mode;
      if (DESKTOP.has(cls)) next = 'top';           // 바탕화면이 앞에 나옴 (Win+D 또는 바탕화면 클릭)
      else if (!SHELL.has(cls) && cls) next = 'bottom'; // 다른 프로그램 창으로 돌아감
      if (next !== mode) { mode = next; apply(); }
    } catch {}
  };
  const timer = setInterval(tick, 300);
  // 맨 아래 상태일 때는 예전처럼 주기적으로 다시 내려 줌
  const keep = setInterval(() => { if (!win.isDestroyed() && isEnabled() && mode === 'bottom') apply(); }, 2000);
  const onEvt = () => { if (isEnabled() && mode === 'bottom') apply(); };
  win.on('focus', onEvt); win.on('blur', onEvt); win.on('show', onEvt);
  // 혹시 최소화되면 바로 되돌림
  win.on('minimize', () => { win.restore(); win.showInactive(); });
  win.on('closed', () => { clearInterval(timer); clearInterval(keep); });
  apply();
  return { refresh: apply };
}

module.exports = { start };
