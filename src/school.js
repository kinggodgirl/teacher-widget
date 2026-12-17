// 학사일정 · 급식 탭 (나이스 Open API)
// renderer.js 다음에 불러옵니다. 탭 버튼, 화면, 설정 칸을 스스로 만들어 붙이므로
// index.html에는 <script src="school.js"> 와 <link href="school.css"> 두 줄만 있으면 됩니다.
// renderer.js의 state, save, showTab 을 그대로 씁니다.
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const fromYmd = (s) => new Date(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)));
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
  const LOOKAHEAD_DAYS = 90;
  const ALLERGY = ['', '난류', '우유', '메밀', '땅콩', '대두', '밀', '고등어', '게', '새우', '돼지고기', '복숭아', '토마토', '아황산류', '호두', '닭고기', '쇠고기', '오징어', '조개류', '잣'];

  const settings = () => state.settings;
  const school = () => settings().neisSchool;
  const key = () => settings().neisKey || '';

  // ---------- 탭과 화면 붙이기 ----------
  const tabBtn = el('button', null, '급식·일정');
  tabBtn.dataset.tab = 'school';
  $('#tabs').appendChild(tabBtn);
  tabBtn.addEventListener('click', () => { showTab('school'); refresh(); });

  const pane = el('section', 'pane');
  pane.id = 'school';
  pane.innerHTML = `
    <div class="sc-card" id="scMealCard">
      <div class="sc-head">
        <b id="scMealTitle">급식</b>
        <span class="sc-nav">
          <button class="sc-ib" id="scPrev" title="이전">◀</button>
          <button class="sc-ib" id="scToday" title="오늘로">오늘</button>
          <button class="sc-ib" id="scNext" title="다음">▶</button>
          <button class="sc-ib" id="scWeek" title="한 주 보기 / 하루 보기">주간</button>
        </span>
      </div>
      <div id="scMeal"></div>
    </div>
    <div class="sc-card">
      <div class="sc-head"><b>다가오는 학사일정</b><button class="sc-ib" id="scReload" title="새로 받기">↻</button></div>
      <ul id="scEvents"></ul>
    </div>
    <p class="sc-status" id="scStatus"></p>`;
  $('main').insertBefore(pane, $('#settings'));

  // 설정 화면: 컴시간알리미 칸 앞에 "학교 (나이스)" 칸
  const box = el('div', 'sc-settings');
  box.innerHTML = `
    <h3>학교 (급식·학사일정)</h3>
    <div class="row">
      <input id="scSchoolQuery" class="field" style="flex:1;width:auto;padding:4px 8px" placeholder="학교 이름 (예: 한빛중)">
      <button id="scFind" class="small">찾기</button>
    </div>
    <div class="row" id="scPickRow" hidden><select id="scPick" class="small" style="flex:1"></select><button id="scPickOk" class="small">이 학교로</button></div>
    <div class="row sc-cur" id="scCur"></div>
    <label class="row">나이스 인증키 <input id="scKey" class="field" style="flex:1;width:auto;padding:4px 8px" placeholder="없어도 되지만 넣으면 더 빠르고 정확해요" autocomplete="off" spellcheck="false"></label>
    <div class="row sc-help">인증키는 <button class="link" id="scKeyPage">나이스 교육정보 개방 포털</button>에서 무료로 받을 수 있어요 (회원가입 → 인증키 신청).</div>
    <label class="row"><input type="checkbox" id="scAllergy"> 급식 알레르기 번호 보기</label>`;
  const comciH3 = [...document.querySelectorAll('#settings h3')].find((h) => h.textContent.includes('컴시간')) || $('#settings h3:nth-of-type(2)');
  $('#settings').insertBefore(box, comciH3 || null);

  // ---------- 설정 ----------
  function renderSchoolSettings() {
    const s = school();
    $('#scSchoolQuery').value = s?.name || settings().schoolName || '';
    $('#scCur').textContent = s ? `✔ ${s.name} (${s.officeName || ''})` : '아직 학교를 고르지 않았어요.';
    $('#scKey').value = key();
    $('#scAllergy').checked = !!settings().neisAllergy;
    $('#scPickRow').hidden = true;
  }
  $('#btnSettings').addEventListener('click', () => { if (document.body.classList.contains('settings-open')) renderSchoolSettings(); });

  let found = [];
  async function findSchool() {
    const q = $('#scSchoolQuery').value.trim();
    if (!q) return;
    $('#scCur').textContent = '찾는 중…';
    const r = await window.api.neis.searchSchool(q, key());
    if (!r.ok) { $('#scCur').textContent = `⚠ ${r.error}`; return; }
    found = r.data;
    if (!found.length) { $('#scCur').textContent = '그 이름의 학교를 찾지 못했어요. "중학교"를 빼고 "한빛중"처럼 짧게 적어 보세요.'; return; }
    if (found.length === 1) { choose(found[0]); return; }
    const sel = $('#scPick');
    sel.innerHTML = '';
    found.forEach((s, i) => {
      const o = el('option', null, `${s.name} · ${s.officeName.replace('교육청', '')}${s.address ? ' · ' + s.address.split(' ').slice(0, 3).join(' ') : ''}`);
      o.value = i; sel.appendChild(o);
    });
    $('#scPickRow').hidden = false;
    $('#scCur').textContent = `${found.length}곳을 찾았어요. 우리 학교를 골라 주세요.`;
  }
  function choose(s) {
    settings().neisSchool = { office: s.office, officeName: s.officeName, code: s.code, name: s.name };
    if (!settings().schoolName) { settings().schoolName = s.name; $('#schoolName').value = s.name; } // 컴시간 학교 이름 칸이 비어 있으면 채워 줌
    save('settings');
    renderSchoolSettings();
    cache.clear(); refresh(true);
  }
  $('#scFind').addEventListener('click', findSchool);
  $('#scSchoolQuery').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); findSchool(); } });
  $('#scPickOk').addEventListener('click', () => { const s = found[Number($('#scPick').value)]; if (s) choose(s); });
  $('#scKey').addEventListener('change', (e) => { settings().neisKey = e.target.value.trim(); save('settings'); cache.clear(); refresh(true); });
  $('#scKeyPage').addEventListener('click', () => window.api.neis.openKeyPage());
  $('#scAllergy').addEventListener('change', (e) => { settings().neisAllergy = e.target.checked; save('settings'); renderMeal(); });

  // ---------- 데이터 ----------
  const cache = new Map(); // 'meal:20261214' / 'sch' -> { at, res }
  const FRESH_MS = 30 * 60 * 1000;
  async function get(kind, from, to) {
    const k = `${kind}:${from}`;
    const c = cache.get(k);
    if (c && Date.now() - c.at < FRESH_MS) return c.res;
    const fn = kind === 'meal' ? window.api.neis.meals : window.api.neis.schedule;
    const res = await fn(school(), from, to, key());
    if (res.ok) cache.set(k, { at: Date.now(), res });
    return res;
  }

  // 급식은 월~일 한 주 단위로 받음
  const weekStart = (d) => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  let view = { day: null, week: false };
  const schoolToday = () => {
    const now = new Date();
    let d = startOfDay(now);
    if (now.getHours() >= 14) d = addDays(d, 1); // 오후에는 내일 급식
    while (d.getDay() === 0 || d.getDay() === 6) d = addDays(d, 1);
    return d;
  };

  const status = (t) => { $('#scStatus').textContent = t || ''; };

  let mealRes = null, mealWeek = null;
  async function loadMeal() {
    const ws = weekStart(view.day);
    mealWeek = ymd(ws);
    $('#scMeal').innerHTML = '<p class="sc-empty">불러오는 중…</p>';
    mealRes = await get('meal', mealWeek, ymd(addDays(ws, 6)));
    renderMeal();
  }

  function dishList(dishes) {
    const ul = el('ul', 'sc-dishes');
    for (const d of dishes) {
      const li = el('li', null, d.name);
      if (settings().neisAllergy && d.allergy.length) {
        const a = el('small', 'sc-alg', d.allergy.join('.'));
        a.title = d.allergy.map((n) => `${n}. ${ALLERGY[n] || ''}`).join('\n');
        li.appendChild(a);
      }
      ul.appendChild(li);
    }
    return ul;
  }

  function renderMeal() {
    const out = $('#scMeal');
    out.innerHTML = '';
    if (!mealRes) return;
    const rows = mealRes.data || [];
    const today = ymd(new Date());
    if (view.week) {
      const ws = weekStart(view.day);
      $('#scMealTitle').textContent = `${md(ws)} ~ ${md(addDays(ws, 4))} 급식`;
      for (let i = 0; i < 7; i++) {
        const d = addDays(ws, i);
        const ms = rows.filter((r) => r.date === ymd(d));
        if (i >= 5 && !ms.length) continue;
        const day = el('div', 'sc-wday' + (ymd(d) === today ? ' today' : ''));
        day.appendChild(el('div', 'sc-wlabel', `${DAYS[d.getDay()]} ${d.getDate()}`));
        const body = el('div', 'sc-wbody');
        if (!ms.length) body.appendChild(el('span', 'sc-empty', '급식 없음'));
        ms.forEach((m) => {
          if (ms.length > 1) body.appendChild(el('div', 'sc-kind', m.kind));
          body.appendChild(dishList(m.dishes));
        });
        day.appendChild(body);
        out.appendChild(day);
      }
    } else {
      const d = view.day;
      const label = ymd(d) === today ? '오늘' : ymd(d) === ymd(addDays(new Date(), 1)) ? '내일' : '';
      $('#scMealTitle').textContent = `${label ? label + ' ' : ''}${d.getMonth() + 1}월 ${d.getDate()}일 (${DAYS[d.getDay()]}) 급식`;
      const ms = rows.filter((r) => r.date === ymd(d));
      if (!ms.length) out.appendChild(el('p', 'sc-empty', mealRes.ok || rows.length ? '이 날은 급식 정보가 없어요.' : ''));
      ms.forEach((m) => {
        if (ms.length > 1) out.appendChild(el('div', 'sc-kind', m.kind));
        out.appendChild(dishList(m.dishes));
        if (m.cal) out.appendChild(el('div', 'sc-cal', m.cal));
      });
    }
    showStale(mealRes);
  }

  function showStale(res) {
    if (res.ok) return;
    status(res.data ? `⚠ ${res.error} (${new Date(res.at).toLocaleString('ko-KR')}에 받은 내용을 보여 드려요)` : `⚠ ${res.error}`);
  }

  // ---------- 학사일정 ----------
  // 같은 이름이 이어지는 날(방학, 시험 기간 등)은 하나로 묶음. 토요휴업일·주말 휴업일은 뺌.
  function groupEvents(rows) {
    const list = rows
      .filter((r) => r.name && !/토요휴업일/.test(r.name))
      .filter((r) => { const wd = fromYmd(r.date).getDay(); return !((wd === 0 || wd === 6) && r.kind === '휴업일'); })
      .sort((a, b) => a.date.localeCompare(b.date));
    const groups = [];
    for (const r of list) {
      const d = fromYmd(r.date);
      const g = groups.find((x) => x.name === r.name && (d - x.end) / 86400000 <= 3 && d >= x.start);
      if (g) { if (d > g.end) g.end = d; r.grades.forEach((n) => g.grades.add(n)); }
      else groups.push({ name: r.name, start: d, end: d, holiday: r.kind === '휴업일' || r.kind === '공휴일', grades: new Set(r.grades) });
    }
    return groups.sort((a, b) => a.start - b.start);
  }

  function dday(g, today) {
    const s = Math.round((g.start - today) / 86400000);
    if (s > 0) return `D-${s}`;
    if (s === 0) return 'D-DAY';
    return '진행 중';
  }

  async function loadEvents() {
    const today = startOfDay(new Date());
    const ul = $('#scEvents');
    // 방학처럼 이미 시작된 일정도 잡히도록 조금 앞부터 받음
    const res = await get('sch', ymd(addDays(today, -30)), ymd(addDays(today, LOOKAHEAD_DAYS)));
    ul.innerHTML = '';
    const groups = groupEvents(res.data || []).filter((g) => g.end >= today && g.start <= addDays(today, LOOKAHEAD_DAYS));
    if (!groups.length) ul.appendChild(el('li', 'sc-empty', res.ok ? `앞으로 ${LOOKAHEAD_DAYS}일 동안 일정이 없어요.` : ''));
    for (const g of groups) {
      const li = el('li', g.holiday ? 'holiday' : '');
      const dd = dday(g, today);
      li.appendChild(el('span', 'sc-dday' + (dd === 'D-DAY' || dd === '진행 중' ? ' now' : ''), dd));
      const range = g.end > g.start ? `${md(g.start)}(${DAYS[g.start.getDay()]}) ~ ${md(g.end)}(${DAYS[g.end.getDay()]})` : `${md(g.start)}(${DAYS[g.start.getDay()]})`;
      li.appendChild(el('span', 'sc-date', range));
      const name = el('span', 'sc-name', g.name);
      const gr = [...g.grades].sort();
      const allGrades = gr.length === 0 || gr.length >= 3;
      if (!allGrades) name.appendChild(el('small', 'sc-grade', `${gr.join('·')}학년`));
      li.appendChild(name);
      ul.appendChild(li);
    }
    showStale(res);
    // 위 막대 아래쪽에 보이도록 가장 가까운 일정을 기억 (다른 모듈이 쓸 수 있게)
    window.nextSchoolEvent = groups.find((g) => g.start >= today) || null;
  }

  // ---------- 새로 고침 ----------
  let lastLoadedDay = '';
  let autoTried = false;
  async function refresh(force) {
    // 컴시간용으로 적어 둔 학교 이름이 있으면 나이스에서 찾아 자동으로 고름 (한 곳만 나올 때)
    if (!school() && settings().schoolName && !autoTried) {
      autoTried = true;
      const r = await window.api.neis.searchSchool(settings().schoolName, key());
      if (r.ok && r.data.length === 1) { choose(r.data[0]); return; }
    }
    if (!school()) {
      $('#scMealCard').hidden = true;
      $('#scEvents').innerHTML = '';
      status('');
      const li = el('li', 'sc-empty');
      li.append('⚙ 설정의 "학교 (급식·학사일정)"에서 학교를 골라 주세요. ');
      const b = el('button', 'small', '설정 열기');
      b.addEventListener('click', () => $('#btnSettings').click());
      li.appendChild(b);
      $('#scEvents').appendChild(li);
      return;
    }
    $('#scMealCard').hidden = false;
    if (force) cache.clear();
    if (!view.day || lastLoadedDay !== ymd(new Date())) { view.day = schoolToday(); lastLoadedDay = ymd(new Date()); }
    status('');
    await Promise.all([loadMeal(), loadEvents()]);
  }

  $('#scPrev').addEventListener('click', () => { view.day = addDays(view.day, view.week ? -7 : -1); if (!view.week) while ([0, 6].includes(view.day.getDay())) view.day = addDays(view.day, -1); status(''); loadMeal(); });
  $('#scNext').addEventListener('click', () => { view.day = addDays(view.day, view.week ? 7 : 1); if (!view.week) while ([0, 6].includes(view.day.getDay())) view.day = addDays(view.day, 1); status(''); loadMeal(); });
  $('#scToday').addEventListener('click', () => { view.day = schoolToday(); status(''); loadMeal(); });
  $('#scWeek').addEventListener('click', () => { view.week = !view.week; $('#scWeek').textContent = view.week ? '하루' : '주간'; renderMeal(); });
  $('#scReload').addEventListener('click', () => refresh(true));

  // 앱을 켰을 때 이 탭이 열려 있었으면 불러오기 (renderer.js가 저장된 설정을 읽은 뒤)
  const waitInit = setInterval(() => {
    if (!document.querySelector('.pane.on')) return;
    clearInterval(waitInit);
    if (pane.classList.contains('on')) refresh();
  }, 200);
  // 날짜가 바뀌면 (밤새 켜 둔 경우) 다시 불러오기
  setInterval(() => { if (pane.classList.contains('on') && lastLoadedDay && lastLoadedDay !== ymd(new Date())) refresh(); }, 60 * 1000);
})();
