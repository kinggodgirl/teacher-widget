// 할 일 묶음 제목과 끌어서 순서 바꾸기
// - 할 일·담임·수집함 보기에서 ★ / 지난 일 / 오늘 / 이번 주 / 다음 주 / 나중 / 날짜 없음 으로 나눠 보여 줍니다. 빈 묶음은 안 나옴.
// - 줄 왼쪽 손잡이를 끌면 같은 마감일(★는 ★끼리) 안에서 순서가 바뀝니다. 손잡이에서 ↑↓ 키로도 됩니다.
// - '지난 일'의 "모두 오늘로"는 보이는 지난 일의 마감을 오늘로 옮기고, 잠시 "되돌리기"를 보여 줍니다.
// 순서 규칙은 todo-order.js. gtd/gtd.js 가 목록을 다 그린 뒤 TodoGroups.arrange(보기, li→할 일) 를 부릅니다.
(function () {
  const O = window.TodoOrder;
  const list = document.getElementById('list');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const VIEWS = ['next', 'hr', 'in'];
  const UNDO_MS = 8000;
  let undo = null; // 방금 '모두 오늘로' 옮긴 것: [{ id, due }]
  let undoTimer = null;
  let drag = null;

  const redraw = () => { save('checklist'); renderList(); window.Today?.render(); };

  // ---------- 모두 오늘로 ----------
  function allToday(items) {
    undo = items.map((x) => ({ id: x.id, due: x.due }));
    const today = DueQuick.today();
    items.forEach((x) => { x.due = today; });
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => { undo = null; list.querySelector('.tg-undo')?.remove(); }, UNDO_MS);
    redraw();
  }
  function undoToday() {
    const today = DueQuick.today();
    for (const u of undo || []) {
      const x = state.checklist.find((t) => t.id === u.id);
      if (x && x.due === today) x.due = u.due; // 그 사이 다른 날로 고친 일은 그대로
    }
    undo = null; clearTimeout(undoTimer);
    redraw();
  }

  function head(key, name, items) {
    const li = el('li', `tg-head tg-${key}`);
    const open = items.filter((x) => !x.done);
    li.append(el('b', null, name));
    if (open.length) li.append(el('i', null, String(open.length)));
    const btn = (cls, text, tip, fn) => { const b = el('button', cls, text); b.type = 'button'; b.title = tip; b.addEventListener('click', fn); li.append(b); };
    if (key === 'over' && open.length) btn('gtd-b tg-act', '모두 오늘로', '지난 일의 마감을 모두 오늘로 옮깁니다', () => allToday(open));
    if (key === 'today' && undo) btn('gtd-b tg-act tg-undo', '되돌리기', '방금 오늘로 옮긴 일을 원래 날짜로', undoToday);
    return li;
  }

  // ---------- 끌기 ----------
  // 화면에 보이는 순서대로 저장. 옮긴 일(item)만 순번이 바뀝니다.
  function commit(rows, item) {
    O.place(rows.map((r) => r.item), item);
    save('checklist'); window.Today?.render();
  }
  function grip(li, item, rows) {
    const b = el('button', 'tg-grip');
    b.type = 'button'; b.title = '끌어서 순서 바꾸기 (↑↓ 키도 돼요)';
    b.setAttribute('aria-label', '순서 바꾸기');
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      drag = { li, item, rows, moved: false };
      li.classList.add('tg-drag');
      document.body.classList.add('tg-dragging');
    });
    b.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (!step) return;
      e.preventDefault();
      const i = rows.findIndex((r) => r.li === li);
      const j = i + step;
      if (j < 0 || j >= rows.length) return;
      shift(rows, i, j);
      b.focus();
      commit(rows, item);
    });
    li.prepend(b);
  }
  // rows 와 화면에서 i번째를 j번째로
  function shift(rows, i, j) {
    const target = rows[j].li;
    const [r] = rows.splice(i, 1);
    rows.splice(j, 0, r);
    if (j > i) target.after(r.li); else target.before(r.li);
  }
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const { li, rows } = drag;
    if (!li.isConnected) { endDrag(false); return; } // 끄는 사이 목록이 새로 그려짐
    const i = rows.findIndex((r) => r.li === li);
    const mid = (r) => { const b = r.li.getBoundingClientRect(); return b.top + b.height / 2; };
    let j = i;
    while (j > 0 && e.clientY < mid(rows[j - 1])) j--;
    if (j === i) while (j < rows.length - 1 && e.clientY > mid(rows[j + 1])) j++;
    if (j !== i) { shift(rows, i, j); drag.moved = true; }
  });
  function endDrag(keep) {
    if (!drag) return;
    const { li, item, rows, moved } = drag;
    drag = null;
    li.classList.remove('tg-drag');
    document.body.classList.remove('tg-dragging');
    if (keep && moved) commit(rows, item);
    else if (moved) renderList();
  }
  window.addEventListener('pointerup', () => endDrag(true));
  window.addEventListener('pointercancel', () => endDrag(false));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') endDrag(false); });

  // ---------- 묶음 그리기 ----------
  let drawnDay = '';
  function arrange(view, items) {
    drawnDay = DueQuick.today();
    list.querySelectorAll('.tg-head, .tg-grip').forEach((x) => x.remove());
    if (!VIEWS.includes(view)) return;
    const now = new Date();
    const rows = [...list.children].filter((li) => items.has(li) && !li.hidden).map((li) => ({ li, item: items.get(li) }));
    for (const [key, name] of O.GROUPS) {
      const g = rows.filter((r) => O.group(r.item, now) === key);
      if (g.length) g[0].li.before(head(key, name, g.map((r) => r.item)));
    }
    const buckets = new Map();
    for (const r of rows) { const k = O.bucket(r.item); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(r); }
    for (const b of buckets.values()) if (b.length > 1) for (const r of [...b]) grip(r.li, r.item, b);
  }
  window.TodoGroups = { arrange };

  // 밤을 넘기면 '오늘'이 '지난 일'로 옮겨 가게 다시 그림 (고치는 중이면 다음에)
  setInterval(() => {
    if (drawnDay && drawnDay !== DueQuick.today() && !drag && !list.contains(document.activeElement)) renderList();
  }, 60000);
})();
