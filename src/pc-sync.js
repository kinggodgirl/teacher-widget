// 두 PC 자료 합치기 (메인 프로세스)
// - 컴퓨터마다 OneDrive 폴더 안 pc-sync/<이 PC 번호>.json 에 "내 자료 + 항목마다 마지막으로 고친 시각"을 씁니다.
//   (각 PC가 자기 파일만 쓰니 OneDrive에서 서로 덮어쓰거나 충돌 사본이 생기지 않습니다.)
// - 다른 PC의 파일을 1분마다 읽어서, 항목(할 일 하나, 메모 한 장, 시간표 한 칸 …)마다
//   더 나중에 고친 쪽을 남깁니다. 지운 항목은 "지운 시각"을 기억해서 다른 PC에서도 지웁니다.
// - 시각이 같으면(처음 켰을 때 원래 있던 자료끼리) '주 컴퓨터'로 정한 PC 쪽이 이깁니다.
// - 쿨메신저 쪽지 목록(coolmsg*)·스킨·창 위치·기타 설정은 합치지 않습니다.
//   다만 할 일로 고른 쪽지는 할 일에 붙은 보낸 사람(from)·원문(note, src)과 함께 옮겨 갑니다.
// 설정: data.settings.pcSync = { on, dir, main }
// 이 PC의 번호와 항목별 시각은 userData/pc-sync-meta.json 에 따로 둡니다.
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { writeAtomic } = require('./store');

const SUBDIR = 'pc-sync';
const TOMB_DAYS = 90; // 지운 기록은 90일 지나면 잊음

// ---------- 합칠 항목 뽑기 ----------
// 목록 종류: [키 앞말, data에서 꺼내기, data에 넣기, 항목 다듬기]
const LISTS = [
  ['todo', (d) => d.checklist, (d, v) => { d.checklist = v; }, (x) => x],
  ['event', (d) => d.calEvents, (d, v) => { d.calEvents = v; }, (x) => x],
  ['memo', (d) => d.memos, (d, v) => { d.memos = v; }, (x) => x],
  ['class', (d) => d.progress && d.progress.classes, (d, v) => { d.progress = { ...(d.progress || {}), classes: v }; }, (x) => x],
];
// 통째로 합치는 값: [키, 꺼내기, 넣기]
const VALUES = [
  ['set:times', (d) => d.settings && d.settings.times, (d, v) => { d.settings = { ...(d.settings || {}), times: v }; }],
  ['set:showSat', (d) => d.settings && d.settings.showSat, (d, v) => { d.settings = { ...(d.settings || {}), showSat: v }; }],
  ['ttChanged', (d) => d.ttChanged, (d, v) => { d.ttChanged = v; }],
  ['gtdReview', (d) => d.gtdReview, (d, v) => { d.gtdReview = v; }],
  ['ttSource', (d) => d.ttSource, (d, v) => { d.ttSource = v; }],
];

const hasId = (x) => x && typeof x === 'object' && (typeof x.id === 'number' || typeof x.id === 'string') && x.id !== '';
const hash = (v) => crypto.createHash('sha1').update(JSON.stringify(v === undefined ? null : v)).digest('base64').slice(0, 16);

// 예전 자료 중 번호(id)가 없는 항목에 번호 붙이기. 바뀌었으면 true
function ensureIds(data) {
  let n = 0;
  for (const [, get] of LISTS) {
    const arr = get(data);
    if (!Array.isArray(arr)) continue;
    const seen = new Set();
    for (const x of arr) {
      if (!x || typeof x !== 'object') continue;
      if (!hasId(x) || seen.has(String(x.id))) { x.id = Date.now() * 1000 + Math.floor(Math.random() * 1000) + n++; }
      seen.add(String(x.id));
    }
  }
  return n > 0;
}

// data → { 키: 값 }
function collect(data) {
  const out = {};
  for (const [pre, get, , clean] of LISTS) {
    const arr = get(data);
    if (!Array.isArray(arr)) continue;
    for (const x of arr) if (hasId(x)) { const k = `${pre}:${x.id}`; if (!(k in out)) out[k] = clean(x); }
  }
  for (const [k, v] of Object.entries(data.timetable || {})) if (typeof v === 'string' && v) out[`tt:${k}`] = v;
  for (const [k, get] of VALUES) { const v = get(data); if (v !== undefined && v !== null) out[k] = v; }
  return out;
}

