// 쪽지로 받은 할 일을 체크하면 '답장하기'를 잠깐 띄웁니다. (오늘 화면 today.js, 할 일 목록 gtd.js 가 부름)
// 누르면 원래 쪽지가 열리고 답장 칸에 바로 쓸 수 있습니다(reply.js). 폰에서 체크한 일에는 띄우지 않습니다.
(function () {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  let timer = null;
  function hide() { clearTimeout(timer); document.getElementById('doneReply')?.remove(); }
  function offer(item) {
    hide();
    if (!item || !item.msgKey || !item.done) return;
    const bar = el('div'); bar.id = 'doneReply'; bar.setAttribute('role', 'status');
    const go = el('button', 'gtd-b main', '답장하기');
    go.type = 'button';
    go.addEventListener('click', () => { hide(); window.CoolMsg?.openFromTodo(item, { reply: true }); });
    const x = el('button', 'gtd-b', '닫기');
    x.type = 'button'; x.addEventListener('click', hide);
    bar.append(el('span', null, `${item.from || '보낸 사람'}에게 답장할까요?`), go, x);
    document.body.append(bar);
    timer = setTimeout(hide, 12000);
  }
  window.DoneReply = { offer, hide };
})();
