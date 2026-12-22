const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DEFAULT_TIMES = [
  ['09:00', '09:45'], ['09:55', '10:40'], ['10:50', '11:35'], ['11:45', '12:30'],
  ['13:20', '14:05'], ['14:15', '15:00'], ['15:10', '15:55'],
];

let state = {
  timetable: {},          // { "1-3": "국어 2반" }  (요일-교시)
  ttChanged: [],          // 컴시간에서 바뀐 칸 ["1-3", ...]
  ttSource: null,         // { kind:'comci', teacher, updated, syncedAt }
  checklist: [],          // [{ id, text, done }]
  memo: '',
  skin: { ...Skins.DEFAULT_SKIN },
  settings: { times: DEFAULT_TIMES, showSat: false, opacity: 1, pinBottom: true, locked: false },
};

const $ = (s) => document.querySelector(s);
const save = (key) => window.api.save({ [key]: state[key] });
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

// ---------- 탭 ----------
function showTab(name) {
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === name));
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  document.body.classList.toggle('settings-open', name === 'settings');
  if (name !== 'settings') localStorage.setItem('tab', name);
}
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

// ---------- 날짜 / 현재 교시 ----------
function currentPeriod(now) {
  const m = now.getHours() * 60 + now.getMinutes();
  const times = state.settings.times;
  for (let i = 0; i < times.length; i++) {
    const [s, e] = times[i].map(toMin);
    if (m >= s && m < e) return { idx: i, label: `${i + 1}교시 수업 중, ${times[i][1]}까지` };
    if (m < s) {
      const prevEnd = i > 0 ? toMin(times[i - 1][1]) : -1;
      if (i === 0) return { idx: -1, label: `수업 전, 1교시는 ${times[0][0]}` };
      const gap = s - prevEnd;
      return { idx: -1, label: `${gap >= 30 ? '점심시간' : '쉬는 시간'}, ${i + 1}교시는 ${times[i][0]}` };
    }
  }
  return { idx: -1, label: '오늘 수업 끝' };
}

function tick() {
  const now = new Date();
  const day = now.getDay();
  $('#date').textContent = `${now.getMonth() + 1}월 ${now.getDate()}일 (${DAYS[day]})`;
  const hm = now.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  const schoolDay = day >= 1 && day <= (state.settings.showSat ? 6 : 5);
  const cur = schoolDay ? currentPeriod(now) : { idx: -1, label: '주말이에요' };
  const nowEl = $('#now'); const hmEl = document.createElement('b'); hmEl.textContent = hm;
  nowEl.replaceChildren(hmEl, cur.label);
  document.querySelectorAll('#tt tr[data-p]').forEach((tr) => tr.classList.toggle('current', schoolDay && Number(tr.dataset.p) === cur.idx));
  document.querySelectorAll('#tt [data-d]').forEach((el) => el.classList.toggle('today', Number(el.dataset.d) === day));
}

// ---------- 시간표 ----------
let hintStatus = '';
function renderHint() {
  const el = $('#ttHint');
  if (hintStatus) { el.textContent = hintStatus; return; }
  const src = state.ttSource;
  if (src && src.kind === 'comci') {
    const t = new Date(src.syncedAt);
    const hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
    const n = (state.ttChanged || []).length;
    el.textContent = `${src.teacher} 선생님 시간표, ${t.getMonth() + 1}/${t.getDate()} ${hm} 컴시간 기준` + (n ? `. 바뀐 칸 ${n}곳은 빨간 테두리` : '');
  } else el.textContent = '수업 칸을 누르면 ○ △ ✕와 수업 메모를 적어요. 빈 칸은 눌러서 입력하고, 글자는 창의 "칸 고치기"로 고쳐요.';
}

