// 쿨메신저 쪽지의 원래 모양 보기 + 첨부파일 열기 (메인 프로세스)
// - 본문 HTML(MessageBody)은 스크립트 등을 걷어 낸 뒤 화면에 넘깁니다. 화면에서도 스크립트 없는 iframe 에 넣습니다.
// - 첨부파일은 쿨메신저가 받아 둔 '문서\CoolMessenger Files\Received Files' 에서 이름(+크기)으로 찾습니다.
//   쿨메신저는 첨부를 한 번 열어야 이 폴더에 내려받으므로, 못 찾으면 "쿨메신저에서 먼저 받아 주세요"라고 알립니다.
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const reader = require('./reader');

// ---------- 본문 HTML 다듬기 ----------
function sanitize(html) {
  let s = String(html || '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<(script|iframe|object|embed|frameset|frame|applet|form|noscript)\b[\s\S]*?<\/\1\s*>/gi, '');
  s = s.replace(/<(script|iframe|object|embed|frame|applet|base|link|meta)\b[^>]*>/gi, '');
  s = s.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/(href|src|action|background)\s*=\s*("|')?\s*(javascript|vbscript|data:text\/html)[^"'\s>]*\2?/gi, '$1="#"');
  s = s.replace(/expression\s*\(/gi, '(');
  return s;
}

// 위젯 안·큰 창 iframe 에 넣을 문서 (쿨메신저처럼 굴림 기본, 넓은 표는 가로로 밀어 보기)
function frameDoc(html) {
  const csp = "default-src 'none'; style-src 'unsafe-inline'; img-src data: file: https: http:; font-src data: file:";
  const base = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">` +
    '<style>html,body{margin:0}body{padding:8px 10px;font-family:"굴림",Gulim,"맑은 고딕","Malgun Gothic",sans-serif;font-size:10pt;' +
    'line-height:1.45;color:#000;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{border-collapse:collapse}a{color:#0645ad}</style>';
  const h = sanitize(html);
  if (/<head[^>]*>/i.test(h)) return h.replace(/<head[^>]*>/i, (m) => m + base);
  if (/<html[^>]*>/i.test(h)) return h.replace(/<html[^>]*>/i, (m) => `${m}<head>${base}</head>`);
  return `<!DOCTYPE html><html><head>${base}</head><body>${h}</body></html>`;
}

const textToHtml = (t) => String(t || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
  .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>');

// ---------- 받은 파일 폴더 ----------
function recvDirCandidates(customDir) {
  const out = [];
  if (customDir) out.push(customDir);
  const docs = [];
  try { docs.push(app.getPath('documents')); } catch {} // OneDrive 로 옮긴 '문서'도 여기로 잡힘
  if (process.env.USERPROFILE) docs.push(path.join(process.env.USERPROFILE, 'Documents'));
  if (process.env.OneDrive) docs.push(path.join(process.env.OneDrive, 'Documents'), path.join(process.env.OneDrive, '문서'));
  for (const d of docs) {
    out.push(path.join(d, 'CoolMessenger Files', 'Received Files'), path.join(d, 'CoolMessenger', 'Received Files'));
  }
  return [...new Set(out)];
}
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
function recvDir(customDir) { return recvDirCandidates(customDir).find(isDir) || null; }

const sizeOf = (p) => { try { return fs.statSync(p).size; } catch { return -1; } };
// 같은 이름이 또 오면 쿨메신저가 '이름 (1).hwp' 처럼 붙일 수 있어 그것도 봄. 크기가 맞는 것을 먼저.
function locate(dir, name, size) {
  if (!dir || !name) return null;
  const safe = path.basename(String(name)); // 폴더 밖으로 나가는 이름 막기
  const ext = path.extname(safe); const stem = safe.slice(0, safe.length - ext.length);
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${esc(stem)}( ?[([]\\d+[)\\]])?${esc(ext)}$`, 'i');
  let names = [];
  try { names = fs.readdirSync(dir).filter((f) => re.test(f)); } catch { return null; }
  if (!names.length) return null;
  const full = names.map((f) => path.join(dir, f));
  if (size) {
    const hit = full.find((p) => sizeOf(p) === size);
    if (hit) return hit;
  }
  return full.find((p) => path.basename(p).toLowerCase() === safe.toLowerCase()) || full[0];
}

function init({ getWin, getData, saveData }) {
  const settings = () => getData().settings || {};
  const memoDir = () => settings().coolmsgDir || undefined;
  const filesDir = () => recvDir(settings().coolmsgFilesDir);

  function detail(key) {
    const r = reader.readOne(key, { customDir: memoDir() });
    if (!r.ok) return r;
    const dir = filesDir();
    const files = r.files.map((f) => {
      const p = locate(dir, f.name, f.size);
      return { name: f.name, size: f.size, found: !!p };
    });
    return { ok: true, key: r.key, title: r.title, sender: r.sender, date: r.date, rich: !!r.html,
      doc: frameDoc(r.html || textToHtml(r.text)), files, filesDir: dir };
  }

  // 쪽지 번호 + 첨부 순서로만 엽니다 (화면이 임의의 경로를 열 수 없게)
  function fileOf(key, idx) {
    const r = reader.readOne(key, { customDir: memoDir() });
    if (!r.ok) return { error: r.error };
    const f = r.files[Number(idx)];
    if (!f) return { error: '첨부파일 정보를 찾지 못했어요.' };
    const dir = filesDir();
    if (!dir) return { error: '쿨메신저 받은 파일 폴더를 찾지 못했어요. 폴더를 직접 골라 주세요.', needDir: true };
    const p = locate(dir, f.name, f.size);
    if (!p) return { error: `'${f.name}' 파일이 아직 이 컴퓨터에 없어요. 쿨메신저에서 이 첨부파일을 한 번 받으면 여기서도 열려요.`, missing: true };
    return { path: p };
  }

  async function openFile(key, idx) {
    const r = fileOf(key, idx);
    if (!r.path) return { ok: false, ...r };
    const err = await shell.openPath(r.path);
    return err ? { ok: false, error: err } : { ok: true };
  }

  ipcMain.handle('coolmsg:detail', (_e, key) => detail(key));
  ipcMain.handle('coolmsg:openFile', (_e, key, idx) => openFile(key, idx));
  ipcMain.handle('coolmsg:revealFile', (_e, key, idx) => {
    const r = fileOf(key, idx);
    if (r.path) { shell.showItemInFolder(r.path); return { ok: true }; }
    const dir = filesDir();
    if (dir) { shell.openPath(dir); return { ok: true }; }
    return { ok: false, ...r };
  });
  ipcMain.handle('coolmsg:openFilesDir', () => {
    const dir = filesDir();
    if (!dir) return { ok: false, error: '쿨메신저 받은 파일 폴더를 찾지 못했어요.' };
    shell.openPath(dir); return { ok: true };
  });
  ipcMain.handle('coolmsg:pickFilesDir', async () => {
    const r = await dialog.showOpenDialog(getWin(), { title: '쿨메신저 받은 파일 폴더 고르기', properties: ['openDirectory'],
      defaultPath: recvDirCandidates()[0] });
    if (r.canceled || !r.filePaths[0]) return { ok: false };
    const d = getData();
    d.settings = { ...(d.settings || {}), coolmsgFilesDir: r.filePaths[0] };
    saveData(d);
    return { ok: true, dir: r.filePaths[0] };
  });
  ipcMain.handle('coolmsg:openLink', (_e, url) => {
    const u = String(url || '');
    if (/^(https?:|mailto:)/i.test(u)) shell.openExternal(u);
  });

  // ---------- 큰 창으로 보기 (쿨메신저 쪽지 창처럼) ----------
  const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtSize = (n) => (!n ? '' : n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
  function viewerDoc(d) {
    const when = d.date ? new Date(d.date).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    const files = d.files.map((f, i) => `<a class="f${f.found ? '' : ' miss'}" href="twfile:${i}" title="${f.found ? '눌러서 열기' : '아직 이 컴퓨터에 없는 파일 (쿨메신저에서 먼저 받기)'}">📎 ${esc(f.name)} <small>${fmtSize(f.size)}</small></a>`).join('');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(d.title || '쪽지')}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; frame-src 'self' about: data:; img-src data: file: https: http:">
<style>
html,body{margin:0;height:100%}body{display:flex;flex-direction:column;font:13px "맑은 고딕","Malgun Gothic",sans-serif;background:#eef1f5}
header{background:#fff;border-bottom:1px solid #d6dbe2;padding:10px 14px}
.t{font-size:15px;font-weight:700;margin-bottom:4px}.m{color:#555}.m b{color:#000}
.files{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.f{display:inline-block;padding:3px 9px;border:1px solid #b8c4d6;border-radius:12px;background:#f5f8fc;color:#1a3d7c;text-decoration:none}
.f:hover{background:#e3ecf9}.f.miss{color:#888;border-style:dashed}.f small{color:#888}
.files a.dir{color:#555;border:0;background:none;text-decoration:underline}
iframe{flex:1;border:0;background:#fff;margin:8px;border:1px solid #d6dbe2}
</style></head><body><header><div class="t">${esc(d.title || '(제목 없음)')}</div>
<div class="m">보낸 사람 <b>${esc(d.sender)}</b> · ${esc(when)}</div>
${d.files.length ? `<div class="files">${files}<a class="f dir" href="twfile:dir">받은 파일 폴더</a></div>` : ''}</header>
<iframe sandbox="allow-popups" srcdoc="${esc(d.doc)}"></iframe></body></html>`;
  }
  const viewers = new Map();
  ipcMain.handle('coolmsg:openViewer', (_e, key) => {
    const d = detail(key);
    if (!d.ok) return d;
    const old = viewers.get(d.key);
    if (old && !old.isDestroyed()) { old.focus(); return { ok: true }; }
    const w = new BrowserWindow({ width: 760, height: 720, title: d.title || '쪽지', autoHideMenuBar: true,
      webPreferences: { javascript: false, sandbox: true, contextIsolation: true } });
    viewers.set(d.key, w);
    w.on('closed', () => viewers.delete(d.key));
    const onNav = (e, url) => {
      if (url.startsWith('data:')) return;
      e.preventDefault();
      if (url === 'twfile:dir') { const dir = filesDir(); if (dir) shell.openPath(dir); return; }
      const m = url.match(/^twfile:(\d+)$/);
      if (m) {
        openFile(d.key, +m[1]).then((r) => {
          if (!r.ok && r.error) dialog.showMessageBox(w, { type: 'info', message: r.error, buttons: r.missing ? ['확인', '받은 파일 폴더 열기'] : ['확인'] })
            .then((x) => { if (x.response === 1) { const dir = filesDir(); if (dir) shell.openPath(dir); } });
        });
        return;
      }
      if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url);
    };
    w.webContents.on('will-navigate', onNav);
    w.webContents.on('will-frame-navigate', (e) => { if (!e.isMainFrame && !/^(about|data):/.test(e.url)) onNav(e, e.url); });
    w.webContents.setWindowOpenHandler(({ url }) => { if (/^(https?:|mailto:)/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
    w.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(viewerDoc(d))}`);
    return { ok: true };
  });
}

module.exports = { init, sanitize, frameDoc, locate, recvDirCandidates };
