// 컴시간알리미(학생용 사이트)에서 교사별 시간표 가져오기
// 사이트를 앱 안의 창으로 열고, 사이트가 받아 온 전교 자료에서 선생님 한 명의 시간표를 뽑습니다.
// 반을 하나씩 넘기지 않으므로 1~2초면 끝나고, 결강·보강으로 바뀐 칸도 알 수 있습니다.
const { BrowserWindow, Menu, dialog, shell } = require('electron');
const path = require('path');

const COMCI_URL = process.env.COMCI_URL || 'http://comci.net:4082/st';
const COMCI_PORTAL = 'http://www.xn--s39aj90b0nb2xw6xh.kr/'; // 컴시간학생.kr (주소가 바뀌었을 때 대비)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 페이지 안에서 실행: 보관해 둔 자료에서 선생님 목록 / 한 선생님의 시간표를 뽑음
const EXTRACT = (teacherIdx) => `(() => {
  const o = window.__twCap;
  if (!o) return null;
  const n = Number(o['교사수']) || 0;
  // 사이트의 이름 풀기 함수 찾기 (학교명을 넣어 한글이 나오는 것)
  const tryCall = (f, x) => { try { return f(x); } catch (e) { return null; } };
  let dec = null;
  for (const k of Object.getOwnPropertyNames(window)) {
    let f; try { f = window[k]; } catch (e) { continue; }
    if (typeof f !== 'function' || f.length !== 1) continue;
    let src = ''; try { src = Function.prototype.toString.call(f); } catch (e) {}
    if (!/atob\\(/.test(src)) continue;
    const r = tryCall(f, o['학교명']);
    if (typeof r === 'string' && /[가-힣A-Za-z]/.test(r)) { dec = f; break; }
  }
  const D = (x) => { if (typeof x !== 'string' || !x) return ''; const r = dec ? tryCall(dec, x) : null; return typeof r === 'string' && r ? r : x; };

  let names = null, subj = null, tt = null, times = null;
  for (const v of Object.values(o)) {
    if (!Array.isArray(v) || !v.length) continue;
    if (v.length === n + 1 && typeof v[0] === 'string' && v.slice(1).every((x) => typeof x === 'string')) names = v;
    else if (v.length === n + 1 && typeof v[0] === 'number' && Array.isArray(v[1]) && Array.isArray(v[1][1]) && !Array.isArray(v[1][1][1])) tt = v;
    else if (typeof v[0] === 'number' && v.length > 1 && v.slice(1).every((x) => typeof x === 'string')) subj = v;
    else if (v.every((x) => typeof x === 'string' && /^\\d+\\(\\d{1,2}:\\d{2}\\)$/.test(x))) times = v;
  }
  if (!names || !tt) return { error: 'shape' };
  const out = {
    school: (() => { try { return localStorage.getItem('scnm') || ''; } catch (e) { return ''; } })(),
    names: names.map((x, i) => (i === 0 ? '' : D(x))),
    times: times || [],
  };
  let maxP = 0;
  const per = o['요일별시수'];
  if (Array.isArray(per)) for (const g of per) if (Array.isArray(g)) for (const x of g) if (typeof x === 'number' && x > maxP && x < 15) maxP = x;
  out.maxPeriods = maxP;
  for (const v of Object.values(o)) {
    if (typeof v !== 'string') continue;
    const d = D(v);
    if (/^\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}/.test(d)) out.updated = d.slice(0, 16);
  }
  const idx = ${JSON.stringify(teacherIdx)};
  if (idx == null) return out;
  const sep = Number(o['분리']) === 100 ? 100 : 1000;
  const mine = tt[idx];
  const cells = {}, changed = [];
  if (Array.isArray(mine)) {
    for (let d = 1; d < mine.length; d++) {
      const row = mine[d];
      if (!Array.isArray(row)) continue;
      for (let p = 1; p < row.length; p++) {
        let v = row[p];
        const key = d + '-' + (p - 1);
        if (typeof v === 'string' && v[0] === '>') { changed.push(key); v = v.slice(1); }
        const num = Number(v) || 0;
        if (num <= 0) continue;
        const cls = num % sep, sb = Math.floor(num / sep);
        const grade = Math.floor(cls / 100), ban = cls % 100;
        const subject = subj ? D(subj[sb]) : '';
        cells[key] = (grade + '-' + ban + ' ' + subject).trim();
      }
    }
  }
  out.cells = cells; out.changed = changed;
  // 다른 선생님이 지금 수업 중인지 볼 때 씀 (who-now.js): 선생님마다 { '요일-교시': '학년-반' }
  out.all = tt.map((t) => {
    const c = {};
    if (Array.isArray(t)) t.forEach((row, d) => { if (d && Array.isArray(row)) row.forEach((v, p) => {
      const num = Number(typeof v === 'string' && v[0] === '>' ? v.slice(1) : v) || 0;
      if (p && num > 0) c[d + '-' + (p - 1)] = Math.floor((num % sep) / 100) + '-' + (num % sep % 100);
    }); });
    return c;
  });
  return out;
})()`;

