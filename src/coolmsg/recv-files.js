// 쿨메신저가 받은 첨부파일이 있는 폴더와 그 안의 파일 찾기 (메인 프로세스)
// 쿨메신저 설정의 저장 폴더: HKCU\Software\Jiransoft\CoolMsg50\Option\GetFile 의 DownPath (5.73.80.2 에서 확인)
// 저장 폴더를 바꾸기 전에 받은 파일은 예전 폴더에 남으므로 폴더 여러 곳을 차례로 봅니다.
const fs = require('fs');
const path = require('path');

let regGet; // undefined: 아직 안 불러옴, null: 못 씀
function loadReg() {
  if (regGet !== undefined) return regGet;
  regGet = null;
  if (process.platform !== 'win32') return regGet;
  try {
    const lib = require('koffi').load('advapi32.dll');
    regGet = lib.func('int32_t __stdcall RegGetValueW(intptr_t hkey, str16 sub, str16 name, uint32_t flags, void *type, void *data, void *size)');
  } catch (e) { console.error('쿨메신저 저장 폴더 설정을 읽지 못함:', e.message); }
  return regGet;
}

function coolDownPath() {
  const get = loadReg();
  if (!get) return '';
  try {
    const HKCU = -2147483647; // (HKEY)(LONG)0x80000001
    const RRF_RT_REG_SZ = 2;
    const data = Buffer.alloc(4096); const size = Buffer.alloc(4);
    size.writeUInt32LE(data.length);
    if (get(HKCU, 'Software\\Jiransoft\\CoolMsg50\\Option\\GetFile', 'DownPath', RRF_RT_REG_SZ, null, data, size) !== 0) return '';
    return data.toString('utf16le', 0, size.readUInt32LE()).replace(/\0[\s\S]*$/, '').trim();
  } catch { return ''; }
}

const sizeOf = (p) => { try { return fs.statSync(p).size; } catch { return -1; } };

// 여러 폴더에서 이름(+크기)으로 찾기. 크기까지 맞는 파일이 어느 폴더에든 있으면 그것을 먼저 씀.
// 같은 이름이 또 오면 '이름 (1).hwp' 처럼 붙을 수 있어 그것도 봄.
function locate(dirs, name, size) {
  if (!name) return null;
  const safe = path.basename(String(name)); // 폴더 밖으로 나가는 이름 막기
  const ext = path.extname(safe); const stem = safe.slice(0, safe.length - ext.length);
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${esc(stem)}( ?[([]\\d+[)\\]])?${esc(ext)}$`, 'i');
  const full = [];
  for (const dir of dirs) {
    try { for (const f of fs.readdirSync(dir)) if (re.test(f)) full.push(path.join(dir, f)); } catch { /* 없는 폴더 */ }
  }
  const hit = size && full.find((p) => sizeOf(p) === size);
  return hit || full.find((p) => path.basename(p).toLowerCase() === safe.toLowerCase()) || full[0] || null;
}

// ---------- 달별 폴더로 나눠 담기 ----------
// 선생님 폴더 구조: <저장 폴더>\10_12월\{기본,중요,참조} (3월이 01, 다음 해 2월이 12)
const SLOTS = [
  { icon: '📁', name: '기본' },
  { icon: '❗', name: '중요' },
  { icon: '📖', name: '참조' },
];
const MONTH_RE = /^\d+[_ .-]*(\d{1,2})월$/;
const subdirs = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };

// 그 달 폴더 이름: 이미 있으면 그것, 없으면 같은 규칙으로 지음
function monthDirName(base, month) {
  const have = subdirs(base).find((n) => { const m = n.match(MONTH_RE); return m && Number(m[1]) === month; });
  return have || `${String(((month + 9) % 12) + 1).padStart(2, '0')}_${month}월`;
}

// 달별 폴더와 그 바로 아래 폴더들 (나눠 담은 뒤 원본을 지워도 쪽지에서 찾아 열 수 있게)
function monthDirs(base) {
  if (!base) return [];
  return subdirs(base).filter((n) => MONTH_RE.test(n))
    .flatMap((n) => [path.join(base, n), ...subdirs(path.join(base, n)).map((s) => path.join(base, n, s))]);
}

// src 를 base 의 그 달 폴더 아래 slot 폴더로 복사. 덮어쓰지 않음: 이름과 크기가 같으면 이미 있는 것으로 보고,
// 이름만 같으면 '이름 (2).hwp' 로 넣음
function copyToSlot(src, base, date, slot) {
  const dir = path.join(base, monthDirName(base, date.getMonth() + 1), slot.name);
  fs.mkdirSync(dir, { recursive: true });
  const name = path.basename(src); const ext = path.extname(name); const stem = name.slice(0, name.length - ext.length);
  const size = sizeOf(src);
  for (let i = 1; i < 100; i++) {
    const to = path.join(dir, i === 1 ? name : `${stem} (${i})${ext}`);
    if (sizeOf(to) === size) return { path: to, already: true };
    try { fs.copyFileSync(src, to, fs.constants.COPYFILE_EXCL); return { path: to, already: false }; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new Error('같은 이름의 파일이 너무 많아요.');
}

module.exports = { coolDownPath, locate, SLOTS, monthDirName, monthDirs, copyToSlot };