function renderTimetable() {
  const lastDay = state.settings.showSat ? 6 : 5;
  const tt = $('#tt');
  tt.innerHTML = '';
  const head = document.createElement('tr');
  head.innerHTML = '<th class="p"></th>';
  for (let d = 1; d <= lastDay; d++) {
    const th = document.createElement('th');
    th.textContent = DAYS[d]; th.dataset.d = d;
    head.appendChild(th);
  }
  tt.appendChild(head);

  state.settings.times.forEach((t, p) => {
    const tr = document.createElement('tr');
    tr.dataset.p = p;
    const th = document.createElement('th');
    th.className = 'p';
    th.innerHTML = `${p + 1}<small>${t[0]}</small>`;
    tr.appendChild(th);
    for (let d = 1; d <= lastDay; d++) {
      const td = document.createElement('td');
      td.dataset.d = d;
      if ((state.ttChanged || []).includes(`${d}-${p}`)) td.classList.add('chg');
      const cell = document.createElement('div');
      cell.contentEditable = 'plaintext-only';
      cell.textContent = state.timetable[`${d}-${p}`] || '';
      cell.addEventListener('input', debounce(() => {
        const v = cell.textContent.trim();
        if (v) state.timetable[`${d}-${p}`] = v; else delete state.timetable[`${d}-${p}`];
        save('timetable');
      }, 400));
      cell.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cell.blur(); } });
      td.appendChild(cell);
      tr.appendChild(td);
    }
    tt.appendChild(tr);
  });
  renderHint();
  tick();
}

function applyImported(res) {
  state.ttChanged = res.changed || [];
  state.ttSource = res.source || null;
  hintStatus = '';
  save('ttChanged'); save('ttSource');
  state.timetable = res.cells;
  const times = state.settings.times;
  for (let i = 0; i < res.periods; i++) {
    const t = res.times[i];
    if (t && t.length >= 2) times[i] = [t[0], t[1]];
    else if (t && t.length === 1) times[i] = [t[0], (times[i] || [t[0], t[0]])[1]];
    else if (!times[i]) {
      const prev = toMin(times[i - 1][1]) + 10;
      const fmt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      times[i] = [fmt(prev), fmt(prev + 45)];
    }
  }
  times.length = Math.max(res.periods, 1);
  if (res.hasSat) state.settings.showSat = true;
  save('timetable'); saveSettings(); renderTimetable();
}
$('#ttImport').addEventListener('click', async () => {
  const res = await window.api.importTimetable();
  if (res && !res.canceled) applyImported(res);
});
$('#ttComci').addEventListener('click', () => window.api.comciSync());
window.api.onComciStatus((v) => {
  hintStatus = v.text || '';
  renderHint();
  if (v.kind === 'warn') setTimeout(() => { hintStatus = ''; renderHint(); }, 8000);
});
window.api.onTimetableImported(applyImported);
window.api.onSettingsChanged((v) => {
  state.settings = { ...state.settings, ...v };
  if (document.body.classList.contains('settings-open')) renderSettings();
});
$('#ttExport').addEventListener('click', () => window.api.exportTimetable(state.settings.times, state.timetable));

// ---------- 체크리스트 ----------
function renderList() {
  const ul = $('#list');
  ul.innerHTML = '';
  // ★ → 마감 빠른 순 → 적은 순서 (todo-order.js). 묶음 제목과 끌기는 todo-groups.js
  const items = [...state.checklist].sort(TodoOrder.compare);
  items.forEach((item) => {
    const li = document.createElement('li');
    li.classList.toggle('done', item.done);
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = item.done;
    cb.addEventListener('change', () => { item.done = cb.checked; li.classList.toggle('done', item.done); save('checklist'); });
    const span = document.createElement('span');
    span.textContent = item.text;
    span.contentEditable = 'plaintext-only';
    span.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); span.blur(); } });
    span.addEventListener('blur', () => {
      const v = span.textContent.trim();
      if (!v) { state.checklist = state.checklist.filter((x) => x !== item); renderList(); }
      else item.text = v;
      save('checklist');
    });
    const del = document.createElement('button');
    del.className = 'del'; del.textContent = '✕'; del.title = '삭제';
    del.addEventListener('click', () => { state.checklist = state.checklist.filter((x) => x !== item); save('checklist'); renderList(); });
    li.append(cb, span, del);
    window.CoolMsg?.decorate(li, item); // 마감 표시 (coolmsg/panel.js)
    window.TodoLinks?.decorate(li, item); // 관련 파일·링크 (todo-links.js)
    window.TodoFav?.decorate(li, item); // 즐겨찾기 별표 (todo-fav.js)
    window.Gtd?.decorate(li, item); // 수집함·기다림·언젠가 (gtd/gtd.js)
    ul.appendChild(li);
  });
}
$('#addForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('#newItem').value.trim();
  if (!v) return;
  const found = window.DueDate?.parseDue(v); // '금요일까지 …'처럼 적으면 마감일 자동
  // 마감일 단추(todo-due.js)가 있으면 그 값(기본 오늘, 글 속 날짜, 직접 누른 날짜)
  const due = window.TodoDue ? window.TodoDue.take() : found;
  // 직접 적은 일은 수집함으로 (gtd/gtd.js). 적을 때는 묻지 않고 나중에 분류
  state.checklist.push({ id: Date.now(), text: v, done: false, gtd: 'in', ...(due ? { due } : {}), ...(found ? { src: { t: v, b: new Date().toISOString() } } : {}) });
  $('#newItem').value = '';
  save('checklist'); renderList();
});
$('#clearDone').addEventListener('click', () => {
  // 별표 할 일은 지우지 않고 체크만 풀어 다시 씁니다 (자주 하는 일)
  state.checklist.forEach((x) => { if (x.fav && x.done) x.done = false; });
  state.checklist = state.checklist.filter((x) => !x.done);
  save('checklist'); renderList();
});

