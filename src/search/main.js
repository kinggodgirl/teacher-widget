// 파일 검색(PC 전체 · 업무 폴더): 메인 프로세스 쪽 (Everything 의 es.exe 를 불러 결과 경로를 받음)
// main.js 에서 require('./search/main').init({ app, ipcMain, getData }) 한 줄로 붙입니다.
// 범위 목록은 userData\scopes.json (처음엔 scopes.default.json 을 복사). 고치면 다음 검색부터 바로 반영.
const { shell, globalShortcut, clipboard, Menu, nativeImage, BrowserWindow } = require('electron');
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const core = require('./core');

const DEFAULTS = require('./scopes.default.json');
const ES_DOWNLOAD = 'https://www.voidtools.com/downloads/#cli';

const fsx = {
  exists: (p) => { try { fs.accessSync(p); return true; } catch { return false; } },
  listDirs: (p) => {
    try {
      return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name);
    } catch { return []; }
  },
};

function init({ app, ipcMain, getData }) {
  const popup = require('./popup-win').init(); // 단축키로 뜨는 검색 전용 창
  const cfgFile = () => path.join(app.getPath('userData'), 'scopes.json');
  const recent = require('./recent').init({ app });
  let cfgCache = null, cfgMtime = 0, cfgError = '';

  // ---------- 설정 파일 ----------
  function ensureCfgFile() {
    if (!fs.existsSync(cfgFile())) fs.writeFileSync(cfgFile(), JSON.stringify(DEFAULTS, null, 2), 'utf8');
  }
  function getCfg() {
    try {
      ensureCfgFile();
      const m = fs.statSync(cfgFile()).mtimeMs;
      if (!cfgCache || m !== cfgMtime) {
        const raw = fs.readFileSync(cfgFile(), 'utf8').replace(/^\uFEFF/, ''); // 메모장이 붙이는 BOM
        const obj = JSON.parse(raw);
        cfgCache = { ...DEFAULTS, ...obj, scopes: Array.isArray(obj.scopes) && obj.scopes.length ? obj.scopes : DEFAULTS.scopes };
        cfgMtime = m; cfgError = '';
        registerHotkey();
      }
    } catch (e) {
      cfgError = `scopes.json 을 읽지 못해 기본 범위를 써요 (${e.message})`;
      if (!cfgCache) cfgCache = DEFAULTS;
    }
    return cfgCache;
  }
  const resolved = () => core.resolve(getCfg(), { fsx });

  // ---------- es.exe 찾기 ----------
  let esFound = null;
  function findEs() {
    const cfg = getCfg();
    const list = [];
    if (process.env.TW_ES_PATH) list.push(process.env.TW_ES_PATH); // 시험용
    if (cfg.esPath) list.push(core.expandEnv(cfg.esPath));
    const exe = process.platform === 'win32' ? 'es.exe' : 'es';
    for (const d of String(process.env.PATH || '').split(path.delimiter)) if (d) list.push(path.join(d.replace(/"/g, ''), exe));
    if (process.platform === 'win32') {
      const e = process.env;
      list.push(
        path.join(e.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'es.exe'),
        path.join(e.ProgramFiles || 'C:\\Program Files', 'Everything', 'es.exe'),
        path.join(e['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Everything', 'es.exe'),
        path.join(e.ProgramFiles || 'C:\\Program Files', 'Everything 1.5a', 'es.exe'),
      );
    }
    esFound = list.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
    return esFound;
  }

  // ---------- es.exe 실행 (이전 검색은 취소) ----------
  const running = new Set();
  function cancelAll() { for (const c of running) { try { c.kill(); } catch {} } running.clear(); }
  function runEs(args, { cancel = true } = {}) {
    return new Promise((resolve) => {
      const es = esFound || findEs();
      if (!es) return resolve({ code: 'ENOENT' });
      const child = execFile(es, args, { encoding: 'buffer', windowsHide: true, timeout: 20000, maxBuffer: 64 * 1024 * 1024 },
        (err, stdout) => {
          running.delete(child);
          if (err && err.code === 'ENOENT') { esFound = null; return resolve({ code: 'ENOENT' }); }
          if (err && (err.killed || err.signal)) return resolve({ code: 'KILLED' });
          resolve({ code: err ? (typeof err.code === 'number' ? err.code : 'ERR') : 0, stdout });
        });
      if (cancel) running.add(child);
    });
  }
  let tmpN = 0;
  // 결과는 파일(-export-txt, 항상 UTF-8)로 받아 한글이 깨지지 않게. 옛 ES 가 옵션을 모르면(6) 화면 출력으로.
  async function esLines(opts) {
    const file = path.join(os.tmpdir(), `tw-search-${process.pid}-${++tmpN}.txt`);
    let r = await runEs(core.buildArgs({ ...opts, exportFile: file }));
    let buf = null;
    if (r.code === 0) { try { buf = fs.readFileSync(file); } catch { buf = Buffer.alloc(0); } }
    try { fs.unlinkSync(file); } catch {}
    if (r.code === 6) {
      r = await runEs(core.buildArgs(opts));
      if (r.code === 0) buf = r.stdout;
    }
    if (r.code !== 0) return { code: r.code };
    return { code: 0, lines: core.decodeOutput(buf).split(/\r?\n/).map((s) => s.trim()).filter(Boolean) };
  }

  // ---------- Everything 이 꺼져 있으면 창 없이 켜기 ----------
  let started = 0, starting = null;
  function findEverything() {
    const cfg = getCfg(), e = process.env;
    const dirs = [esFound && path.dirname(esFound), path.join(e.ProgramFiles || 'C:\\Program Files', 'Everything'),
      path.join(e['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Everything'), path.join(e.LOCALAPPDATA || '', 'Programs', 'Everything')];
    const list = [cfg.everythingPath && core.expandEnv(cfg.everythingPath), e.TW_EVERYTHING_PATH,
      ...dirs.filter(Boolean).flatMap((d) => [path.join(d, 'Everything.exe'), path.join(d, 'Everything64.exe')])];
    return list.filter(Boolean).find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
  }
  // 켜기 시작했으면 true. 1분에 한 번만 (켜지지 않는데 계속 켜지 않게)
  function startEverything() {
    if (starting) return true;
    if (Date.now() - started < 60000) return false;
    const exe = findEverything();
    if (!exe) return false;
    started = Date.now();
    starting = (async () => {
      const ok = await new Promise((resolve) => {
        const c = spawn(exe, ['-startup'], { detached: true, stdio: 'ignore' });
        c.once('error', () => resolve(false));
        c.once('spawn', () => { c.unref(); resolve(true); });
      });
      if (!ok) return false;
      // 파일 목록을 다 읽을 때까지 기다림. 옛 ES 는 -timeout 을 몰라(6) 여러 번 물어봄
      let r = await runEs(['-timeout', '15000', '-n', '1', 'a'], { cancel: false });
      for (let i = 0; r.code !== 0 && r.code !== 'ENOENT' && i < 10; i++) {
        await new Promise((f) => setTimeout(f, 700));
        r = await runEs(['-n', '1', 'a'], { cancel: false });
      }
      return r.code === 0;
    })().catch(() => false).finally(() => { starting = null; });
    return true;
  }
  const errorOf = (code) => {
    if (code === 'ENOENT') return { kind: 'no-es', message: 'es.exe 를 찾지 못했어요. Everything 의 명령줄 도구(ES)를 내려받아 두세요.' };
    if (code === 8 && startEverything()) return { kind: 'starting', message: 'Everything 이 꺼져 있어서 켜는 중이에요. 곧 찾아 드릴게요.' };
    if (code === 7 || code === 8) return { kind: 'not-running', message: 'Everything 이 꺼져 있어요. Everything 을 먼저 실행해 주세요.' };
    return { kind: 'error', message: `검색하지 못했어요 (es 오류 ${code}).` };
  };

  // ---------- 검색 ----------
  // 가장 나중에 온 검색만 남김. 화면이 보낸 seq 로 견주면, 두 PC 자료를 합쳐 화면을 다시 연 뒤(seq 가 1부터) 결과가 안 나옴
  let latest = 0;
  // 경로 → 목록 한 줄. 없어진 파일과 80_개인(어떤 경우에도 빼기)은 null
  async function toRow(p, cfg, base, archive = false) {
    if (core.insideAny(p, cfg.alwaysExclude || [])) return null;
    let st;
    try { st = await fs.promises.stat(p); } catch { return null; }
    const name = path.basename(p), parent = path.dirname(p);
    const info = core.parseName(name);
    if (cfg.archiveFolder && core.insideAny(parent, [cfg.archiveFolder])) archive = true; // 지난 자료 표시
    return {
      path: p, name, parent, dir: st.isDirectory(), mtime: st.mtimeMs, size: st.size, archive,
      rel: base && core.under(p, base) ? path.relative(base, parent) : parent, date: info.date, final: info.final,
    };
  }

  // PC 전체: 범위를 고르지 않아도 다 찾고, 최근에 연 파일과 업무 폴더를 위에 둠
  async function searchPc(req, seq, my, cfg, res) {
    const words = core.splitWords(req.text);
    const exts = req.docsOnly ? (cfg.docExts || []) : [];
    const limit = Math.max(1, Math.min(5000, Number(cfg.limit) || 500));
    const noise = cfg.noiseFolders || [];
    const always = cfg.alwaysExclude || [];
    const extOk = (p) => !exts.length || exts.includes(path.extname(p).slice(1).toLowerCase());

    const wantRecent = words.length ? 5 : 15;
    const hits = (await recent.list()).filter((x) => extOk(x.path) && !core.insideAny(x.path, noise) && core.nameMatches(path.basename(x.path), words));
    const recentRows = (await Promise.all(hits.slice(0, wantRecent * 3).map((x) => toRow(x.path, cfg, res.root)))).filter(Boolean).slice(0, wantRecent);

    // 업무 폴더는 따로 찾음 (PC 결과가 많아도 밀려서 빠지지 않게)
    const run = async ({ system, matchPath }) => {
      const base = { words, exts, limit, matchPath, filesOnly: !words.length };
      const jobs = [];
      if (res.rootExists) jobs.push(esLines({ ...base, dir: res.root, exclude: always, limit: words.length ? limit : 30 }));
      // 빈칸 있는 이름(Program Files)은 es 에 넘기지 않고 아래에서 거름
      if (words.length) jobs.push(esLines({ ...base, exclude: [...always, ...(system ? [] : noise.filter((n) => !/\s/.test(n)))] }));
      const outs = await Promise.all(jobs);
      const paths = [...new Set(outs.flatMap((o) => o.lines || []))]
        .filter((p) => system || (res.rootExists && core.under(p, res.root)) || !core.insideAny(p, noise));
      const rows = (await Promise.all(paths.map((p) => toRow(p, cfg, res.root)))).filter(Boolean);
      return { rows, bad: outs.find((o) => o.code !== 0), limited: words.length > 0 && outs.some((o) => (o.lines || []).length >= limit) };
    };
    let r = await run({ system: !!req.includeSystem, matchPath: false });
    if (my !== latest) return { seq, stale: true };
    let note = '';
    // 하나도 없으면 폴더 이름과 시스템 폴더까지 한 번 더 넓혀 찾음
    if (words.length && !r.bad && !r.rows.length && !recentRows.length) {
      r = await run({ system: true, matchPath: true });
      if (my !== latest) return { seq, stale: true };
      if (r.rows.length) note = '파일 이름에는 없어서 폴더 이름과 시스템 폴더까지 찾았어요';
    }
    if (r.bad?.code === 'KILLED') return { seq, stale: true };
    const rows = core.arrangePc(r.rows, { recent: recentRows, root: res.root, words, recentMax: wantRecent });
    return { seq, groups: rows.map((x) => [x]), limited: r.limited, note, error: r.bad ? errorOf(r.bad.code) : undefined };
  }

  async function search(req = {}) {
    const seq = Number(req.seq) || 0;
    const my = ++latest;
    cancelAll();
    const cfg = getCfg();
    const res = core.resolve(cfg, { fsx });
    if (!req.scope || req.scope === core.PC) return searchPc(req, seq, my, cfg, res);
    const scope = res.scopes.find((s) => s.id === req.scope) || res.scopes[0];
    if (!scope) return { seq, error: { kind: 'config', message: 'scopes.json 에 범위가 없어요.' } };
    const words = core.splitWords(req.text);
    const dirs = core.targets(cfg, res, scope.id, { includeArchive: !!req.includeArchive, subPath: req.subPath, fsx });
    if (!fsx.exists(dirs[0])) return { seq, groups: [], missing: dirs[0], warn: cfgError };
    const exclude = core.exclusions(cfg, { includeInbox: !!req.includeInbox, includeArchive: !!req.includeArchive });
    const exts = req.docsOnly ? (cfg.docExts || []) : [];
    const limit = Math.max(1, Math.min(5000, Number(cfg.limit) || 500));
    const outs = await Promise.all(dirs.map((dir) => esLines({ dir, words, exclude, exts, filesOnly: !words.length, limit })));
    if (my !== latest) return { seq, stale: true };
    const bad = outs.find((o) => o.code !== 0);
    if (bad && !outs.some((o) => o.code === 0)) return bad.code === 'KILLED' ? { seq, stale: true } : { seq, error: errorOf(bad.code) };
    const seen = new Set();
    const paths = [];
    outs.forEach((o, i) => { for (const p of o.lines || []) if (!seen.has(p)) { seen.add(p); paths.push([p, i > 0]); } });
    const rows = (await Promise.all(paths.map(([p, archive]) => toRow(p, cfg, archive ? res.root : dirs[0], archive)))).filter(Boolean);
    if (my !== latest) return { seq, stale: true };
    const key = (r) => (r.date ? new Date(r.date + 'T12:00:00').getTime() : r.mtime);
    rows.sort((a, b) => key(b) - key(a) || b.mtime - a.mtime);
    // 학습지처럼 …_25.hwp, …_26.hwp 버전이 있는 범위는 한 줄로 묶기
    const groups = scope.groupYears ? core.groupYears(rows) : rows.map((r) => [r]);
    return { seq, groups, limited: outs.some((o) => (o.lines || []).length >= limit), warn: cfgError || (bad ? errorOf(bad.code).message : '') };
  }

  // ---------- IPC ----------
  ipcMain.handle('search:config', () => {
    const cfg = getCfg();
    const res = resolved();
    return {
      root: res.root, rootExists: res.rootExists, year: res.year, yearFolder: res.yearFolder,
      scopes: [{ id: core.PC, label: 'PC 전체', path: '', exists: true, subLevels: [], groupYears: false }, ...res.scopes].map(({ id, label, path: p, exists, subLevels, groupYears }) => ({ id, label, path: p, exists, subLevels, groupYears })),
      hotkey: hotkeyOk ? cfg.hotkey : '', hotkeyWanted: cfg.hotkey || '', file: cfgFile(), warn: cfgError,
    };
  });
  ipcMain.handle('search:run', (_e, req) => search(req));
  ipcMain.handle('search:subdirs', (_e, scopeId, subPath) => {
    const res = resolved();
    const s = res.scopes.find((x) => x.id === scopeId);
    if (!s) return [];
    return fsx.listDirs(path.join(s.path, ...(subPath || []))).sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  });
  // Everything 상태 확인: 0 정상 / no-es / not-running
  ipcMain.handle('search:check', async () => {
    findEs();
    const r = await runEs(['-n', '1', 'a']);
    return r.code === 0 ? { ok: true, es: esFound } : { ok: false, es: esFound, ...errorOf(r.code) };
  });
  // 켜는 중인 Everything 이 준비될 때까지 기다림
  ipcMain.handle('search:ready', async () => (starting ? starting : false));

  // ---------- 찾은 파일로 하는 일 ----------
  ipcMain.on('search:opened', (_e, p) => { if (typeof p === 'string' && path.isAbsolute(p)) recent.add(p); });
  ipcMain.on('search:copyPath', (_e, p) => clipboard.writeText(String(p || '')));
  // 다른 창(쿨메신저 첨부, 메일, 탐색기)으로 끌어다 놓기
  ipcMain.on('search:drag', (e, p) => {
    if (typeof p !== 'string' || !fsx.exists(p)) return;
    popup.holding(() => e.sender.startDrag({ file: p, icon: nativeImage.createFromPath(path.join(__dirname, '..', 'icon.png')).resize({ width: 32 }) }));
  });
  // 오른쪽 클릭 메뉴. 고른 일의 이름을 돌려줌
  ipcMain.handle('search:menu', (e) => popup.holding(() => new Promise((resolve) => {
    let picked = '';
    const item = (label, id, accelerator) => ({ label, accelerator, registerAccelerator: false, click: () => { picked = id; } });
    Menu.buildFromTemplate([
      item('열기', 'open', 'Enter'), item('들어 있는 폴더 열기', 'reveal', 'Ctrl+Enter'), { type: 'separator' }, item('경로 복사', 'copy', 'Ctrl+Shift+C'),
    ]).popup({ window: BrowserWindow.fromWebContents(e.sender), callback: () => setTimeout(() => resolve(picked), 0) });
  })));
  ipcMain.on('search:hide', () => popup.hide());
  // 검색 전용 창에 입힐 색 (그림은 빼고)
  ipcMain.handle('search:skin', () => ({ ...(getData().skin || {}), bgImage: '', charImage: '' }));
  ipcMain.handle('search:openConfig', () => { ensureCfgFile(); return shell.openPath(cfgFile()); });
  ipcMain.handle('search:esHelp', () => shell.openExternal(ES_DOWNLOAD));

  // ---------- 전역 단축키: 어디서든 검색 열기 ----------
  let hotkeyOn = '', hotkeyOk = false;
  function registerHotkey() {
    const want = String((cfgCache && cfgCache.hotkey) || '');
    if (want === hotkeyOn) return;
    if (hotkeyOn) { try { globalShortcut.unregister(hotkeyOn); } catch {} }
    hotkeyOn = want; hotkeyOk = false;
    if (!want || !app.isReady()) return;
    try {
      hotkeyOk = globalShortcut.register(want, () => popup.toggle());
    } catch { hotkeyOk = false; }
  }
  app.whenReady().then(() => { hotkeyOn = ''; getCfg(); registerHotkey(); });
  setTimeout(() => { if (hotkeyOk) popup.create(); }, 5000).unref(); // 처음 누를 때도 바로 뜨게 미리 만들어 둠

  return { search, cancelAll };
}

module.exports = { init };
