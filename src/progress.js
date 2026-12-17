// 반별 진도 관리 (진도 탭)
// - 반마다 차시 목록을 두고, 아직 안 한 첫 차시를 "다음 수업"으로 보여 줍니다.
// - 시간표 칸(예: "1-3 국어", "국어 2반")과 반 이름을 맞춰 오늘 수업마다 다음 차시를 보여 주고,
//   수업이 끝나면 "완료"를 눌러 한 차시 넘깁니다.
// - 데이터는 data.json의 progress 키에 저장합니다. 다른 탭 코드는 건드리지 않고,
//   시간표는 renderer.js의 state를 읽기만 합니다.
(() => {
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  let P = { classes: [] }; // { id, name, subject, lessons: [{ t, done, date, slot }] }
  let open = null;         // 펼친 반 id
  let editing = null;      // 차시 목록 편집 중인 반 id

  const $p = () => document.getElementById('progress');
  const persist = () => window.api.save({ progress: P });
  const tt = () => (typeof state !== 'undefined' && state.timetable) || {};
  const times = () => (typeof state !== 'undefined' && state.settings && state.settings.times) || [];
  const showSat = () => typeof state !== 'undefined' && state.settings && state.settings.showSat;
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const md = (s) => { const [, m, d] = s.split('-').map(Number); return `${m}/${d}`; };
  const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
    return el;
  }

  // ---------- 반 이름 / 시간표 칸 맞추기 ----------
  // "1-3", "1학년 3반", "1 - 3" → "1-3" / "3반" → "3" / 숫자가 없으면 공백 뺀 글자
  function classKey(text) {
    const s = String(text || '');
    let m = s.match(/(\d+)\s*(?:-|학년|\.|_)\s*(\d+)/);
    if (m) return `${Number(m[1])}-${Number(m[2])}`;
    m = s.match(/(\d+)\s*반/);
    if (m) return String(Number(m[1]));
    return '';
  }
  const sameClass = (a, b) => {
    if (!a || !b) return false;
    if (a === b) return true;
    // 한쪽이 "3"(반만), 다른 쪽이 "1-3"이면 같은 반으로 봅니다.
    const ca = a.split('-').pop(), cb = b.split('-').pop();
    return (!a.includes('-') || !b.includes('-')) && ca === cb;
  };
  const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();

  // 시간표 한 칸에서 이 반에 해당하는 반들 찾기. "1-3 국어 / 1-4 국어" 같이 여러 개도 됩니다.
  function matchCell(text) {
    const out = [];
    for (const seg of String(text || '').split(/\s*[/,]\s*/).filter(Boolean)) {
      const key = classKey(seg);
      let cands = key
        ? P.classes.filter((c) => sameClass(classKey(c.name), key))
        : P.classes.filter((c) => norm(c.name) && norm(seg).includes(norm(c.name)));
      if (cands.length > 1) {
        const bySubj = cands.filter((c) => c.subject && norm(seg).includes(norm(c.subject)));
        if (bySubj.length) cands = bySubj;
        const exact = cands.filter((c) => classKey(c.name) === key);
        if (exact.length) cands = exact;
      }
      out.push({ seg, cls: cands[0] || null });
    }
    return out;
  }

  const nextIdx = (c) => c.lessons.findIndex((l) => !l.done);
  const doneCount = (c) => c.lessons.filter((l) => l.done).length;

  // 같은 과목·같은 차시 수인 반 중 가장 앞선 반보다 몇 차시 뒤인지
  function behind(c) {
    if (!c.subject) return 0;
    const peers = P.classes.filter((x) => x.subject === c.subject && x.lessons.length === c.lessons.length);
    if (peers.length < 2) return 0;
    return Math.max(...peers.map(doneCount)) - doneCount(c);
  }

  function complete(c, slot) {
    const i = nextIdx(c);
    if (i < 0) return;
    Object.assign(c.lessons[i], { done: true, date: ymd(), slot: slot || null });
    persist(); render();
  }
  function undo(c, lesson) {
    // 시간표 칸에서 직접 적은 차시(w)는 되돌리면 목록에서 빠집니다.
    if (lesson.w) c.lessons = c.lessons.filter((x) => x !== lesson);
    else Object.assign(lesson, { done: false, date: null, slot: null });
    persist(); render();
  }

  function addClass(name, subject, copyFrom) {
    name = name.trim(); subject = (subject || '').trim();
    if (!name) return null;
    const src = copyFrom && P.classes.find((x) => x.id === copyFrom);
    const c = { id: Date.now() + Math.floor(Math.random() * 1000), name, subject,
      lessons: src ? src.lessons.map((l) => ({ t: l.t, done: false, date: null, slot: null })) : [] };
    P.classes.push(c);
    P.classes.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }) || a.subject.localeCompare(b.subject, 'ko'));
    persist();
    return c;
  }

  // 시간표 칸에서 반·과목 이름 뽑기 ("1-3 국어" → ["1-3", "국어"])
  function splitSeg(seg) {
    const m = seg.match(/(\d+\s*(?:-|학년|\.|_)\s*\d+\s*반?|\d+\s*반)/);
    if (!m) return [seg.trim(), ''];
    return [m[1].replace(/\s+/g, ''), seg.replace(m[1], '').trim()];
  }

  // ---------- 오늘 수업 ----------
  function todayRows() {
    const now = new Date();
    const d = now.getDay();
    if (d < 1 || d > (showSat() ? 6 : 5)) return { weekend: true, rows: [] };
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const rows = [];
    times().forEach((t, p) => {
      const text = tt()[`${d}-${p}`];
      if (!text) return;
      for (const { seg, cls } of matchCell(text)) {
        rows.push({ p, t, seg, cls, slot: `${ymd(now)}#${p}`,
          state: nowMin >= toMin(t[1]) ? 'past' : nowMin >= toMin(t[0]) ? 'now' : 'later' });
      }
    });
    return { weekend: false, rows };
  }

  function renderToday() {
    const box = h('div', { class: 'pg-today' });
    const { weekend, rows } = todayRows();
    box.append(h('h3', null, `오늘 수업 · ${new Date().getMonth() + 1}월 ${new Date().getDate()}일 (${DAYS[new Date().getDay()]})`));
    if (weekend) { box.append(h('p', { class: 'pg-empty' }, '오늘은 수업이 없는 날이에요.')); return box; }
    if (!rows.length) {
      box.append(h('p', { class: 'pg-empty' }, '시간표에 오늘 수업이 없어요. 시간표 탭에서 "1-3 국어"처럼 반을 적어 두면 여기에 다음 차시가 나와요.'));
      return box;
    }
    for (const r of rows) {
      const row = h('div', { class: `pg-row ${r.state}` }, h('b', { class: 'pg-p' }, `${r.p + 1}교시`));
      if (!r.cls) {
        const [n, s] = splitSeg(r.seg);
        row.append(h('span', { class: 'pg-cls muted' }, r.seg),
          h('span', { class: 'pg-next muted' }, '진도 목록 없음'),
          h('button', { class: 'small', onclick: () => { const c = addClass(n, s); open = c && c.id; editing = open; render(); } }, '+ 반 만들기'));
      } else {
        const c = r.cls;
        const doneHere = c.lessons.find((l) => l.done && l.slot === r.slot);
        const i = nextIdx(c);
        row.append(h('span', { class: 'pg-cls', title: '반 진도 보기', onclick: () => { open = c.id; render(); } }, `${c.name}${c.subject ? ' ' + c.subject : ''}`));
        if (doneHere) {
          row.classList.add('done');
          row.append(h('span', { class: 'pg-next' }, `✓ ${doneHere.t}`),
            h('button', { class: 'link', onclick: () => undo(c, doneHere) }, '되돌리기'));
        } else if (!c.lessons.length) {
          row.append(h('span', { class: 'pg-next muted' }, '차시 목록이 비어 있어요'),
            h('button', { class: 'small', onclick: () => { open = editing = c.id; render(); } }, '입력'));
        } else if (i < 0) {
          row.append(h('span', { class: 'pg-next' }, '🎉 모든 차시 끝'));
        } else {
          row.append(h('span', { class: 'pg-next', title: c.lessons[i].t }, h('small', null, `${i + 1}/${c.lessons.length}`), ' ', c.lessons[i].t),
            h('button', { class: 'small pg-ok', title: '이 차시 수업을 마쳤어요', onclick: () => complete(c, r.slot) }, '완료'));
        }
      }
      box.append(row);
    }
    return box;
  }

  // ---------- 반별 진도 ----------
  function renderClass(c) {
    const n = c.lessons.length, done = doneCount(c), i = nextIdx(c), gap = behind(c);
    const isOpen = open === c.id;
    const card = h('div', { class: `pg-card${isOpen ? ' open' : ''}` });
    const head = h('div', { class: 'pg-head', onclick: () => { open = isOpen ? null : c.id; editing = null; render(); } },
      h('b', null, c.name), c.subject ? h('span', { class: 'muted' }, c.subject) : null,
      h('span', { class: 'pg-bar' }, h('i', { style: `width:${n ? (done / n) * 100 : 0}%` })),
      h('span', { class: 'pg-count' }, `${done}/${n}`),
      gap > 0 ? h('span', { class: 'pg-behind', title: `같은 과목 다른 반보다 ${gap}차시 늦어요` }, `-${gap}`) : null);
    card.append(head);
    if (!isOpen) {
      card.append(h('div', { class: 'pg-sub' }, n ? (i < 0 ? '🎉 모든 차시 끝' : `다음: ${c.lessons[i].t}`) : '차시 목록을 넣어 주세요'));
      return card;
    }

    if (editing === c.id) {
      const ta = h('textarea', { class: 'pg-edit', rows: 8,
        placeholder: '한 줄에 한 차시씩 적거나 붙여 넣으세요.\n예)\n1. 시의 세계 (1/3)\n1. 시의 세계 (2/3)\n2. 소설 읽기 (1/4)',
        value: c.lessons.map((l) => l.t).join('\n') });
      const others = P.classes.filter((x) => x !== c && x.lessons.length);
      const copySel = others.length ? h('select', { class: 'small' },
        h('option', { value: '' }, '다른 반 목록 복사…'),
        others.map((x) => h('option', { value: x.id }, `${x.name} ${x.subject} (${x.lessons.length}차시)`))) : null;
      if (copySel) copySel.addEventListener('change', () => {
        const x = P.classes.find((y) => String(y.id) === copySel.value);
        if (x) ta.value = x.lessons.map((l) => l.t).join('\n');
      });
      const nameIn = h('input', { class: 'field pg-in', value: c.name, placeholder: '반 (예: 1-3)' });
      const subjIn = h('input', { class: 'field pg-in', value: c.subject, placeholder: '과목' });
      card.append(h('div', { class: 'pg-body' },
        h('div', { class: 'row' }, nameIn, subjIn),
        ta,
        h('div', { class: 'row' },
          h('button', { class: 'small', onclick: () => {
            // 글이 같은 차시는 완료 표시를 그대로 둡니다.
            const old = new Map(c.lessons.map((l) => [l.t, l]));
            c.lessons = ta.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
              .map((t) => { const o = old.get(t); old.delete(t); return o || { t, done: false, date: null, slot: null }; });
            c.name = nameIn.value.trim() || c.name; c.subject = subjIn.value.trim();
            editing = null; persist(); render();
          } }, '저장'),
          h('button', { class: 'small', onclick: () => { editing = null; render(); } }, '취소'),
          copySel)));
      return card;
    }

    const list = h('ol', { class: 'pg-lessons' });
    c.lessons.forEach((l, k) => {
      const cb = h('input', { type: 'checkbox', checked: l.done, onchange: () => {
        if (cb.checked) Object.assign(l, { done: true, date: ymd(), slot: null });
        else Object.assign(l, { done: false, date: null, slot: null });
        persist(); render();
      } });
      list.append(h('li', { class: `${l.done ? 'done' : ''}${k === i ? ' next' : ''}` },
        cb, h('span', null, l.t), l.date ? h('small', { class: 'muted' }, md(l.date)) : null));
    });
    card.append(h('div', { class: 'pg-body' },
      n ? list : h('p', { class: 'pg-empty' }, '아직 차시 목록이 없어요.'),
      h('div', { class: 'row' },
        i >= 0 ? h('button', { class: 'small pg-ok', onclick: () => complete(c) }, '다음 차시 완료') : null,
        h('button', { class: 'small', onclick: () => { editing = c.id; render(); } }, '목록 편집'),
        h('button', { class: 'link pg-del', onclick: () => {
          if (!confirm(`${c.name} ${c.subject} 반의 진도 기록을 지울까요?`)) return;
          P.classes = P.classes.filter((x) => x !== c); open = null; persist(); render();
        } }, '반 삭제'))));
    setTimeout(() => list.querySelector('li.next')?.scrollIntoView({ block: 'nearest' }), 0);
    return card;
  }

  function renderAdd() {
    const nameIn = h('input', { class: 'field pg-in', placeholder: '반 (예: 1-3)' });
    const subjIn = h('input', { class: 'field pg-in', placeholder: '과목 (선택)' });
    const others = P.classes.filter((x) => x.lessons.length);
    const copySel = h('select', { class: 'small' }, h('option', { value: '' }, '빈 목록으로'),
      others.map((x) => h('option', { value: x.id }, `${x.name} ${x.subject} 목록 복사`)));
    const form = h('form', { class: 'row pg-add', onsubmit: (e) => {
      e.preventDefault();
      const c = addClass(nameIn.value, subjIn.value, copySel.value && Number(copySel.value));
      if (!c) { nameIn.focus(); return; }
      open = c.id; editing = c.lessons.length ? null : c.id; render();
    } }, nameIn, subjIn, others.length ? copySel : null, h('button', { class: 'small', type: 'submit' }, '반 추가'));
    return form;
  }

  function render() {
    const root = $p();
    if (!root) return;
    const y = root.parentElement ? root.parentElement.scrollTop : 0;
    root.innerHTML = '';
    root.append(renderToday(), h('h3', null, '반별 진도'));
    if (!P.classes.length) root.append(h('p', { class: 'pg-empty' }, '가르치는 반을 추가하고 차시 목록을 붙여 넣으세요. 같은 과목 반은 목록을 복사할 수 있어요.'));
    for (const c of P.classes) root.append(renderClass(c));
    root.append(renderAdd());
    if (root.parentElement) root.parentElement.scrollTop = y;
    decorateTimetable();
  }

  // ---------- 시간표 칸에 다음 차시 번호 붙이기 ----------
  function decorateTimetable() {
    document.querySelectorAll('#tt td').forEach((td) => {
      const tr = td.parentElement;
      const key = `${td.dataset.d}-${tr.dataset.p}`;
      const hits = matchCell(tt()[key]).filter((x) => x.cls && x.cls.lessons.length);
      if (!hits.length) { delete td.dataset.next; td.removeAttribute('title'); return; }
      const c = hits[0].cls, i = nextIdx(c);
      td.dataset.next = i < 0 ? '끝' : `${i + 1}차시`;
      td.title = hits.map(({ cls }) => { const k = nextIdx(cls); return `${cls.name} 다음: ${k < 0 ? '모두 끝' : cls.lessons[k].t}`; }).join('\n');
    });
    window.TTProgress?.decorate(); // 칸의 ✎/✓ 단추 (tt-progress.js)
  }

  // ---------- 다른 파일(tt-progress.js: 시간표 칸에서 바로 적기)에 빌려주는 기능 ----------
  // 오늘이 아닌 칸에 적어도 그 칸의 날짜로 기록되도록 slot/date 를 받습니다.
  function completeAt(c, slot, date) {
    const i = nextIdx(c);
    if (i < 0) return null;
    Object.assign(c.lessons[i], { done: true, date: date || ymd(), slot: slot || null });
    persist(); render();
    return c.lessons[i];
  }
  // 차시 목록에 없는 내용을 적으면, 다음 차시 앞에 '한 차시'로 끼워 넣고 완료 처리합니다.
  function writeAt(c, text, slot, date) {
    text = String(text || '').trim();
    if (!text) return null;
    const l = { t: text, done: true, date: date || ymd(), slot: slot || null, w: true };
    const i = nextIdx(c);
    if (i < 0) c.lessons.push(l); else c.lessons.splice(i, 0, l);
    persist(); render();
    return l;
  }
  function undoLesson(c, l) { undo(c, l); }
  function removeLesson(c, l) { c.lessons = c.lessons.filter((x) => x !== l); persist(); render(); }
  window.Progress = {
    classes: () => P.classes, matchCell, splitSeg, nextIdx, addClass, completeAt, writeAt, undoLesson, removeLesson,
    openClass: (c) => { open = c.id; editing = null; render(); },
    refresh: render,
  };

  // ---------- 시작 ----------
  (async () => {
    const saved = await window.api.load();
    if (saved && saved.progress && Array.isArray(saved.progress.classes)) P = saved.progress;
    render();
    // 시간표가 다시 그려지거나 바뀌면 칸 표시를 새로 고침
    const ttEl = document.getElementById('tt');
    if (ttEl) {
      new MutationObserver(() => decorateTimetable()).observe(ttEl, { childList: true });
      let t; ttEl.addEventListener('input', () => { clearTimeout(t); t = setTimeout(decorateTimetable, 600); });
    }
    document.querySelector('#tabs button[data-tab="progress"]')?.addEventListener('click', render);
    // 1분마다 오늘 수업 상태(지난 수업/지금 수업) 새로 고침. 입력 중일 땐 건너뜀.
    setInterval(() => {
      const a = document.activeElement;
      if ($p()?.classList.contains('on') && !(a && $p().contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) render();
      else decorateTimetable();
    }, 60000);
  })();
})();
