// 업무 폴더 맞춤 검색: 메인 프로세스 쪽 (Everything 의 es.exe 를 불러 결과 경로를 받음)
// main.js 에서 require('./search/main').init({ app, ipcMain, getWin, bringFront }) 한 줄로 붙입니다.
// 범위 목록은 userData\scopes.json (처음엔 scopes.default.json 을 복사). 고치면 다음 검색부터 바로 반영.
const { shell, globalShortcut } = require('electron');
const { execFile } = require('child_process');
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

function init({ app, ipcMain, getWin, bringFront }) {
  const cfgFile = () => path.join(app.getPath('userData'), 'scopes.json');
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
  function runEs(args) {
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
      running.add(child);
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
  const errorOf = (code) => {
    if (code === 'ENOENT') return { kind: 'no-es', message: 'es.exe 를 찾지 못했어요. Everything 의 명령줄 도구(ES)를 내려받아 두세요.' };
    if (code === 7 || code === 8) return { kind: 'not-running', message: 'Everything 이 꺼져 있어요. Everything 을 먼저 실행해 주세요.' };
    return { kind: 'error', message: `검색하지 못했어요 (es 오류 ${code}).` };
  };

  // ---------- 검색 ----------
  let lastSeq = 0;
  async function search(req = {}) {
    const seq = Number(req.seq) || 0;
    lastSeq = Math.max(lastSeq, seq);
    cancelAll();
    const cfg = getCfg();
    const res = core.resolve(cfg, { fsx });
    const scope = res.scopes.find((s) => s.id === req.scope) || res.scopes[0];
    if (!scope) return { seq, error: { kind: 'config', message: 'scopes.json 에 범위가 없어요.' } };
    const words = core.splitWords(req.text);
    const dirs = core.targets(cfg, res, scope.id, { includeArchive: !!req.includeArchive, subPath: req.subPath, fsx });
    if (!fsx.exists(dirs[0])) return { seq, groups: [], missing: dirs[0], warn: cfgError };
    const exclude = core.exclusions(cfg, { includeInbox: !!req.includeInbox, includeArchive: !!req.includeArchive });
    const exts = req.docsOnly ? (cfg.docExts || []) : [];
    const limit = Math.max(1, Math.min(5000, Number(cfg.limit) || 500));
    const outs = await Promise.all(dirs.map((dir) => esLines({ dir, words, exclude, exts, filesOnly: !words.length, limit })));
    if (seq < lastSeq) return { seq, stale: true };
    const bad = outs.find((o) => o.code !== 0);
    if (bad && !outs.some((o) => o.code === 0)) return bad.code === 'KILLED' ? { seq, stale: true } : { seq, error: errorOf(bad.code) };
    const seen = new Set();
    const paths = [];
    outs.forEach((o, i) => { for (const p of o.lines || []) if (!seen.has(p)) { seen.add(p); paths.push([p, i > 0]); } });
    const always = (cfg.alwaysExclude || []).map((n) => path.sep + n + path.sep);
    const archMark = cfg.archiveFolder ? path.sep + cfg.archiveFolder + path.sep : null;
    const rows = [];
    await Promise.all(paths.map(async ([p, archive]) => {
      if (always.some((x) => (p + path.sep).includes(x))) return; // 80_개인은 어떤 경우에도 빼기
      let st;
      try { st = await fs.promises.stat(p); } catch { return; }
      const name = path.basename(p);
      const parent = path.dirname(p);
      const info = core.parseName(name);
      if (archMark && p.includes(archMark)) archive = true; // '업무 전체'에서 지난 자료를 켰을 때도 표시
      const base = archive ? res.root : dirs[0];
      rows.push({
        path: p, name, parent, dir: st.isDirectory(), mtime: st.mtimeMs, size: st.size, archive,
        rel: path.relative(base, parent) || '', date: info.date, final: info.final,
      });
    }));
    if (seq < lastSeq) return { seq, stale: true };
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
      scopes: res.scopes.map(({ id, label, path: p, exists, subLevels, groupYears }) => ({ id, label, path: p, exists, subLevels, groupYears })),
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
      hotkeyOk = globalShortcut.register(want, () => {
        bringFront();
        getWin()?.webContents.send('search:open');
      });
    } catch { hotkeyOk = false; }
  }
  app.whenReady().then(() => { hotkeyOn = ''; getCfg(); registerHotkey(); });

  return { search, cancelAll };
}

module.exports = { init };
