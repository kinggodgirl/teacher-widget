// 이 컴퓨터에 설치된 글꼴 목록 (메인 프로세스)
// Windows: PowerShell + System.Drawing 으로 글꼴 이름을 한국어 이름 그대로 읽는다.
//  (나눔·맑은 고딕, 사용자가 직접 설치한 손글씨 글꼴 모두 포함)
// 실패하면 빈 목록을 돌려주고, 화면 쪽(skins 글꼴 칸)이 Chromium의 queryLocalFonts()로 다시 시도한다.
const { ipcMain } = require('electron');
const { execFile } = require('child_process');

const PS_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Drawing
$names = New-Object System.Collections.Generic.List[string]
foreach ($f in (New-Object System.Drawing.Text.InstalledFontCollection).Families) { $names.Add($f.Name) }
ConvertTo-Json -Compress -InputObject $names.ToArray()
`;

let cache = null;

function listWindowsFonts() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve([]);
    const encoded = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, timeout: 20000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout) => {
        if (err) return resolve([]);
        try {
          const arr = JSON.parse(stdout.trim().replace(/^\uFEFF/, ''));
          resolve(Array.isArray(arr) ? arr : [arr]);
        } catch { resolve([]); }
      });
  });
}

function clean(names) {
  const seen = new Set();
  const out = [];
  for (const n of names) {
    const name = String(n || '').trim();
    // @로 시작하는 세로쓰기 글꼴, 빈 이름은 뺀다
    if (!name || name.startsWith('@') || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  // 한글 이름 먼저(가나다순), 그다음 영문(abc순)
  const ko = (s) => /[가-힣]/.test(s);
  return out.sort((a, b) => (ko(b) - ko(a)) || a.localeCompare(b, 'ko'));
}

function init() {
  ipcMain.handle('fonts:list', async (_e, refresh) => {
    if (!cache || refresh) cache = clean(await listWindowsFonts());
    return cache;
  });
  // 예비 수단인 화면 쪽 queryLocalFonts()는 따로 권한 처리기를 두지 않으면 Electron이 기본으로 허용한다.
}

module.exports = { init, clean };
