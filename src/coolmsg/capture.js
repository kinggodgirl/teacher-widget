// 키를 대신 눌러 주기 (Windows: 누르던 단축키가 떼어지길 기다렸다가 누름)
// - captureText: Ctrl+C 로 고른 글 복사해 오기, typeDigits: 커서 자리에 숫자 치기
const { clipboard } = require('electron');

let user32 = null;
if (process.platform === 'win32') {
  try {
    const koffi = require('koffi');
    const lib = koffi.load('user32.dll');
    user32 = {
      keybd_event: lib.func('void __stdcall keybd_event(uint8 bVk, uint8 bScan, uint32 dwFlags, uintptr dwExtraInfo)'),
      GetAsyncKeyState: lib.func('int16 __stdcall GetAsyncKeyState(int vKey)'),
      GetClipboardSequenceNumber: lib.func('uint32 __stdcall GetClipboardSequenceNumber()'),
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

// 반환: 고른 글. 아무것도 고르지 않았으면 '' (예전에 복사해 둔 글은 쓰지 않고, 클립보드도 건드리지 않음)
async function captureText() {
  if (!user32) return '';
  await waitModifiersUp();
  // 복사가 일어나면 클립보드 번호가 바뀝니다. 같은 글을 다시 복사해도 알아챌 수 있어요.
  const before = user32.GetClipboardSequenceNumber();
  user32.keybd_event(VK.CONTROL, 0, 0, 0);
  user32.keybd_event(VK.C, 0, 0, 0);
  user32.keybd_event(VK.C, 0, KEYUP, 0);
  user32.keybd_event(VK.CONTROL, 0, KEYUP, 0);
  for (let i = 0; i < 10; i++) {
    await sleep(40);
    if (user32.GetClipboardSequenceNumber() === before) continue;
    await sleep(30); // 프로그램이 글을 다 넣을 때까지 잠깐
    return clipboard.readText();
  }
  return '';
}

// 커서가 있는 자리에 숫자를 침. 한글 입력 상태여도 숫자는 그대로 들어가고, 클립보드는 건드리지 않음
async function typeDigits(digits) {
  if (!user32 || !/^\d+$/.test(digits)) return false;
  if (!await waitModifiersUp(3000)) return false; // Ctrl·Alt 를 누른 채로 치면 다른 단축키가 됨
  for (const c of digits) {
    const vk = 0x30 + Number(c); const scan = c === '0' ? 0x0b : Number(c) + 1;
    user32.keybd_event(vk, scan, 0, 0);
    user32.keybd_event(vk, scan, KEYUP, 0);
  }
  return true;
}

module.exports = { captureText, typeDigits };
