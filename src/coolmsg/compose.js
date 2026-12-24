// 새 쪽지 쓰기 (위젯 화면 쪽): 받는 사람·제목·글·파일을 적으면 쿨메신저 새 쪽지 창에 넣습니다.
// 설정의 '바로 보내기'를 켜면 5초 뒤 보내기까지(send.js), 끄면 보내기는 쿨메신저에서 직접 누릅니다.
// 받는 사람은 쪽지를 주고받은 적이 있는 사람 중에서 고릅니다. 쓰던 글은 data.json coolmsgDraft 에 남습니다.
(function () {
  const $ = (s) => document.querySelector(s);
  const { h, debounce } = window.TW;
  const api = window.api;
  const top = $('#coolPanel .cool-top');
  if (!top) return;
  const KEY = 'new'; // send.js 에서 쓰는 이름
  const empty = () => ({ to: [], title: '', text: '', files: [] });
  const draft = () => ({ ...empty(), ...(state.coolmsgDraft || {}) });
  const saveSoon = debounce(() => save('coolmsgDraft'), 500);
  function keep(part) { state.coolmsgDraft = { ...draft(), ...part }; saveSoon(); }

  const extra = (p) => [p.dept, p.id].filter(Boolean).join(' ');
  const label = (p) => `${p.name} ${extra(p)}`.trim();
  const same = (a, b) => (a.id || b.id ? a.id === b.id : label(a) === label(b));
  const whoText = (to) => `${to[0].name} 선생님${to.length > 1 ? ` 외 ${to.length - 1}명` : ''}`;

  function close() { $('#coolNew')?.remove(); }

  async function open() {
    close();
    const d = draft();
    let to = d.to; let people = []; let pick = 0; let sending = window.CoolSend?.busyWith(KEY);
    const direct = !!window.CoolSend?.isOn();

    const chips = h('span', { class: 'cn-chips' });
    const who = h('input', { class: 'cn-who', placeholder: '이름 쓰기', 'aria-label': '받는 사람', autocomplete: 'off' });
    const hits = h('div', { class: 'cn-hits', hidden: true });
    const title = h('input', { class: 'field', placeholder: '제목', 'aria-label': '제목', value: d.title, maxLength: 200, oninput: () => keep({ title: title.value }) });
    const text = h('textarea', { class: 'field cn-text', placeholder: '내용', 'aria-label': '내용', value: d.text, oninput: () => keep({ text: text.value }) });
    const note = h('div', { class: 'cr-note', role: 'status' });
    const go = h('button', { class: 'small cn-go', title: 'Ctrl+Enter', onclick: submit }, direct ? '보내기' : '쿨메신저 창에 넣기');
    const box = h('div', { class: 'cd-box', role: 'dialog', 'aria-label': '새 쪽지' });
    const files = window.CoolFiles.create({ zone: box, files: d.files, onChange: (v) => keep({ files: v }) });
    const clear = h('button', { class: 'small', onclick: () => { state.coolmsgDraft = empty(); save('coolmsgDraft'); open(); } }, '비우기');
    box.append(h('div', { class: 'cd-title' }, '새 쪽지'),
      h('div', { class: 'cn-to field', onclick: (e) => { if (e.target === e.currentTarget) who.focus(); } }, chips, who), hits,
      title, text, files.row, files.note, note,
      h('div', { class: 'cd-btns' }, files.btn, h('span', { class: 'cn-gap' }), clear, h('button', { class: 'small', onclick: close }, '닫기'), go));
    document.body.append(h('div', { id: 'coolNew' }, box));

    function lock(v) { sending = v; for (const x of [who, title, text, go, clear]) x.disabled = v; files.lock(v); drawTo(); }
    function drawTo() {
      chips.replaceChildren(...to.map((p) => h('span', { class: 'sf-file', title: label(p) }, p.name,
        h('button', { type: 'button', disabled: !!sending, 'aria-label': `${p.name} 빼기`, onclick: () => setTo(to.filter((x) => x !== p)) }, '×'))));
    }
    function setTo(v) { to = v; keep({ to }); drawTo(); }
    const found = () => {
      const q = who.value.trim().toLowerCase();
      return q ? people.filter((p) => !to.some((x) => same(x, p)) && label(p).toLowerCase().includes(q)).slice(0, 6) : [];
    };
    function drawHits() {
      const list = found();
      pick = Math.min(pick, Math.max(0, list.length - 1));
      hits.hidden = !who.value.trim();
      hits.replaceChildren(...(list.length ? list.map((p, i) => h('button', { type: 'button', class: i === pick ? 'on' : '', onclick: () => choose(p) }, p.name, h('small', {}, extra(p))))
        : [h('p', {}, '쪽지를 주고받은 적이 있는 사람 중에는 없어요.')]));
    }
    function choose(p) { if (!p) return; setTo([...to, { name: p.name, id: p.id, dept: p.dept }]); who.value = ''; pick = 0; drawHits(); who.focus(); }
    who.addEventListener('input', () => { pick = 0; drawHits(); });
    who.addEventListener('keydown', (e) => {
      if (e.isComposing) return; // 한글 조합 중의 Enter
      const n = found().length;
      if ((e.key === 'Enter' && !e.ctrlKey) || (e.key === ',' && n)) { e.preventDefault(); choose(found()[pick]); }
      else if (e.key === 'ArrowDown' && n) { e.preventDefault(); pick = (pick + 1) % n; drawHits(); }
      else if (e.key === 'ArrowUp' && n) { e.preventDefault(); pick = (pick + n - 1) % n; drawHits(); }
      else if (e.key === 'Backspace' && !who.value && to.length) setTo(to.slice(0, -1));
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); submit(); }
      if (e.key === 'Escape') close();
      e.stopPropagation(); // 분류 단축키(1~6)가 글쓰기를 가로채지 않게
    });

    async function submit() {
      if (sending) return;
      const say = (t, at) => { note.textContent = t; at?.focus(); };
      if (who.value.trim()) return say('받는 사람을 목록에서 골라 주세요.', who);
      if (!to.length) return say('받는 사람을 넣어 주세요.', who);
      if (!text.value.trim()) return say('내용을 써 주세요.', text);
      const chk = await api.coolCheckFiles(files.get().map((f) => f.path));
      if (!chk.ok) return say(chk.error);
      const msg = { to, title: title.value.trim(), text: text.value.trim(), files: chk.files.map((f) => f.path) };
      const sent = () => { state.coolmsgDraft = empty(); save('coolmsgDraft'); };
      if (direct) {
        const ok = CoolSend.start({ key: KEY, who: whoText(to) }, msg.text, () => api.coolCompose(msg, { send: true }), (how) => {
          if (how === 'sent') { sent(); if (box.isConnected) close(); } else if (box.isConnected) lock(false);
        });
        if (ok) { note.textContent = ''; lock(true); } else say('앞의 쪽지를 보내는 중이에요. 끝난 뒤 다시 눌러 주세요.');
        return;
      }
      lock(true); note.textContent = '쿨메신저 새 쪽지 창에 넣는 중… 잠깐 마우스와 키보드를 쉬어 주세요.';
      let r;
      try { r = await api.coolCompose(msg); } catch (e) { r = { ok: false, error: e.message }; }
      lock(false);
      if (r && r.ok && r.pasted !== false) { sent(); close(); } else note.textContent = (r && (r.error || r.why)) || '쿨메신저 새 쪽지 창에 넣지 못했어요.';
    }

    lock(!!sending); drawHits();
    if (!sending) (to.length ? text : who).focus();
    const r = await api.coolPeople();
    if (r && r.ok) people = r.people; else note.textContent = (r && r.error) || '받는 사람 목록을 읽지 못했어요.';
    drawHits();
  }

  top.prepend(h('button', { id: 'coolCompose', class: 'small', title: '새 쪽지 쓰기', onclick: open }, '새 쪽지'));
  window.CoolCompose = { open, close };
})();
