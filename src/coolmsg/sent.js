// 보낸 쪽지에서 '답을 기다리는 일' 만들기
// 쪽지 탭 맨 아래의 '보낸 쪽지'를 누르면 최근에 보낸 쪽지가 나오고(다시 누르면 받은 쪽지로), '기다림'을 누르면
// 받는 사람과 확인할 날(사흘 뒤, 주말이면 월요일)이 채워진 기다림 할 일이 됩니다. 할 일의 sentKey 로 이미 넣었는지 압니다.
// 읽기: main.js 의 coolmsg:sent (reader.js readSent)
(function () {
  const $ = (s) => document.querySelector(s);
  const { el } = window.TW;
  const panel = $('#coolPanel'); const bar = panel?.querySelector('.cs-views');
  if (!bar || !window.api.coolSent) return;
  let last = null;
  const btn = el('button', 'small cs-sent');
  btn.append(el('span', 'to-sent', '보낸 쪽지 보기'), el('span', 'to-recv', '받은 쪽지로 돌아가기')); // 어느 쪽이 보일지는 sent-on 으로 (ui.css)
  const box = el('div'); box.id = 'coolSent';
  const foot = el('div', 'cs-foot'); foot.append(btn);
  panel.append(box, foot);

  const on = () => panel.classList.contains('sent-on');
  async function open() {
    panel.classList.remove('people-on'); panel.classList.add('sent-on');
    $('#csToast')?.remove();
    box.replaceChildren(el('p', 'cool-empty', '쪽지를 읽는 중…'));
    last = await window.api.coolSent();
    draw();
  }
  btn.addEventListener('click', () => { if (on()) panel.classList.remove('sent-on'); else open(); document.querySelector('main').scrollTop = 0; });
  bar.addEventListener('click', (e) => { if (e.target.closest('button')) panel.classList.remove('sent-on'); });
  $('#coolRefresh').addEventListener('click', () => { if (on()) open(); });
  $('#coolSearch').addEventListener('input', () => { if (on()) draw(); });

  const whoText = (m) => (!m.to.length ? '받는 사람 모름' : m.to.length > 1 ? `${m.to[0]} 외 ${m.to.length - 1}명` : m.to[0]);
  const todoOf = (m) => (state.checklist || []).find((x) => x.sentKey === m.key);
  function changed() { save('checklist'); renderList(); window.Today?.render(); draw(); }
  function wait(m) {
    const note = (m.full || m.text || '').slice(0, 2000);
    state.checklist.push({
      id: Date.now(), text: TodoTag.add((DueDate.suggestTitle(m.title, m.text) || m.title || '보낸 쪽지').slice(0, 290), { msg: true }), done: false,
      gtd: 'wait', who: whoText(m).slice(0, 40), due: Gtd.checkDay(), ...(note ? { note } : {}), sentKey: m.key,
    });
    changed();
  }
  function draw() {
    if (!last) return;
    if (!last.ok) { box.replaceChildren(el('p', 'cool-empty', last.error)); return; }
    const q = $('#coolSearch').value.trim().toLowerCase();
    const list = last.messages.filter((m) => !q || `${m.to.join(' ')} ${m.title} ${m.full || m.text}`.toLowerCase().includes(q));
    if (!list.length) { box.replaceChildren(el('p', 'cool-empty', q ? '최근에 보낸 60개 중에는 없어요.' : '보낸 쪽지가 없어요.')); return; }
    box.replaceChildren(...list.map((m) => {
      const card = el('div', 'cool-msg');
      const head = el('div', 'cm-head');
      const d = m.date && new Date(m.date);
      const who = el('b', '', `${whoText(m)}에게`); who.title = m.to.join(', ');
      head.append(who, el('span', '', d ? ` ${d.getMonth() + 1}/${d.getDate()} ${d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}` : ''));
      const text = el('div', 'cm-text', m.text); text.title = m.full || m.text;
      const acts = el('div', 'cm-acts');
      const it = todoOf(m);
      const b = el('button', 'small', it ? '기다림 빼기' : '기다림');
      b.title = it ? '방금 만든 기다림 할 일을 지웁니다' : '답을 기다리는 일로 넣기';
      if (it && (it.done || kindOf(it) !== 'wait')) { b.textContent = it.done ? '답 받음' : '할 일에 있음'; b.disabled = true; }
      b.addEventListener('click', () => { if (it) { state.checklist = state.checklist.filter((x) => x !== it); changed(); } else wait(m); });
      acts.append(b);
      let tidy = null;
      if (m.files?.length && window.Filing?.sent) {
        const t = el('button', 'small', '보낸 파일 정리');
        t.title = '내 PC에 있는 보낸 파일의 이름을 정리해 업무 폴더에 남겨요. 상대가 받은 파일은 그대로예요';
        tidy = el('div', 'fl-sent'); tidy.hidden = true;
        t.addEventListener('click', () => { tidy.hidden = !tidy.hidden; if (!tidy.hidden) window.Filing.sent(tidy, m.key); });
        acts.append(t);
      }
      card.append(head, el('div', 'cm-title', m.title || DueDate.suggestTitle('', m.text)), text);
      if (it && !b.disabled && it.due) card.append(el('div', 'cm-wait', `기다림에 넣었어요. ${DueQuick.label(it.due)}에 오늘 화면에 떠요.`));
      card.append(acts);
      if (tidy) card.append(tidy);
      return card;
    }));
  }
  const kindOf = (it) => Gtd.kind(it);
})();
