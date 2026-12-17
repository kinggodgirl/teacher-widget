// 할 일에 관련 파일·링크 붙이기
// - 할 일 줄의 🔗 버튼 → 아래에 목록이 펼쳐짐. 파일 주소나 웹 주소를 붙여 넣거나 📂로 고르기
// - 탐색기에서 파일을 할 일 줄 위로 끌어다 놓아도 붙음
// - 목록의 이름을 누르면 그 파일(한글·엑셀·PDF…)이나 웹 페이지가 열림
// renderer.js 의 renderList 가 TodoLinks.decorate(li, item) 를 부릅니다. 값은 할 일의 links: [문자열]
(function () {
  const api = window.api;
  const MAX = 20;
  const opened = new Set(); // 목록을 펼친 할 일 id (다시 그려도 펼친 채로)
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const clean = (s) => String(s || '').trim().replace(/^["']|["']$/g, '').trim();
  const isWeb = (s) => /^https?:\/\//i.test(s);
  const looksLikeLink = (s) => isWeb(s) || /^file:\/\//i.test(s) || /^[a-zA-Z]:[\\/]/.test(s) || /^\\\\[^\\]/.test(s);
  function label(s) {
    if (isWeb(s)) { try { const u = new URL(s); return `🌐 ${u.host}${u.pathname.length > 1 ? u.pathname : ''}`; } catch { return `🌐 ${s}`; } }
    const name = s.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || s;
    return `${/\.[a-z0-9]{1,5}$/i.test(name) ? '📄' : '📁'} ${name}`;
  }
  function add(item, list) {
    const now = item.links || [];
    const more = list.map(clean).filter((s) => s && s.length <= 500 && !now.includes(s));
    if (!more.length) return false;
    item.links = [...now, ...more].slice(0, MAX);
    opened.add(item.id);
    save('checklist'); renderList();
    return true;
  }
  function remove(item, s) {
    item.links = (item.links || []).filter((x) => x !== s);
    if (!item.links.length) delete item.links;
    save('checklist'); renderList();
  }

  function box(item) {
    const b = el('li', 'links-box');
    for (const s of item.links || []) {
      const row = el('div', 'lk-row');
      const a = el('button', 'lk-open', label(s));
      a.title = `${s}\n눌러서 열기`;
      const msg = el('small', 'lk-err');
      a.addEventListener('click', async () => {
        const r = await api.links.open(s);
        msg.textContent = r && !r.ok ? r.error : '';
      });
      row.append(a);
      if (!isWeb(s)) {
        const f = el('button', 'lk-mini', '📁'); f.title = '들어 있는 폴더 열기';
        f.addEventListener('click', () => api.links.reveal(s));
        row.append(f);
      }
      const x = el('button', 'lk-mini', '✕'); x.title = '이 링크 빼기';
      x.addEventListener('click', () => remove(item, s));
      row.append(x, msg);
      b.append(row);
    }
    const form = el('form', 'lk-add');
    const inp = el('input', 'field'); inp.placeholder = '파일 주소나 웹 주소 붙여넣기';
    const pick = el('button', 'small', '📂'); pick.type = 'button'; pick.title = '파일 고르기';
    pick.addEventListener('click', async () => add(item, await api.links.pick()));
    form.append(inp, pick);
    form.addEventListener('submit', (e) => { e.preventDefault(); if (!add(item, [inp.value])) inp.select(); });
    b.append(form, el('small', 'lk-help', '탐색기에서 파일을 이 할 일 위로 끌어다 놓아도 돼요. (주소 복사: 파일을 Shift+오른쪽 클릭 → "경로로 복사")'));
    return b;
  }

  function decorate(li, item) {
    const n = (item.links || []).length;
    const btn = el('button', `links ${n ? '' : 'none'}`, n ? `🔗${n > 1 ? n : ''}` : '🔗');
    btn.title = n ? `관련 파일·링크 ${n}개 · 눌러서 보기` : '관련 파일·링크 붙이기';
    btn.addEventListener('click', () => {
      if (opened.has(item.id)) opened.delete(item.id); else opened.add(item.id);
      renderList();
    });
    li.insertBefore(btn, li.querySelector('.del'));
    // 파일·주소를 이 할 일 위에 끌어다 놓기
    li.addEventListener('dragover', (e) => {
      const t = [...e.dataTransfer.types];
      if (!t.includes('Files') && !t.includes('text/uri-list')) return;
      e.preventDefault(); e.stopPropagation();
      e.dataTransfer.dropEffect = 'link';
      li.classList.add('link-drop');
    });
    li.addEventListener('dragleave', () => li.classList.remove('link-drop'));
    li.addEventListener('drop', (e) => {
      li.classList.remove('link-drop');
      const files = [...e.dataTransfer.files].map((f) => api.links.pathForFile(f)).filter(Boolean);
      const text = clean(e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'));
      const list = files.length ? files : looksLikeLink(text) && !text.includes('\n') ? [text] : [];
      if (!list.length) return; // 그냥 글이면 원래대로 '할 일로 추가'
      e.preventDefault(); e.stopPropagation();
      document.body.classList.remove('drop-hint');
      add(item, list);
    });
    if (opened.has(item.id)) {
      // renderList 가 li 를 붙인 뒤에 목록을 그 아래에 둠
      queueMicrotask(() => { if (li.parentNode) li.after(box(item)); });
    }
  }

  window.TodoLinks = { decorate };
})();
