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

  // ---------- 시간표 ↔ 진도 연동 ----------
  // 날짜 범위 안의 수업 칸을 시간 순서로 늘어놓습니다. 한 칸에 반이 여럿이면 반마다 한 줄.
  const at = (date, hhmm) => { const [hh, mm] = String(hhmm).split(':').map(Number); return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hh, mm); };
  function slotsIn(from, days) {
    const out = [], maxD = showSat() ? 6 : 5;
    for (let k = 0; k < days; k++) {
      const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + k);
      const d = date.getDay();
      if (d < 1 || d > maxD) continue;
      times().forEach((t, p) => {
        const text = tt()[`${d}-${p}`];
        if (!text || !t) return;
        for (const { seg, cls } of matchCell(text)) {
          out.push({ d, p, t, date, day: ymd(date), slot: `${ymd(date)}#${p}`, seg, cls, start: at(date, t[0]), end: at(date, t[1]) });
        }
      });
    }
    return out.sort((a, b) => a.start - b.start || a.p - b.p);
  }
  // 시간표가 보여 주는 주의 월요일 (일요일이면 다음 주 — tt-progress.js 와 같게)
  function weekStart(now = new Date()) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + (1 - now.getDay()));
  }
  const skipped = (c, slot) => Array.isArray(c.skip) && c.skip.includes(slot);
  const doneAtSlot = (c, slot) => c.lessons.find((l) => l.done && l.slot === slot);
  // 진도를 적기 시작한 날(가장 이른 기록) — 그 전 수업은 '안 적음'으로 치지 않습니다.
  const trackFrom = (c) => c.lessons.reduce((m, l) => (l.done && l.date && (!m || l.date < m) ? l.date : m), '');

  // ---------- 수업 뒤 ○ △ ✕ 표시 + 수업 메모 ----------
  // ○ 예정 차시를 끝냄(차시 완료) / △ 하다 말았음(다음 시간에 같은 차시를 이어서) / ✕ 진도 못 나감(차시 그대로)
  // △ 는 차시의 part[] 에, ✕ 는 반의 skip[] 에, 메모는 반의 notes{slot: 글} 에 둡니다 (모두 반 자료 안 → 두 PC 합치기가 그대로 옮김).
  const partAtSlot = (c, slot) => c.lessons.find((l) => Array.isArray(l.part) && l.part.includes(slot));
  function markOf(c, slot) {
    return doneAtSlot(c, slot) ? 'O' : partAtSlot(c, slot) ? 'T' : skipped(c, slot) ? 'X' : '';
  }
  function clearMarkQuiet(c, slot) {
    const did = doneAtSlot(c, slot);
    if (did) {
      if (did.w) c.lessons = c.lessons.filter((x) => x !== did);
      else Object.assign(did, { done: false, date: null, slot: null });
    }
    for (const l of c.lessons) if (Array.isArray(l.part)) { l.part = l.part.filter((x) => x !== slot); if (!l.part.length) delete l.part; }
    if (Array.isArray(c.skip)) c.skip = c.skip.filter((x) => x !== slot);
  }
  function clearMark(c, slot) { clearMarkQuiet(c, slot); persist(); render(); }
  function mark(c, slot, day, kind) {
    if (markOf(c, slot) === kind) { clearMark(c, slot); return; } // 같은 표시를 다시 누르면 지움
    clearMarkQuiet(c, slot);
    const i = nextIdx(c);
    if (kind === 'O') {
      if (i >= 0) {
        const l = c.lessons[i];
        Object.assign(l, { done: true, date: day || ymd(), slot });
        // 지난 시간을 뒤늦게 ○ 로 적을 때: 그 뒤 날짜의 △ 는 다음 차시 것으로 넘깁니다.
        const later = (l.part || []).filter((x) => x > slot);
        if (later.length) {
          l.part = l.part.filter((x) => x <= slot); if (!l.part.length) delete l.part;
          const n = c.lessons[nextIdx(c)];
          if (n) n.part = [...(n.part || []), ...later];
        }
      }
    } else if (kind === 'T') {
      if (i >= 0) c.lessons[i].part = [...(c.lessons[i].part || []), slot];
    } else if (kind === 'X') {
      const old = ymd(new Date(Date.now() - 60 * 86400000));
      c.skip = (c.skip || []).filter((x) => x.slice(0, 10) >= old);
      c.skip.push(slot);
    }
    persist(); render();
  }
  // 정한 표시로 맞추기 (폰에서 온 것). 두 PC가 같은 것을 받아도 다시 눌러 지워지는 일이 없게 '바꾸기'가 아니라 '정하기'
  function setMark(c, slot, day, kind) {
    if (markOf(c, slot) === kind) return;
    if (kind) mark(c, slot, day, kind); else clearMark(c, slot);
  }
  const MARKS = [['O', '○', '예정한 차시를 끝냈어요'], ['T', '△', '하다 말았어요 · 다음 시간에 이어서'], ['X', '✕', '진도를 못 나갔어요 (행사·자습·결강 등)']];
  function markBar(c, slot, day, cb) {
    const cur = markOf(c, slot);
    return h('span', { class: 'pg-marks' }, MARKS.map(([k, ch, tip]) =>
      h('button', { class: `pg-mark m${k}${cur === k ? ' on' : ''}`, title: cur === k ? `${tip} · 다시 누르면 지움` : tip,
        onclick: (e) => { e.stopPropagation(); mark(c, slot, day, k); cb && cb(); } }, ch)));
  }
  const noteAt = (c, slot) => (c.notes && c.notes[slot]) || '';
  function setNote(c, slot, text) {
    text = String(text || '').trim();
    c.notes = { ...(c.notes || {}) };
    if (text) c.notes[slot] = text; else delete c.notes[slot];
    persist(); render();
  }
  // 이 칸보다 앞선 가장 최근 메모 (지난 시간 메모)
  function lastNote(c, slot) {
    const keys = Object.keys(c.notes || {}).filter((k) => k < slot).sort();
    const k = keys[keys.length - 1];
    return k ? { slot: k, text: c.notes[k] } : null;
  }
  const slotLabel = (slot) => { const [d, p] = slot.split('#'); return `${md(d)} ${Number(p) + 1}교시`; };
  let noteOpen = null; // 메모 칸을 펼친 줄 `${slot}|${반 id}`
  function noteButton(c, slot) {
    const has = !!noteAt(c, slot), key = `${slot}|${c.id}`;
    return h('button', { class: `pg-mark pg-notebtn${has ? ' on' : ''}`, title: has ? `수업 메모: ${noteAt(c, slot)}` : '수업 메모 적기',
      onclick: (e) => { e.stopPropagation(); noteOpen = noteOpen === key ? null : key; render(); } }, '📝');
  }
  // 줄 아래에 붙는 것: 지난 시간 메모(아직 표시 전일 때) + 이 시간 메모(있거나 펼쳤을 때)
  function noteLines(c, slot, showPrev) {
    const out = [], key = `${slot}|${c.id}`;
    const prev = showPrev && lastNote(c, slot);
    if (prev) out.push(h('div', { class: 'pg-note prev', title: prev.text }, h('small', null, `지난 시간(${slotLabel(prev.slot)}) `), prev.text));
    if (noteOpen === key) {
      const inp = h('input', { class: 'field pg-in', value: noteAt(c, slot), placeholder: '수업 메모 (예: 활동지 3번까지, 숙제 냄)' });
      out.push(h('form', { class: 'pg-note edit', onsubmit: (e) => { e.preventDefault(); noteOpen = null; setNote(c, slot, inp.value); } },
        inp, h('button', { class: 'small', type: 'submit' }, '저장')));
      setTimeout(() => inp.focus(), 0);
    } else if (noteAt(c, slot)) {
      out.push(h('div', { class: 'pg-note', title: '눌러서 고치기', onclick: () => { noteOpen = key; render(); } }, '📝 ', noteAt(c, slot)));
    }
    return out;
  }

  // 칸마다 몇 차시를 할 차례인지 미리 계산합니다.
  // - 이미 적은 칸: 적은 차시 / 지난 칸인데 안 적음: miss / 앞으로 할 칸: 다음 차시부터 차례로 하나씩
  function forecast(slots, now = new Date()) {
    const ptr = new Map(); // 반 id → 다음 차시 번호
    const nextAfter = (c, i) => { for (let k = i + 1; k < c.lessons.length; k++) if (!c.lessons[k].done) return k; return -1; };
    const res = new Map(); // `${slot}|${cls.id}` → { kind, idx, lesson }
    for (const s of slots) {
      const c = s.cls;
      if (!c) continue;
      const key = `${s.slot}|${c.id}`;
      const did = doneAtSlot(c, s.slot);
      if (did) { res.set(key, { kind: 'done', idx: c.lessons.indexOf(did), lesson: did }); continue; }
      const part = partAtSlot(c, s.slot);
      if (part) { res.set(key, { kind: 'part', idx: c.lessons.indexOf(part), lesson: part }); continue; }
      if (skipped(c, s.slot)) { res.set(key, { kind: 'skip' }); continue; }
      if (s.end <= now) { const f = trackFrom(c); res.set(key, { kind: f && s.day >= f ? 'miss' : 'past' }); continue; }
      if (!ptr.has(c.id)) ptr.set(c.id, nextIdx(c));
      const i = ptr.get(c.id);
      res.set(key, i < 0 ? { kind: 'end' } : { kind: 'plan', idx: i, lesson: c.lessons[i] });
      if (i >= 0) ptr.set(c.id, nextAfter(c, i));
    }
    return res;
  }

  // 이 반의 다음 수업 칸 (2주 안)
  function nextSlotOf(c, now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return slotsIn(today, 14).find((s) => s.cls === c && s.end > now && !markOf(c, s.slot)) || null;
  }
  function whenText(s, now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = Math.round((new Date(s.date.getFullYear(), s.date.getMonth(), s.date.getDate()) - today) / 86400000);
    const dayWord = diff === 0 ? '오늘' : diff === 1 ? '내일' : diff < 7 ? `${DAYS[s.d]}요일` : `${md(s.day)}(${DAYS[s.d]})`;
    return `${dayWord} ${s.p + 1}교시`;
  }

  // 지난 7일(오늘 빼고) 중 진도를 안 적은 수업
  function missedRows(now = new Date()) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7);
    return slotsIn(from, 7).filter((s) => s.cls && s.cls.lessons.length && trackFrom(s.cls) && s.day >= trackFrom(s.cls) && !markOf(s.cls, s.slot));
  }
  function skipSlot(c, slot) {
    // 14일 지난 표시는 정리
    const old = ymd(new Date(Date.now() - 14 * 86400000));
    c.skip = (c.skip || []).filter((x) => x.slice(0, 10) >= old);
    if (!c.skip.includes(slot)) c.skip.push(slot);
    persist(); render();
  }

  // 시간표에 있는데 진도 반이 없는 반들 ("1-3 국어")
  function missingClasses() {
    const seen = new Map();
    for (const [k, text] of Object.entries(tt())) {
      if (!/^\d-\d+$/.test(k)) continue;
      for (const { seg, cls } of matchCell(text)) {
        if (cls) continue;
        const [n, s] = splitSeg(seg);
        if (!classKey(n)) continue; // 반 번호가 없는 칸(회의, 동아리 등)은 빼기
        const id = `${n}|${s}`;
        if (!seen.has(id)) seen.set(id, { name: n, subject: s });
      }
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true }));
  }
  function addFromTimetable(list) {
    for (const { name, subject } of list) {
      // 같은 과목 반이 이미 있으면 그 차시 목록을 복사
      const same = P.classes.find((c) => c.subject && c.subject === subject && c.lessons.length);
      addClass(name, subject, same && same.id);
    }
    render();
  }

  function renderLinkBanner() {
    const miss = missingClasses();
    if (!miss.length) return null;
    const names = miss.map((m) => `${m.name}${m.subject ? ' ' + m.subject : ''}`);
    return h('div', { class: 'pg-link' },
      h('span', null, '시간표에 있는 반 ', h('b', null, names.join(', ')), ' 의 진도 목록이 없어요.'),
      h('button', { class: 'small pg-ok', title: '같은 과목 반이 있으면 차시 목록도 복사해요', onclick: () => addFromTimetable(miss) }, '진도 반 만들기'));
  }

  function renderMissed() {
    const rows = missedRows();
    if (!rows.length) return null;
    const box = h('div', { class: 'pg-today pg-missed' }, h('h3', null, `안 적은 수업 ${rows.length}`));
    for (const s of rows) {
      const c = s.cls, i = nextIdx(c);
      box.append(h('div', { class: 'pg-row past' },
        h('b', { class: 'pg-p', title: `${DAYS[s.d]}요일` }, `${md(s.day)} ${s.p + 1}교시`),
        h('span', { class: 'pg-cls', onclick: () => { open = c.id; render(); } }, `${c.name}${c.subject ? ' ' + c.subject : ''}`),
        h('span', { class: 'pg-next', title: i >= 0 ? c.lessons[i].t : '' }, i >= 0 ? c.lessons[i].t : '모든 차시 끝'),
        markBar(c, s.slot, s.day), noteButton(c, s.slot)),
        ...noteLines(c, s.slot, false));
    }
    return box;
  }

  // ---------- 오늘 수업 ----------
  function todayRows() {
    const now = new Date();
    const d = now.getDay();
    if (d < 1 || d > (showSat() ? 6 : 5)) return { weekend: true, rows: [] };
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const fc = forecast(slotsIn(new Date(now.getFullYear(), now.getMonth(), now.getDate()), 1), now);
    const rows = [];
    times().forEach((t, p) => {
      const text = tt()[`${d}-${p}`];
      if (!text) return;
      for (const { seg, cls } of matchCell(text)) {
        rows.push({ p, t, seg, cls, slot: `${ymd(now)}#${p}`, fc: cls && fc.get(`${ymd(now)}#${p}|${cls.id}`),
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
      let extra = [];
      if (!r.cls) {
        const [n, s] = splitSeg(r.seg);
        row.append(h('span', { class: 'pg-cls muted' }, r.seg),
          h('span', { class: 'pg-next muted' }, '진도 목록 없음'),
          h('button', { class: 'small', onclick: () => { const c = addClass(n, s); open = c && c.id; editing = open; render(); } }, '+ 반 만들기'));
      } else {
        const c = r.cls;
        const doneHere = c.lessons.find((l) => l.done && l.slot === r.slot);
        // 오늘 같은 반 수업이 두 번이면 두 번째 칸은 그다음 차시로 보여 줍니다.
        const i = r.fc && r.fc.kind === 'plan' ? r.fc.idx : nextIdx(c);
        row.append(h('span', { class: 'pg-cls', title: '반 진도 보기', onclick: () => { open = c.id; render(); } }, `${c.name}${c.subject ? ' ' + c.subject : ''}`));
        const m = markOf(c, r.slot), partHere = partAtSlot(c, r.slot);
        if (!c.lessons.length && !m) {
          row.append(h('span', { class: 'pg-next muted' }, '차시 목록이 비어 있어요'),
            h('button', { class: 'small', onclick: () => { open = editing = c.id; render(); } }, '입력'));
        } else {
          if (m) row.classList.add('done');
          row.append(doneHere ? h('span', { class: 'pg-next', title: doneHere.t }, doneHere.t)
            : partHere ? h('span', { class: 'pg-next', title: partHere.t }, partHere.t, h('small', null, ' · 다음 시간에 이어서'))
            : m === 'X' ? h('span', { class: 'pg-next muted' }, '진도 못 나감')
            : i < 0 ? h('span', { class: 'pg-next' }, '🎉 모든 차시 끝')
            : h('span', { class: 'pg-next', title: c.lessons[i].t }, h('small', null, `${i + 1}/${c.lessons.length}`), ' ', c.lessons[i].t,
              (c.lessons[i].part || []).length ? h('small', null, ' · 이어서') : null),
            markBar(c, r.slot, ymd()), noteButton(c, r.slot));
          extra = noteLines(c, r.slot, !m);
        }
      }
      box.append(row, ...extra);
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
      const ns = nextSlotOf(c);
      card.append(h('div', { class: 'pg-sub' }, ns ? h('span', { class: 'pg-when' }, whenText(ns)) : null,
        n ? (i < 0 ? '🎉 모든 차시 끝' : `다음: ${c.lessons[i].t}`) : '차시 목록을 넣어 주세요'));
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
        cb, h('span', null, l.t, !l.done && (l.part || []).length ? h('small', { class: 'pg-part', title: l.part.map(slotLabel).join(', ') + ' 에 하다 말았어요' }, ` △${l.part.length}`) : null), l.date ? h('small', { class: 'muted' }, md(l.date)) : null));
    });
    // 앞으로 2주 시간표에 이 반 수업이 언제 몇 차시인지
    const now = new Date();
    const up = slotsIn(new Date(now.getFullYear(), now.getMonth(), now.getDate()), 14).filter((s) => s.cls === c && s.end > now);
    const fcUp = forecast(up, now);
    const plan = up.map((s) => ({ s, f: fcUp.get(`${s.slot}|${c.id}`) })).filter(({ f }) => f && f.kind === 'plan').slice(0, 6);
    card.append(h('div', { class: 'pg-body' },
      plan.length ? h('div', { class: 'pg-plan' }, h('small', { class: 'muted' }, '시간표로 본 예정'),
        h('ul', null, plan.map(({ s, f }) => h('li', null, h('b', null, whenText(s, now)), ' ', h('small', { class: 'muted' }, `${f.idx + 1}차시`), ' ', f.lesson.t)))) : null,
      notesList(c),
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

  function notesList(c) {
    const keys = Object.keys(c.notes || {}).sort().reverse().slice(0, 5);
    if (!keys.length) return null;
    return h('div', { class: 'pg-plan' }, h('small', { class: 'muted' }, '수업 메모'),
      h('ul', null, keys.map((k) => h('li', { title: c.notes[k] }, h('b', null, slotLabel(k)), ' ', c.notes[k],
        h('button', { class: 'link pg-del', title: '메모 지우기', onclick: () => setNote(c, k, '') }, '✕')))));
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
    root.append(...[renderLinkBanner(), renderToday(), renderMissed()].filter(Boolean), h('h3', null, '반별 진도'));
    if (!P.classes.length) root.append(h('p', { class: 'pg-empty' }, '가르치는 반을 추가하고 차시 목록을 붙여 넣으세요. 같은 과목 반은 목록을 복사할 수 있어요.'));
    for (const c of P.classes) root.append(renderClass(c));
    root.append(renderAdd());
    if (root.parentElement) root.parentElement.scrollTop = y;
    decorateTimetable();
  }

  // ---------- 시간표 칸에 다음 차시 번호 붙이기 ----------
  // 이번 주 칸마다 그 시간에 할(또는 한) 차시를 붙입니다. 같은 반 수업이 여러 번이면 차례로 2차시, 3차시….
  function decorateTimetable() {
    const now = new Date();
    const ws = weekStart(now);
    const slots = slotsIn(ws, 7);
    const fc = forecast(slots, now);
    const byCell = new Map();
    for (const s of slots) {
      if (!s.cls || !s.cls.lessons.length) continue;
      const k = `${s.d}-${s.p}`;
      if (!byCell.has(k)) byCell.set(k, []);
      byCell.get(k).push({ s, f: fc.get(`${s.slot}|${s.cls.id}`) });
    }
    document.querySelectorAll('#tt td').forEach((td) => {
      const tr = td.parentElement;
      const key = `${td.dataset.d}-${tr.dataset.p}`;
      const hits = byCell.get(key);
      td.classList.remove('pg-miss', 'pg-skip', 'pg-part', 'pg-hasnote');
      if (hits && hits.every(({ f }) => !f || f.kind === 'past')) { delete td.dataset.next; td.title = hits.map(({ s }) => `${s.cls.name} ${s.cls.subject}`.trim()).join('\n'); return; }
      if (!hits) { delete td.dataset.next; td.removeAttribute('title'); return; }
      const f = hits[0].f || {};
      td.dataset.next = f.kind === 'plan' ? `${f.idx + 1}차시` : f.kind === 'done' ? `○ ${f.idx + 1}차시` : f.kind === 'part' ? `△ ${f.idx + 1}차시`
        : f.kind === 'end' ? '끝' : f.kind === 'miss' ? '안 적음' : f.kind === 'skip' ? '✕ 못 나감' : '';
      td.classList.toggle('pg-miss', f.kind === 'miss');
      td.classList.toggle('pg-skip', f.kind === 'skip');
      td.classList.toggle('pg-part', f.kind === 'part');
      td.classList.toggle('pg-hasnote', hits.some(({ s }) => noteAt(s.cls, s.slot)));
      td.title = hits.map(({ s, f: x }) => {
        const c = s.cls, nm = `${c.name}${c.subject ? ' ' + c.subject : ''}`;
        if (!x) return nm;
        if (x.kind === 'done') return `${nm} ○ ${x.lesson.t}`;
        if (x.kind === 'plan') return `${nm} 이 시간 예정: ${x.lesson.t}`;
        if (x.kind === 'miss') return `${nm} 진도를 아직 안 적었어요`;
        if (x.kind === 'part') return `${nm} △ ${x.lesson.t} (하다 말았음)`;
        if (x.kind === 'skip') return `${nm} ✕ 진도 못 나감`;
        return `${nm} 모든 차시 끝`;
      }).concat(hits.map(({ s }) => noteAt(s.cls, s.slot)).filter(Boolean).map((t) => `📝 ${t}`)).join('\n');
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
  function unskip(c, slot) { c.skip = (c.skip || []).filter((x) => x !== slot); persist(); render(); }
  function removeLesson(c, l) { c.lessons = c.lessons.filter((x) => x !== l); persist(); render(); }
  window.Progress = {
    classes: () => P.classes, matchCell, splitSeg, nextIdx, addClass, completeAt, writeAt, undoLesson, removeLesson,
    skipSlot, unskip, isSkipped: skipped, mark, setMark, markOf, clearMark, markBar, noteAt, setNote, lastNote, slotLabel,
    openClass: (c) => { open = c.id; editing = null; render(); },
    todayRows, // 오늘 수업과 차시 예정 ('오늘' 화면 ui/today.js)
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