// ---------- 시각 붙이기 ----------
// meta = { id, items: { 키: { h, t } }, tomb: { 키: t } }
// first=true 이면(처음 켰을 때) 원래 있던 자료는 시각 0으로 둡니다.
function stamp(meta, cur, now = Date.now(), first = false) {
  let changed = false;
  for (const [k, v] of Object.entries(cur)) {
    const h = hash(v);
    const m = meta.items[k];
    if (m && m.h === h) continue;
    meta.items[k] = { h, t: first ? 0 : now };
    delete meta.tomb[k];
    changed = true;
  }
  for (const k of Object.keys(meta.items)) {
    if (k in cur) continue;
    meta.tomb[k] = first ? 0 : now;
    delete meta.items[k];
    changed = true;
  }
  const old = now - TOMB_DAYS * 86400000;
  for (const [k, t] of Object.entries(meta.tomb)) if (t && t < old) { delete meta.tomb[k]; changed = true; }
  return changed;
}

// ---------- 다른 PC 자료와 합치기 ----------
// remote = 다른 PC 파일 내용 { id, main, items: { 키: { t, v } }, tomb: { 키: t } }
// 이긴 쪽만 골라 { set: {키: 값}, del: [키] } 로 돌려주고, meta 도 그 시각으로 맞춥니다.
function merge(meta, remote, { localMain = false } = {}) {
  const set = {}, del = [];
  const remoteMain = !!remote.main;
  const wins = (rt, lt) => rt > lt || (rt === lt && remoteMain && !localMain);
  const localT = (k) => (meta.items[k] ? meta.items[k].t : k in meta.tomb ? meta.tomb[k] : -1);
  for (const [k, it] of Object.entries(remote.items || {})) {
    if (!it || typeof it.t !== 'number') continue;
    const m = meta.items[k];
    const rh = hash(it.v);
    if (m && m.h === rh) { if (it.t > m.t) m.t = it.t; continue; } // 내용이 같음
    if (!m && !(k in meta.tomb)) { set[k] = it.v; meta.items[k] = { h: rh, t: it.t }; continue; } // 처음 보는 항목
    if (wins(it.t, localT(k))) { set[k] = it.v; meta.items[k] = { h: rh, t: it.t }; delete meta.tomb[k]; }
  }
  for (const [k, t] of Object.entries(remote.tomb || {})) {
    if (typeof t !== 'number') continue;
    if (!meta.items[k]) { if (!(k in meta.tomb) || t > meta.tomb[k]) meta.tomb[k] = t; continue; } // 이미 없음
    if (wins(t, meta.items[k].t)) { del.push(k); delete meta.items[k]; meta.tomb[k] = t; }
  }
  return { set, del };
}

// 합친 결과를 data 에 넣기 (목록 순서는 그대로, 새 항목은 뒤에 붙임)
function apply(data, { set, del }) {
  const delSet = new Set(del);
  for (const [pre, get, put] of LISTS) {
    const arr = Array.isArray(get(data)) ? get(data) : [];
    let touched = false;
    const out = [];
    const seen = new Set();
    for (const x of arr) {
      if (!hasId(x)) { out.push(x); continue; }
      const k = `${pre}:${x.id}`;
      seen.add(k);
      if (delSet.has(k)) { touched = true; continue; }
      if (k in set) {
        touched = true;
        const v = set[k];
        out.push(pre === 'todo' && x.src && !v.src ? { ...v, src: x.src } : v); // 예전 버전 PC가 원문 없이 보낸 경우 원문 지키기
      } else out.push(x);
    }
    for (const [k, v] of Object.entries(set)) {
      if (!k.startsWith(pre + ':') || seen.has(k)) continue;
      if (v && typeof v === 'object') { out.push(v); touched = true; }
    }
    if (touched) put(data, out);
  }
  const tt = { ...(data.timetable || {}) };
  let ttTouched = false;
  for (const k of del) if (k.startsWith('tt:')) { delete tt[k.slice(3)]; ttTouched = true; }
  for (const [k, v] of Object.entries(set)) if (k.startsWith('tt:') && typeof v === 'string') { tt[k.slice(3)] = v; ttTouched = true; }
  if (ttTouched) data.timetable = tt;
  for (const [k, , put] of VALUES) {
    if (k in set) put(data, set[k]);
    else if (delSet.has(k)) put(data, k === 'ttSource' ? null : undefined);
  }
  return Object.keys(set).length + del.length;
}

// 내 파일에 쓸 내용
function exportDoc(meta, cur, { main = false, name = '', appVersion = '' } = {}) {
  const items = {};
  for (const [k, m] of Object.entries(meta.items)) if (k in cur) items[k] = { t: m.t, v: cur[k] };
  return { type: 'teacher-widget-pc-sync', version: 1, id: meta.id, name, main: !!main, appVersion, at: Date.now(), items, tomb: { ...meta.tomb } };
}

