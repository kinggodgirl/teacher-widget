// 할 일을 체크하면 잠깐 뜨는 칸 (오늘 화면 today.js, 할 일 목록 gtd.js, 달력이 부름). 폰에서 체크한 일에는 띄우지 않습니다.
// - '다음 할 일' 한 줄: 적으면 이어진 새 할 일이 되고(flow/flow-ui.js), 그냥 두면 사라집니다. 미리 적어 둔 게 있으면 그것을 알려 줍니다.
//   품의는 다음 단계가 저절로 나와(flow/pumui.js) 여기서 결제 방법을 고르거나 뺄 수 있습니다.
//   '클로드에게 묻기'(설정에서 고른 AI)를 누르면 이어질 일을 순서대로 제안합니다. 그때부터는 닫거나 고를 때까지 사라지지 않습니다.
//   쪽지 글이나 전에 이어 적은 기록에서 찾은 추천(flow/suggest.js)을 누르면 바로 들어가고, 되돌릴 수 있습니다.
// - 쪽지로 받은 일이면 '답장하기'도 함께: 원래 쪽지가 열리고 답장 칸에 바로 쓸 수 있습니다(reply.js).
(function () {
  const { h } = window.TW;
  const WAIT = 12000;
  let timer = null;
  let held = false; // AI에게 물었으면 저절로 닫지 않음
  let commit = null; // 적다가 다른 일을 체크해도 적던 글을 잃지 않게
  function hide() { clearTimeout(timer); commit = null; held = false; document.getElementById('doneReply')?.remove(); }
  function later() { clearTimeout(timer); if (!held) timer = setTimeout(hide, WAIT); }
  function offer(item) {
    commit?.();
    hide();
    if (!item || !item.done) return;
    const ready = window.Flow.childrenOf(state.checklist, item.id).find((x) => x.auto);
    const inp = h('input', { class: 'field', placeholder: '다음 할 일이 있나요? (없으면 그냥 두세요)', 'aria-label': '다음 할 일', autocomplete: 'off' });
    const add = (text = inp.value, pick) => { commit = null; return window.Flow.add(item, text, pick); };
    const chips = ready ? null : window.Flow.chips(item, (s) => { held = false; done(add(s.text, s)); }, () => { held = true; clearTimeout(timer); });
    function done(c) {
      chips?.remove();
      const said = h('span', { title: c.text }, `다음 할 일로 넣었어요: ${c.text}`);
      const undo = h('button', { class: 'gtd-b', type: 'button', onclick: () => {
        state.checklist = state.checklist.filter((x) => x.id !== c.id);
        save('checklist'); renderList(); window.Today?.render(); window.Calendar?.refresh();
        offer(item);
      } }, '되돌리기');
      form.replaceWith(h('div', { class: 'fl-said' }, said, undo));
      later();
    }
    commit = () => { if (inp.value.trim()) add(); };
    inp.addEventListener('focus', () => clearTimeout(timer)); // 적는 동안에는 사라지지 않게
    inp.addEventListener('blur', () => { if (!inp.value.trim()) later(); });
    const form = h('form', { onsubmit: (e) => {
      e.preventDefault();
      if (!inp.value.trim()) return;
      held = false; done(add());
    } }, inp, h('button', { class: 'gtd-b main', type: 'submit' }, '추가'));
    const bar = h('div', { id: 'doneReply', role: 'status', onkeydown: (e) => { if (e.key === 'Escape') hide(); },
      onmouseenter: () => clearTimeout(timer), onmouseleave: () => { if (!bar.contains(document.activeElement) || !inp.value.trim()) later(); } }, // 읽는 동안에는 사라지지 않게
      ready ? h('span', { class: ready.pum ? 'fl-ready' : '', title: ready.text }, `다음 할 일이 나왔어요: ${ready.text}`) : form, chips,
      ready && window.Pumui.canPick(ready) && !window.Pumui.wayOf(ready) ? window.Flow.payPick(ready, () => offer(item)) : null,
      ready?.pum ? h('button', { class: 'gtd-b', type: 'button', title: '이 할 일을 빼고, 여기서 끝내요', onclick: () => {
        state.checklist = state.checklist.filter((x) => x.id !== ready.id);
        save('checklist'); renderList(); window.Today?.render(); window.Calendar?.refresh();
        hide();
      } }, '빼기') : null,
      item.msgKey ? h('span', null, `${item.from || '보낸 사람'}에게 답장할까요?`) : null,
      item.msgKey ? h('button', { class: `gtd-b${ready ? ' main' : ''}`, type: 'button', onclick: () => { commit?.(); hide(); window.CoolMsg?.openFromTodo(item, { reply: true }); } }, '답장하기') : null,
      item.msgKey || ready ? h('button', { class: 'gtd-b', type: 'button', onclick: hide }, '닫기') : null);
    if (!item.msgKey && !ready) form.append(h('button', { class: 'gtd-b', type: 'button', onclick: hide }, '닫기'));
    document.body.append(bar);
    later();
  }
  window.DoneReply = { offer, hide };
})();
