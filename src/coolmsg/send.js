// 답장 바로 보내기 (위젯 화면 쪽): 누른 뒤 5초 동안 취소할 수 있고, 그다음 쿨메신저가 보내게 합니다.
// 자세히 창을 닫거나 다음 쪽지로 넘어가도 진행 막대는 화면 아래에 남습니다.
// 보내지 못한 글은 쪽지마다 drafts 에 남겨, 그 쪽지를 다시 열면 답장 칸에 그대로 있습니다.
(function () {
  const { el } = window.TW;
  const WAIT = 5;
  const drafts = new Map();
  let active = null; // 한 번에 하나만

  const isOn = () => state.settings.coolmsgDirectSend === true;

  function bar() {
    document.getElementById('crSending')?.remove();
    const b = el('div'); b.id = 'crSending'; b.setAttribute('role', 'status');
    document.body.append(b);
    return b;
  }
  function closer(b) {
    const x = el('button', 'link', '닫기');
    x.addEventListener('click', () => b.remove());
    return x;
  }

  // m: 쪽지(새 쪽지면 { key, who: '누구 선생님', place: '새 쪽지 창' }), text: 글, run(): 쿨메신저 조작 { ok, sent, pasted, why, error }, onEnd(결과): 'sent'|'cancel'|'fail'|'unknown'
  function start(m, text, run, onEnd = () => {}) {
    if (active) return false;
    active = m.key;
    drafts.set(m.key, text);
    const b = bar();
    const label = el('span', '', '');
    const cancel = el('button', 'small', '취소');
    b.append(label, cancel);
    const place = m.place || '답장창';
    const who = m.who || (m.sender ? `${m.sender} 선생님` : '보낸 사람');
    let left = WAIT;
    const paint = () => { label.textContent = `${who}께 ${left}초 뒤 보내요`; };
    paint();
    const end = (how) => { active = null; onEnd(how); };
    const timer = setInterval(async () => {
      left -= 1;
      if (left > 0) return paint();
      clearInterval(timer);
      cancel.remove();
      label.textContent = `${who}께 보내는 중… 잠깐 마우스와 키보드를 쉬어 주세요.`;
      let r;
      try { r = await run(); } catch (e) { r = { ok: false, sent: 'unknown', error: e.message }; }
      r = r || {};
      if (r.sent === true) {
        drafts.delete(m.key);
        label.textContent = r.differs ? `${who}께 보냈는데, 글이 쓴 것과 다르게 들어갔을 수 있어요. 보낸 쪽지를 확인해 주세요.` : `${who}께 보냈어요.`;
        if (r.differs) b.append(closer(b)); else setTimeout(() => { if (b.isConnected) b.remove(); }, 5000);
        return end('sent');
      }
      if (r.sent === 'unknown') {
        label.textContent = `${who}께 보내졌는지 확인하지 못했어요. 다시 보내기 전에 쿨메신저 보낸 쪽지함을 확인해 주세요.`;
        b.append(closer(b));
        return end('unknown');
      }
      label.textContent = !r.ok ? `보내지 않았어요. ${r.error || ''}`
        : r.pasted === false ? `보내지 않았어요. ${place}을 열어 두${m.place ? '었어요' : '고 글은 복사해 뒀어요'}. (${r.why || '본문에 넣지 못함'})`
          : `보내지 않았어요. 글을 넣던 ${place}을 열어 뒀으니 확인하고 보내 주세요. (${r.why || '확인하지 못함'})`;
      b.append(closer(b));
      end('fail');
    }, 1000);
    cancel.addEventListener('click', () => { clearInterval(timer); b.remove(); end('cancel'); });
    return true;
  }

  window.CoolSend = { isOn, start, busy: () => !!active, busyWith: (key) => active === key, draft: (key) => drafts.get(key) || '', keepDraft: (key, t) => { if (t) drafts.set(key, t); else drafts.delete(key); } };
})();
