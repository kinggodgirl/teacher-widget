// GTD: 수집함 · 한 번에 분류 · 기다리는 중 · 언젠가 · 주간 검토
// - 직접 적은 할 일은 '수집함'(gtd:'in')으로 들어옵니다. 적을 때는 아무것도 묻지 않아요. 마감 기본 '오늘'도 그대로.
// - 수집함 보기에서 줄마다 한 번 눌러 분류: 다음 행동 / 바로 완료 / 기다림 / 언젠가 / 버림
// - 기다림(gtd:'wait', who:'누구')은 확인할 날(due)이 되면 '오늘' 화면에 뜹니다.
// - 언젠가(gtd:'some')는 할 일 목록·오늘 화면에서 빠지고, 주간 검토 때만 훑어요.
// - 주간 검토: 금요일 낮부터, 또는 지난 검토에서 7일이 지나면 오늘 화면에 카드. 수집함 → 기다림 → 언젠가 → 할 일 순서로 넘기기만.
// - 담임(hr:true): 조종례 때 전할 일. '담임' 보기에서 그것만 모아 봅니다. 그 보기에서 적으면 바로 담임 표시.
// - 완료 보관: 체크한 일은 잠깐 뒤 목록에서 빠져 '완료한 일' 보기로 갑니다(doneAt: 끝낸 시각, 0=예전에 끝내 모름).
//   별표(★) 일은 자주 하는 일이라 목록에 남고, 다음 날 체크가 저절로 풀립니다.
// renderer.js 의 renderList 가 Gtd.decorate(li, item) 를 부릅니다. 값: 할 일의 gtd·who·hr·doneAt, data.json 의 gtdReview { last, first }
(function () {
  const $ = (s) => document.querySelector(s);
  const { el, iso: ymd } = window.TW;
  const todayStr = () => ymd(new Date());

  const VIEWS = [
    ['next', '할 일', '지금 할 수 있는 일 (수집함 포함)'],
    ['hr', '담임', '조종례 때 전할 일만 모아 봅니다'],
    ['in', '수집함', '아직 분류하지 않은 것'],
    ['wait', '기다림', '남에게 넘기고 답을 기다리는 일'],
    ['some', '언젠가', '지금은 안 하지만 잊고 싶지 않은 일'],
  ];
  let view = 'next';
  const opened = new Set(); // '할 일' 보기에서 분류 줄을 펼친 항목 id
  let asking = null; // '기다림'을 눌러 누구에게인지 묻는 중인 항목 id

  const kind = (it) => (it.gtd === 'in' || it.gtd === 'wait' || it.gtd === 'some' ? it.gtd : 'next');
  const archived = (it) => !!it.done && !it.fav; // 완료 보관함에 있는 일
  const just = new Set(); // 방금 체크해서 잠깐 목록에 남겨 둔 항목 (바로 다시 풀 수 있게)
  function inView(it, v = view) {
    if (v === 'done') return archived(it);
    if (archived(it) && !just.has(it)) return false;
    if (v === 'hr') return !!it.hr;
    return v === 'next' ? kind(it) === 'next' || kind(it) === 'in' : kind(it) === v;
  }
  const count = (k) => (state.checklist || []).filter((x) => !x.done && (k === 'hr' ? x.hr : kind(x) === k)).length;
  const doneCount = () => (state.checklist || []).filter(archived).length;
  // 오늘 화면에 보일 일인가: 언젠가는 빼고, 기다림은 확인할 날이 됐을 때만
  function actionable(it, today = todayStr()) {
    const k = kind(it);
    if (k === 'some') return false;
    if (k === 'wait') return !it.due || it.due <= today;
    return true;
  }

  // ---------- 위쪽 보기 단추 ----------
  const bar = el('div', 'gtd-views');
  const reviewBar = el('div', 'gtd-review');
  reviewBar.hidden = true;
  const empty = el('p', 'gtd-empty');
  const list = $('#list');
  list.before(reviewBar, bar);
  list.after(empty);
  // '완료한 항목 지우기' 옆에 주간 검토를 언제든 시작하는 단추
  const reviewLink = el('button', 'link gtd-review-link', '주간 검토');
  reviewLink.type = 'button';
  reviewLink.addEventListener('click', () => startReview());
  $('#clearDone').before(reviewLink);
  // 이어진 할 일을 클로드 같은 AI에게 보여 줄 글로 (flow/flow-ui.js)
  const flowLink = el('button', 'link', '흐름 내보내기');
  flowLink.type = 'button';
  flowLink.addEventListener('click', () => window.Flow.openExport());
  $('#clearDone').before(flowLink);
  // 완료 보관함 열기 / 닫기
  const doneLink = el('button', 'link gtd-done-link', '');
  doneLink.type = 'button';
  doneLink.addEventListener('click', () => setView(view === 'done' ? 'next' : 'done'));
  $('#clearDone').before(doneLink);
  // '보관함 비우기'는 실수로 눌러도 바로 지우지 않게 한 번 더 누르게 합니다 (지우는 건 renderer.js)
  let sure = false;
  $('#clearDone').addEventListener('click', (e) => {
    if (sure) { sure = false; return; }
    e.stopImmediatePropagation();
    sure = true;
    $('#clearDone').textContent = '한 번 더 누르면 흐름 기록까지 지워요';
    setTimeout(() => { sure = false; afterRender(); }, 3000);
  }, true);
  // '담임' 보기에서 적은 일은 바로 담임 표시 (renderer.js 가 먼저 목록에 넣음)
  $('#addForm').addEventListener('submit', () => {
    if (view !== 'hr') return;
    const it = state.checklist.at(-1);
    if (it && !it.hr) { it.hr = true; save('checklist'); renderList(); }
  });
  function drawBar() {
    bar.replaceChildren(...VIEWS.map(([k, name, tip]) => {
      const n = k === 'next' ? 0 : count(k);
      const b = el('button', view === k ? 'on' : '', name);
      b.type = 'button'; b.title = tip;
      if (n) b.append(el('i', k === 'in' ? 'hot' : '', String(n)));
      b.addEventListener('click', () => setView(k));
      return b;
    }));
  }
  function setView(k) { view = k; asking = null; window.Flow.ask(null); renderList(); }

  // ---------- 분류 ----------
  function set(it, k) {
    if (k === 'next') { delete it.gtd; delete it.who; }
    else { it.gtd = k; if (k !== 'wait') delete it.who; }
    opened.delete(it.id); asking = null;
    save('checklist'); renderList(); window.Today?.render();
  }
  // 확인할 날 기본값: 사흘 뒤, 주말이면 월요일
  function checkDay() {
    const d = new Date(); d.setDate(d.getDate() + 3);
    if (d.getDay() === 6) d.setDate(d.getDate() + 2);
    if (d.getDay() === 0) d.setDate(d.getDate() + 1);
    return ymd(d);
  }
  function askWho(li, it) {
    const box = el('form', 'gtd-ask');
    const who = el('input', 'field');
    who.placeholder = '누구에게 넘겼나요? (예: 교무부장)'; who.value = it.who || it.from || ''; who.autocomplete = 'off';
    let due = it.gtd === 'wait' && it.due ? it.due : checkDay();
    const cap = el('small', null, '');
    const show = () => { cap.textContent = due ? `${window.DueQuick ? DueQuick.label(due) : due}에 확인` : '확인할 날 없음'; };
    const ok = el('button', 'gtd-b main', '기다림으로');
    ok.type = 'submit';
    const head = el('div', 'gtd-ask-row');
    head.append(who, ok);
    box.append(head);
    if (window.DueQuick) box.append(DueQuick.build({ value: due, onPick: (v) => { due = v; show(); } }));
    box.append(cap); show();
    box.addEventListener('submit', (e) => {
      e.preventDefault();
      it.who = who.value.trim().slice(0, 40);
      if (!it.who) delete it.who;
      if (due) it.due = due; else delete it.due;
      set(it, 'wait');
    });
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { asking = null; renderList(); } });
    li.append(box);
    setTimeout(() => who.focus(), 0);
  }
  function actions(li, it) {
    const k = kind(it);
    const row = el('div', 'gtd-acts');
    const add = (text, tip, fn, cls) => {
      const b = el('button', `gtd-b${cls ? ' ' + cls : ''}`, text);
      b.type = 'button'; b.title = tip; b.addEventListener('click', fn);
      row.append(b);
    };
    if (k !== 'next') add('다음 행동', '할 일 목록에 둡니다', () => set(it, 'next'), k === 'in' ? 'main' : '');
    if (k === 'in') add('바로 완료', '2분 안에 끝나는 일이면 지금 하고 체크', () => { it.done = true; delete it.gtd; save('checklist'); renderList(); window.Today?.render(); window.DoneReply?.offer(it); });
    if (k !== 'wait') add('기다림', '남에게 넘기고 답을 기다립니다', () => { asking = it.id; window.Flow.ask(null); renderList(); });
    else add('고치기', '누구에게·확인할 날 바꾸기', () => { asking = it.id; window.Flow.ask(null); renderList(); });
    if (k !== 'some') add('언젠가', '지금은 안 하지만 남겨 둡니다', () => set(it, 'some'));
    add(it.hr ? '담임 빼기' : '담임', '조종례 때 전할 일로 표시합니다', () => toggleHr(it), it.hr ? 'on' : '');
    add(it.next ? '다음 할 일 고치기' : '다음 할 일', '이 일을 끝내면 할 일을 미리 적어 둡니다', () => { asking = null; window.Flow.ask(it); renderList(); });
    if (k === 'in' || k === 'some') add('버림', '목록에서 지웁니다', () => { state.checklist = state.checklist.filter((x) => x !== it); save('checklist'); renderList(); window.Today?.render(); }, 'drop');
    li.append(row);
  }

  function toggleHr(it) {
    if (it.hr) delete it.hr; else it.hr = true;
    opened.delete(it.id);
    save('checklist'); renderList();
  }

  // ---------- 완료 보관 ----------
  let ready = false; // 자료를 다 읽은 뒤에만 끝낸 시각을 적습니다 (예전에 끝낸 일은 0)
  let dirty = false;
  // 끝낸 시각 적기·지우기, 별표 일은 다음 날 체크 풀기. 오늘 화면·달력·폰에서 체크한 것도 여기서 잡힙니다.
  function stamp(it) {
    if (!ready) return;
    if (it.done && it.doneAt == null) { it.doneAt = Date.now(); dirty = true; }
    else if (!it.done && it.doneAt != null) { delete it.doneAt; dirty = true; }
    if (it.fav && it.done && it.doneAt && ymd(new Date(it.doneAt)) < todayStr()) { it.done = false; delete it.doneAt; window.Flow.rearm(state.checklist, it); dirty = true; }
  }
  const items = new Map(); // li → 할 일 (완료 보기에서 날짜순으로 다시 늘어놓을 때)
  function dayLabel(t) {
    if (!t) return '예전에 끝낸 일';
    const d = new Date(t); const n = daysSince(d.toISOString());
    if (n === 0) return '오늘';
    if (n === 1) return '어제';
    return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`;
  }
  function arrangeDone() {
    const rows = [...items].filter(([li]) => !li.hidden).sort((a, b) => (b[1].doneAt || 0) - (a[1].doneAt || 0));
    let last = null;
    for (const [li, it] of rows) {
      const label = dayLabel(it.doneAt);
      if (label !== last) { list.append(el('li', 'gtd-day', label)); last = label; }
      list.append(li);
    }
  }

  // ---------- 할 일 줄 꾸미기 ----------
  let after = false;
  function decorate(li, it) {
    stamp(it);
    items.set(li, it);
    const cb = li.querySelector('input[type=checkbox]');
    if (cb && cb.checked !== !!it.done) { cb.checked = !!it.done; li.classList.toggle('done', !!it.done); } // 별표 일 체크가 방금 풀렸을 때
    cb?.addEventListener('change', () => {
      if (cb.checked) {
        // 바로 사라지면 놀라니 잠깐 줄을 그어 보여 준 뒤 완료 보관함으로
        it.doneAt = Date.now(); just.add(it);
        setTimeout(() => { if (just.delete(it)) { renderList(); window.Today?.render(); } }, 1500);
      } else { delete it.doneAt; just.delete(it); if (view === 'done') setTimeout(renderList, 300); }
      save('checklist');
      if (window.Flow.sync()) renderList(); // 미리 적어 둔 다음 할 일 꺼내기·도로 넣기
      window.DoneReply?.offer(it); // 다음 할 일 적기, 쪽지로 받은 일이면 답장하기
    });
    const k = kind(it);
    if (!inView(it)) li.hidden = true;
    li.classList.add(`gtd-${k}`);
    const del = li.querySelector('.del');
    if (k === 'wait') {
      const w = el('small', 'gtd-who', `⏳ ${it.who || '기다림'}`);
      w.title = '답을 기다리는 일';
      li.insertBefore(w, li.querySelector('small.from') || li.querySelector('.due') || del);
    }
    if (it.hr) {
      const t = el('small', 'gtd-hr', '담임');
      t.title = '조종례 때 전할 일';
      li.insertBefore(t, li.querySelector('small.from') || li.querySelector('.due') || del);
    }
    if (view === 'next' && !it.done) {
      const more = el('button', `gtd-more${k === 'in' ? ' in' : ''}`, k === 'in' ? '분류' : '⋯');
      more.type = 'button';
      more.title = k === 'in' ? '수집함에 있는 일이에요. 눌러서 분류' : '기다림, 언젠가, 담임 표시';
      more.addEventListener('click', () => { if (opened.has(it.id)) opened.delete(it.id); else opened.add(it.id); asking = null; renderList(); });
      li.insertBefore(more, del);
    }
    if (!li.hidden && !it.done) {
      if (asking === it.id) askWho(li, it);
      else if ((view !== 'next' && view !== 'hr') || opened.has(it.id)) actions(li, it);
    }
    window.Flow.decorate(li, it, opened.has(it.id) || (view !== 'next' && view !== 'hr')); // 앞·다음 할 일
    if (!after) { after = true; queueMicrotask(() => { after = false; afterRender(); }); }
  }
  const EMPTY = {
    next: '',
    in: '수집함이 비었어요 👍 새로 적은 할 일이 여기 모여요.',
    wait: '기다리는 일이 없어요. 할 일의 ⋯ › 기다림으로 넘긴 일을 적어 두세요.',
    some: '언젠가 할 일이 없어요.',
    hr: '담임 일이 없어요. 여기서 적거나, 할 일의 ⋯ › 담임을 누르면 모여요.',
    done: '아직 완료한 일이 없어요. 체크한 일이 여기 날짜별로 모여요.',
  };
  function afterRender() {
    if (dirty) { dirty = false; save('checklist'); }
    for (const li of items.keys()) if (!li.isConnected) items.delete(li);
    if (view === 'done') arrangeDone();
    window.TodoGroups?.arrange(view, items); // 지난 일·오늘·이번 주 … 묶음 (todo-groups.js)
    drawBar();
    const shown = (state.checklist || []).some((x) => inView(x));
    empty.textContent = shown ? '' : EMPTY[view];
    empty.hidden = shown || !EMPTY[view];
    list.classList.toggle('gtd-none', !shown);
    list.classList.toggle('gtd-archive', view === 'done');
    $('#clearDone').parentElement.hidden = view !== 'next' && view !== 'done';
    $('#clearDone').hidden = view !== 'done' || !shown;
    if (!sure) $('#clearDone').textContent = '보관함 비우기';
    const n = doneCount();
    doneLink.textContent = view === 'done' ? '‹ 할 일로' : `완료한 일 ${n}`;
    doneLink.hidden = view === 'next' && !n;
    reviewLink.textContent = `주간 검토 (${lastText()})`;
    reviewLink.hidden = step >= 0 || view === 'done';
    drawReview();
  }

  // ---------- 주간 검토 ----------
  const STEPS = [
    ['in', '수집함 비우기', '하나씩 분류해서 수집함을 비워요.'],
    ['wait', '기다리는 일 확인', '답이 왔으면 체크, 안 왔으면 다시 물어봐요.'],
    ['some', '언젠가 훑어보기', '이제 할 일이면 다음 행동으로, 필요 없으면 버려요.'],
    ['next', '할 일 훑어보기', '끝난 일은 체크하고, 지난 마감은 날짜를 다시 잡아요.'],
  ];
  let step = -1;
  const review = () => state.gtdReview || {};
  function daysSince(isoStr) {
    if (!isoStr) return null;
    const a = new Date(isoStr); const b = new Date();
    return Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }
  // 오늘 화면에 검토 카드를 띄울 때인가
  function reviewDue(now = new Date()) {
    const r = review();
    const since = daysSince(r.last || r.first);
    if (since == null) return false;
    if (r.last && since === 0) return false;
    const weekend = now.getDay() === 6 || now.getDay() === 0 || (now.getDay() === 5 && now.getHours() >= 12);
    return since >= 7 || (weekend && since >= 3);
  }
  function startReview() {
    step = 0;
    document.querySelector('#tabs button[data-tab="checklist"]')?.click();
    setView(STEPS[0][0]);
  }
  function stopReview(done) {
    step = -1;
    if (done) { state.gtdReview = { ...review(), last: new Date().toISOString() }; save('gtdReview'); }
    setView('next');
    window.Today?.render();
  }
  function drawReview() {
    reviewBar.hidden = step < 0;
    if (step < 0) return;
    const [, name, tip] = STEPS[step];
    const last = step === STEPS.length - 1;
    const next = el('button', 'gtd-b main', last ? '검토 끝 ✓' : '다음 ›');
    next.type = 'button';
    next.addEventListener('click', () => { if (last) stopReview(true); else { step += 1; setView(STEPS[step][0]); } });
    const quit = el('button', 'gtd-b', '그만');
    quit.type = 'button'; quit.title = '검토를 끝내지 않고 닫기';
    quit.addEventListener('click', () => stopReview(false));
    const text = el('div', 'gtd-review-t');
    text.append(el('b', null, `주간 검토 ${step + 1}/${STEPS.length} · ${name}`), el('small', null, tip));
    const flow = el('button', 'gtd-b', '흐름 내보내기');
    flow.type = 'button'; flow.title = '이번에 한 일을 AI와 함께 점검할 글로 만들기';
    flow.addEventListener('click', () => window.Flow.openExport());
    reviewBar.replaceChildren(text, ...(last ? [flow] : []), quit, next);
  }
  function lastText() {
    const r = review();
    const d = daysSince(r.last);
    return d == null ? '아직 한 적 없음' : d === 0 ? '오늘 함' : `마지막 ${d}일 전`;
  }

  window.Gtd = { decorate, kind, actionable, count, setView, archived, reviewDue, startReview, lastText, checkDay };

  (async () => {
    await window.api.load();
    setTimeout(() => {
      // 처음 쓰는 날을 적어 두고, 그날부터 7일 뒤에 첫 검토를 권합니다
      if (!state.gtdReview) { state.gtdReview = { first: new Date().toISOString() }; save('gtdReview'); }
      // 이 기능 전에 끝낸 일은 언제 끝냈는지 모르니 0 으로 적어 둡니다
      for (const x of state.checklist || []) if (x.done && x.doneAt == null) { x.doneAt = 0; dirty = true; }
      ready = true;
      renderList();
    }, 60);
  })();
  renderList();
})();
