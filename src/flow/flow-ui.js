// 다음 할 일 적기와 '흐름 내보내기' 창
// - 내보내기: 1) 넣을 일을 고르고 2) 실제로 나갈 글을 보고 고친 뒤 3) 복사하거나 파일로 저장합니다.
//   위젯은 어디로도 보내지 않습니다. 사용자가 클로드 같은 곳에 직접 붙여 넣습니다.
// 계산은 flow.js, 복사·저장은 flow/main.js
(function () {
  const F = window.Flow;
  const { h, iso } = window.TW;
  const list = () => state.checklist || [];

  // renderer.js 의 renderList 가 그리기 전에 부름
  F.sync = () => {
    const r = F.settle(list());
    if (r.changed) { state.checklist = r.list; save('checklist'); }
    return r.changed;
  };
  const dueIn = (text) => window.DueDate?.parseDue(text) || null; // '금요일까지 …'
  // 끝낸 일 뒤에 바로 이어서 적기. 마감은 할 일 추가와 같게: 글 속 날짜, 없으면 오늘
  F.add = (parent, text) => {
    if (!text.trim()) return null;
    const c = F.make(list(), parent, text, dueIn(text) || iso());
    state.checklist = [...list(), c];
    save('checklist'); renderList(); window.Today?.render(); window.Calendar?.refresh();
    return c;
  };

  // ---------- 할 일 줄 (gtd/gtd.js 가 부름) ----------
  let asking = null;
  F.ask = (it) => { asking = it ? it.id : null; };
  F.decorate = (li, it, open) => {
    if (li.hidden) return;
    const kids = F.childrenOf(list(), it.id);
    const next = [...(it.next ? [`${it.next}${it.nextDue ? ` (${DueQuick.label(it.nextDue)})` : ''}`] : []), ...kids.map((x) => x.text)];
    const prev = open || it.done ? F.parentOf(list(), it) : null;
    const row = (name, text) => h('div', { class: 'fl-line', title: text }, h('b', null, name), text);
    if (prev) li.append(row('앞', prev.text));
    if (asking !== it.id) { for (const t of next) li.append(row('다음', t)); return; }
    const inp = h('input', { class: 'field', value: it.next || '', placeholder: '이 일을 끝내면 할 일 (예: 결재 올리기)', autocomplete: 'off' });
    li.append(h('form', { class: 'gtd-ask', onsubmit: (e) => {
      e.preventDefault();
      const v = inp.value.replace(/\s+/g, ' ').trim().slice(0, 300);
      if (v !== (it.next || '')) {
        delete it.nextDue;
        if (v) { it.next = v; const d = dueIn(v); if (d) it.nextDue = d; } else delete it.next;
      }
      asking = null; save('checklist'); renderList();
    }, onkeydown: (e) => { if (e.key === 'Escape') { asking = null; renderList(); } } },
    h('div', { class: 'gtd-ask-row' }, inp, h('button', { class: 'gtd-b main', type: 'submit' }, '적어 두기')),
    h('small', null, '이 일을 체크하면 할 일 목록에 나와요. 비우고 누르면 지워져요.')));
    setTimeout(() => inp.focus(), 0);
  };

  // ---------- 내보내기 창 ----------
  const PERIODS = [['14', '최근 2주'], ['30', '최근 한 달'], ['90', '최근 석 달'], ['', '전체']];
  let box = null;
  let opt = null; // { days, msg, hr, who, own: Map(번호 → 직접 켜고 끈 값) }
  let text = null; // 고친 글. 고르기를 바꾸면 버리고 다시 만듦

  const fromOf = (days) => { if (!days) return null; const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - Number(days)).getTime(); };
  const isMsg = (x) => !!(x.msgKey || x.from || x.sentKey);
  const included = (x) => (opt.own.has(x.id) ? opt.own.get(x.id) : (opt.msg || !isMsg(x)) && (opt.hr || !x.hr));
  function make() {
    const skip = new Set(list().filter((x) => !included(x)).map((x) => x.id));
    return F.toText(list(), { from: fromOf(opt.days), skip, who: opt.who });
  }
  function close() { box?.remove(); box = null; document.removeEventListener('keydown', onKey, true); }
  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
  F.openExport = () => {
    close();
    opt = { days: '30', msg: true, hr: false, who: false, own: new Map() };
    text = null;
    box = h('div', { id: 'flowExport', role: 'dialog', 'aria-label': '흐름 내보내기' });
    document.body.append(box);
    document.addEventListener('keydown', onKey, true);
    drawPick();
  };
  const head = (title) => h('div', { class: 'fl-head' }, h('b', null, title), h('button', { class: 'gtd-b', type: 'button', onclick: close }, '닫기'));

  function drawPick() {
    const top = box.querySelector('.fl-list')?.scrollTop || 0;
    const redraw = () => { text = null; drawPick(); };
    const sel = h('select', { class: 'small', 'aria-label': '기간', onchange: () => { opt.days = sel.value; redraw(); } },
      PERIODS.map(([v, t]) => h('option', { value: v, selected: v === opt.days }, t)));
    const group = (key, name, match) => h('label', null, h('input', { type: 'checkbox', checked: opt[key], onchange: (e) => {
      opt[key] = e.target.checked;
      if (match) for (const x of list()) if (match(x)) opt.own.delete(x.id);
      redraw();
    } }), name);
    const flows = F.flows(list(), fromOf(opt.days));
    let n = 0;
    const rows = flows.map((f) => h('div', { class: 'fl-flow' }, f.items.map(({ item: x, depth }) => {
      if (included(x)) n++;
      const r = h('label', { class: `fl-item${included(x) ? '' : ' off'}` },
        h('input', { type: 'checkbox', checked: included(x), onchange: (e) => { opt.own.set(x.id, e.target.checked); redraw(); } }),
        h('span', null, x.text, x.next ? h('small', null, `다음 ${x.next}`) : null),
        isMsg(x) ? h('i', null, '쪽지') : null, x.hr ? h('i', null, '담임') : null,
        h('i', null, x.done ? '완료' : x.gtd === 'wait' ? '기다림' : x.gtd === 'some' ? '언젠가' : '남음'));
      r.style.setProperty('--d', Math.min(depth, 4));
      return r;
    })));
    box.replaceChildren(head('흐름 내보내기'),
      h('p', { class: 'fl-tip' }, '클로드 같은 AI에게 보여 줄 할 일을 골라요. 학생 이름이 든 일은 빼 주세요.'),
      h('div', { class: 'fl-opts' }, sel, group('msg', '쪽지에서 온 일', isMsg), group('hr', '담임 일', (x) => x.hr), group('who', '기다리는 사람 이름')),
      h('div', { class: 'fl-list' }, rows.length ? rows : h('p', { class: 'td-empty' }, '이 기간에는 할 일이 없어요.')),
      h('div', { class: 'fl-foot' }, h('span', null, `${n}개 넣음`), h('button', { class: 'gtd-b main', type: 'button', disabled: !n, onclick: drawText }, '글 확인하기')));
    box.querySelector('.fl-list').scrollTop = top;
  }

  function drawText() {
    if (text == null) text = make();
    const area = h('textarea', { class: 'field', spellcheck: false, 'aria-label': '내보낼 글', oninput: () => { text = area.value; } });
    area.value = text;
    const say = h('span', { role: 'status' });
    const copy = async () => { say.textContent = (await window.api.flow.copy(area.value)) ? '복사했어요. AI 대화창에 붙여 넣으세요.' : '복사하지 못했어요.'; };
    const saveFile = async () => {
      const r = await window.api.flow.save(area.value, `업무흐름-${iso()}.md`);
      say.textContent = r && r.error ? `저장하지 못했어요. ${r.error}` : r ? `${r} 파일로 저장했어요.` : '';
    };
    box.replaceChildren(head('나갈 글 확인'),
      h('p', { class: 'fl-tip' }, '이 글이 그대로 나가요. 이름이나 민감한 내용은 여기서 바로 지우거나 고치세요. 위젯이 직접 보내지는 않아요.'),
      area, h('div', { class: 'fl-say' }, say),
      h('div', { class: 'fl-foot' }, h('button', { class: 'gtd-b', type: 'button', onclick: drawPick }, '다시 고르기'),
        h('button', { class: 'gtd-b', type: 'button', onclick: saveFile }, '파일로 저장'),
        h('button', { class: 'gtd-b main', type: 'button', onclick: copy }, '복사하기')));
    area.focus(); area.setSelectionRange(0, 0); area.scrollTop = 0;
  }
})();
