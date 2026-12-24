// 쿨메신저와 읽음·답장 맞추기 (위젯 화면 쪽)
// - 쪽지 목록에 쿨메신저에서 아직 안 연 쪽지 표시 (reader.js 의 unread)
// - 자세히 보기를 열면 쿨메신저에서도 그 쪽지를 열어 읽음으로 (설정에서 끌 수 있음)
// - 자세히 보기 아래 답장 칸: 쿨메신저 답장창을 열어 글을 넣어 둠. 설정의 '바로 보내기'를 켜면 보내기까지(send.js), 끄면 보내기는 쿨메신저에서 직접 누름.
// panel.js 의 showDetail 이 CoolReply.enhance(box, m) 를 부릅니다.
(function () {
  const { el } = window.TW;
  const api = window.api;
  const syncOn = () => state.settings.coolmsgSyncRead !== false;
  const busy = new Set();

  async function markRead(m, note) {
    if (!m.unread || !m.key || busy.has(m.key)) return;
    busy.add(m.key);
    note.textContent = '쿨메신저에서도 읽음으로 바꾸는 중…';
    try {
      const r = await api.coolMarkRead(pick(m));
      if (r && r.ok) {
        m.unread = false;
        note.textContent = '쿨메신저에서도 읽음으로 바꿨어요.';
        window.CoolMsg?.rerender();
      } else if (r && r.later) note.textContent = '쿨메신저 읽음은 가장 최근 쪽지를 열 때 함께 바꿀게요.';
      else note.textContent = (r && r.error) || '쿨메신저에서 읽음으로 바꾸지 못했어요.';
    } finally { busy.delete(m.key); }
  }
  const pick = (m) => ({ key: m.key, title: m.title || '', sender: m.sender || '', senderId: m.senderId || '', date: m.date || '' });

  async function enhance(box, m, opts = {}) {
    if (!m.key) return;
    const note = el('div', 'cr-note');
    if (m.verify) {
      // 할 일에서 연 쪽지: 다른 PC에서 온 할 일이면 쪽지 번호가 다를 수 있어, 이 PC의 쪽지와 맞을 때만 답장 칸을 둠
      let d = null;
      try { d = await api.coolDetail(m.key); } catch {}
      if (!box.isConnected) return;
      if (!d || !d.ok || !window.CoolRich?.sameMsg(m, d)) {
        note.textContent = '이 PC의 쿨메신저에 없는 쪽지예요. 답장은 이 쪽지를 받은 PC에서 할 수 있어요.';
        box.querySelector('.cd-btns')?.before(note);
        return;
      }
      m = { ...m, title: d.title, date: d.date || m.date };
    }
    const wrap = el('div', 'cr-reply');
    const ta = el('textarea', 'field cr-text');
    const direct = !!window.CoolSend?.isOn();
    ta.placeholder = direct ? '답장 쓰기 (Ctrl+Enter로 보내기, 5초 안에 취소할 수 있어요)' : '답장 쓰기 — 쿨메신저 답장창에 넣어 드려요. 보내기는 쿨메신저에서 눌러 주세요.';
    ta.value = window.CoolSend?.draft(m.key) || '';
    ta.addEventListener('input', () => window.CoolSend?.keepDraft(m.key, ta.value));
    ta.rows = 3;
    const send = el('button', 'small cr-send', direct ? '보내기' : '쿨메신저 답장창에 넣기');
    send.title = 'Ctrl+Enter';
    const go = async () => {
      const text = ta.value.trim();
      if (!text || send.disabled) return;
      const paths = files.get().map((f) => f.path);
      const chk = await api.coolCheckFiles(paths);
      if (chk && chk.error) { note.textContent = chk.error; return; }
      if (direct) {
        const ok = CoolSend.start(m, text, () => api.coolReply(pick(m), text, { send: true, files: paths }), (how) => {
          ta.disabled = send.disabled = false; files.lock(false);
          if (how === 'sent') { ta.value = ''; files.set([]); m.unread = false; window.CoolMsg?.rerender(); }
        });
        if (ok) { ta.disabled = send.disabled = true; files.lock(true); }
        else note.textContent = '앞의 답장을 보내는 중이에요. 끝난 뒤 다시 눌러 주세요.';
        return;
      }
      send.disabled = true; note.textContent = '쿨메신저 답장창을 여는 중… 잠깐 마우스·키보드를 쉬어 주세요.';
      try {
        const r = await api.coolReply(pick(m), text, { files: paths });
        if (r && r.ok) {
          m.unread = false; window.CoolMsg?.rerender();
          note.textContent = r.pasted === false
            ? '답장창을 열었어요. 글은 복사해 두었으니 본문에 Ctrl+V 로 붙여 넣고 보내기를 눌러 주세요.'
            : '쿨메신저 답장창에 넣었어요. 받는 사람과 내용을 보고 보내기를 눌러 주세요.';
          ta.value = ''; files.set([]); window.CoolSend?.keepDraft(m.key, '');
        } else note.textContent = (r && r.error) || '쿨메신저 답장창을 열지 못했어요.';
      } finally { send.disabled = false; }
    };
    send.addEventListener('click', go);
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); go(); } if (e.key !== 'Escape') e.stopPropagation(); // 1·2·3·4 분류 단축키가 글쓰기를 가로채지 않게
    });
    const files = window.CoolFiles.create({ zone: box });
    files.note.classList.add('cr-files');
    wrap.append(ta, window.TW.h('div', { class: 'cr-acts' }, files.btn, send));
    const row = box.querySelector('.cd-btns');
    if (row) row.before(wrap, files.row, files.note, note); else box.append(wrap, files.row, files.note, note);
    if (opts.reply) ta.focus();
    if (m.unread) {
      if (syncOn()) markRead(m, note);
      else {
        const b = el('button', 'link', '쿨메신저에서도 읽음으로');
        b.addEventListener('click', () => { b.remove(); markRead(m, note); });
        note.append(b);
      }
    }
  }

  // 목록 카드에 '안 읽음' 표시
  function decorate(card, m) {
    if (!m.unread) return;
    card.classList.add('unread');
    const dot = el('span', 'cr-dot');
    dot.title = '쿨메신저에서 아직 안 읽은 쪽지';
    card.querySelector('.cm-head')?.prepend(dot);
  }

  // 설정: 쿨메신저 묶음에 한 줄
  function buildSettings() {
    const sec = document.getElementById('coolSettings');
    if (!sec) return;
    const lab = el('label', 'row');
    const cb = el('input'); cb.type = 'checkbox'; cb.id = 'coolSyncRead';
    lab.append(cb, ' 위젯에서 쪽지를 열면 쿨메신저에서도 읽음으로');
    const watch = sec.querySelector('#coolWatch')?.closest('label');
    if (watch) watch.after(lab); else sec.append(lab);
    const lab2 = el('label', 'row');
    const cb2 = el('input'); cb2.type = 'checkbox'; cb2.id = 'coolDirectSend';
    lab2.append(cb2, ' 답장을 위젯에서 바로 보내기 (시험 중)');
    lab.after(lab2);
    cb2.addEventListener('change', () => { state.settings.coolmsgDirectSend = cb2.checked; save('settings'); });
    const fill = () => { cb.checked = syncOn(); cb2.checked = !!window.CoolSend?.isOn(); };
    fill();
    document.getElementById('btnSettings')?.addEventListener('click', fill);
    cb.addEventListener('change', () => { state.settings.coolmsgSyncRead = cb.checked; save('settings'); });
  }
  buildSettings();

  window.CoolReply = { enhance, decorate };
})();