// 설정의 학교 이름으로 학교를 검색·선택 (사이트의 검색 칸과 결과 목록을 그대로 누름)
const AUTO_SCHOOL = (school) => `(async () => {
  const name = ${JSON.stringify(school)};
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const visible = (el) => el && el.offsetParent !== null;
  let inp = document.getElementById('sc');
  if (!visible(inp)) {
    // 이미 다른 학교가 떠 있으면 '검색' 버튼으로 학교 찾기 화면을 엶
    const open = [...document.querySelectorAll('input[type=button], button, a')].find((b) => visible(b) && /검색|학교찾기/.test(b.value || b.innerText || ''));
    if (open) { open.click(); await sleep(400); }
    inp = document.getElementById('sc') || [...document.querySelectorAll('input[type=text], input:not([type])')].find(visible);
  }
  if (!inp) return 'no-input';
  inp.focus(); inp.value = name;
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  const btn = [...document.querySelectorAll('input[type=button], button')].find((b) => visible(b) && /^검색$/.test((b.value || b.innerText || '').trim()));
  if (btn) btn.click();
  else inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }));
  for (let t = 0; t < 20; t++) {
    await sleep(300);
    const hits = [...document.querySelectorAll('a')].filter((a) => visible(a) && (a.innerText || '').trim() === name);
    if (hits.length === 1) { delete window.__twCap; hits[0].click(); return 'clicked'; }
    if (hits.length > 1) return 'many';
  }
  return 'not-found';
})()`;

// 페이지 안의 모든 <table>을 2차원 배열로 (지금 보이는 반 시간표 가져오기용)
const GRAB_TABLES = `(() => {
  const out = [];
  for (const t of document.querySelectorAll('table')) {
    if (!t.offsetParent && getComputedStyle(t).display === 'none') continue;
    const grid = [];
    [...t.rows].forEach((tr, r) => {
      grid[r] = grid[r] || [];
      let c = 0;
      for (const td of tr.cells) {
        while (grid[r][c] !== undefined) c++;
        const text = (td.innerText || td.textContent || '').trim();
        for (let dr = 0; dr < (td.rowSpan || 1); dr++)
          for (let dc = 0; dc < (td.colSpan || 1); dc++) {
            grid[r + dr] = grid[r + dr] || [];
            grid[r + dr][c + dc] = text;
          }
        c += td.colSpan || 1;
      }
    });
    out.push(grid.map((row) => Array.from(row || [], (x) => x || '')));
  }
  return out;
})()`;

