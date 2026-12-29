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
  // pick: 고른 추천(suggest.js 의 것). 직접 적었으면 없음. 그때 보인 추천과 함께 남겨 둠
  const sugOf = (it, pick) => { const shown = suggestFor(it).map((s) => ({ t: s.text, w: s.why })); return { shown, ...(pick ? { pick: pick.text } : {}) }; };
  const asked = new Map(); // 할 일 번호 → AI가 제안한 다음 할 일들 (위젯을 끌 때까지)
  // AI가 제안한 순서. 하나를 고르면 그 뒤의 것(rest)이 새 할 일의 plan 으로 따라감
  const planOf = (it) => { const p = asked.get(it.id) || it.plan || []; return p.map((s, i) => ({ ...s, why: 'AI', rest: p.slice(i + 1) })); };
  function suggestFor(it) {
    const plan = planOf(it);
    if (plan.length) return plan;
    try { return window.FlowSuggest.suggest(it, list()); } catch (e) { console.error('다음 할 일 추천을 못 만듦:', e); return []; } // 추천이 안 돼도 직접 적을 수는 있게
  }
  F.add = (parent, text, pick) => {
    if (!text.trim()) return null;
    const c = F.make(list(), parent, text, pick?.due || dueIn(text) || iso());
    c.sug = sugOf(parent, pick);
    if (pick?.rest?.length) c.plan = pick.rest;
    state.checklist = [...list(), c];
    save('checklist'); renderList(); window.Today?.render(); window.Calendar?.refresh();
    return c;
  };

  // 추천 단추 줄 (suggest.js). 누르면 pick({ text, due }). 추천할 것이 없으면 null
  const WHY = { 전에: '전에 비슷한 일을 끝내고 이어서 적은 일이에요', 쪽지: '쪽지 글에서 찾았어요', 보통: '학교 일에서 흔히 이어지는 순서예요', AI: 'AI가 제안한 순서예요. 하나를 고르면 그 뒤의 일은 다음에 이어서 보여 드려요' };
  // hold: AI에게 묻는 동안 칸이 사라지지 않게 알려 줌 (after-done.js)
  F.chips = (it, pick, hold) => {
    const box = h('div', { class: 'fl-chips', role: 'group', 'aria-label': '추천하는 다음 할 일' });
    const say = h('small', { role: 'status' });
    const ask = h('button', { class: 'gtd-b fl-ai', type: 'button', title: `${window.AiWho.name()}가 이어질 일을 순서대로 제안해요. 이 할 일과 쪽지 글을 이름을 가려서 보내요. 학생 상담처럼 민감한 일에는 쓰지 마세요.`, onclick: async () => {
      ask.disabled = true; ask.textContent = '생각하는 중…'; say.textContent = '';
      hold?.();
      const before = [];
      for (let p = F.parentOf(list(), it); p && before.length < 5; p = F.parentOf(list(), p)) before.unshift(p.text);
      const r = await window.api.ai.next({ text: it.text, before, after: F.childrenOf(list(), it.id).map((x) => x.text), body: window.FlowSuggest.msgBody(it), date: it.src?.b || '', from: it.from || '' })
        .catch(() => ({ ok: false, error: `${window.AiWho.name()}에게 묻지 못했어요. 다시 눌러 주세요.` }));
      ask.disabled = false; ask.textContent = `${window.AiWho.name()}에게 묻기`;
      if (r.ok && r.steps.length) { asked.set(it.id, r.steps); draw(); } else say.textContent = r.ok ? '더 이어질 일을 찾지 못했어요.' : r.error;
      if (!box.isConnected && asking === it.id) renderList(); // 묻는 동안 목록을 다시 그렸으면
    } }, `${window.AiWho.name()}에게 묻기`);
    const draw = () => box.replaceChildren(...chipList(it, pick), ...(planOf(it).length ? [] : [ask]), say);
    draw();
    return box;
  };
  function chipList(it, pick) {
    return suggestFor(it).map((s) => {
      const text = `${s.text}${s.due ? ` ${DueQuick.label(s.due)}` : ''}`;
      return h('button', { class: 'gtd-b', type: 'button', title: `${text}\n${WHY[s.why]}`, onclick: () => pick(s) }, h('i', null, s.why), h('span', null, text));
    });
  }

  // 품의의 결제 방법 고르기 (pumui.js). 할 일 줄과 체크 뒤 칸에서 함께 씀
  F.payPick = (it, then) => {
    const now = window.Pumui.wayOf(it);
    return h('div', { class: 'fl-pay', role: 'group', 'aria-label': '결제 방법' }, [['online', '온라인 주문', '결제한 뒤 배송 기다림, 배송 후 운반으로 이어져요'], ['visit', '직접 결제', '직접 가서 결제하면 끝나요']]
      .map(([way, name, tip]) => h('button', { class: `gtd-b${way === now ? ' on' : ''}`, type: 'button', title: tip, 'aria-pressed': String(way === now), onclick: () => {
        window.Pumui.setWay(it, way);
        save('checklist'); renderList(); window.Today?.render(); window.Calendar?.refresh();
        then?.();
      } }, name)));
  };

  // ---------- 할 일 줄 (gtd/gtd.js 가 부름) ----------
  let asking = null;
  F.ask = (it) => { asking = it ? it.id : null; };
  F.decorate = (li, it, open) => {
    if (li.hidden) return;
    const kids = F.childrenOf(list(), it.id);
    const next = [...(it.next ? [`${it.next}${it.nextDue ? ` (${DueQuick.label(it.nextDue)})` : ''}`] : []), ...kids.map((x) => x.text)];
    if (open && !it.done && !next.length) { const step = window.Pumui.after(it); if (step) next.push(step.text); }
    const prev = open || it.done ? F.parentOf(list(), it) : null;
    const row = (name, text) => h('div', { class: 'fl-line', title: text }, h('b', null, name), text);
    if (prev) li.append(row('앞', prev.text));
    if (!it.done && !it.next && window.Pumui.canPick(it) && (open || !it.pum || !window.Pumui.wayOf(it))) li.append(F.payPick(it));
    if (asking !== it.id) { for (const t of next) li.append(row('다음', t)); return; }
    const inp = h('input', { class: 'field', value: it.next || '', placeholder: '이 일을 끝내면 할 일 (예: 결재 올리기)', autocomplete: 'off' });
    const put = (text, pick) => {
      const v = text.replace(/\s+/g, ' ').trim().slice(0, 300);
      if (v !== (it.next || '')) {
        const sug = !pick && it.next && it.nextSug?.pick ? it.nextSug : sugOf(it, pick); // 고른 추천을 고친 것이면 그대로 (무엇을 고쳤는지 남게)
        if (sug !== it.nextSug) delete it.nextPlan;
        delete it.nextDue; delete it.nextSug;
        if (v) { it.next = v; it.nextSug = sug; if (pick?.rest?.length) it.nextPlan = pick.rest; const d = pick?.due || dueIn(v); if (d) it.nextDue = d; } else { delete it.next; delete it.nextPlan; }
      }
      asking = null; save('checklist'); renderList();
    };
    li.append(h('form', { class: 'gtd-ask', onsubmit: (e) => { e.preventDefault(); put(inp.value); }, onkeydown: (e) => { if (e.key === 'Escape') { asking = null; renderList(); } } },
    h('div', { class: 'gtd-ask-row' }, inp, h('button', { class: 'gtd-b main', type: 'submit' }, '적어 두기')),
    F.chips(it, (s) => put(s.text, s)),
    h('small', null, '이 일을 체크하면 할 일 목록에 나와요. 비우고 누르면 지워져요.')));
    setTimeout(() => inp.focus(), 0);
  };

  // ---------- 내보내기 창 ----------
  const PERIODS = [['14', '최근 2주'], ['30', '최근 한 달'], ['90', '최근 석 달'], ['', '전체']];
  let box = null;
  let opt = null; // { days, msg, hr, who, sug, own: Map(번호 → 직접 켜고 끈 값) }
  let text = null; // 고친 글. 고르기를 바꾸면 버리고 다시 만듦

  const fromOf = (days) => { if (!days) return null; const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - Number(days)).getTime(); };
  const isMsg = (x) => !!(x.msgKey || x.from || x.sentKey);
  const included = (x) => (opt.own.has(x.id) ? opt.own.get(x.id) : (opt.msg || !isMsg(x)) && (opt.hr || !x.hr));
  function make() {
    const skip = new Set(list().filter((x) => !included(x)).map((x) => x.id));
    return F.toText(list(), { from: fromOf(opt.days), skip, who: opt.who, sug: opt.sug });
  }
  function close() { box?.remove(); box = null; document.removeEventListener('keydown', onKey, true); }
  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
  F.openExport = () => {
    close();
    opt = { days: '30', msg: true, hr: false, who: false, sug: localStorage.getItem('flow.sug') === '1', own: new Map() };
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
      if (key === 'sug') localStorage.setItem('flow.sug', opt.sug ? '1' : '0'); // 매주 쓰면 다음에도 켜진 채로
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
      h('p', { class: 'fl-tip' }, '클로드 같은 AI에게 보여 줄 할 일을 골라요. 학생 이름이 든 일은 빼 주세요. 추천 기록에는 쪽지에서 뽑은 짧은 말이 들어갈 수 있어요.'),
      h('div', { class: 'fl-opts' }, sel, group('msg', '쪽지에서 온 일', isMsg), group('hr', '담임 일', (x) => x.hr), group('who', '기다리는 사람 이름'), group('sug', '추천 기록')),
      h('div', { class: 'fl-list' }, rows.length ? rows : h('p', { class: 'td-empty' }, '이 기간에는 할 일이 없어요.')),
      h('div', { class: 'fl-foot' }, h('span', null, `${n}개 넣음`), h('button', { class: 'gtd-b main', type: 'button', disabled: !n, onclick: drawText }, '글 확인하기')));
    box.querySelector('.fl-list').scrollTop = top;
  }

  function drawText() {
    if (text == null) text = make();
    textScreen({
      title: '나갈 글 확인', tip: '이 글이 그대로 나가요. 이름이나 민감한 내용은 여기서 바로 지우거나 고치세요. 위젯이 직접 보내지는 않아요.',
      text, name: '업무흐름', onedit: (v) => { text = v; }, back: drawPick,
    });
  }
  // 나갈 글을 보고 고쳐서 복사·저장하는 화면만 (coolmsg/panel.js 의 가린 글)
  F.preview = (o) => {
    close();
    box = h('div', { id: 'flowExport', role: 'dialog', 'aria-label': o.title });
    document.body.append(box);
    document.addEventListener('keydown', onKey, true);
    textScreen(o);
  };
  function textScreen({ title, tip, text: value, name, onedit, back }) {
    const area = h('textarea', { class: 'field', spellcheck: false, 'aria-label': '내보낼 글', oninput: () => onedit?.(area.value) });
    area.value = value;
    const say = h('span', { role: 'status' });
    const copy = async () => { say.textContent = (await window.api.flow.copy(area.value)) ? '복사했어요. AI 대화창에 붙여 넣으세요.' : '복사하지 못했어요.'; };
    const saveFile = async () => {
      const r = await window.api.flow.save(area.value, `${name}-${iso()}.md`);
      say.textContent = r && r.error ? `저장하지 못했어요. ${r.error}` : r ? `${r} 파일로 저장했어요.` : '';
    };
    box.replaceChildren(head(title),
      h('p', { class: 'fl-tip' }, tip),
      area, h('div', { class: 'fl-say' }, say),
      h('div', { class: 'fl-foot' }, back ? h('button', { class: 'gtd-b', type: 'button', onclick: back }, '다시 고르기') : h('span'),
        h('button', { class: 'gtd-b', type: 'button', onclick: saveFile }, '파일로 저장'),
        h('button', { class: 'gtd-b main', type: 'button', onclick: copy }, '복사하기')));
    area.focus(); area.setSelectionRange(0, 0); area.scrollTop = 0;
  }
})();
