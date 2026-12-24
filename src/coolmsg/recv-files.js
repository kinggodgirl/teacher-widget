// 쿨메신저가 받은 첨부파일이 있는 폴더와 그 안의 파일 찾기 (메인 프로세스)
// 쿨메신저 설정의 저장 폴더: HKCU\Software\Jiransoft\CoolMsg50\Option\GetFile 의 DownPath (5.73.80.2 에서 확인)
// 저장 폴더를 바꾸기 전에 받은 파일은 예전 폴더에 남으므로 폴더 여러 곳을 차례로 봅니다.
const fs = require('fs');
const path = require('path');

const HKCU = -2147483647; // (HKEY)(LONG)0x80000001
const KEY = 'Software\\Jiransoft\\CoolMsg50\\Option\\GetFile';
let reg; // undefined: 아직 안 불러옴, null: 못 씀
function loadReg() {
  if (reg !== undefined) return reg;
  reg = null;
  if (process.platform !== 'win32') return reg;
  try {
    const lib = require('koffi').load('advapi32.dll');
    reg = {
      get: lib.func('int32_t __stdcall RegGetValueW(intptr_t hkey, str16 sub, str16 name, uint32_t flags, void *type, void *data, void *size)'),
      set: lib.func('int32_t __stdcall RegSetKeyValueW(intptr_t hkey, str16 sub, str16 name, uint32_t type, void *data, uint32_t size)'),
    };
  } catch (e) { console.error('쿨메신저 저장 폴더 설정을 읽지 못함:', e.message); }
  return reg;
}

function coolDownPath() {
  const r = loadReg();
  if (!r) return '';
  try {
    const RRF_RT_REG_SZ = 2;
    const data = Buffer.alloc(4096); const size = Buffer.alloc(4);
    size.writeUInt32LE(data.length);
    if (r.get(HKCU, KEY, 'DownPath', RRF_RT_REG_SZ, null, data, size) !== 0) return '';
    return data.toString('utf16le', 0, size.readUInt32LE()).replace(/\0[\s\S]*$/, '').trim();
  } catch { return ''; }
}
function setCoolDownPath(dir) {
  const r = loadReg();
  if (!r) return false;
  try {
    const REG_SZ = 1;
    const data = Buffer.from(`${dir}\0`, 'utf16le');
    return r.set(HKCU, KEY, 'DownPath', REG_SZ, data, data.length) === 0;
  } catch { return false; }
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

// ---------- 저장 자리: 달마다 폴더 하나 ----------
// <OneDrive>\10_2026학년도\9_쿨메세지\10_12월  (3월이 01, 다음 해 2월이 12. 1·2월은 전년도 학년도)
const YEAR_RE = /^\d+_\d{4}학년도$/;
const COOL_RE = /^\d+_쿨\s*메[세시]지$/;
const MONTH_RE = /^\d+[_ .-]*(\d{1,2})월$/;
const subdirs = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name); } catch { return []; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

// 학년도 폴더들이 있는 자리. 쿨메신저 저장 폴더가 그 안 어디를(월 폴더나 '기본' 폴더까지) 가리켜도 맨 바깥 학년도 폴더에서 찾음
function workRoot(downPath) {
  let root = '';
  for (let p = downPath ? path.resolve(downPath) : ''; p && path.dirname(p) !== p; p = path.dirname(p)) {
    if (YEAR_RE.test(path.basename(p))) root = path.dirname(p);
  }
  return root;
}

const monthDirName = (month) => `${String(((month + 9) % 12) + 1).padStart(2, '0')}_${month}월`;

// 오늘 받는 파일이 들어갈 자리. 학년도 폴더를 쓰지 않는 PC(집 등)면 null
function places(downPath, now = new Date()) {
  const root = workRoot(downPath);
  if (!root) return null;
  const month = now.getMonth() + 1;
  const yearDir = path.join(root, `10_${month >= 3 ? now.getFullYear() : now.getFullYear() - 1}학년도`);
  const base = path.join(yearDir, subdirs(yearDir).find((n) => COOL_RE.test(n)) || '9_쿨메세지');
  return { root, yearDir, base, monthDir: path.join(base, monthDirName(month)) };
}

// 쿨메신저 저장 폴더 설정을 이번 달 폴더로 맞춤. 학년도 폴더 안을 가리키고 있을 때만 바꿈
// 돌려주는 값: { dir: 지금 저장 폴더, changed, from: 바꾸기 전 }
function followMonth({ now = new Date(), get = coolDownPath, set = setCoolDownPath } = {}) {
  const cur = get();
  const p = places(cur, now);
  if (!p || !isDir(p.root)) return { dir: cur, changed: false };
  try { fs.mkdirSync(p.monthDir, { recursive: true }); } catch { return { dir: cur, changed: false }; }
  if (path.resolve(cur) === p.monthDir) return { dir: cur, changed: false };
  return set(p.monthDir) ? { dir: p.monthDir, changed: true, from: cur } : { dir: cur, changed: false };
}

// 월 폴더 하나로 모음: 쿨메신저가 예전 폴더에 받았으면 옮김. 같은 이름이 이미 있으면 받은 자리에 그대로 둠
function toMonthDir(file, monthDir) {
  const to = path.join(monthDir, path.basename(file));
  if (path.resolve(file) === path.resolve(to)) return file;
  try {
    fs.mkdirSync(monthDir, { recursive: true });
    fs.copyFileSync(file, to, fs.constants.COPYFILE_EXCL);
  } catch { return file; }
  try { fs.unlinkSync(file); } catch { /* 열려 있으면 받은 자리에도 남음 */ }
  return to;
}

// 받은 파일이 있을 만한 곳: 모든 학년도의 쿨메세지 폴더와 월 폴더, 예전에 나눠 담은 그 아래 폴더(기본·중요·참조)까지
function monthDirs(root) {
  if (!root) return [];
  return subdirs(root).filter((n) => YEAR_RE.test(n)).sort().reverse()
    .flatMap((y) => subdirs(path.join(root, y)).filter((n) => COOL_RE.test(n)).map((n) => path.join(root, y, n)))
    .flatMap((base) => [base, ...subdirs(base).filter((n) => MONTH_RE.test(n)).sort().reverse()
      .flatMap((n) => [path.join(base, n), ...subdirs(path.join(base, n)).map((s) => path.join(base, n, s))])]);
}

module.exports = { coolDownPath, locate, subdirs, isDir, COOL_RE, workRoot, places, followMonth, toMonthDir, monthDirName, monthDirs };