// ---------- 메모 ----------
// 여러 장 스티커 메모는 memos.js 에서 그립니다.

// ---------- 설정 ----------
function renderSettings() {
  const box = $('#periodTimes');
  box.innerHTML = '';
  state.settings.times.forEach((t, i) => {
    const row = document.createElement('div');
    row.className = 'ptime';
    row.innerHTML = `<b>${i + 1}교시</b><input type="time" value="${t[0]}"> ~ <input type="time" value="${t[1]}">`;
    const [a, b] = row.querySelectorAll('input');
    a.addEventListener('change', () => { if (a.value) { t[0] = a.value; saveSettings(); renderTimetable(); } });
    b.addEventListener('change', () => { if (b.value) { t[1] = b.value; saveSettings(); renderTimetable(); } });
    box.appendChild(row);
  });
  $('#showSat').checked = state.settings.showSat;
  $('#opacity').value = state.settings.opacity;
  $('#pinBottom').checked = state.settings.pinBottom;
  $('#schoolName').value = state.settings.schoolName || '';
  $('#teacherName').value = state.settings.teacherName || '';
  $('#comciAuto').checked = state.settings.comciAuto !== false;
}
const saveSettings = () => save('settings');
$('#addPeriod').addEventListener('click', () => {
  const last = state.settings.times.at(-1) || ['09:00', '09:00'];
  const s = toMin(last[1]) + 10, e = s + 45;
  const fmt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  state.settings.times.push([fmt(s), fmt(e)]);
  saveSettings(); renderSettings(); renderTimetable();
});
$('#removePeriod').addEventListener('click', () => {
  if (state.settings.times.length <= 1) return;
  state.settings.times.pop();
  saveSettings(); renderSettings(); renderTimetable();
});
$('#showSat').addEventListener('change', (e) => { state.settings.showSat = e.target.checked; saveSettings(); renderTimetable(); });
$('#opacity').addEventListener('input', (e) => { state.settings.opacity = Number(e.target.value); window.api.opacity(state.settings.opacity); });
$('#opacity').addEventListener('change', saveSettings);
$('#schoolName').addEventListener('change', (e) => { state.settings.schoolName = e.target.value.trim(); saveSettings(); });
$('#teacherName').addEventListener('change', (e) => { state.settings.teacherName = e.target.value.trim(); saveSettings(); });
$('#comciAuto').addEventListener('change', (e) => { state.settings.comciAuto = e.target.checked; saveSettings(); });
$('#comciChoose').addEventListener('click', () => window.api.comciSync({ chooseTeacher: true }));
$('#comciManual').addEventListener('click', () => window.api.comciManual());
$('#pinBottom').addEventListener('change', (e) => { state.settings.pinBottom = e.target.checked; saveSettings(); });
$('#btnSettings').addEventListener('click', () => {
  if (document.body.classList.contains('settings-open')) showTab(localStorage.getItem('tab') || 'timetable');
  else { renderSettings(); renderSkinSettings(); showTab('settings'); }
});
$('#closeSettings').addEventListener('click', () => showTab(localStorage.getItem('tab') || 'timetable'));

