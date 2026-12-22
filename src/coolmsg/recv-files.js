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

module.exports = { coolDownPath, locate };
