// 고른 글을 복사해 오기 (Windows: 키가 떼어지길 기다렸다가 Ctrl+C를 대신 눌러 줌)
const { clipboard } = require('electron');

let user32 = null;
if (process.platform === 'win32') {
  try {
    const koffi = require('koffi');
    const lib = koffi.load('user32.dll');
    user32 = {
      keybd_event: lib.func('void __stdcall keybd_event(uint8 bVk, uint8 bScan, uint32 dwFlags, uintptr dwExtraInfo)'),
      GetAsyncKeyState: lib.func('int16 __stdcall GetAsyncKeyState(int vKey)'),
    };
  } catch (e) { console.error('키 입력 기능을 불러오지 못했습니다:', e); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VK = { SHIFT: 0x10, CONTROL: 0x11, MENU: 0x12, LWIN: 0x5b, RWIN: 0x5c, C: 0x43 };
const KEYUP = 0x0002;

async function waitModifiersUp(timeout = 1200) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const down = [VK.SHIFT, VK.CONTROL, VK.MENU, VK.LWIN, VK.RWIN].some((k) => user32.GetAsyncKeyState(k) & 0x8000);
    if (!down) return true;
    await sleep(30);
  }
  return false;
}

// 반환: { text, fromSelection } — 고른 글이 있으면 그 글, 없으면 원래 클립보드 글
async function captureText() {
  const before = clipboard.readText();
  if (!user32) return { text: before, fromSelection: false };
  await waitModifiersUp();
  // 같은 글을 다시 복사해도 알아챌 수 있도록 표시를 남겨 둠
  const marker = `⁣tw-${Date.now()}`;
  clipboard.writeText(marker);
  user32.keybd_event(VK.CONTROL, 0, 0, 0);
  user32.keybd_event(VK.C, 0, 0, 0);
  user32.keybd_event(VK.C, 0, KEYUP, 0);
  user32.keybd_event(VK.CONTROL, 0, KEYUP, 0);
  for (let i = 0; i < 12; i++) {
    await sleep(40);
    const now = clipboard.readText();
    if (now !== marker) return { text: now, fromSelection: true };
  }
  // 아무것도 고르지 않았으면 원래 클립보드를 되돌려 놓고 그 글을 씀
  clipboard.writeText(before);
  return { text: before, fromSelection: false };
}

module.exports = { captureText };
