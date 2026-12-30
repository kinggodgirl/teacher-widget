// 쿨메신저 쪽지 분류: 읽고 바로 할 일 · 참고 · 넘김 · 완료 중 하나로 (GTD 방식)
// - 안 정한 쪽지만 모아 보는 '받은 쪽지'가 기본 화면. 분류하면 목록에서 빠져요.
// - 할 일 = 지금처럼 할 일로 추가 (coolmsgAdded), 참고 = ★ 즐겨찾기 (coolmsgFav), 넘김 = 여기서 새로 (coolmsgSort.skip)
// - 담임 = 조종례 때 전할 일. 할 일과 같고 담임 표시(hr)만 더 붙음
// - 일정 = 회의·행사처럼 그 시각에 일어나는 일. 달력의 내 일정(calEvents)으로 넣고 쪽지 key 는 coolmsgEvents 에
// - 완료 = 받자마자 끝낸 일. 나중에 다시 찾아볼 수 있게 내용째 coolmsgDone 에 남김 (쪽지 목록은 최근 40개만 읽으므로)
// - 보낸 사람 규칙: '늘 넘김'이면 그 사람 쪽지는 저절로 넘김, '늘 위로'면 받은 쪽지 맨 위에 표시
// - 마감일이 보이는 쪽지는 급한 정도를 색으로 (지남·오늘 빨강, 3일 안 주황, 7일 안 노랑)
// data.json: coolmsgSort = { skip: [쪽지 key], keep: [규칙이 있어도 넘기지 않을 key], rules: { 보낸사람: { a: 'skip'|'top', name } } }
// data.json: coolmsgDone = [{ key, sender, senderId, title, text, full, date, files, doneAt }] (최근 끝낸 것부터)
// panel.js 의 renderMessages / showDetail 이 window.CoolSort 를 부릅니다.
(function () {
  const $ = (s) => document.querySelector(s);
  const { el } = window.TW;
  const C = () => window.CoolMsg;

  const VIEWS = [
    ['inbox', '받은 쪽지', '아직 분류하지 않은 쪽지'],
    ['todo', '할 일', '할 일로 보낸 쪽지 (마감 가까운 순)'],
    ['event', '일정', '달력에 일정으로 넣은 쪽지'],
    ['ref', '참고', '참고로 둔 쪽지 (★)'],
    ['skip', '넘김', '읽기만 하면 되는 쪽지'],
    ['done', '완료', '바로 끝낸 쪽지 (내용째 보관, 최근 끝낸 순)'],
    ['all', '전체', '모든 쪽지'],
  ];
  let view = localStorage.getItem('coolView') || 'inbox';
  if (!VIEWS.some((v) => v[0] === view) || view === 'ref' || view === 'done') view = 'inbox';
  let counts = {};
  let shown = []; // 지금 화면에 보이는 순서 (자세히 창에서 '다음 쪽지'용)
  let searchMode = false; // 지난 쪽지 검색 결과를 보는 중

  // ---------- 저장 ----------
  function data() {
    const d = state.coolmsgSort || {};
    state.coolmsgSort = { skip: d.skip || [], keep: d.keep || [], rules: d.rules || {} };
    return state.coolmsgSort;
  }
  const keep = (arr) => arr.slice(-5000);
  function store() { save('coolmsgSort'); }

  // 완료한 쪽지 (내용째)
  const DONE_MAX = 1000;
  const doneList = () => state.coolmsgDone || [];
  const isDone = (m) => doneList().some((x) => x.key === m.key);
  function dropDone(key) {
    if (!isDone({ key })) return;
    state.coolmsgDone = doneList().filter((x) => x.key !== key);
    save('coolmsgDone');
  }

  const who = (m) => (m.senderId || m.sender || '').trim();
  const rule = (m) => data().rules[who(m)]?.a || null;
  const isEvent = (m) => (state.coolmsgEvents || []).includes(m.key);
  // 이 쪽지가 어느 갈래인지 (할 일과 일정에 다 넣었으면 할 일)
  function kind(m, added) {
    if (added.has(m.key)) return 'todo';
    if (isEvent(m)) return 'event';
    if (isDone(m)) return 'done';
    if (C().isFav(m)) return 'ref';
    const d = data();
    if (d.skip.includes(m.key)) return 'skip';
    if (rule(m) === 'skip' && !d.keep.includes(m.key)) return 'skip';
    return 'inbox';
  }
  const dueOf = (m) => {
    const info = DueDate.parseDueInfo(`${m.title}\n${m.text}`, m.date);
    return info && info.strong ? info.date : null;
  };
  const dueRank = (m) => { const d = dueOf(m); return d ? DueDate.dday(d).diff : 9999; };

  // ---------- 목록 고르기·줄 세우기 ----------
  // msgs: 지금 보여 줄 쪽지, recent: 갈래 개수를 셀 최근 쪽지 (참고·완료를 볼 때는 msgs 와 다름)
  function arrange(msgs, { added, favOnly, search, recent = msgs }) {
    // 지난 쪽지 검색 결과: 갈래와 상관없이 최근 순 그대로 (갈래 표시는 카드에 붙임)
    searchMode = !!search;
    if (search) { shown = msgs; paintViews(); return msgs; }
    counts = { inbox: 0, todo: 0, event: 0, skip: 0, all: recent.length };
    const k = new Map(recent.map((m) => [m.key, kind(m, added)]));
    for (const v of k.values()) if (v in counts) counts[v]++;
    let out;
    if (favOnly || view === 'done') {
      out = msgs;
    } else if (view === 'all') {
      out = [...msgs].sort((a, b) => (k.get(a.key) === 'skip') - (k.get(b.key) === 'skip') || b.key - a.key);
    } else {
      out = msgs.filter((m) => k.get(m.key) === view);
      if (view === 'inbox') out.sort((a, b) => (rule(b) === 'top') - (rule(a) === 'top') || b.key - a.key);
      if (view === 'todo') out.sort((a, b) => dueRank(a) - dueRank(b) || b.key - a.key);
    }
    shown = out;
    paintViews();
    return out;
  }
  function emptyText(favOnly) {
    if (favOnly) return '참고로 둔 쪽지가 없어요. 쪽지의 ☆ 를 누르면 여기에 모여요.';
    return {
      inbox: '모두 분류했어요 🎉 새 쪽지가 오면 여기에 보여요.',
      todo: '할 일로 보낸 쪽지가 없어요.',
      event: '일정으로 넣은 쪽지가 없어요.',
      skip: '넘긴 쪽지가 없어요.',
      done: '완료로 둔 쪽지가 없어요. 받자마자 끝낸 쪽지에서 완료를 누르면 여기에 남아요.',
      all: '받은 쪽지가 없어요.',
    }[view];
  }

  // ---------- 쪽지 카드 꾸미기 ----------
  function urgency(due) {
    const d = due && DueDate.dday(due);
    if (!d) return null;
    if (d.diff <= 0) return 'u-now';
    if (d.diff <= 3) return 'u-soon';
    if (d.diff <= 7) return 'u-week';
    return null;
  }
  function decorate(card, m, { added, fav, due }) {
    const k = kind(m, new Set(added ? [m.key] : []));
    const r = rule(m);
    if (k === 'skip') card.classList.add('cs-skipped');
    if (r === 'top' && k === 'inbox') card.classList.add('cs-top');
    const u = k !== 'skip' && k !== 'done' && urgency(due);
    if (u) card.classList.add(u);
    const head = card.querySelector('.cm-head');
    if (r === 'top') head.append(el('span', 'cs-tag top', '늘 위로'));
    if (k === 'skip' && r === 'skip' && !data().skip.includes(m.key)) head.append(el('span', 'cs-tag', '자동 넘김'));
    if ((view === 'all' || searchMode) && k !== 'inbox') head.append(el('span', `cs-tag k-${k}`, { todo: '할 일', event: '일정', ref: '참고', skip: '넘김', done: '완료' }[k]));
    // 카드 아랫줄 단추: [+ 할 일] [담임] [일정] [완료] [넘김] (참고는 ☆)
    const acts = el('div', 'cm-acts');
    const add = card.querySelector('.cm-add');
    if (add) acts.append(add);
    if (!added) {
      const b = el('button', 'small cs-hr', '담임');
      b.title = '조종례 때 전할 일로 추가';
      b.addEventListener('click', () => { waiting = null; C().quick(m, { hr: true }); });
      acts.append(b);
    }
    const ev = isEvent(m);
    const be = el('button', `small cs-ev${ev ? ' added' : ''}`, ev ? '✓ 일정' : '일정');
    be.title = ev ? '달력에 넣었어요. 누르면 한 번 더 넣기' : '회의·행사: 날짜·시간·장소를 확인하고 달력에 넣기';
    be.addEventListener('click', () => { waiting = null; C().quick(m, { kind: 'event' }); });
    acts.append(be);
    if (k === 'done') {
      const b = el('button', 'small cs-skip', '↩');
      b.title = '완료 풀기';
      b.addEventListener('click', () => undone(m));
      acts.append(b);
    } else if (!added && !ev) {
      const b = el('button', 'small cs-skip cs-done', '완료');
      b.title = '바로 끝낸 일 (나중에 찾을 수 있게 완료에 보관)';
      b.addEventListener('click', () => done(m));
      acts.append(b);
    }
    if (!fav && !added && !ev && k !== 'done') {
      const b = el('button', 'small cs-skip', k === 'skip' ? '↩' : '넘김');
      b.title = k === 'skip' ? '받은 쪽지로 되돌리기' : '읽기만 하면 끝 (목록에서 빼기)';
      b.addEventListener('click', () => (k === 'skip' ? unskip(m) : skip(m)));
      acts.append(b);
    }
    card.append(acts);
  }

  // ---------- 분류하기 ----------
  function skip(m, { quiet } = {}) {
    const d = data();
    if (!d.skip.includes(m.key)) d.skip = keep([...d.skip, m.key]);
    d.keep = d.keep.filter((x) => x !== m.key);
    dropDone(m.key);
    store(); C().rerender();
    if (!quiet) toast(m);
  }
  function done(m, { quiet } = {}) {
    const wasSkip = data().skip.includes(m.key);
    if (wasSkip) { const d = data(); d.skip = d.skip.filter((x) => x !== m.key); store(); }
    const { key, sender, senderId, title, text, full, date, files } = m;
    state.coolmsgDone = [{ key, sender, senderId, title, text, full, date, files: files || [], doneAt: new Date().toISOString() },
      ...doneList().filter((x) => x.key !== key)].slice(0, DONE_MAX);
    save('coolmsgDone'); C().rerender();
    if (!quiet) toast(m, { text: '완료에 남겼어요.', undo: () => (wasSkip ? skip(m, { quiet: true }) : undone(m)), rule: false });
  }
  function undone(m) { dropDone(m.key); C().rerender(); }
  function unskip(m) {
    const d = data();
    d.skip = d.skip.filter((x) => x !== m.key);
    if (rule(m) === 'skip' && !d.keep.includes(m.key)) d.keep = keep([...d.keep, m.key]);
    store(); C().rerender();
  }
  function setRule(m, a) {
    const d = data(), k = who(m);
    if (!k) return;
    if (a) d.rules[k] = { a, name: m.sender || k }; else delete d.rules[k];
    store(); C().rerender(); paintRules();
  }

  // 넘긴 뒤 잠깐: 되돌리기 · 이 사람은 늘 넘김
  let toastTimer;
  function toast(m, { text = '넘겼어요.', undo: onUndo = () => unskip(m), rule: offerRule = true } = {}) {
    $('#csToast')?.remove();
    clearTimeout(toastTimer);
    const t = el('div'); t.id = 'csToast';
    t.append(el('span', '', text));
    const undo = el('button', 'link', '되돌리기');
    undo.addEventListener('click', () => { t.remove(); onUndo(); });
    t.append(undo);
    if (offerRule && !rule(m) && m.sender) {
      const always = el('button', 'link', `${m.sender} 쪽지는 늘 넘김`);
      always.addEventListener('click', () => { t.remove(); setRule(m, 'skip'); });
      t.append(always);
    }
    $('#coolPanel .cs-views').after(t);
    toastTimer = setTimeout(() => t.remove(), 7000);
  }

  // ---------- 자세히 창: 분류 단추와 보낸 사람 규칙, 1~6 키 ----------
  function nextOf(m) {
    const i = shown.findIndex((x) => x.key === m.key);
    return i >= 0 ? shown[i + 1] || null : null;
  }
  function detail(box, m, close) {
    const added = (state.coolmsgAdded || []).includes(m.key);
    const k = kind(m, new Set(added ? [m.key] : []));
    const next = view === 'inbox' && !searchMode ? nextOf(m) : null;
    const goNext = () => { if (next) setTimeout(() => C().showDetail(next), 0); };
    const row = el('div', 'cs-detail');
    // 아이콘과 숫자 키만 보이고, 이름은 마우스를 올리면 뜸
    const pickBtn = (n, ico, label, tip, on, onclick) => {
      const b = Ico.button(ico, `${n} ${label}`, { tip, cls: `cs-pick${on ? ' on' : ''}`, onclick });
      b.prepend(el('small', '', String(n)));
      row.append(b);
      return b;
    };
    const toTodo = (opts) => { close(); waiting = next ? { key: m.key, next } : null; C().quick(m, opts); };
    const b1 = pickBtn(1, 'todo', '할 일', '할 일로 보내기 (마감일과 함께)', k === 'todo', () => toTodo());
    const b2 = pickBtn(2, 'ref', '참고', '나중에 찾을 수 있게 ★ 참고로 두기', k === 'ref', () => { dropDone(m.key); if (!C().isFav(m)) C().toggleFav(m); else C().rerender(); close(); goNext(); });
    const b3 = pickBtn(3, 'skip', k === 'skip' ? '넘김 풀기' : '넘김', '읽기만 하면 끝', k === 'skip', () => { close(); if (k === 'skip') unskip(m); else { skip(m); goNext(); } });
    // 할 일로 보낸 쪽지는 할 일 목록에서 끝내므로 완료 단추를 두지 않음
    let b4 = null, b5 = null;
    if (k !== 'todo') {
      b4 = pickBtn(4, 'done', k === 'done' ? '완료 풀기' : '완료', '바로 끝낸 일. 나중에 찾을 수 있게 완료에 보관', k === 'done', () => { close(); if (k === 'done') undone(m); else { done(m); goNext(); } });
      b5 = pickBtn(5, 'hr', '담임', '조종례 때 전할 일로 보내기 (마감일과 함께)', false, () => toTodo({ hr: true }));
    }
    const b6 = pickBtn(6, 'event', '일정', '회의·행사: 날짜·시간·장소를 확인하고 달력에 넣기', isEvent(m), () => toTodo({ kind: 'event' }));
    box.querySelector('.cd-foot').append(row);

    // ⋯ 안: 보낸 사람 규칙. 정해 둔 규칙은 이름 옆에 보임
    const r = rule(m);
    if (r) box.querySelector('.cd-who').append(el('span', `cs-tag${r === 'top' ? ' top' : ''}`, r === 'top' ? '늘 위로' : '늘 넘김'));
    const menu = el('div', 'ui-menu cs-menu'); menu.hidden = true;
    menu.append(el('small', '', `${m.sender || '이 사람'} 쪽지는`));
    for (const [a, label] of [['top', '늘 위로'], ['skip', '늘 넘김'], [null, '규칙 없음']]) {
      const b = el('button', 'ui-menu-item', `${r === a ? '✓ ' : ''}${label}`);
      b.addEventListener('click', () => { setRule(m, a); close(); C().showDetail(m); });
      menu.append(b);
    }
    const more = Ico.button('more', '보낸 사람 규칙', { onclick: () => { menu.hidden = !menu.hidden; more.setAttribute('aria-expanded', String(!menu.hidden)); } });
    more.setAttribute('aria-expanded', 'false');
    box.addEventListener('click', (e) => { if (!menu.contains(e.target) && !more.contains(e.target)) { menu.hidden = true; more.setAttribute('aria-expanded', 'false'); } });
    const shut = box.querySelector('.cd-close');
    shut.before(more);
    if (next) shut.before(Ico.button('next', '다음 쪽지', { onclick: () => { close(); goNext(); } }));
    box.querySelector('.cd-head').append(menu);
    const onKey = (e) => {
      if (!document.body.contains(box)) { document.removeEventListener('keydown', onKey); return; }
      if (e.target.closest?.('input, textarea, [contenteditable="true"]')) return;
      const b = { 1: b1, 2: b2, 3: b3, 4: b4, 5: b5, 6: b6 }[e.key];
      if (b) { e.preventDefault(); document.removeEventListener('keydown', onKey); b.click(); }
    };
    document.addEventListener('keydown', onKey);
  }

  // 자세히 창에서 할 일로 보낸 쪽지: 추가 창에서 추가를 누르면 다음 쪽지를 이어서 엶 (panel.js addTodo)
  let waiting = null; // { key, next }
  function afterAdd(key) {
    const w = waiting;
    if (!w || w.key !== Number(key)) return;
    waiting = null;
    if (view === 'inbox' && !searchMode && C().isOpen()) C().showDetail(w.next);
  }

  // 달력에 넣은 뒤 잠깐: 언제로 들어갔는지와 되돌리기 (panel.js addEvent)
  function eventAdded(ev) {
    toast(null, {
      text: `${DueQuick.label(ev.date)}${ev.time ? ` ${ev.time}` : ''} 일정에 넣었어요.`, rule: false,
      undo: () => {
        state.calEvents = (state.calEvents || []).filter((x) => x.id !== ev.id);
        // 같은 쪽지로 넣은 다른 일정이 남아 있으면 분류는 그대로
        if (!state.calEvents.some((x) => x.msgKey === ev.msgKey)) state.coolmsgEvents = (state.coolmsgEvents || []).filter((x) => x !== ev.msgKey);
        save('calEvents'); save('coolmsgEvents');
        C().rerender(); window.Today?.render();
      },
    });
  }

  // ---------- 60개 밖으로 밀린 쪽지 ----------
  // 최근 60개는 그대로, 그보다 오래된 것은 아직 분류 안 한 쪽지만 남깁니다.
  // state.coolmsgFrom = 분류 안 한 가장 오래된 쪽지 번호. 다음에는 여기서부터 읽습니다.
  // 처음에는 그때 보이던 60개부터 세므로, 옛날 쪽지가 한꺼번에 쏟아지지 않습니다.
  const addedSet = () => new Set(state.coolmsgAdded || []);
  function trim(r) {
    const added = addedSet();
    const old = r.messages.slice(60).filter((m) => kind(m, added) === 'inbox');
    r.messages = [...r.messages.slice(0, 60), ...old];
    const last = r.messages[r.messages.length - 1];
    if (last && state.coolmsgFrom !== last.key) { state.coolmsgFrom = last.key; save('coolmsgFrom'); }
  }
  function inbox(msgs) { const added = addedSet(); return msgs.filter((m) => kind(m, added) === 'inbox'); }
  const inboxCount = (msgs) => inbox(msgs).length;

  // ---------- 갈래 단추 ----------
  function setView(v) {
    view = v;
    if (v !== 'ref' && v !== 'done') localStorage.setItem('coolView', v);
    const s = $('#coolSearch');
    if (s && s.value) s.value = ''; // 갈래를 누르면 지난 쪽지 검색은 끝내고 그 갈래로
    $('#csToast')?.remove();
    $('#coolPanel').classList.remove('sent-on', 'people-on'); // '보낸 쪽지'(sent.js)를 보고 있었으면 닫음
    C().setFavOnly(v === 'ref'); // 다시 그림
  }
  function paintViews() {
    const box = $('#coolPanel .cs-views');
    if (!box) return;
    const fav = (state.coolmsgFav || []).length;
    for (const b of box.children) {
      const v = b.dataset.v;
      const on = $('#coolFavOnly').classList.contains('on') ? v === 'ref' : !searchMode && v === view;
      b.classList.toggle('on', on);
      const n = v === 'ref' ? fav : v === 'done' ? doneList().length : counts[v];
      b.querySelector('i').textContent = n ? ` ${n}` : '';
    }
    window.CoolBatch?.sync(view === 'inbox' && !searchMode); // 밀린 쪽지 정리 (ai/batch-ui.js)
  }

  // ---------- 설정: 보낸 사람 규칙 목록 ----------
  function paintRules() {
    const list = $('#csRules');
    if (!list) return;
    list.innerHTML = '';
    const rules = Object.entries(data().rules);
    if (!rules.length) { list.append(el('span', 'cool-help', '아직 없음 (쪽지 자세히 창에서 정해요)')); return; }
    for (const [k, r] of rules) {
      const chip = el('span', `cs-rule ${r.a}`, `${r.name} · ${r.a === 'skip' ? '늘 넘김' : '늘 위로'}`);
      const x = el('button', 'link', '✕');
      x.title = '규칙 지우기';
      x.addEventListener('click', () => { delete data().rules[k]; store(); paintRules(); });
      chip.append(x);
      list.append(chip);
    }
  }

  function build() {
    const top = $('#coolPanel .cool-top');
    if (!top || !window.CoolMsg) return;
    $('#coolFavOnly').hidden = true; // ☆ 단추 대신 '참고' 갈래
    const bar = el('div', 'cs-views');
    for (const [v, label, tip] of VIEWS) {
      const b = el('button', 'small', label);
      b.dataset.v = v; b.title = tip;
      b.append(el('i'));
      b.addEventListener('click', () => setView(v));
      bar.append(b);
    }
    top.after(bar);
    const sec = $('#coolSettings');
    if (sec) {
      const r = el('div', 'row cs-rules-row');
      r.append(el('span', '', '보낸 사람 규칙'));
      const list = el('div'); list.id = 'csRules';
      r.append(list);
      sec.append(r);
      $('#btnSettings').addEventListener('click', paintRules);
    }
    paintViews();
  }

  // 완료 갈래를 볼 때는 최근 쪽지 대신 보관해 둔 쪽지를 보여 줌 (panel.js)
  const stored = () => (view === 'done' ? doneList() : null);

  window.CoolSort = { trim, setView, inbox, inboxCount, skip, unskip, done, undone, afterAdd, eventAdded, stopNext: () => { waiting = null; }, arrange, decorate, detail, emptyText, stored, dropDone, _kind: kind };
  build();
})();
