// 쿨메신저 쪽지의 원래 모양 보기 + 첨부파일 열기 (메인 프로세스)
// - 본문 HTML(MessageBody)은 스크립트 등을 걷어 낸 뒤 화면에 넘깁니다. 화면에서도 스크립트 없는 iframe 에 넣습니다.
// - 첨부파일은 쿨메신저에 설정된 저장 폴더와 예전 기본 폴더 '문서\CoolMessenger Files\Received Files' 에서 이름(+크기)으로 찾습니다(recv-files.js).
//   아직 없는 파일을 누르면 쿨메신저가 받게 한 뒤(remote.js download) 엽니다.
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const reader = require('./reader');
const remote = require('./remote');
const { coolDownPath, locate, isDir, workRoot, places, followMonth, toMonthDir, monthDirs } = require('./recv-files');
const FileName = require('../filing/file-name');
const filing = require('../filing/filing');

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
const recvDirs = (customDir) => recvDirCandidates(customDir).filter(isDir);

function init({ getWin, getData, saveData }) {
  const settings = () => getData().settings || {};
  const memoDir = () => settings().coolmsgDir || undefined;
  const filesDirs = () => [...new Set([...recvDirs(settings().coolmsgFilesDir), ...monthDirs(workRoot(coolDownPath()))])];
  const filesDir = () => filesDirs()[0] || null;

  // 쿨메신저가 이번 달 폴더에 저장하게 설정을 맞춤. 켤 때, 달이 바뀔 때, 받기 직전에 부름
  // 쿨메신저가 바뀐 설정을 바로 안 읽을 수도 있어, 바꾸기 전 폴더도 기억해 두고 받을 때 함께 봄
  function keepMonth() {
    if (settings().coolmsgMonthDir === false) return;
    const r = followMonth();
    if (!r.changed) return;
    const d = getData();
    d.coolmsgPrevDir = r.from; saveData(d);
  }

  // ---------- 업무 폴더에 넣은 기록 ----------
  // data.json coolmsgFiled: [{ k: 쪽지 번호, i: 첨부 순서, dir: 업무 폴더 이름, to: 넣은 파일, moved, folder: 여러 개를 묶은 폴더 }]
  const filedOf = (key, idx) => (getData().coolmsgFiled || []).filter((x) => x.k === Number(key) && x.i === Number(idx) && fs.existsSync(x.to));
  function remember(rec) {
    const d = getData();
    const rest = (d.coolmsgFiled || []).filter((x) => !(x.k === rec.k && x.i === rec.i && (x.dir === rec.dir || (rec.moved && x.moved))));
    d.coolmsgFiled = [...rest, rec].slice(-3000);
    saveData(d);
  }
  // 옮긴 파일은 월 폴더에 없으니 넣은 자리에서 찾음
  const find = (dirs, key, idx, f) => filedOf(key, idx).find((x) => x.moved)?.to || locate(dirs, f.name, f.size);
  // 작업본: 이 첨부를 마지막으로 넣은 파일. 이름이 바뀌었거나 지워져 없을 수도 있음(ok: false)
  function workOf(key, idx) {
    const rec = (getData().coolmsgFiled || []).filter((x) => x.k === Number(key) && x.i === Number(idx)).pop();
    return rec ? { ...rec, ok: fs.existsSync(rec.to) } : null;
  }
  // 이 쪽지의 첨부를 넣은 폴더들 (업무 폴더마다 하나, 마지막에 넣은 것 먼저). 묶음 폴더면 그 폴더
  function filedPlaces(key) {
    const out = new Map();
    for (const x of (getData().coolmsgFiled || []).filter((y) => y.k === Number(key)).reverse()) {
      const folder = x.folder || path.dirname(x.to);
      if (!isDir(folder)) continue;
      const old = out.get(x.dir);
      if (!old) out.set(x.dir, { dir: x.dir, folder, files: [x.to] });
      else if (old.folder === folder) old.files.push(x.to);
    }
    return [...out.values()].map((x) => ({ ...x, label: path.basename(x.folder) }));
  }
  const placeList = (key) => filedPlaces(key).map(({ dir, label }) => ({ dir, label })); // 화면에는 이름만
  function openPlace(key, dir) {
    const p = filedPlaces(key).find((x) => x.dir === dir);
    if (!p) return { ok: false, error: '넣은 폴더를 찾지 못했어요. 폴더가 옮겨졌거나 이름이 바뀌었을 수 있어요.' };
    const one = p.files.length === 1 && p.label === p.dir && fs.existsSync(p.files[0]);
    if (one) shell.showItemInFolder(p.files[0]); else shell.openPath(p.folder); // 업무 폴더에 바로 넣은 한 개면 그 파일을 골라 보여 줌
    return { ok: true };
  }
  const deptOf = (sender) => (getData().coolmsgDept || {})[sender] || '';

  const folderOf = (r) => { const p = FileName.guessFolder(r.title); return { ...p, dept: deptOf(r.sender) || p.dept }; };
  const partsOf = (name, r) => ({ ...FileName.guess(name, { title: r.title }), dept: deptOf(r.sender) || FileName.guessFolder(r.title).dept });

  function detail(key) {
    const r = reader.readOne(key, { customDir: memoDir() });
    if (!r.ok) return r;
    const dirs = filesDirs();
    const work = places(coolDownPath());
    const roles = filing.roles(work && work.yearDir);
    const files = r.files.map((f, i) => {
      const done = filedOf(key, i);
      return { name: f.name, size: f.size, found: !!find(dirs, key, i, f) || !!workOf(key, i)?.ok, work: workOf(key, i)?.dir || '', parts: partsOf(f.name, r),
        filed: done.map((x) => x.dir), moved: done.some((x) => x.moved) };
    });
    return { ok: true, key: r.key, title: r.title, sender: r.sender, date: r.date, rich: !!r.html,
      doc: frameDoc(r.html || textToHtml(r.text)), files, filesDir: dirs[0] || null,
      places: placeList(key), folder: folderOf(r),
      roles, year: work ? path.basename(work.yearDir) : '', depts: [...new Set(Object.values(getData().coolmsgDept || {}))] };
  }

  // 쪽지 번호 + 첨부 순서로만 엽니다 (화면이 임의의 경로를 열 수 없게)
  function fileOf(key, idx) {
    const r = reader.readOne(key, { customDir: memoDir() });
    if (!r.ok) return { error: r.error };
    const f = r.files[Number(idx)];
    if (!f) return { error: '첨부파일 정보를 찾지 못했어요.' };
    const dirs = filesDirs();
    if (!dirs.length) return { error: '쿨메신저 받은 파일 폴더를 찾지 못했어요. 폴더를 직접 골라 주세요.', needDir: true };
    const p = find(dirs, key, idx, f);
    if (!p) return { error: `'${f.name}' 파일이 아직 이 컴퓨터에 없어요.`, missing: true, file: f, count: r.files.length };
    // 이름은 같은데 크기가 다르면 예전에 받은 다른 판이거나 선생님이 고친 파일일 수 있어 화면에서 알림
    return { path: p, date: r.date, sender: r.sender, title: r.title, warn: f.size && fs.statSync(p).size !== f.size ? '쪽지의 첨부와 크기가 다른 같은 이름 파일이에요. 고치신 파일이거나 예전 파일일 수 있어요.' : '' };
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
      keepMonth();
      const got = await remote.download(Number(key), r.file, r.count, [getData().coolmsgPrevDir].filter(Boolean));
      if (!got.ok) return { ok: false, error: got.error, missing: true };
      const work = settings().coolmsgMonthDir !== false && places(coolDownPath());
      if (work && got.path) toMonthDir(got.path, work.monthDir);
      r = fileOf(key, idx);
    }
    return r;
  }
  // 아직 없는 첨부를 모두 받아 둠 (새 쪽지가 왔을 때 auto-get.js 가 부름)
  async function prefetch(key) {
    const r = reader.readOne(key, { customDir: memoDir() });
    if (!r.ok) return r;
    for (let i = 0; i < r.files.length; i++) {
      const got = fileOf(key, i).missing ? await ensureFile(key, i) : { path: true };
      if (!got.path) return { ok: false, error: got.error };
    }
    return { ok: true };
  }
  // 받아서(이미 있으면 그대로) 업무 폴더 바로 아래에 정리한 이름으로 복사. move 면 옮김(학생 개인정보)
  // folder(칸별 글)가 있으면 그 이름의 폴더를 만들어 그 안에 넣음 (첨부가 여러 개인 쪽지. 화면이 하나씩 차례로 부름)
  // roleDir 은 지금 있는 업무 폴더 이름일 때만 받음 (화면이 임의의 자리에 쓸 수 없게)
  async function fileTo(key, idx, roleDir, opts) {
    const { parts, folder, move, deptTyped } = opts || {};
    const work = places(coolDownPath());
    if (!work || !filing.roles(work.yearDir).some((x) => x.dir === roleDir)) return { ok: false, error: '업무 폴더를 찾지 못했어요. 쪽지를 다시 열어 주세요.' };
    let r = await ensureFile(key, idx);
    if (!r.path) return { ok: false, ...r };
    if (move && r.warn) return { ok: false, error: `${r.warn} 원본을 잘못 옮기지 않으려고 멈췄어요.` };
    const got = new Date(r.date || NaN);
    const date = isNaN(got) ? new Date() : got;
    const p = parts || partsOf(fileName(key, idx), r);
    const role = path.join(work.yearDir, roleDir);
    let into = role;
    try {
      const prev = filedOf(key, idx).find((x) => x.dir === roleDir);
      if (folder) into = folderFor(key, roleDir, role, { ...folder, type: '', asIs: '' }, date);
      if (!fs.existsSync(r.path)) r = fileOf(key, idx); // 폴더 이름이 바뀌어 옮겨 둔 파일의 자리도 바뀜
      const mv = !!move || !!(prev && prev.moved); // 전에 옮긴 파일을 같은 업무 폴더 안에서 다시 넣으면 역시 옮김
      const c = filing.put(r.path, into, p, { date, move: mv, prev: prev ? prevPath(key, idx, roleDir) : '' });
      remember({ k: Number(key), i: Number(idx), dir: roleDir, to: c.path, moved: mv || undefined, folder: folder ? into : undefined });
      if (deptTyped) rememberDept(r.sender, FileName.field((folder || p).dept, 20));
      // 같은 파일이 다른 폴더(예전 기본·중요 등)에도 있으면 알림만 함
      const also = move && !c.left ? locate(filesDirs(), fileName(key, idx), fs.statSync(c.path).size) : null;
      const twin = also && filing.same(also, c.path) ? also : null;
      const warn = c.left === 'differs' ? '넣은 파일을 이미 고치셔서 원본과 내용이 달라요. 원본은 지우지 않고 월 폴더에 두었어요.'
        : c.left ? '원본을 지우지 못해 원래 자리에도 남아 있어요. 파일이 열려 있으면 닫고 다시 눌러 주세요.'
        : twin ? `같은 파일이 ${path.relative(work.root, path.dirname(twin))}에도 남아 있어요.` : r.warn;
      return { ok: true, already: c.already, moved: !!move, where: folder ? path.join(roleDir, path.basename(into)) : roleDir, name: path.basename(c.path), warn };
    } catch (e) {
      if (into !== role) { try { fs.rmdirSync(into); } catch { /* 비어 있지 않으면 그대로 */ } }
      return { ok: false, error: `${roleDir}에 넣지 못했어요: ${e.message}` };
    }
  }
  const prevPath = (key, idx, roleDir) => filedOf(key, idx).find((x) => x.dir === roleDir)?.to || '';
  // 이 쪽지의 묶음 폴더. 이름이 바뀌었으면 폴더 이름을 바꾸고 기록도 따라감
  function folderFor(key, roleDir, role, parts, date) {
    const d = getData();
    const mine = (d.coolmsgFiled || []).filter((x) => x.k === Number(key) && x.dir === roleDir && x.folder && fs.existsSync(x.folder));
    const cur = mine.length ? mine[mine.length - 1].folder : '';
    const now = filing.folder(role, parts, { date, cur });
    if (cur && now !== cur) {
      d.coolmsgFiled = d.coolmsgFiled.map((x) => (x.folder === cur ? { ...x, folder: now, to: path.join(now, path.basename(x.to)) } : x));
      saveData(d);
    }
    return now;
  }
  const fileName = (key, idx) => reader.readOne(key, { customDir: memoDir() }).files?.[Number(idx)]?.name || '';
  // 보낸 사람의 부서: 한 번 적으면 다음 쪽지부터 채워 둠 (비우면 잊음)
  function rememberDept(sender, dept) {
    if (!sender || deptOf(sender) === dept) return;
    const d = getData();
    const all = { ...(d.coolmsgDept || {}) };
    if (dept) all[sender] = dept; else delete all[sender];
    d.coolmsgDept = all; saveData(d);
  }
  // 업무 폴더에 넣은 첨부는 작업본을 엶. 작업본이 그 자리에 없으면, 원본을 대신 열어 거기에 고치게 되지 않도록 폴더를 엶
  async function openFile(key, idx, { original = false } = {}) {
    const w = original ? null : workOf(key, idx);
    if (w && w.ok) {
      const err = await shell.openPath(w.to);
      return err ? { ok: false, error: err } : { ok: true, work: w.dir };
    }
    if (w && openPlace(key, w.dir).ok) {
      return { ok: false, moved: true, error: `${w.dir}에 넣은 파일의 이름이나 자리가 바뀐 것 같아 폴더를 열었어요.` };
    }
    const r = await ensureFile(key, idx);
    if (!r.path) return { ok: false, ...r };
    const err = await shell.openPath(r.path);
    return err ? { ok: false, error: err } : { ok: true, warn: r.warn };
  }

  require('../filing/sent-main').init({ ipcMain, getData, saveData, memoDir });

  ipcMain.handle('coolmsg:detail', (_e, key) => detail(key));
  ipcMain.handle('coolmsg:openFile', (_e, key, idx, opts) => openFile(key, idx, { original: !!(opts && opts.original) }));
  ipcMain.handle('coolmsg:places', (_e, key) => placeList(key));
  ipcMain.handle('coolmsg:openPlace', (_e, key, dir) => openPlace(key, dir));
  ipcMain.handle('coolmsg:fileTo', (_e, key, idx, role, opts) => fileTo(key, idx, role, opts));
  ipcMain.handle('coolmsg:revealFile', (_e, key, idx) => {
    const w = workOf(key, idx);
    if (w && w.ok) { shell.showItemInFolder(w.to); return { ok: true }; }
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
    const many = d.files.length > 1;
    const roles = (i) => d.roles.map((s, j) => `<a class="s" href="twfile:${i}/${j}" title="${esc(s.dir)}에 복사">${esc(s.label)}</a>`).join('');
    const files = d.files.map((f, i) => `<a class="f${f.found ? '' : ' miss'}" href="twfile:${i}" title="${f.found ? '눌러서 열기' : '아직 이 컴퓨터에 없는 파일 (누르면 쿨메신저로 받아서 열기)'}">📎 ${esc(f.name)} <small>${fmtSize(f.size)}</small></a>${many ? '' : roles(i)}`).join('') + (many ? `<span class="all">폴더로 묶어 넣기 ${roles('all')}</span>` : '')
      + (d.places.length ? `<span class="all">넣은 폴더 ${d.places.map((p, j) => `<a class="s" href="twfile:open/${j}" title="폴더 열기">📂 ${esc(p.label)}</a>`).join('')}</span>` : '');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(d.title || '쪽지')}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; frame-src 'self' about: data:; img-src data: file: https: http:">
<style>
html,body{margin:0;height:100%}body{display:flex;flex-direction:column;font:13px "맑은 고딕","Malgun Gothic",sans-serif;background:#eef1f5}
header{background:#fff;border-bottom:1px solid #d6dbe2;padding:10px 14px}
.t{font-size:15px;font-weight:700;margin-bottom:4px}.m{color:#555}.m b{color:#000}
.files{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.f{display:inline-block;padding:3px 9px;border:1px solid #b8c4d6;border-radius:12px;background:#f5f8fc;color:#1a3d7c;text-decoration:none}
.f:hover{background:#e3ecf9}.f.miss{color:#888;border-style:dashed}.f small{color:#888}
.s{text-decoration:none;color:#1a3d7c;padding:3px 7px;border:1px solid #b8c4d6;border-radius:6px;background:#fff}.s:hover{background:#e3ecf9}
.all{flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px;align-items:center;color:#555}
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
      const open = url.match(/^twfile:open\/(\d+)$/);
      if (open) {
        const r = openPlace(d.key, d.places[+open[1]]?.dir);
        if (!r.ok) dialog.showMessageBox(w, { type: 'info', message: r.error, buttons: ['확인'] });
        return;
      }
      const all = url.match(/^twfile:all\/(\d+)$/);
      if (all) {
        const role = d.roles[+all[1]]?.dir;
        (async () => {
          let n = 0; let r;
          for (let i = 0; i < d.files.length; i++) { r = await fileTo(d.key, i, role, { folder: d.folder }); if (!r.ok) break; n++; }
          if (!w.isDestroyed()) dialog.showMessageBox(w, { type: 'info', message: r.ok ? `${r.where}에 ${n}개를 넣었어요.` : `${d.files.length}개 중 ${n}개를 넣고 멈췄어요.\n${r.error}`, buttons: ['확인'] });
        })();
        return;
      }
      const to = url.match(/^twfile:(\d+)\/(\d+)$/);
      if (to) {
        fileTo(d.key, +to[1], d.roles[+to[2]]?.dir).then((r) => { if (!w.isDestroyed()) dialog.showMessageBox(w, { type: 'info', message: r.ok ? `${r.where}에 ${r.already ? '이미 있어요' : '넣었어요'}.\n${r.name}${r.warn ? `\n\n${r.warn}` : ''}` : r.error, buttons: ['확인'] }); });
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

  return { keepMonth, prefetch };
}

module.exports = { init, sanitize, frameDoc, recvDirCandidates };
