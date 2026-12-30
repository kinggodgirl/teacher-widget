// 밀린 쪽지 한꺼번에 정리 (위젯 화면 쪽): 분류 안 한 쪽지에서 보낼 것을 고르고, AI가 '할 일 · 답할 것 · 읽기만'으로 나눈 것을 보고 처리합니다.
// 나누기만 하고 저절로 옮기지 않습니다. 할 일 추가·답장·넘김은 모두 선생님이 누릅니다. 묻기는 ai/main.js 의 ai:batch
(function () {
  const { h } = window.TW;
  const B = window.AiBatch;
  const C = () => window.CoolMsg;
  const S = () => window.CoolSort;
  const got = new Map(); // 쪽지 번호 → 정리한 것 (위젯을 끌 때까지)
  const GROUPS = [['todo', '내가 할 일'], ['reply', '답할 것'], ['read', '읽기만 할 것']];
  let box = null;
  let chosen = null; // 고르는 화면이면 Set(쪽지 번호), 결과 화면이면 null
  let busy = false;
  let note = '';
  let undo = null; // 방금 옮긴 것 되돌리기 { text, run }

  const openBtn = h('button', { class: 'small ai-batch-open', type: 'button', hidden: true, onclick: open }, '정리'); // 검색 칸 옆의 작은 단추
  const left = () => C().waiting().filter((m) => !got.has(m.key));

  // 쪽지 탭을 다시 그릴 때마다 (sort.js paintViews)
  function sync(show) {
    const n = C()?.waiting().length || 0;
    openBtn.hidden = !show || n < 2;
    openBtn.title = `밀린 쪽지 ${n}개 한꺼번에 정리`;
    if (box && !busy) draw();
  }
  function open() {
    note = ''; undo = null;
    if (!box) {
      box = h('div', { id: 'aiBatch', role: 'dialog', 'aria-label': '밀린 쪽지 정리' });
      document.body.append(box);
      document.addEventListener('keydown', onKey);
    }
    chosen = C().waiting().some((m) => got.has(m.key)) ? null : B.first(left());
    draw();
  }
  function close() { box?.remove(); box = null; document.removeEventListener('keydown', onKey); }
  let detailOpen = false;
  document.addEventListener('keydown', () => { detailOpen = !!document.getElementById('coolDetail'); }, true); // 위에 뜬 쪽지를 Esc로 닫을 때 이 창까지 닫지 않게
  function onKey(e) { if (e.key === 'Escape' && !detailOpen) close(); }

  const head = () => h('div', { class: 'fl-head' }, h('b', null, '밀린 쪽지 정리'), h('button', { class: 'gtd-b', type: 'button', onclick: close }, '닫기'));
  const short = (m) => window.DueDate.suggestTitle(m.title, m.text) || m.title || '(제목 없음)';
  function draw() {
    const top = box.querySelector('.fl-list')?.scrollTop || 0;
    if (chosen) drawPick(); else drawResult();
    box.querySelector('.fl-list').scrollTop = top;
  }

  // ---------- 1) 보낼 쪽지 고르기 ----------
  function drawPick() {
    const rows = left();
    for (const k of chosen) if (!rows.some((m) => m.key === k)) chosen.delete(k); // 그사이 분류한 쪽지
    const n = chosen.size;
    const secret = rows.filter(B.sensitive).length;
    const say = h('div', { class: 'fl-say', role: 'status' }, note);
    const go = h('button', { class: 'gtd-b main', type: 'button', disabled: busy || !n || n > B.MAX, onclick: send }, busy ? '정리하는 중…' : `${n}개 정리하기`);
    box.replaceChildren(head(),
      h('p', { class: 'fl-tip' }, `고른 쪽지의 글을 이름과 전화번호를 가려서 ${window.AiWho.name()}에게 보내요. 완벽하지는 않으니 민감한 쪽지는 빼 주세요.${secret ? ` 민감해 보이는 ${secret}개는 꺼 두었어요.` : ''}`),
      h('div', { class: 'fl-list' }, rows.length ? rows.map((m) => h('label', { class: `fl-item${chosen.has(m.key) ? '' : ' ab-off'}` },
        h('input', { type: 'checkbox', checked: chosen.has(m.key), disabled: busy, onchange: (e) => { if (e.target.checked) chosen.add(m.key); else chosen.delete(m.key); note = ''; draw(); } }),
        h('span', null, short(m), h('small', null, m.sender || '')), B.sensitive(m) ? h('i', null, '민감할 수 있음') : null)) : h('p', { class: 'td-empty' }, '정리할 쪽지가 없어요.')),
      say, h('div', { class: 'fl-foot' }, h('span', null, n > B.MAX ? `한 번에 ${B.MAX}개까지 돼요` : `${rows.length}개 중 ${n}개`),
        got.size && !busy ? h('button', { class: 'gtd-b', type: 'button', onclick: () => { chosen = null; note = ''; draw(); } }, '정리한 것 보기') : null, go));
  }
  async function send() {
    const ms = left().filter((m) => chosen.has(m.key));
    busy = true; note = '쪽지가 많으면 1분 넘게 걸릴 수 있어요. 창을 닫아도 계속해요.'; draw();
    const r = await window.api.ai.batch(ms.map(window.CoolAi.pick)).catch(() => ({ ok: false, error: `${window.AiWho.name()}에게 묻지 못했어요. 다시 눌러 주세요.` }));
    busy = false;
    if (!r.ok || !r.items.length) note = r.ok ? `${window.AiWho.name()}가 알맞은 답을 주지 않았어요. 다시 눌러 주세요.` : r.error;
    else {
      for (const x of r.items) got.set(x.key, x);
      const miss = ms.length - r.items.length;
      note = miss ? `${miss}개는 답이 없어서 남겨 두었어요.` : '';
      chosen = null;
    }
    if (box) draw();
  }

  // ---------- 2) 나눈 것 보고 처리하기 ----------
  function move(ms, to) { // to: 'skip' | 'done'
    const back = to === 'skip' ? S().unskip : S().undone;
    undo = { text: `${ms.length > 1 ? `${ms.length}개를 ` : ''}${to === 'skip' ? '넘겼어요.' : '완료에 남겼어요.'}`, run: () => { undo = null; for (const m of ms) back(m); } };
    for (const m of ms) S()[to](m, { quiet: true }); // 다시 그리기는 sync 로 옴
  }
  function row(m, x) {
    const act = (name, fn, main) => h('button', { class: `gtd-b${main ? ' main' : ''}`, type: 'button', onclick: fn }, name);
    const quick = (opts) => { S().stopNext(); C().quick(m, opts); };
    const pass = act('넘김', () => move([m], 'skip'));
    return h('div', { class: 'ab-row' },
      h('button', { class: 'ab-line', type: 'button', title: '쪽지 보기', onclick: () => C().showDetail(m) }, h('span', null, x.line),
        h('small', null, [m.sender, x.due ? `${window.DueQuick.label(x.due)}까지` : ''].filter(Boolean).join(' · '))),
      h('div', { class: 'ab-acts' },
        x.kind === 'todo' ? act('할 일 추가', () => quick({ ai: x.title ? { title: x.title, tag: x.tag, due: x.due, event: null } : undefined }), true) : null,
        x.kind === 'reply' ? act('답장', () => C().showDetail(m, { reply: true }), true) : null,
        x.meet ? act('일정', () => quick({ kind: 'event' })) : null,
        x.kind === 'reply' ? act('완료', () => move([m], 'done')) : pass));
  }
  function drawResult() {
    const ms = C().waiting().filter((m) => got.has(m.key));
    const rest = left().length;
    const list = GROUPS.map(([kind, name]) => {
      const mine = ms.filter((m) => got.get(m.key).kind === kind);
      if (kind !== 'read') mine.sort((a, b) => (got.get(a.key).due || '9').localeCompare(got.get(b.key).due || '9')); // 급한 것 먼저
      return mine.length ? h('section', { class: 'ab-group' }, h('div', { class: 'ab-name' }, h('b', null, `${name} ${mine.length}`),
        kind === 'read' && mine.length > 1 ? h('button', { class: 'gtd-b', type: 'button', onclick: () => move(mine, 'skip') }, '모두 넘김') : null), mine.map((m) => row(m, got.get(m.key)))) : null;
    }).filter(Boolean);
    box.replaceChildren(head(),
      h('p', { class: 'fl-tip' }, 'AI가 나눈 것이라 틀릴 수 있어요. 줄을 누르면 쪽지가 열려요.'),
      h('div', { class: 'fl-list' }, list.length ? list : h('p', { class: 'td-empty' }, '정리한 쪽지를 모두 처리했어요.')),
      h('div', { class: 'fl-say', role: 'status' }, undo ? [`${undo.text} `, h('button', { class: 'link', type: 'button', onclick: () => undo.run() }, '되돌리기')] : note),
      h('div', { class: 'fl-foot' }, h('span', null, rest ? `아직 정리 안 한 쪽지 ${rest}개` : ''),
        rest ? h('button', { class: 'gtd-b', type: 'button', onclick: () => { chosen = B.first(left()); note = ''; undo = null; draw(); } }, '더 정리하기') : null));
  }

  document.querySelector('#coolRefresh')?.before(openBtn);
  window.CoolBatch = { sync };
})();
