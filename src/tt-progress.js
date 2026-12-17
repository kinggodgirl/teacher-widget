// 시간표 칸에서 진도 바로 적기
// - 수업이 있는 칸에 마우스를 올리면 오른쪽 위에 ✎ 단추가 나옵니다. 누르면 작은 창이 떠서
//   "다음 차시 완료" 또는 "이번 시간에 한 내용"을 바로 적을 수 있어요.
// - 기록은 진도 탭(progress.js)과 같은 자료에 들어갑니다. 이미 적은 칸은 ✓ 로 보여요.
// - 이번 주 그 요일 날짜로 기록합니다 (예: 오늘이 목요일이면 화요일 칸은 이번 주 화요일).
(() => {
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const PG = () => window.Progress;
  const cellText = (key) => (typeof state !== 'undefined' && state.timetable && state.timetable[key]) || '';

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k in el) el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
    return el;
  }

  // 이번 주 d요일 날짜
  function dateOfDay(d) {
    const now = new Date();
    const x = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (d - now.getDay()));
    return x;
  }
  const slotOf = (d, p) => `${ymd(dateOfDay(d))}#${p}`;
  const doneAt = (c, slot) => c.lessons.find((l) => l.done && l.slot === slot);

  // ---------- 칸마다 ✎ 단추 ----------
  function decorate() {
    if (!PG()) return;
    document.querySelectorAll('#tt td').forEach((td) => {
      const d = Number(td.dataset.d), p = Number(td.parentElement.dataset.p);
      let btn = td.querySelector('.ttp-btn');
      const text = cellText(`${d}-${p}`);
      if (!text) { btn?.remove(); td.classList.remove('ttp-done'); return; }
      if (!btn) {
        btn = h('button', { class: 'ttp-btn', title: '진도 적기', tabIndex: -1,
          onmousedown: (e) => e.preventDefault(), // 칸 글쓰기로 넘어가지 않게
          onclick: (e) => { e.stopPropagation(); openPop(d, p, td); } });
        td.append(btn);
      }
      const slot = slotOf(d, p);
      const did = PG().matchCell(text).some(({ cls }) => cls && doneAt(cls, slot));
      td.classList.toggle('ttp-done', did);
      btn.textContent = did ? '✓' : '✎';
      btn.title = did ? '이 시간 진도를 적었어요 · 눌러서 보기/고치기' : '진도 적기';
    });
  }

  // ---------- 진도 적기 창 ----------
  let cur = null; // { d, p }
  function close() { document.getElementById('ttpPop')?.remove(); cur = null; }

  function openPop(d, p) {
    close();
    cur = { d, p };
    const wrap = h('div', { id: 'ttpPop', onclick: (e) => { if (e.target === wrap) close(); } });
    wrap.append(h('div', { class: 'ttp-box' }));
    document.body.append(wrap);
    fill();
  }

  function fill() {
    const wrap = document.getElementById('ttpPop');
    if (!wrap || !cur) return;
    const { d, p } = cur;
    const box = wrap.querySelector('.ttp-box');
    box.innerHTML = '';
    const date = dateOfDay(d), slot = slotOf(d, p), day = ymd(date);
    const text = cellText(`${d}-${p}`);
    const t = (state.settings.times || [])[p];
    box.append(h('div', { class: 'ttp-head' },
      h('b', null, `${date.getMonth() + 1}/${date.getDate()} (${DAYS[d]}) ${p + 1}교시`),
      t ? h('span', { class: 'ttp-muted' }, ` ${t[0]}~${t[1]}`) : null,
      h('button', { class: 'ttp-x', title: '닫기 (Esc)', onclick: close }, '✕')));

    for (const { seg, cls } of PG().matchCell(text)) box.append(section(seg, cls, slot, day));
    box.querySelector('input')?.focus();
  }

  function writer(placeholder, onWrite) {
    const inp = h('input', { class: 'field ttp-in', placeholder });
    const form = h('form', { class: 'ttp-write', onsubmit: (e) => {
      e.preventDefault();
      if (!inp.value.trim()) { inp.focus(); return; }
      onWrite(inp.value.trim());
    } }, inp, h('button', { class: 'small', type: 'submit' }, '적기'));
    return form;
  }

  function section(seg, cls, slot, day) {
    const sec = h('div', { class: 'ttp-sec' });
    if (!cls) {
      const [n, s] = PG().splitSeg(seg);
      sec.append(h('div', { class: 'ttp-cls' }, seg, h('span', { class: 'ttp-muted' }, ' · 진도 기록이 아직 없어요')),
        writer('이번 시간에 한 내용 (예: 1단원 시의 세계 p.12~15)', (v) => {
          const c = PG().addClass(n, s);
          if (c) PG().writeAt(c, v, slot, day);
          after();
        }));
      return sec;
    }
    const c = cls;
    sec.append(h('div', { class: 'ttp-cls' }, `${c.name}${c.subject ? ' ' + c.subject : ''}`,
      h('button', { class: 'link', onclick: () => { close(); showTab('progress'); PG().openClass(c); } }, '진도 탭에서 보기')));

    const did = doneAt(c, slot);
    if (!did && PG().isSkipped && PG().isSkipped(c, slot)) {
      sec.append(h('div', { class: 'ttp-did' }, h('span', { class: 'ttp-muted' }, '이 시간은 수업 없음으로 표시했어요'),
        h('button', { class: 'link', onclick: () => { PG().unskip(c, slot); after(); } }, '되돌리기')));
      return sec;
    }
    if (did) {
      sec.append(h('div', { class: 'ttp-did' }, h('span', null, '✓ ', did.t),
        h('button', { class: 'link', onclick: () => { PG().undoLesson(c, did); after(); } }, '되돌리기')));
    } else {
      const i = PG().nextIdx(c);
      if (i >= 0) {
        sec.append(h('div', { class: 'ttp-next' },
          h('span', null, h('small', null, `다음 ${i + 1}/${c.lessons.length} `), c.lessons[i].t),
          h('button', { class: 'small ttp-ok', onclick: () => { PG().completeAt(c, slot, day); after(); } }, '완료')));
      } else if (c.lessons.length) sec.append(h('div', { class: 'ttp-muted' }, '🎉 차시 목록을 모두 끝냈어요.'));
      sec.append(writer(i >= 0 ? '목록과 다르게 했다면 직접 적기' : '이번 시간에 한 내용 적기', (v) => { PG().writeAt(c, v, slot, day); after(); }));
      if (PG().skipSlot) sec.append(h('button', { class: 'link ttp-skip', title: '행사·결강 등으로 수업을 못 했으면 진도 예정에서 빼요',
        onclick: () => { PG().skipSlot(c, slot); after(); } }, '이 시간 수업 없음'));
    }

    // 최근 기록 3개
    const recent = c.lessons.filter((l) => l.done && l.date).sort((a, b) => (b.date + (b.slot || '')).localeCompare(a.date + (a.slot || ''))).slice(0, 3);
    if (recent.length) {
      sec.append(h('ul', { class: 'ttp-recent' }, recent.map((l) => {
        const [, m, dd] = l.date.split('-').map(Number);
        return h('li', null, h('small', null, `${m}/${dd}`), ' ', l.t);
      })));
    }
    return sec;
  }

  function after() { fill(); decorate(); }

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.getElementById('ttpPop')) close(); });

  // ---------- 시작 ----------
  const tt = document.getElementById('tt');
  if (tt) {
    new MutationObserver(() => decorate()).observe(tt, { childList: true });
    let t; tt.addEventListener('input', () => { clearTimeout(t); t = setTimeout(decorate, 700); });
  }
  // progress.js 가 자료를 읽은 뒤에 그리도록 조금 기다렸다가 처음 한 번
  window.addEventListener('load', () => setTimeout(decorate, 300));
  document.querySelector('#tabs button[data-tab="timetable"]')?.addEventListener('click', decorate);
  setInterval(decorate, 60000);
  window.TTProgress = { decorate, open: openPop };
})();
