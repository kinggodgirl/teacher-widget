// 달력 탭: 한 달 달력에 학사일정(나이스) · 할 일 마감일 · 내 일정을 함께 보여 줍니다.
// renderer.js 다음에 불러옵니다. 탭 버튼과 화면을 스스로 붙이고, renderer.js 의 state / save / showTab / renderList 를 씁니다.
// 내 일정은 data.json 의 calEvents: [{ id, date: 'YYYY-MM-DD', text, time?, end?, place?, from?, msgKey?, src? }] 에 저장합니다.
// 일정 글을 누르면 추가 창(coolmsg/quickadd)이 '일정 고치기'로 열려 날짜·시간·장소를 고칩니다.
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const { el, iso, compact: ymd, evLine, evOrder } = window.TW;
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const todayIso = () => iso(new Date());

  let month = new Date(); month.setDate(1);
  let selected = todayIso();
  const schoolCache = new Map(); // 'YYYYMM:학교코드' -> { at, events }

  // ---------- 탭과 화면 ----------
  const tabBtn = el('button', null, '달력');
  tabBtn.dataset.tab = 'calendar';
  $('#tabs').appendChild(tabBtn);
  tabBtn.addEventListener('click', () => { showTab('calendar'); render(); });

  const pane = el('section', 'pane');
  pane.id = 'calendar';
  pane.innerHTML = `
    <div class="cal-head">
      <button class="cal-ib" id="calPrev" title="이전 달">◀</button>
      <b id="calTitle"></b>
      <button class="cal-ib" id="calNext" title="다음 달">▶</button>
      <button class="cal-ib" id="calToday">오늘</button>
    </div>
    <table id="calGrid"></table>
    <div class="cal-legend"><i class="dot sch"></i>학사일정 <i class="dot todo"></i>할 일 <i class="dot my"></i>내 일정</div>
    <div class="cal-day" id="calDay"></div>
    <p class="cal-status" id="calStatus"></p>`;
  $('main').insertBefore(pane, $('#settings'));

  $('#calPrev').addEventListener('click', () => { month.setMonth(month.getMonth() - 1); render(); });
  $('#calNext').addEventListener('click', () => { month.setMonth(month.getMonth() + 1); render(); });
  $('#calToday').addEventListener('click', () => { month = new Date(); month.setDate(1); selected = todayIso(); render(); });

  // ---------- 데이터 ----------
  const school = () => state.settings.neisSchool;
  const myEvents = () => (state.calEvents = state.calEvents || []);

  async function loadSchool(first) {
    const s = school();
    if (!s || !window.api.neis) return { events: [], note: '⚙ 설정에서 학교를 고르면 학사일정도 함께 보여요.' };
    const k = `${ymd(first).slice(0, 6)}:${s.code}`;
    const c = schoolCache.get(k);
    if (c && Date.now() - c.at < 30 * 60 * 1000) return { events: c.events };
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const r = await window.api.neis.schedule(s, ymd(first), ymd(last), state.settings.neisKey || '');
    const events = (r.data || [])
      .filter((e) => e.name && e.date && e.date.slice(0, 6) === ymd(first).slice(0, 6))
      .map((e) => ({ ...e, date: `${e.date.slice(0, 4)}-${e.date.slice(4, 6)}-${e.date.slice(6, 8)}` }));
    if (r.ok) schoolCache.set(k, { at: Date.now(), events });
    return { events, note: r.ok ? '' : `학사일정을 받지 못했어요 (${r.error || '연결 오류'})` };
  }

  const isHoliday = (e) => /휴업|공휴|휴일/.test(e.kind || '') || /방학|공휴일|대체/.test(e.name);

  // 날짜별로 묶기
  function collect(schoolEvents) {
    const by = {};
    const add = (date, item) => { (by[date] = by[date] || { sch: [], todo: [], my: [] })[item.type].push(item); };
    for (const e of schoolEvents) add(e.date, { type: 'sch', text: e.name, holiday: isHoliday(e), grades: e.grades });
    for (const t of state.checklist || []) if (t.due) add(t.due, { type: 'todo', text: t.text, done: t.done, ref: t });
    for (const m of [...myEvents()].sort(evOrder)) add(m.date, { type: 'my', text: evLine(m), name: m.text, ref: m });
    return by;
  }

  // ---------- 그리기 ----------
  let lastBy = {};
  let renderSeq = 0;
  async function render() {
    const seq = ++renderSeq;
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    $('#calTitle').textContent = `${first.getFullYear()}년 ${first.getMonth() + 1}월`;
    drawGrid(first, collect([])); // 학사일정을 받기 전에 먼저 그림
    const { events, note } = await loadSchool(first);
    if (seq !== renderSeq) return;
    $('#calStatus').textContent = note || '';
    lastBy = collect(events);
    drawGrid(first, lastBy);
  }

  function drawGrid(first, by) {
    lastBy = by;
    const grid = $('#calGrid');
    grid.innerHTML = '';
    const head = el('tr');
    DAYS.forEach((d, i) => head.appendChild(el('th', i === 0 ? 'sun' : i === 6 ? 'sat' : '', d)));
    grid.appendChild(head);
    const start = new Date(first); start.setDate(1 - first.getDay());
    const today = todayIso();
    for (let w = 0; w < 6; w++) {
      const tr = el('tr');
      for (let i = 0; i < 7; i++) {
        const d = new Date(start); d.setDate(start.getDate() + w * 7 + i);
        const key = iso(d);
        const td = el('td');
        const items = by[key] || { sch: [], todo: [], my: [] };
        if (d.getMonth() !== first.getMonth()) td.classList.add('other');
        if (i === 0 || items.sch.some((e) => e.holiday)) td.classList.add('sun');
        else if (i === 6) td.classList.add('sat');
        if (key === today) td.classList.add('today');
        if (key === selected) td.classList.add('sel');
        td.appendChild(el('div', 'num', d.getDate()));
        // 칸 안에는 첫 일정 이름 한 줄 + 점
        const label = items.sch[0]?.text || items.my[0]?.name || items.todo.find((t) => !t.done)?.text;
        if (label) td.appendChild(el('div', 'lbl', label));
        const dots = el('div', 'dots');
        if (items.sch.length) dots.appendChild(el('i', 'dot sch'));
        if (items.todo.some((t) => !t.done)) dots.appendChild(el('i', 'dot todo'));
        if (items.my.length) dots.appendChild(el('i', 'dot my'));
        td.appendChild(dots);
        const all = [...items.sch, ...items.my, ...items.todo].map((x) => x.text);
        if (all.length) td.title = all.join('\n');
        td.addEventListener('click', () => {
          selected = key;
          if (d.getMonth() !== month.getMonth()) { month = new Date(d.getFullYear(), d.getMonth(), 1); render(); }
          else { grid.querySelectorAll('td.sel').forEach((x) => x.classList.remove('sel')); td.classList.add('sel'); drawDay(); }
        });
        tr.appendChild(td);
      }
      // 마지막 줄이 모두 다음 달이면 생략
      if (w >= 4 && [...tr.children].every((c) => c.classList.contains('other'))) break;
      grid.appendChild(tr);
    }
    drawDay();
  }

  function drawDay() {
    const box = $('#calDay');
    box.innerHTML = '';
    const [y, m, d] = selected.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    const diff = Math.round((date - new Date(new Date().toDateString())) / 86400000);
    const rel = diff === 0 ? '오늘' : diff === 1 ? '내일' : diff === -1 ? '어제' : diff > 0 ? `D-${diff}` : `${-diff}일 전`;
    box.appendChild(el('div', 'cal-dtitle', `${m}월 ${d}일 (${DAYS[date.getDay()]}) · ${rel}`));
    const items = lastBy[selected] || { sch: [], todo: [], my: [] };
    const ul = el('ul', 'cal-items');
    for (const e of items.sch) {
      const li = el('li', `sch${e.holiday ? ' holiday' : ''}`);
      li.append(el('i', 'dot sch'), el('span', '', e.text));
      if (e.grades?.length && e.grades.length < 6) li.appendChild(el('small', '', `${e.grades.join('·')}학년`));
      ul.appendChild(li);
    }
    for (const e of items.my) {
      const li = el('li', 'my');
      const { id, date, text, time, end, place } = e.ref;
      const b = el('button', 'cal-ev');
      b.title = '눌러서 날짜·시간·장소 고치기';
      if (time) b.append(el('b', '', end ? `${time}~${end}` : time), ' ');
      b.append(text);
      if (place) b.append(el('small', '', ` · ${place}`));
      b.addEventListener('click', () => window.api.coolQuick({ event: { id, date, text, time, end, place } }));
      li.append(el('i', 'dot my'), b);
      if (e.ref.from) { // 쪽지에서 넣은 일정: 원래 쪽지 보기
        const mb = el('button', 'cal-msg', '📨'); mb.title = `원래 쪽지 보기 (${e.ref.from})`;
        mb.addEventListener('click', () => window.CoolMsg?.openFromTodo(e.ref));
        li.append(mb);
      }
      const del = el('button', 'cal-del', '✕'); del.title = '지우기';
      del.addEventListener('click', () => { state.calEvents = myEvents().filter((x) => x !== e.ref); save('calEvents'); render(); });
      li.appendChild(del);
      ul.appendChild(li);
    }
    for (const t of items.todo) {
      const li = el('li', `todo${t.done ? ' done' : ''}`);
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!t.done;
      cb.addEventListener('change', () => { t.ref.done = cb.checked; save('checklist'); renderList(); render(); window.DoneReply?.offer(t.ref); });
      li.append(cb, el('span', '', t.text));
      ul.appendChild(li);
    }
    if (!ul.children.length) ul.appendChild(el('li', 'empty', '일정이 없어요.'));
    box.appendChild(ul);

    // 이 날짜에 추가
    const form = el('form', 'cal-add');
    const inp = el('input', 'field'); inp.placeholder = '이 날짜에 추가할 내용'; inp.autocomplete = 'off';
    const bMy = el('button', 'small', '일정'); bMy.type = 'submit'; bMy.title = '내 일정으로 추가';
    const bTodo = el('button', 'small', '할 일'); bTodo.type = 'button'; bTodo.title = '이 날짜가 마감인 할 일로 추가';
    form.append(inp, bMy, bTodo);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = inp.value.trim(); if (!v) return;
      myEvents().push({ id: Date.now(), date: selected, text: v.slice(0, 200) });
      save('calEvents'); render();
    });
    bTodo.addEventListener('click', () => {
      const v = inp.value.trim(); if (!v) return;
      state.checklist.push({ id: Date.now(), text: TodoTag.add(v.slice(0, 290)), done: false, due: selected });
      save('checklist'); renderList(); render();
    });
    box.appendChild(form);
  }

  // 다른 곳에서 할 일이 바뀌면 달력이 열려 있을 때 다시 그림
  window.Calendar = {
    refresh: () => { if (pane.classList.contains('on')) render(); },
    // 그 날짜를 고른 채로 달력 열기 (panel.js addEvent)
    show: (day) => { const [y, m] = day.split('-').map(Number); month = new Date(y, m - 1, 1); selected = day; showTab('calendar'); render(); },
  };
  if (window.api.onTodoAdd) window.api.onTodoAdd(() => setTimeout(window.Calendar.refresh, 50));
  // 시작할 때 달력 탭이 열려 있었으면 그리기
  setTimeout(() => { if (pane.classList.contains('on')) render(); }, 300);
  const obs = new MutationObserver(() => { if (pane.classList.contains('on') && !$('#calGrid').children.length) render(); });
  obs.observe(pane, { attributes: true, attributeFilter: ['class'] });
})();
