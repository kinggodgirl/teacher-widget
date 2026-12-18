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
      const div = td.querySelector('div');
      // 수업이 있는 칸은 단추처럼: 누르면 ○ △ ✕·메모 창. 글자를 고칠 땐 창의 '칸 고치기'.
      const editingNow = div && td.dataset.ttpEdit === '1';
      if (div && !editingNow) {
        div.contentEditable = text ? 'false' : 'plaintext-only';
        td.classList.toggle('ttp-click', !!text);
      }
      if (!td.dataset.ttpBound) {
        td.dataset.ttpBound = '1';
        td.addEventListener('click', (e) => {
          if (!td.classList.contains('ttp-click') || td.dataset.ttpEdit === '1' || e.target.closest('.ttp-btn')) return;
          openPop(d, p);
        });
      }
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

  // 칸 글자 고치기: 잠깐 글쓰기 칸으로 되돌리고, 다 쓰고 나가면 다시 단추처럼
  function editCell(d, p) {
    close();
    const td = document.querySelector(`#tt tr[data-p="${p}"] td[data-d="${d}"]`);
    const div = td && td.querySelector('div');
    if (!div) return;
    td.dataset.ttpEdit = '1';
    td.classList.remove('ttp-click');
    div.contentEditable = 'plaintext-only';
    div.focus();
    const r = document.createRange(); r.selectNodeContents(div);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    div.addEventListener('blur', () => { delete td.dataset.ttpEdit; setTimeout(decorate, 500); }, { once: true });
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
      h('button', { class: 'link ttp-edit', title: '이 칸의 반·과목 글자 고치기', onclick: () => editCell(d, p) }, '칸 고치기'),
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

    const did = doneAt(c, slot), m = PG().markOf(c, slot);
    const i = PG().nextIdx(c);
    const part = c.lessons.find((l) => (l.part || []).includes(slot));
    const prev = !m && PG().lastNote(c, slot);
    if (prev) sec.append(h('div', { class: 'ttp-prev' }, h('small', null, `지난 시간 메모 (${PG().slotLabel(prev.slot)})`), h('div', null, prev.text)));

    // 이 시간 차시 + ○ △ ✕
    const label = did ? h('span', null, did.t)
      : part ? h('span', null, part.t, h('small', null, ' · 다음 시간에 이어서'))
      : m === 'X' ? h('span', { class: 'ttp-muted' }, '진도 못 나감')
      : i >= 0 ? h('span', null, h('small', null, `다음 ${i + 1}/${c.lessons.length} `), c.lessons[i].t)
      : h('span', { class: 'ttp-muted' }, c.lessons.length ? '🎉 차시 목록을 모두 끝냈어요.' : '차시 목록이 없어요 · 아래에 직접 적어 보세요');
    sec.append(h('div', { class: 'ttp-next' }, label, PG().markBar(c, slot, day, after)));
    if (!m) sec.append(writer(i >= 0 ? '목록과 다르게 했다면 직접 적기' : '이번 시간에 한 내용 적기', (v) => { PG().writeAt(c, v, slot, day); after(); }));

    // 수업 메모
    const note = h('textarea', { class: 'field ttp-note', rows: 2, placeholder: '수업 메모 (예: 활동지 3번까지, 숙제 냄) · 다음 이 반 수업 때 다시 보여 드려요', value: PG().noteAt(c, slot) });
    const saved = h('span', { class: 'ttp-muted' });
    const save = () => { if (note.value.trim() !== PG().noteAt(c, slot)) { PG().setNote(c, slot, note.value); saved.textContent = '저장했어요'; decorate(); } };
    note.addEventListener('blur', save);
    note.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || !e.shiftKey)) { e.preventDefault(); save(); } });
    sec.append(note, saved);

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