// "1(09:10)" 목록을 [시작, 끝] 쌍으로. 끝 시각은 다음 교시와의 간격에서 쉬는 시간 10분을 뺀 길이로 추정
function buildTimes(raw, count) {
  const starts = raw.map((s) => { const m = String(s).match(/\((\d{1,2}):(\d{2})\)/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }).filter((x) => x != null);
  if (!starts.length) return [];
  let gap = Infinity;
  for (let i = 1; i < starts.length; i++) if (starts[i] - starts[i - 1] > 0) gap = Math.min(gap, starts[i] - starts[i - 1]);
  const len = Number.isFinite(gap) ? Math.min(50, Math.max(35, gap - 10)) : 45;
  const fmt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return starts.slice(0, count || starts.length).map((s) => [fmt(s), fmt(s + len)]);
}

function init({ getData, saveData, getWin, pickBestGrid }) {
  let cw = null;      // 컴시간 창
  let busy = false;
  let board = null;   // 전교 시간표. 메모리에만 두고 저장하지 않음

  const settings = () => getData().settings || {};
  function setSettings(patch) {
    const d = getData();
    d.settings = { ...(d.settings || {}), ...patch };
    saveData(d);
    getWin()?.webContents.send('settings:changed', patch);
  }
  const status = (text, kind) => getWin()?.webContents.send('comci:status', { text, kind });

  async function inFrames(script) {
    if (!cw || cw.isDestroyed()) return null;
    for (const f of cw.webContents.mainFrame.framesInSubtree) {
      try { const r = await f.executeJavaScript(script); if (r) return r; } catch {}
    }
    return null;
  }
  async function waitCapture(ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (!cw || cw.isDestroyed()) return null;
      const r = await inFrames(EXTRACT(null));
      if (r && !r.error) return r;
      await sleep(300);
    }
    return null;
  }

  function openWindow(show) {
    if (cw && !cw.isDestroyed()) { if (show) { cw.show(); cw.focus(); } return cw; }
    cw = new BrowserWindow({
      width: 1000, height: 780, show,
      title: '컴시간알리미에서 가져오기',
      webPreferences: {
        partition: 'persist:comci', sandbox: true,
        contextIsolation: false, nodeIntegration: false, nodeIntegrationInSubFrames: true,
        preload: path.join(__dirname, 'comci-preload.js'),
      },
    });
    cw.setMenu(Menu.buildFromTemplate([
      { label: '👩‍🏫 내 수업 시간표 가져오기', click: () => importTeacher({ chooseTeacher: true }) },
      { label: '✅ 지금 보이는 반 시간표 가져오기', click: () => grabVisible() },
      { label: '새로고침', click: () => cw.webContents.reload() },
      { label: '닫기', click: () => cw.close() },
    ]));
    cw.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
    cw.webContents.on('page-title-updated', (e) => e.preventDefault());
    cw.on('closed', () => { cw = null; });
    return cw;
  }

  async function load() {
    try { await cw.loadURL(COMCI_URL); }
    catch { if (cw && !cw.isDestroyed()) { try { await cw.loadURL(COMCI_PORTAL); } catch {} } }
  }

  // 선생님 고르기 창
  function chooseTeacher(names, current) {
    return new Promise((resolve) => {
      const w = new BrowserWindow({
        parent: cw && !cw.isDestroyed() && cw.isVisible() ? cw : getWin(), modal: false, alwaysOnTop: true,
        width: 340, height: 520, minimizable: false, maximizable: false,
        title: '선생님 고르기', webPreferences: { sandbox: true, contextIsolation: true },
      });
      w.setMenu(null);
      const esc = (t) => String(t || '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
      const items = names.map((n, i) => (i && n ? `<button data-i="${i}" class="${n === current ? 'on' : ''}">${esc(n)}</button>` : '')).join('');
      const html = `<!doctype html><meta charset="utf-8"><title>선생님 고르기</title>
<style>body{font-family:'Malgun Gothic',sans-serif;font-size:13px;margin:0;padding:12px;display:flex;flex-direction:column;height:100vh;box-sizing:border-box}
input{padding:7px;font:inherit;margin:8px 0}#l{flex:1;overflow:auto;display:grid;grid-template-columns:repeat(3,1fr);gap:4px;align-content:start}
button{font:inherit;padding:7px 2px;border:1px solid #ccc;background:#fff;border-radius:6px;cursor:pointer}button:hover,button.on{background:#e7f1ec;border-color:#2f5d50}</style>
<div>내 이름을 골라 주세요. 한 번 고르면 다음부터는 자동으로 가져옵니다.</div>
<input id="q" placeholder="이름 검색" autofocus><div id="l">${items}</div>
<script>
q.oninput=()=>{for(const b of l.children)b.style.display=b.textContent.includes(q.value.trim())?'':'none'};
l.onclick=(e)=>{const b=e.target.closest('button'); if(b) document.title='OK:'+b.dataset.i;};
</script>`;
      let done = false;
      const finish = (v) => { if (done) return; done = true; resolve(v); if (!w.isDestroyed()) w.close(); };
      w.webContents.on('page-title-updated', (_e, t) => { if (t.startsWith('OK:')) finish(Number(t.slice(3))); });
      w.on('closed', () => finish(null));
      w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    });
  }

  // 지금 떠 있는 학교 자료에서 내 시간표를 뽑아 위젯에 넣음
  async function importTeacher({ chooseTeacher: ask = false, silent = false } = {}) {
    const info = await inFrames(EXTRACT(null));
    if (!info || info.error) {
      if (!silent) dialog.showMessageBox(cw || getWin(), { type: 'info', title: '컴시간', message: '먼저 학교를 골라 시간표가 보이게 해 주세요.' });
      return false;
    }
    const s = settings();
    let idx = -1;
    if (s.teacherName && !ask) {
      const hits = info.names.map((n, i) => (n === s.teacherName ? i : -1)).filter((i) => i > 0);
      if (hits.length === 1) idx = hits[0];
      else if (hits.length > 1 && hits.includes(s.teacherIdx)) idx = s.teacherIdx;
    }
    if (idx < 1) {
      if (silent) { status('컴시간: 선생님 이름을 찾지 못했어요. 다시 골라 주세요.', 'warn'); return false; }
      idx = await chooseTeacher(info.names, s.teacherName);
      if (!idx) return false;
    }
    const r = await inFrames(EXTRACT(idx));
    if (!r || !r.cells) return false;
    board = { names: r.names, cells: r.all, at: Date.now() };
    setSettings({ schoolName: r.school || s.schoolName || '', teacherName: r.names[idx], teacherIdx: idx });

    let periods = r.maxPeriods || 0;
    for (const key of [...Object.keys(r.cells), ...r.changed]) periods = Math.max(periods, Number(key.split('-')[1]) + 1);
    getWin()?.webContents.send('tt:imported', {
      cells: r.cells, changed: r.changed, periods: periods || r.times.length || 7,
      times: buildTimes(r.times, periods), filled: Object.keys(r.cells).length,
      hasSat: Object.keys(r.cells).some((k) => k.startsWith('6-')),
      source: { kind: 'comci', teacher: r.names[idx], school: r.school, updated: r.updated || '', syncedAt: Date.now() },
    });
    return true;
  }

  async function grabVisible() {
    const grids = [];
    for (const f of cw.webContents.mainFrame.framesInSubtree) {
      try { grids.push(...(await f.executeJavaScript(GRAB_TABLES))); } catch {}
    }
    const res = pickBestGrid(grids);
    if (!res || !res.filled) {
      dialog.showMessageBox(cw, { type: 'info', title: '컴시간', message: '화면에서 시간표를 찾지 못했어요. 반을 골라 시간표가 보이게 한 뒤 다시 눌러 주세요.' });
      return;
    }
    const ok = await dialog.showMessageBox(cw, {
      type: 'question', buttons: ['가져오기', '취소'], defaultId: 0, cancelId: 1, title: '시간표 가져오기',
      message: `${res.periods}교시, ${res.filled}칸을 찾았어요. 위젯 시간표를 이 반 시간표로 바꿀까요?\n(자동 새로고침은 꺼집니다)`,
    });
    if (ok.response !== 0) return;
    setSettings({ comciAuto: false });
    getWin()?.webContents.send('tt:imported', res);
    cw.close();
  }

  // 전체 흐름. interactive=false 면 창을 띄우지 않고 조용히 맞춤
  async function sync({ interactive = false, chooseTeacher: ask = false } = {}) {
    if (busy) return false;
    busy = true;
    try {
      const s = settings();
      openWindow(false);
      status('컴시간에서 가져오는 중…');
      await load();
      // 사이트가 지난번 학교를 기억하고 있으면 자료가 바로 들어옴
      let info = await waitCapture(5000);
      if (s.schoolName && (!info || (info.school && info.school !== s.schoolName))) {
        const r = await inFrames(AUTO_SCHOOL(s.schoolName));
        info = r === 'clicked' ? await waitCapture(8000) : null;
      }
      if (!info) {
        if (!interactive) { status('컴시간: 학교를 불러오지 못했어요.', 'warn'); cw?.destroy(); return false; }
        // 선생님이 직접 학교를 고르도록 창을 보여 줌
        cw.show(); cw.focus();
        status('컴시간 창에서 학교를 골라 주세요.');
        info = await waitCapture(5 * 60 * 1000);
        if (!info) { status('', ''); return false; }
        ask = true;
      }
      const ok = await importTeacher({ chooseTeacher: ask, silent: !interactive });
      if (ok && cw && !cw.isDestroyed()) cw.destroy();
      else if (!ok && !interactive && cw && !cw.isDestroyed()) cw.destroy();
      if (!ok && interactive) status('', '');
      return ok;
    } catch (e) {
      status('컴시간: 가져오지 못했어요.', 'warn');
      if (cw && !cw.isDestroyed() && !cw.isVisible()) cw.destroy();
      return false;
    } finally { busy = false; }
  }

  // 자동 새로고침: 켜 둔 동안 30분마다
  function startAuto() {
    const run = () => {
      const s = settings();
      if (s.comciAuto === false || !s.schoolName || !s.teacherName) return;
      sync({ interactive: false });
    };
    setTimeout(run, 6000);
    setInterval(run, 30 * 60 * 1000);
  }

  return { sync, startAuto, board: () => board, openManual: () => { openWindow(true); load(); }, importTeacher };
}

module.exports = { init, buildTimes, EXTRACT };
