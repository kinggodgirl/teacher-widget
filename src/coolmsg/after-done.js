// 할 일을 체크하면 잠깐 뜨는 칸 (오늘 화면 today.js, 할 일 목록 gtd.js, 달력이 부름). 폰에서 체크한 일에는 띄우지 않습니다.
// - '다음 할 일' 한 줄: 적으면 이어진 새 할 일이 되고(flow/flow-ui.js), 그냥 두면 사라집니다. 미리 적어 둔 게 있으면 그것을 알려 줍니다.
// - 쪽지로 받은 일이면 '답장하기'도 함께: 원래 쪽지가 열리고 답장 칸에 바로 쓸 수 있습니다(reply.js).
(function () {
  const { h } = window.TW;
  const WAIT = 12000;
  let timer = null;
  let commit = null; // 적다가 다른 일을 체크해도 적던 글을 잃지 않게
  function hide() { clearTimeout(timer); commit = null; document.getElementById('doneReply')?.remove(); }
  function later() { clearTimeout(timer); timer = setTimeout(hide, WAIT); }
  function offer(item) {
    commit?.();
    hide();
    if (!item || !item.done) return;
    const ready = window.Flow.childrenOf(state.checklist, item.id).find((x) => x.auto);
    const inp = h('input', { class: 'field', placeholder: '다음 할 일이 있나요? (없으면 그냥 두세요)', 'aria-label': '다음 할 일', autocomplete: 'off' });
    const add = () => { const v = inp.value; commit = null; return window.Flow.add(item, v); };
    commit = () => { if (inp.value.trim()) add(); };
    inp.addEventListener('focus', () => clearTimeout(timer)); // 적는 동안에는 사라지지 않게
    inp.addEventListener('blur', () => { if (!inp.value.trim()) later(); });
    const form = h('form', { onsubmit: (e) => {
      e.preventDefault();
      if (!inp.value.trim()) return;
      const c = add();
      form.replaceWith(h('span', null, `다음 할 일로 넣었어요: ${c.text}`));
      later();
    } }, inp, h('button', { class: 'gtd-b main', type: 'submit' }, '추가'));
    const bar = h('div', { id: 'doneReply', role: 'status', onkeydown: (e) => { if (e.key === 'Escape') hide(); } },
      ready ? h('span', { title: ready.text }, `다음 할 일이 나왔어요: ${ready.text}`) : form,
      item.msgKey ? h('span', null, `${item.from || '보낸 사람'}에게 답장할까요?`) : null,
      item.msgKey ? h('button', { class: `gtd-b${ready ? ' main' : ''}`, type: 'button', onclick: () => { commit?.(); hide(); window.CoolMsg?.openFromTodo(item, { reply: true }); } }, '답장하기') : null,
      item.msgKey || ready ? h('button', { class: 'gtd-b', type: 'button', onclick: hide }, '닫기') : null);
    if (!item.msgKey && !ready) form.append(h('button', { class: 'gtd-b', type: 'button', onclick: hide }, '닫기'));
    document.body.append(bar);
    later();
  }
  window.DoneReply = { offer, hide };
})();