// ---------- 스킨 ----------
const saveSkin = () => { Skins.apply(state.skin); save('skin'); };
function renderSkinSettings() {
  const list = $('#skinList');
  list.innerHTML = '';
  for (const [key, p] of Object.entries(Skins.PRESETS)) {
    const b = document.createElement('button');
    b.className = state.skin.preset === key ? 'on' : '';
    b.title = p.name;
    const top = document.createElement('div');
    top.className = 'sw-top'; top.style.background = p.vars.main;
    const body = document.createElement('div');
    body.className = 'sw-body';
    body.style.backgroundColor = p.vars.bg;
    body.style.backgroundImage = p.pattern || 'none';
    body.style.backgroundSize = p.patternSize || 'auto';
    body.style.color = p.vars.text;
    body.textContent = p.name;
    b.append(top, body);
    b.addEventListener('click', () => {
      state.skin.preset = key; state.skin.custom = {}; state.skin.panelAlpha = null;
      saveSkin(); renderSkinSettings();
    });
    list.appendChild(b);
  }
  const colors = Skins.colorsOf(state.skin);
  document.querySelectorAll('.colors input[data-var]').forEach((inp) => {
    const v = colors[inp.dataset.var];
    inp.value = /^#[0-9a-f]{6}$/i.test(v) ? v : '#000000';
  });
  $('#panelAlpha').value = state.skin.panelAlpha ?? Skins.PRESETS[state.skin.preset]?.panelAlpha ?? 0.55;
  if (window.FontPicker) FontPicker.ensure(state.skin.font);
  $('#fontSel').value = state.skin.font || 'default';
  $('#charPos').value = state.skin.charPos || 'header';
  $('#bgThumb').src = state.skin.bgImage || '';
  $('#charThumb').src = state.skin.charImage || '';
}
document.querySelectorAll('.colors input[data-var]').forEach((inp) => {
  inp.addEventListener('input', () => { state.skin.custom = { ...state.skin.custom, [inp.dataset.var]: inp.value }; Skins.apply(state.skin); });
  inp.addEventListener('change', saveSkin);
});
$('#panelAlpha').addEventListener('input', (e) => { state.skin.panelAlpha = Number(e.target.value); Skins.apply(state.skin); });
$('#panelAlpha').addEventListener('change', saveSkin);
$('#fontSel').addEventListener('change', (e) => { state.skin.font = e.target.value; saveSkin(); });
$('#charPos').addEventListener('change', (e) => { state.skin.charPos = e.target.value; saveSkin(); });
$('#bgPick').addEventListener('click', async () => {
  const url = await window.api.pickImage('bg');
  if (url) { state.skin.bgImage = url; saveSkin(); renderSkinSettings(); }
});
$('#charPick').addEventListener('click', async () => {
  const url = await window.api.pickImage('char');
  if (url) { state.skin.charImage = url; saveSkin(); renderSkinSettings(); }
});
$('#bgClear').addEventListener('click', () => { state.skin.bgImage = ''; saveSkin(); renderSkinSettings(); });
$('#charClear').addEventListener('click', () => { state.skin.charImage = ''; saveSkin(); renderSkinSettings(); });
$('#skinReset').addEventListener('click', () => { state.skin.custom = {}; state.skin.panelAlpha = null; saveSkin(); renderSkinSettings(); });
$('#skinExport').addEventListener('click', () => window.api.exportSkin(state.skin));
$('#skinImport').addEventListener('click', async () => {
  const skin = await window.api.importSkin();
  if (skin) { state.skin = { ...Skins.DEFAULT_SKIN, ...skin }; saveSkin(); renderSkinSettings(); }
});

function applyLock() {
  document.body.classList.toggle('locked', state.settings.locked);
  $('#btnLock').textContent = state.settings.locked ? '🔒' : '🔓';
  $('#btnLock').title = state.settings.locked ? '잠금 해제 (이동·크기 조절 가능)' : '위치 잠금';
}
$('#btnLock').addEventListener('click', () => {
  state.settings.locked = !state.settings.locked;
  applyLock(); window.api.lock(state.settings.locked); saveSettings();
});
$('#btnHide').addEventListener('click', () => window.api.hide());

// ---------- 시작 ----------
(async () => {
  const saved = await window.api.load();
  state = { ...state, ...saved, settings: { ...state.settings, ...(saved.settings || {}) } };
  state.skin = { ...Skins.DEFAULT_SKIN, ...(saved.skin || {}) };
  Skins.apply(state.skin);
  renderTimetable(); renderList(); applyLock();
  showTab(localStorage.getItem('tab') || 'timetable');
  setInterval(tick, 15000);
})();
