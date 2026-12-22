// 쪽지 자세히 보기를 쿨메신저 원래 모양으로 + 첨부파일 바로 열기 (위젯 화면 쪽)
// panel.js 의 showDetail 이 CoolRich.enhance(box, m) 를 부릅니다. 실패하면 예전 글자 보기 그대로 둡니다.
(function () {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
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

  const OPEN_TIP = '눌러서 열기 · 오른쪽 단추: 폴더에서 보기';
  function fileChip(key, f, i, note) {
    const b = el('button', `cd-file${f.found ? '' : ' miss'}`);
    b.append(el('span', '', `📎 ${f.name}`));
    if (f.size) b.append(el('small', '', ` ${fmtSize(f.size)}`));
    b.title = f.found ? OPEN_TIP : '아직 안 받은 파일이에요. 누르면 쿨메신저로 받아서 열어요.';
    b.addEventListener('click', async () => {
      if (b.disabled) return;
      const miss = b.classList.contains('miss');
      note.textContent = miss ? '쿨메신저로 받는 중…' : '';
      b.disabled = true;
      try {
        const r = await api.coolOpenFile(key, i);
        if (r && !r.ok) return showNote(note, key, r);
        if (miss) { b.classList.remove('miss'); b.title = OPEN_TIP; note.textContent = '받아서 열었어요.'; }
        if (r && r.warn) note.textContent = r.warn;
      } finally { b.disabled = false; }
    });
    b.addEventListener('contextmenu', async (e) => { e.preventDefault(); const r = await api.coolRevealFile(key, i); if (r && !r.ok) showNote(note, key, r); });
    return b;
  }
  // 📎 옆 이모지 단추: 누른 폴더에 넣기 (아직 안 받은 파일이면 받아서)
  function slotButtons(key, i, slots, chip, note) {
    const btns = slots.map((s, j) => {
      const b = el('button', 'cd-slot', s.icon);
      b.title = `${s.name} 폴더에 넣기`;
      b.setAttribute('aria-label', b.title);
      b.addEventListener('click', async () => {
        const miss = chip.classList.contains('miss');
        note.textContent = miss ? '쿨메신저로 받는 중…' : '넣는 중…';
        const all = [chip, ...btns]; all.forEach((x) => { x.disabled = true; });
        try {
          const r = await api.coolFileTo(key, i, j);
          if (!r || !r.ok) return showNote(note, key, r || {});
          chip.classList.remove('miss'); chip.title = OPEN_TIP; b.classList.add('done');
          note.textContent = `${s.icon} ${r.where}에 ${r.already ? '이미 있어요' : '넣었어요'}.${r.warn ? ` ${r.warn}` : ''}`;
        } finally { all.forEach((x) => { x.disabled = false; }); }
      });
      return b;
    });
    return btns;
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
      frame.addEventListener('load', () => hookLinks(frame));
      body.replaceWith(frame);
    }
    const old = box.querySelector('.cd-files');
    if (d.files.length) {
      const wrap = el('div', 'cd-files rich');
      const note = el('div', 'cd-file-note');
      d.files.forEach((f, i) => {
        const chip = fileChip(d.key, f, i, note);
        const one = el('span', 'cd-one');
        one.append(chip, ...slotButtons(d.key, i, d.slots || [], chip, note));
        wrap.append(one);
      });
      if (d.files.some((f) => !f.found)) note.textContent = '흐린 파일은 아직 안 받은 파일이에요. 누르면 쿨메신저로 받아서 열어요.';
      const frag = document.createDocumentFragment();
      frag.append(wrap, note);
      if (old) old.replaceWith(frag);
      else box.querySelector('.cd-btns')?.before(frag);
    }
    const row = box.querySelector('.cd-btns');
    if (row && api.coolViewer) {
      const big = el('button', 'small', '크게 보기');
      big.title = '쿨메신저 쪽지 창처럼 큰 창으로 열기';
      big.addEventListener('click', () => api.coolViewer(d.key));
      row.prepend(big);
    }
  }

  window.CoolRich = { enhance, sameMsg };
})();
