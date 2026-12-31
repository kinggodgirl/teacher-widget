// 새 쪽지 쓰기 (위젯 화면 쪽): 받는 사람·제목·글·파일을 적으면 쿨메신저 새 쪽지 창에 넣습니다.
// 설정의 '바로 보내기'를 켜면 5초 뒤 보내기까지(send.js), 끄면 보내기는 쿨메신저에서 직접 누릅니다.
// 받는 사람은 쿨메신저 사람 목록과 마이리스트(people.js)에서 고릅니다. 쓰던 글은 data.json coolmsgDraft 에 남습니다.
(function () {
  const $ = (s) => document.querySelector(s);
  const { h, debounce } = window.TW;
  const api = window.api;
  const foot = $('#coolPanel .cs-foot');
  if (!foot || !api.coolCompose) return;
  const KEY = 'new'; // send.js 에서 쓰는 이름
  const empty = () => ({ to: [], title: '', text: '', files: [] });
  const draft = () => ({ ...empty(), ...(state.coolmsgDraft || {}) });
  const saveSoon = debounce(() => save('coolmsgDraft'), 500);
  function keep(part) { state.coolmsgDraft = { ...draft(), ...part }; saveSoon(); }
  function wipe() { state.coolmsgDraft = empty(); save('coolmsgDraft'); }

  const add = (to, more) => [...to, ...more.filter((p, i) => !to.some((x) => x.id === p.id) && more.findIndex((x) => x.id === p.id) === i).map((p) => ({ id: p.id, name: p.name, dept: p.dept }))];
  const whoText = (to) => `${to[0].name} 선생님${to.length > 1 ? ` 외 ${to.length - 1}명` : ''}`;
  const close = () => $('#coolNew')?.remove();

  // more: 사람 목록에서 고른 사람들, say: 처음에 보일 안내
  async function open(more = [], say = '') {
    close();
    let sending = !!window.CoolSend?.busyWith(KEY);
    if (more.length && !sending) keep({ to: add(draft().to, more) });
    const d = draft(); const direct = !!window.CoolSend?.isOn();
    let to = d.to; let all = { people: [], groups: [] }; let pick = 0;

    const chips = h('span', { class: 'cn-chips' });
    const who = h('input', { class: 'cn-who', placeholder: '받는 사람', 'aria-label': '받는 사람 이름, 부서, 마이리스트 묶음', autocomplete: 'off' });
    const hits = h('div', { class: 'cn-hits', hidden: true });
    const title = h('input', { class: 'field', placeholder: '제목 (비워 두어도 돼요)', 'aria-label': '제목', value: d.title, maxLength: 200, oninput: () => keep({ title: title.value }) });
    const text = h('textarea', { class: 'field cn-text', placeholder: '내용', 'aria-label': '내용', value: d.text, maxLength: 9000, oninput: () => keep({ text: text.value }) });
    const note = h('div', { class: 'cr-note', role: 'status' }, say);
    const go = h('button', { class: 'small cn-go', title: 'Ctrl+Enter', onclick: submit }, direct ? '보내기' : '쿨메신저 창에 넣기');
    const box = h('div', { class: 'cd-box', role: 'dialog', 'aria-label': '새 쪽지' });
    const files = window.CoolFiles.create({ zone: box, files: d.files, onChange: (v) => keep({ files: v }) });
    const clear = h('button', { class: 'small', onclick: () => { wipe(); open(); } }, '비우기');
    box.append(h('div', { class: 'cn-head' }, h('b', { class: 'cd-title' }, '새 쪽지'), window.Ico.button('close', '닫기 (Esc). 쓰던 글은 남아요', { cls: 'ui-iconbtn', onclick: close })),
      h('div', { class: 'cn-to field', onclick: (e) => { if (e.target === e.currentTarget) who.focus(); } }, chips, who), hits,
      title, text, files.row, files.note, note,
      h('div', { class: 'cn-btns' }, files.btn, h('span', { class: 'cn-gap' }), clear, go));
    document.body.append(h('div', { id: 'coolNew' }, box));

    function lock(v) { sending = v; for (const x of [who, title, text, go, clear]) x.disabled = v; files.lock(v); drawTo(); }
    function drawTo() {
      chips.replaceChildren(...to.map((p) => h('span', { class: 'sf-file', title: p.dept }, p.name,
        h('button', { type: 'button', disabled: sending, 'aria-label': `${p.name} 빼기`, onclick: () => setTo(to.filter((x) => x !== p)) }, '×'))));
    }
    function setTo(v) { to = v; keep({ to }); drawTo(); }
    // 묶음은 이름이 맞으면 통째로, 사람은 이름이나 부서로
    const found = () => {
      const q = who.value.trim().toLowerCase();
      if (!q) return [];
      const left = (list) => list.filter((p) => !to.some((x) => x.id === p.id));
      return [
        ...all.groups.filter((g) => g.name.toLowerCase().includes(q) && left(g.people).length).slice(0, 3).map((g) => ({ label: g.name, sub: `마이리스트 ${left(g.people).length}명`, people: left(g.people) })),
        ...left(all.people).filter((p) => `${p.name} ${p.dept}`.toLowerCase().includes(q)).sort((a, b) => b.name.toLowerCase().includes(q) - a.name.toLowerCase().includes(q)).slice(0, 8).map((p) => ({ label: p.name, sub: p.dept, people: [p] })),
      ];
    };
    function drawHits() {
      const list = found();
      pick = Math.min(pick, Math.max(0, list.length - 1));
      hits.hidden = !who.value.trim();
      hits.replaceChildren(...(list.length ? list.map((x, i) => h('button', { type: 'button', class: i === pick ? 'on' : '', onclick: () => choose(x) }, x.label, h('small', null, x.sub)))
        : [h('p', null, '쿨메신저 사람 목록에 없어요.')]));
    }
    function choose(x) { if (!x) return; setTo(add(to, x.people)); who.value = ''; pick = 0; drawHits(); who.focus(); }
    who.addEventListener('input', () => { pick = 0; drawHits(); });
    who.addEventListener('keydown', (e) => {
      if (e.isComposing) return; // 한글 조합 중의 Enter
      const n = found().length;
      if (e.key === 'Enter' && !e.ctrlKey) { e.preventDefault(); choose(found()[pick]); }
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
      if (sending) return;
      const msg = { to: to.map((p) => p.id), title: title.value.trim(), text: text.value.trim(), files: chk.files.map((f) => f.path) };
      if (direct) {
        const ok = CoolSend.start({ key: KEY, who: whoText(to), place: '새 쪽지 창' }, msg.text, () => api.coolCompose(msg, { send: true }), (how) => {
          if (how === 'sent') { wipe(); if (box.isConnected) close(); } else if (box.isConnected) lock(false);
        });
        if (ok) { note.textContent = ''; lock(true); } else say('앞의 쪽지를 보내는 중이에요. 끝난 뒤 다시 눌러 주세요.');
        return;
      }
      lock(true); note.textContent = '쿨메신저 새 쪽지 창에 넣는 중… 잠깐 마우스와 키보드를 쉬어 주세요.';
      let r;
      try { r = await api.coolCompose(msg); } catch (e) { r = { ok: false, error: e.message }; }
      if (box.isConnected) lock(false);
      if (r?.ok && r.pasted && !r.why) { note.textContent = '쿨메신저 새 쪽지 창에 넣었어요. 받는 사람과 내용을 보고 보내기를 눌러 주세요.'; wipe(); }
      else note.textContent = r?.ok ? `다 넣지 못했어요. 열어 둔 쿨메신저 새 쪽지 창을 확인해 주세요. (${r.why})` : r?.error || '쿨메신저 새 쪽지 창에 넣지 못했어요.';
    }

    lock(sending);
    if (!sending) (to.length ? text : who).focus();
    const r = await api.coolPeople();
    if (r?.ok) all = r; else note.textContent = r?.error || '받는 사람 목록을 읽지 못했어요.';
    drawHits();
  }

  foot.prepend(h('button', { class: 'small', type: 'button', onclick: () => open(window.CoolPeople?.take()) }, '새 쪽지 쓰기'));

  // 클로드가 대화에서 써 준 쪽지: 어느 탭에 있든 아래에 한 줄로 알리고, 누르면 새 쪽지에 채움. 이름과 내용은 열어야 보임
  function offer(n) {
    $('#cnOffer')?.remove();
    if (!n) return;
    const label = h('span', null, n > 1 ? `클로드가 쓴 쪽지가 ${n}개 있어요.` : '클로드가 쓴 쪽지가 있어요.');
    const take = async (over) => {
      if (window.CoolSend?.busyWith(KEY)) { label.textContent = '앞의 쪽지를 보내는 중이에요. 끝난 뒤 열어 주세요.'; return; }
      const d = draft();
      if (!over && (d.to.length || d.title || d.text.trim() || d.files.length)) {
        label.textContent = '쓰던 새 쪽지가 있어요. 지우고 클로드가 쓴 쪽지를 열까요?';
        go.replaceWith(h('button', { class: 'small', type: 'button', onclick: () => take(true) }, '지우고 열기'), h('button', { class: 'small', type: 'button', onclick: () => { offer(n); open(); } }, '쓰던 쪽지 보기'));
        return;
      }
      const r = await api.coolHandoffTake();
      if (!r.ok) { label.textContent = r.error; return; }
      state.coolmsgDraft = { ...empty(), ...r.draft }; save('coolmsgDraft');
      offer(r.left);
      open([], r.note || '클로드가 쓴 쪽지예요. 받는 사람과 내용을 확인해 주세요.');
    };
    const go = h('button', { class: 'small', type: 'button', onclick: () => take(false) }, '열기');
    document.body.append(h('div', { id: 'cnOffer', role: 'status' }, label, go));
  }
  api.onCoolHandoff?.(offer);
  api.coolHandoffCount?.().then((n) => offer(Number(n) || 0));

  window.CoolCompose = { open, close };
})();
