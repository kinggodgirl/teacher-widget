// 메모 탭: 여러 장의 스티커 메모
// - "+ 새 메모"로 몇 장이든 만들고, 장마다 색을 고르고, 📌로 맨 앞에 고정할 수 있어요.
// - 글은 쓰는 대로 자동 저장 (data.json 의 memos 키).
// - 예전 버전의 메모 한 장(data.json 의 memo 글)은 처음 켤 때 첫 번째 스티커로 옮겨집니다.
//   예전 memo 글은 지우지 않고 그대로 둡니다(혹시 옛 버전으로 돌아가도 남아 있게).
(() => {
  const COLORS = {
    yellow: { name: '노랑', bg: '#fff7b1', bar: '#f5e36b' },
    pink: { name: '분홍', bg: '#ffd9e6', bar: '#f7a8c4' },
    green: { name: '초록', bg: '#d8f5c9', bar: '#a8dd8e' },
    blue: { name: '하늘', bg: '#d4ecff', bar: '#9fd0f7' },
    purple: { name: '보라', bg: '#e9dcff', bar: '#c8adf5' },
    gray: { name: '회색', bg: '#ececec', bar: '#cfcfcf' },
  };
  const ORDER = Object.keys(COLORS);
  let M = [];          // [{ id, text, color, pin, at }]
  let paletteFor = null;

  const root = () => document.getElementById('memo');
  const newId = () => Date.now() + Math.floor(Math.random() * 1000);
  const persist = () => window.api.save({ memos: M });
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const saveSoon = debounce(persist, 400);
  const sorted = () => [...M].sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0));
  const when = (iso) => {
    if (!iso) return '';
    const d = new Date(iso), now = new Date();
    const hm = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === now.toDateString() ? `오늘 ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
  };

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

  const grow = (ta) => { ta.style.height = 'auto'; ta.style.height = `${Math.min(Math.max(ta.scrollHeight, 70), 320)}px`; };

  function addNote() {
    const last = M[0]?.color || 'gray';
    const color = ORDER[(ORDER.indexOf(last) + 1) % ORDER.length];
    const n = { id: newId(), text: '', color, at: new Date().toISOString() };
    M.unshift(n);
    persist(); render();
    root().querySelector(`[data-id="${n.id}"] textarea`)?.focus();
  }

  function note(n) {
    const c = COLORS[n.color] || COLORS.yellow;
    const ta = h('textarea', { value: n.text, placeholder: '메모를 적으세요…', spellcheck: false });
    const stamp = h('small', { class: 'mm-when' }, when(n.at));
    ta.addEventListener('input', () => {
      n.text = ta.value; n.at = new Date().toISOString();
      stamp.textContent = when(n.at); grow(ta); saveSoon();
    });
    const card = h('div', { class: `mm-note${n.pin ? ' pin' : ''}`, 'data-id': n.id, style: `--mm-bg:${c.bg};--mm-bar:${c.bar}` });
    const bar = h('div', { class: 'mm-bar' },
      h('button', { class: 'mm-b', title: '색 바꾸기', onclick: () => { paletteFor = paletteFor === n.id ? null : n.id; render(); } }, '🎨'),
      h('button', { class: `mm-b${n.pin ? ' on' : ''}`, title: n.pin ? '고정 풀기' : '맨 앞에 고정', onclick: () => { n.pin = !n.pin; if (!n.pin) delete n.pin; persist(); render(); } }, '📌'),
      h('span', { class: 'mm-sp' }),
      stamp,
      h('button', { class: 'mm-b mm-del', title: '이 메모 지우기', onclick: () => {
        if (n.text.trim() && !confirm('이 메모를 지울까요?')) return;
        M = M.filter((x) => x !== n); persist(); render();
      } }, '✕'));
    card.append(bar);
    if (paletteFor === n.id) {
      card.append(h('div', { class: 'mm-palette' }, ORDER.map((k) => h('button', {
        class: `mm-sw${k === n.color ? ' on' : ''}`, title: COLORS[k].name, style: `background:${COLORS[k].bg};border-color:${COLORS[k].bar}`,
        onclick: () => { n.color = k; paletteFor = null; persist(); render(); },
      }))));
    }
    card.append(ta);
    requestAnimationFrame(() => grow(ta));
    return card;
  }

  function render() {
    const r = root();
    if (!r) return;
    // 쓰고 있던 메모와 커서 위치를 기억했다가 다시 그린 뒤 돌려 놓기
    const a = document.activeElement;
    const focusId = a && a.tagName === 'TEXTAREA' && r.contains(a) ? a.closest('.mm-note')?.dataset.id : null;
    const sel = focusId ? [a.selectionStart, a.selectionEnd] : null;
    r.innerHTML = '';
    r.append(h('div', { class: 'mm-top' },
      h('button', { class: 'small', onclick: addNote }, '+ 새 메모'),
      h('span', { class: 'mm-count' }, M.length ? `${M.length}장` : '')));
    if (!M.length) r.append(h('p', { class: 'mm-empty' }, '"+ 새 메모"를 눌러 스티커 메모를 붙여 보세요.'));
    r.append(h('div', { class: 'mm-board' }, sorted().map(note)));
    if (focusId) {
      const ta = r.querySelector(`[data-id="${focusId}"] textarea`);
      if (ta) { ta.focus(); ta.setSelectionRange(...sel); }
    }
  }

  // ---------- 시작 (예전 메모 옮기기) ----------
  (async () => {
    const saved = await window.api.load();
    if (Array.isArray(saved.memos)) M = saved.memos.filter((x) => x && typeof x === 'object');
    else {
      const old = typeof saved.memo === 'string' ? saved.memo : '';
      M = old.trim() ? [{ id: newId(), text: old, color: 'yellow', at: new Date().toISOString() }] : [];
      if (M.length) persist();
    }
    for (const n of M) { if (!n.id) n.id = newId(); if (typeof n.text !== 'string') n.text = String(n.text || ''); if (!COLORS[n.color]) n.color = 'yellow'; }
    render();
    document.querySelector('#tabs button[data-tab="memo"]')?.addEventListener('click', () => {
      root().querySelectorAll('textarea').forEach(grow);
    });
  })();
  window.Memos = { add: addNote, list: () => M };
})();
