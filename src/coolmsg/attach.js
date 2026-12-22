// 쿨메신저 쪽지의 원래 모양 보기 + 첨부파일 열기 (메인 프로세스)
// - 본문 HTML(MessageBody)은 스크립트 등을 걷어 낸 뒤 화면에 넘깁니다. 화면에서도 스크립트 없는 iframe 에 넣습니다.
// - 첨부파일은 쿨메신저에 설정된 저장 폴더와 예전 기본 폴더 '문서\CoolMessenger Files\Received Files' 에서 이름(+크기)으로 찾습니다(recv-files.js).
//   아직 없는 파일을 누르면 쿨메신저가 받게 한 뒤(remote.js download) 엽니다.
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const reader = require('./reader');
const remote = require('./remote');
const { coolDownPath, locate, SLOTS, monthDirs, copyToSlot } = require('./recv-files');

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
  const set = coolDownPath(); if (set) out.push(set); // 쿨메신저 설정에서 정한 저장 폴더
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
const recvDirs = (customDir) => recvDirCandidates(customDir).filter(isDir);

function init({ getWin, getData, saveData }) {
  const settings = () => getData().settings || {};
  const memoDir = () => settings().coolmsgDir || undefined;
  const filesDirs = () => { const d = recvDirs(settings().coolmsgFilesDir); return [...d, ...monthDirs(coolDownPath() || d[0])]; };
  const filesDir = () => filesDirs()[0] || null;

  function detail(key) {
    const r = reader.readOne(key, { customDir: memoDir() });
    if (!r.ok) return r;
    const dirs = filesDirs();
    const files = r.files.map((f) => {
      const p = locate(dirs, f.name, f.size);
      return { name: f.name, size: f.size, found: !!p };
    });
    return { ok: true, key: r.key, title: r.title, sender: r.sender, date: r.date, rich: !!r.html,
      doc: frameDoc(r.html || textToHtml(r.text)), files, filesDir: dirs[0] || null,
      slots: SLOTS.map((s) => ({ icon: s.icon, name: s.name })) };
  }

  // 쪽지 번호 + 첨부 순서로만 엽니다 (화면이 임의의 경로를 열 수 없게)
  function fileOf(key, idx) {
    const r = reader.readOne(key, { customDir: memoDir() });
    if (!r.ok) return { error: r.error };
    const f = r.files[Number(idx)];
    if (!f) return { error: '첨부파일 정보를 찾지 못했어요.' };
    const dirs = filesDirs();
    if (!dirs.length) return { error: '쿨메신저 받은 파일 폴더를 찾지 못했어요. 폴더를 직접 골라 주세요.', needDir: true };
    const p = locate(dirs, f.name, f.size);
    if (!p) return { error: `'${f.name}' 파일이 아직 이 컴퓨터에 없어요.`, missing: true, file: f, count: r.files.length };
    // 이름은 같은데 크기가 다르면 예전에 받은 다른 판이거나 선생님이 고친 파일일 수 있어 화면에서 알림
    return { path: p, date: r.date, warn: f.size && fs.statSync(p).size !== f.size ? '쪽지의 첨부와 크기가 다른 같은 이름 파일이에요. 고치신 파일이거나 예전 파일일 수 있어요.' : '' };
  }

  // 아직 없는 파일이면 쿨메신저가 받게 한 뒤 엶. 같은 파일을 연달아 눌러도 한 번만 받음
  const getting = new Map();
  async function ensureFile(key, idx) {
    const id = `${Number(key)}:${Number(idx)}`;
    if (getting.has(id)) return getting.get(id);
    const p = findOrGet(key, idx).finally(() => getting.delete(id));
    getting.set(id, p);
    return p;
  }
  async function findOrGet(key, idx) {
    let r = fileOf(key, idx);
    if (r.missing) {
      const got = await remote.download(Number(key), r.file, r.count);
      if (!got.ok) return { ok: false, error: got.error, missing: true };
      r = fileOf(key, idx);
    }
    return r;
  }
  // 받아서(이미 있으면 그대로) 쪽지 받은 달의 기본·중요·참조 폴더에 복사
  async function fileTo(key, idx, slotIdx) {
    const slot = SLOTS[Number(slotIdx)];
    if (!slot) return { ok: false, error: '어느 폴더인지 모르겠어요.' };
    const r = await ensureFile(key, idx);
    if (!r.path) return { ok: false, ...r };
    const base = coolDownPath() || filesDir();
    if (!base || !isDir(base)) return { ok: false, error: '쿨메신저 저장 폴더를 찾지 못했어요.', needDir: true };
    const at = new Date(r.date || NaN);
    try {
      const c = copyToSlot(r.path, base, isNaN(at) ? new Date() : at, slot);
      return { ok: true, already: c.already, where: path.relative(base, path.dirname(c.path)), name: path.basename(c.path), warn: r.warn };
    } catch (e) { return { ok: false, error: `${slot.name} 폴더에 넣지 못했어요: ${e.message}` }; }
  }
  async function openFile(key, idx) {
    const r = await ensureFile(key, idx);
    if (!r.path) return { ok: false, ...r };
    const err = await shell.openPath(r.path);
    return err ? { ok: false, error: err } : { ok: true, warn: r.warn };
  }

  ipcMain.handle('coolmsg:detail', (_e, key) => detail(key));
  ipcMain.handle('coolmsg:openFile', (_e, key, idx) => openFile(key, idx));
  ipcMain.handle('coolmsg:fileTo', (_e, key, idx, slot) => fileTo(key, idx, slot));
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
    const files = d.files.map((f, i) => `<a class="f${f.found ? '' : ' miss'}" href="twfile:${i}" title="${f.found ? '눌러서 열기' : '아직 이 컴퓨터에 없는 파일 (누르면 쿨메신저로 받아서 열기)'}">📎 ${esc(f.name)} <small>${fmtSize(f.size)}</small></a>${d.slots.map((s, j) => `<a class="s" href="twfile:${i}/${j}" title="${s.name} 폴더에 넣기">${s.icon}</a>`).join('')}`).join('');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(d.title || '쪽지')}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; frame-src 'self' about: data:; img-src data: file: https: http:">
<style>
html,body{margin:0;height:100%}body{display:flex;flex-direction:column;font:13px "맑은 고딕","Malgun Gothic",sans-serif;background:#eef1f5}
header{background:#fff;border-bottom:1px solid #d6dbe2;padding:10px 14px}
.t{font-size:15px;font-weight:700;margin-bottom:4px}.m{color:#555}.m b{color:#000}
.files{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.f{display:inline-block;padding:3px 9px;border:1px solid #b8c4d6;border-radius:12px;background:#f5f8fc;color:#1a3d7c;text-decoration:none}
.f:hover{background:#e3ecf9}.f.miss{color:#888;border-style:dashed}.f small{color:#888}
.s{text-decoration:none;padding:3px 2px}.s:hover{background:#e3ecf9;border-radius:6px}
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
      const to = url.match(/^twfile:(\d+)\/(\d+)$/);
      if (to) {
        fileTo(d.key, +to[1], +to[2]).then((r) => { if (!w.isDestroyed()) dialog.showMessageBox(w, { type: 'info', message: r.ok ? `${r.where} 폴더에 ${r.already ? '이미 있어요' : '넣었어요'}.\n${r.name}${r.warn ? `\n\n${r.warn}` : ''}` : r.error, buttons: ['확인'] }); });
        return;
      }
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

module.exports = { init, sanitize, frameDoc, recvDirCandidates };
