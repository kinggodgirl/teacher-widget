// 쪽지 자세히 보기를 쿨메신저 원래 모양으로 + 첨부파일 바로 열기 (위젯 화면 쪽)
// panel.js 의 showDetail 이 CoolRich.enhance(box, m) 를 부릅니다. 실패하면 예전 글자 보기 그대로 둡니다.
(function () {
  const { el } = window.TW;
  const api = window.api;
  const fmtSize = (n) => (!n ? '' : n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
  const norm = (s) => String(s || '').replace(/\s+/g, '').slice(0, 40);

  // 다른 PC에서 넘어온 할 일은 쪽지 번호가 이 PC와 다를 수 있어서, 제목·보낸 사람이 맞을 때만 씀
  function sameMsg(m, d) {
    if (!m.verify) return true;
    const senderOk = !m.sender || String(d.sender).startsWith(m.sender);
    const titleOk = !m.title || norm(d.title) === norm(m.title);
    return senderOk && titleOk;
  }

  const openTip = (work) => `${work ? `${work}에 넣은 파일 열기` : '눌러서 열기'} · 오른쪽 단추: 폴더에서 보기`;
  function fileChip(key, f, i, note) {
    const b = el('button', `cd-file${f.found ? '' : ' miss'}`);
    b.append(el('span', '', `📎 ${f.name}`));
    if (f.size) b.append(el('small', '', ` ${fmtSize(f.size)}`));
    b.title = f.found ? openTip(f.work) : '아직 안 받은 파일이에요. 누르면 쿨메신저로 받아서 열어요.';
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      const miss = b.classList.contains('miss');
      note.textContent = miss ? '쿨메신저로 받는 중…' : '';
      b.disabled = true;
      try {
        const r = await api.coolOpenFile(key, i);
        if (r && r.moved) { // 넣은 파일이 그 자리에 없어 폴더를 엶
          note.textContent = `${r.error} `;
          const org = el('button', 'link', '받은 원본 열기');
          org.addEventListener('click', async () => { const x = await api.coolOpenFile(key, i, { original: true }); if (x && !x.ok) showNote(note, key, x); });
          note.append(org);
          return;
        }
        if (r && !r.ok) return showNote(note, key, r);
        if (miss) { b.classList.remove('miss'); b.title = openTip(f.work); note.textContent = '받아서 열었어요.'; }
        if (r && r.warn) note.textContent = r.warn;
      } finally { b.disabled = false; }
    });
    b.addEventListener('contextmenu', async (e) => { e.preventDefault(); const r = await api.coolRevealFile(key, i); if (r && !r.ok) showNote(note, key, r); });
    return b;
  }
  function showNote(note, key, r) {
    note.textContent = r.error || '열지 못했어요.';
    if (r.needDir || r.missing) {
      const pick = el('button', 'link', r.needDir ? '폴더 고르기' : '받은 파일 폴더가 다른가요? 폴더 고르기');
      pick.addEventListener('click', async () => { const x = await api.coolPickFilesDir(); if (x && x.ok) note.textContent = `폴더: ${x.dir} — 다시 눌러 보세요.`; });
      note.append(' ', pick);
    }
  }

  // iframe 안 링크는 기본 브라우저로
  function hookLinks(frame) {
    try {
      const doc = frame.contentDocument;
      if (!doc) return;
      doc.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('a[href]');
        if (!a) return;
        e.preventDefault();
        const href = a.getAttribute('href') || '';
        if (/^(https?:|mailto:)/i.test(href)) api.coolOpenLink(href);
      });
    } catch { /* 같은 출처가 아니면 그냥 둠 */ }
  }

  // 본문(iframe)을 누른 뒤에는 키가 iframe 안에만 들어가므로, 분류 1~6과 Esc를 바깥 창으로 넘김 (sort.js·panel.js 가 받음)
  function hookKeys(frame) {
    frame.contentDocument?.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || !/^([1-6]|Escape)$/.test(e.key)) return;
      e.preventDefault();
      frame.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code, bubbles: true, cancelable: true }));
    });
  }

  async function enhance(box, m) {
    if (!m || !m.key || !api.coolDetail) return;
    let d;
    try { d = await api.coolDetail(m.key); } catch { return; }
    if (!d || !d.ok || !box.isConnected || !sameMsg(m, d)) return;
    const body = box.querySelector('.cd-body');
    if (body && d.rich) {
      const frame = el('iframe', 'cd-frame');
      frame.setAttribute('sandbox', 'allow-same-origin'); // 스크립트는 못 돌게
      frame.srcdoc = d.doc;
      frame.addEventListener('load', () => { hookLinks(frame); hookKeys(frame); });
      body.replaceWith(frame);
    }
    const old = box.querySelector('.cd-files');
    if (d.files.length) {
      const wrap = el('div', 'cd-files rich');
      const note = el('div', 'cd-file-note');
      const items = d.files.map((f, i) => {
        const chip = fileChip(d.key, f, i, note);
        const got = () => { chip.classList.remove('miss'); chip.title = openTip(f.work); };
        return { f, i, chip, got };
      });
      const fail = (r) => showNote(note, d.key, r);
      if (items.length > 1) wrap.append(window.Filing.group({ d, items, note, fail })); // 여러 개면 폴더 하나로 묶음
      else wrap.append(window.Filing.row({ d, ...items[0], note, fail }));
      const frag = document.createDocumentFragment();
      frag.append(wrap, note);
      if (old) old.replaceWith(frag);
      else box.querySelector('.cd-foot')?.before(frag);
    }
    const row = box.querySelector('.cd-btns');
    if (row && api.coolViewer) {
      row.querySelector('.cd-copy').after(Ico.button('big', '크게 보기', { tip: '쿨메신저 쪽지 창처럼 큰 창으로 열기', onclick: () => api.coolViewer(d.key) }));
    }
  }

  window.CoolRich = { enhance, sameMsg };
})();
