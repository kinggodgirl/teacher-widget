// 품의 흐름 (화면 없이 계산만): 품의 → 결재 기다림 → 결제 → 배송 기다림 → 배송 후 운반
// - 제목에 '품의'가 든 할 일을 체크하면 품의한 것으로 보고, 한 단계를 체크할 때마다 다음 단계가 할 일로 나옵니다. 꺼내기는 flow.js settle.
// - 기다리는 단계는 원래 있던 '기다림'(gtd:'wait')으로 들어가고, 확인할 날이 되면 오늘 화면에 뜹니다.
// - 나온 일은 제목 앞에 [품의]가 붙고, 같은 마감일 안에서 품의끼리 모입니다(todo-order.js).
// - 직접 결제면 '직접 가서 결제'에서 끝납니다. 품의를 적은 뒤 단추로 고르거나 제목에 '직접 결제'처럼 적으면 됩니다. 안 고르면 온라인 주문으로 이어집니다.
// - 나온 일의 pum = { s: 단계, b: 무엇을 사는지 }, 고른 결제 방법은 pay('online' | 'visit')로 다음 단계까지 따라갑니다.
(function (root) {
  const noWhen = (s) => (typeof module === 'object' && module.exports ? require('./suggest') : root.FlowSuggest).noWhen(s);
  const STEPS = {
    ask: { label: '결재 기다림', who: '결재', next: 'pay' },
    pay: { label: '결제', next: 'ship' },
    visit: { label: '직접 가서 결제' },
    ship: { label: '배송 기다림', who: '배송', next: 'carry' },
    carry: { label: '배송 후 운반' },
  };
  // '품의' 뒤에 이런 말이 오면 품의를 올리는 일이 아님 (품의 양식 받기, 품의한 물건 배송 확인 …)
  const OTHER = /결재\s*(?:기다|대기|확인|나면|받)|결제|배송|택배|운반|취소|반려|양식|서식|연수|방법|안내|문의|검토|확인/;
  const VERB = /(?:^|\s)(?:결재\s*)?(?:올리기|올림|작성|상신|기안|제출|요청|쓰기|하기|부탁)(?:하기)?(?=\s|$)/g;

  // 제목에 적은 결제 방법. '온라인 수업 물품'처럼 다른 뜻일 수 있는 말은 괄호 안이나 맨 끝에 있을 때만
  const BUY = '\\s*(?:결제|구매|구입|주문)(?:하기)?';
  const WAYS = [
    ['visit', new RegExp(`(?:직접|방문|매장|가게|마트)(?:에서|에)?(?:\\s*가서)?${BUY}|\\(\\s*직접\\s*\\)|\\s직접\\s*$`)],
    ['online', new RegExp(`(?:온라인|인터넷)(?:으로|에서)?${BUY}|\\(\\s*(?:온라인|인터넷)\\s*\\)|\\s(?:온라인|인터넷)\\s*$`)],
  ];
  const wayIn = (text) => WAYS.find(([, re]) => re.test(String(text || '')))?.[0] || null;

  // 품의를 올리는 일이면 무엇을 사는지('과학실 물품'), 이름이 없으면 '', 아니면 null
  const noTag = (s) => s.replace(/^(?:\[품의\]|품의(?=\s|$))\s*/, '');
  function subject(text) {
    const s = WAYS.reduce((t, [, re]) => t.replace(re, ' '), String(text || '').replace(/\[\s*품의\s*\]/, '품의 '));
    const i = s.lastIndexOf('품의');
    if (i < 0 || OTHER.test(s.slice(i))) return null;
    const tail = s.slice(i + 2).replace(/^(?:서(?![가-힣])|하기|를|을)/, '');
    return noTag(noWhen(`${s.slice(0, i)} ${tail}`.replace(/\([\s,·]*\)/g, ' ')).replace(VERB, ' ').replace(/\s+/g, ' ').replace(/^[\s:,\-–·]+|[\s:,\-–·]+$/g, ''));
  }
  const title = (s, b) => `[품의] ${b ? `${b} ` : ''}${STEPS[s].label}`;
  // 이름을 고쳤으면 고친 이름으로 이어 감 ('복사지 결제' → '복사지')
  function baseOf(item) {
    const { s, b } = item.pum;
    const label = STEPS[s].label;
    const t = String(item.text || '').trim();
    return t !== title(s, b) && t.endsWith(` ${label}`) ? noTag(t.slice(0, -label.length).trim()) : b;
  }
  // 이 일을 끝내면 나올 단계. 없으면 null
  function after(item) {
    let s = 'ask'; let b;
    if (item.pum) {
      s = STEPS[item.pum.s]?.next;
      if (s === 'pay' && item.pay === 'visit') s = 'visit';
      if (!s) return null;
      b = baseOf(item);
    } else {
      b = subject(item.text);
      if (b == null) return null;
    }
    const { who } = STEPS[s];
    const pay = wayOf(item);
    return { text: title(s, b), pum: { s, b }, ...(pay ? { pay } : {}), ...(who ? { gtd: 'wait', who } : {}) };
  }
  // 결제 방법을 고를 수 있는 일: 올리기 전 품의, 결재 기다림, 결제
  const canPick = (item) => (item.pum ? ['ask', 'pay', 'visit'].includes(item.pum.s) : subject(item.text) != null);
  // 'visit'(직접 결제) · 'online'(온라인 주문) · null(아직 안 고름). 단추로 고른 것이 글보다 먼저
  const wayOf = (item) => item.pay || (item.pum ? null : wayIn(item.text));
  function setWay(item, way) {
    if (item.pum && item.pum.s !== 'ask') {
      const b = baseOf(item);
      const s = way === 'visit' ? 'visit' : 'pay';
      item.pum = { s, b };
      item.text = title(s, b);
    }
    item.pay = way;
  }

  const api = { subject, after, canPick, wayOf, setWay };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Pumui = api;
})(typeof window !== 'undefined' ? window : globalThis);