// ---------- 메인 프로세스 연결 ----------
function init({ ipcMain, app, dialog, getData, saveData, getWin }) {
  const metaFile = () => path.join(app.getPath('userData'), 'pc-sync-meta.json');
  let meta = null;
  let lastSaveAt = 0;          // 위젯 화면에서 마지막으로 저장한 때
  let applying = false;        // 합친 자료를 넣고 화면을 다시 여는 중
  let pending = null;          // 아직 화면에 못 넣은 합칠 거리
  let stampTimer = null, writeTimer = null, every = null;
  let seenFiles = {};          // 다른 PC 파일 → 마지막으로 읽은 수정 시각
  let peers = {};              // 다른 PC → { name, at, main }
  let last = { at: null, error: '', merged: 0, mergedAt: null };

  const cfg = () => (getData().settings || {}).pcSync || {};
  const enabled = () => !!(cfg().on && cfg().dir);
  const folder = () => path.join(cfg().dir, SUBDIR);

  function loadMeta() {
    if (meta) return meta;
    try { meta = JSON.parse(fs.readFileSync(metaFile(), 'utf8')); } catch { meta = null; }
    if (!meta || !meta.id) meta = { id: crypto.randomBytes(6).toString('hex'), items: {}, tomb: {}, started: false };
    meta.items = meta.items || {}; meta.tomb = meta.tomb || {};
    return meta;
  }
  function saveMeta() {
    try { writeAtomic(metaFile(), JSON.stringify(meta)); } catch (e) { console.error('합치기 기록을 쓰지 못함:', e.message); } // 다음에 바뀔 때 다시 씀
  }
  // 자료 파일이 새것이거나 백업으로 되살린 것일 때 (main.js): 없어진 항목을 '지운 것'으로 다른 PC에 퍼뜨리지 않게
  // 항목별 기록을 버리고 처음 켠 것처럼 합칩니다. 다른 PC에 있던 것은 다시 받아 옵니다.
  function resetMeta() {
    if (!fs.existsSync(metaFile())) return;
    meta = { id: loadMeta().id, items: {}, tomb: {}, started: false };
    saveMeta();
  }

  // 이 PC에서 바뀐 것 찾아 시각 붙이기
  function stampNow() {
    if (!enabled() || applying) return false;
    const m = loadMeta();
    const first = !m.started;
    const ch = stamp(m, collect(getData()), Date.now(), first);
    if (first) m.started = true;
    if (ch || first) saveMeta();
    return ch || first;
  }

  function writeMine() {
    if (!enabled()) return;
    try {
      stampNow();
      const doc = exportDoc(loadMeta(), collect(getData()), { main: cfg().main, name: os.hostname(), appVersion: app.getVersion() });
      fs.mkdirSync(folder(), { recursive: true });
      const file = path.join(folder(), `${meta.id}.json`);
      const tmp = path.join(folder(), `.${meta.id}.tmp`);
      fs.writeFileSync(tmp, JSON.stringify(doc), 'utf8');
      fs.renameSync(tmp, file);
      last.at = Date.now(); last.error = '';
    } catch (e) { last.error = e.message; }
    sendStatus();
  }
  const writeSoon = () => { clearTimeout(writeTimer); writeTimer = setTimeout(writeMine, 5000); };

  // 다른 PC 파일 읽기 → 합칠 거리 모으기
  function readPeers(force) {
    if (!enabled()) return null;
    let files = [];
    try { files = fs.readdirSync(folder()).filter((f) => /^[0-9a-f]{6,32}\.json$/.test(f) && f !== `${loadMeta().id}.json`); } catch { return null; }
    const docs = [];
    for (const f of files) {
      const p = path.join(folder(), f);
      try {
        const mt = fs.statSync(p).mtimeMs;
        const doc = JSON.parse(fs.readFileSync(p, 'utf8'));
        if (!doc || doc.type !== 'teacher-widget-pc-sync' || !doc.id) continue;
        peers[doc.id] = { name: String(doc.name || '').slice(0, 60), at: doc.at, main: !!doc.main };
        if (!force && seenFiles[f] === mt) continue;
        docs.push({ f, mt, doc });
      } catch { /* OneDrive가 아직 받는 중일 수 있음: 다음에 다시 */ }
    }
    return docs;
  }

  // 화면을 건드려도 될 때만 넣기 (위젯에서 입력 중이면 기다림)
  const idle = () => { const w = getWin(); return Date.now() - lastSaveAt > 20000 && (!w || !w.isFocused() || Date.now() - lastSaveAt > 90000); };

  function check(force = false) {
    if (!enabled() || applying) return;
    const docs = readPeers(force);
    sendStatus();
    if (!docs || !docs.length) return;
    if (!force && !idle()) { pending = true; return; }
    pending = null;
    stampNow(); // 내 쪽 바뀐 것 먼저 기록
    const m = loadMeta();
    const total = { set: {}, del: [] };
    for (const { f, mt, doc } of docs) {
      const r = merge(m, doc, { localMain: !!cfg().main });
      Object.assign(total.set, r.set);
      for (const k of r.del) { delete total.set[k]; total.del.push(k); }
      for (const k of Object.keys(r.set)) { const i = total.del.indexOf(k); if (i >= 0) total.del.splice(i, 1); }
      seenFiles[f] = mt;
    }
    const n = Object.keys(total.set).length + total.del.length;
    if (!n) { saveMeta(); return; }
    applyToScreen(total, n);
  }

  // 합친 것을 자료에 넣고 화면을 다시 엶
  function applyToScreen(total, n) {
    const data = getData();
    apply(data, total);
    // 화면 다시 열기 전까지 옛 화면이 보내는 저장은 무시 (지운 것으로 잘못 기록되지 않게)
    applying = true;
    // 자료를 먼저, 기록은 나중에: 거꾸로 하면 그 사이에 꺼졌을 때 받은 항목을 이 PC에서 지운 것으로 오해함
    saveData(data);
    saveMeta();
    last.merged = n; last.mergedAt = Date.now();
    const w = getWin();
    if (w && !w.isDestroyed()) {
      w.webContents.once('did-finish-load', () => setTimeout(() => { applying = false; sendStatus(); }, 1500));
      w.webContents.reload();
      setTimeout(() => { applying = false; }, 15000); // 혹시 몰라
    } else applying = false;
    writeSoon();
  }

  // 이 PC 자료를 버리고 주 컴퓨터(없으면 가장 최근 PC) 자료로 바꾸기
  function replaceFromOther() {
    if (!enabled()) return { ok: false, error: '먼저 켜 주세요.' };
    const docs = (readPeers(true) || []).map((x) => x.doc);
    if (!docs.length) return { ok: false, error: '아직 다른 PC 자료가 없어요. 그 PC에서 먼저 켜 주세요.' };
    const src = docs.find((d) => d.main) || docs.sort((a, b) => (b.at || 0) - (a.at || 0))[0];
    const m = loadMeta();
    const cur = collect(getData());
    const set = {}, del = [];
    for (const k of Object.keys(cur)) if (!(src.items || {})[k]) del.push(k);
    for (const [k, it] of Object.entries(src.items || {})) set[k] = it.v;
    m.items = {}; m.tomb = { ...(src.tomb || {}) }; m.started = true;
    for (const [k, it] of Object.entries(src.items || {})) m.items[k] = { h: hash(it.v), t: it.t };
    // 지운 것으로 퍼지지 않게, 이 PC에만 있던 것은 기록 없이 지움
    for (const k of del) delete m.tomb[k];
    seenFiles = {};
    applyToScreen({ set, del }, Object.keys(set).length + del.length);
    return { ok: true, from: src.name || '다른 PC' };
  }

  function status() {
    const c = cfg();
    return {
      on: !!c.on, dir: c.dir || '', main: !!c.main, lastAt: last.at, error: last.error,
      merged: last.merged, mergedAt: last.mergedAt, waiting: !!pending,
      me: os.hostname(),
      peers: Object.values(peers).sort((a, b) => (b.at || 0) - (a.at || 0)),
    };
  }
  function sendStatus() { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send('pcsync:status', status()); }

  // main.js 에서: 위젯 화면이 저장할 때마다 부름
  function onRendererSave() {
    if (applying) return false; // 무시하라는 뜻
    lastSaveAt = Date.now();
    return true;
  }
  // main.js 의 saveData 에서 부름 (쿨메신저 등 메인에서 바꾼 것 포함)
  function changed() {
    if (!enabled() || applying) return;
    clearTimeout(stampTimer);
    stampTimer = setTimeout(() => { if (stampNow()) writeSoon(); }, 2000);
  }
  function start() {
    clearInterval(every);
    every = setInterval(() => {
      if (!enabled()) return;
      check(false);
      if (pending && idle()) check(false);
    }, 60 * 1000);
    if (enabled()) setTimeout(() => { writeMine(); check(true); }, 6000);
  }

  ipcMain.handle('pcsync:status', () => { readPeers(false); return status(); });
  ipcMain.handle('pcsync:now', () => { if (!enabled()) return status(); writeMine(); check(true); return status(); });
  ipcMain.handle('pcsync:replace', () => replaceFromOther());
  ipcMain.handle('pcsync:pickFolder', async () => {
    const r = await dialog.showOpenDialog(getWin(), {
      title: '두 PC가 함께 쓸 폴더 (같은 OneDrive 계정 안)',
      defaultPath: cfg().dir || app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    });
    return r.canceled || !r.filePaths[0] ? '' : r.filePaths[0];
  });
  ipcMain.handle('pcsync:open', () => { if (cfg().dir) require('electron').shell.openPath(cfg().dir); });

  return { changed, start, onRendererSave, ensureIds, resetMeta, check, writeMine };
}

module.exports = { init, collect, stamp, merge, apply, exportDoc, ensureIds, hash };
