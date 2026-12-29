// 다음 할 일 추천 (화면 없이 계산만). 이 PC 안에서 글의 규칙과 전에 이어 적은 기록으로만 찾고, 글을 밖으로 보내지 않습니다.
// 1) 전에: 비슷한 일을 끝내고 이어서 적었던 일 (prev 로 이어진 기록). 이어 적을수록 저절로 늘어남
// 2) 쪽지: 쪽지 본문에서 부탁한 일들을 나온 순서대로 뽑아, 지금 할 일 뒤에 나온 것
// 3) 보통: 위에서 못 찾았을 때만, 학교 일에서 흔히 이어지는 순서 몇 가지
// 확실하지 않으면 추천하지 않습니다. 고르거나 직접 적는 것은 선생님이 합니다.
(function (root) {
  const DD = typeof module === 'object' && module.exports ? require('../coolmsg/duedate') : root.DueDate;
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const MAX = 3;

  // ---------- 날짜·군말 떼기 ----------
  const DAY = '(?:(?:20\\d\\d\\s*[-./년]\\s*)?\\d{1,2}\\s*(?:월\\s*\\d{1,2}\\s*일|[./]\\s*\\d{1,2}\\.?(?!\\d))|\\d{1,2}\\s*일(?![가-힣]*\\s*간)|(?:이번|다음|다다음)\\s*주(?:\\s*[월화수목금토일]요일)?|금주|차주|[월화수목금토일]요일|오늘|금일|내일|명일|모레|글피)';
  const CLOCK = '(?:(?:오전|오후)\\s*)?\\d{1,2}\\s*(?::\\s*\\d{2}|시(?:\\s*\\d{1,2}\\s*분|\\s*반)?)|\\d\\s*교시';
  const WHEN_RE = new RegExp(`(?:${DAY}|${CLOCK})\\s*(?:\\([^)\\n]{1,6}\\))?\\s*(?:중으로|까지|이전|전까지|이내|부터|에(?![가-힣]))?`, 'g');
  const noWhen = (s) => s.replace(WHEN_RE, ' ').replace(/(^|\s)까지(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  const core = (s) => noWhen(String(s || '').replace(/[[(【<][^\])】>]{0,20}[\])】>]/g, ' ')).replace(/\s*(?:관련)?\s*(?:재?안내|알림|공지|요청|부탁|협조|건)(?:드립니다|합니다|의\s*건)?[\s.!~]*$/, '').trim();

  // ---------- 1) 전에 이어 적은 일 ----------
  const squash = (s) => core(s).replace(/[\d\s.,:;/()~\-·'"“”‘’!?]/g, '');
  function similar(a, b) {
    if (a.length < 2 || b.length < 2) return 0;
    if (a === b) return 1;
    const grams = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
    const x = grams(a); const y = grams(b);
    let hit = 0;
    for (const [g, n] of x) hit += Math.min(n, y.get(g) || 0);
    return (2 * hit) / (a.length + b.length - 2);
  }
  function fromHistory(item, list) {
    const me = squash(item.text);
    const byId = new Map(list.map((x) => [x.id, x]));
    const found = new Map(); // 같은 다음 일은 하나로 모아 점수를 더함
    const add = (p, text) => {
      const s = similar(me, squash(p.text));
      const t = noWhen(text);
      if (s < 0.6 || t.length < 2) return;
      const k = squash(text) || t;
      const f = found.get(k);
      if (f) f.score += s; else found.set(k, { text: t, why: '전에', score: s });
    };
    for (const c of list) {
      const p = c.prev != null && byId.get(c.prev);
      if (p && p !== item && c !== item && !c.pum) add(p, c.text);
    }
    for (const p of list) if (p !== item && p.next) add(p, p.next);
    return [...found.values()].sort((a, b) => b.score - a.score);
  }

  // ---------- 2) 쪽지에서 부탁한 일 ----------
  const VERB = '제출|회신|신청|입력|작성|배부|배포|수합|취합|안내|공지|발송|결재|상신|등록|업로드|탑재|반납|전달|보고|검토|정리|수정|보완|게시|출력|인쇄|서명|날인|통보|조사|점검|확인|참석|참여|이수|준비|실시|진행';
  // 부탁하는 말만. '안내드립니다'·'제출하신 분'·'제출 기한'처럼 보낸 사람이 하는 말이나 이름씨는 빼려고 뒤에 오는 말을 봄
  const ASK = '해\\s*주|해주|하여|하고|하신\\s*(?:후|뒤|다음)|하시[어고기]|하셔서|하시면\\s*됩|하면\\s*됩|한\\s*(?:후|뒤|다음)|할\\s*것|바랍|바라|부탁|요망|요청|후(?![가-힣])|뒤(?![가-힣])|및(?![가-힣])|주시|주세요|주십';
  const NATIVE = [['보내', '보내기'], ['올려', '올리기'], ['모아', '모으기'], ['걷어', '걷기'], ['나눠', '나눠 주기'], ['나누어', '나눠 주기'], ['알려', '알리기'], ['적어', '적기'], ['챙겨', '챙기기']];
  const ACT = new RegExp(`(${VERB})(?:을|를)?\\s*(?:${ASK})|(?<![가-힣])(${NATIVE.map((n) => n[0]).join('|')})(?:서|\\s*주|\\s*(?:후|뒤))`, 'g');
  const FILLER = /^(?:꼭|반드시|빠짐없이|바로|그리고|또는|또한|및|이를|이후|이후에|후|후에|뒤|뒤에|다음|먼저|각자|각|모두|함께|직접|미리|다시|최대한|빨리|가능한|기한|기한내|기한내에|내에|선생님|선생님들|선생님들께서는|께서는|담임|혹시|아래|아래의|해당|잘|주시고|주시면|주신|부탁드리며|드리며|양식에|첨부|첨부된|첨부한|첨부파일|파일|내용|참고하여|참고하셔서|맞게|따라|대로|많은)$/;
  const STOP = /(?:니다|오니|으니|므로|때문에|경우|하여|하고|하며|이며|인데|는데|지만|니까)[,.]?$/;

  function object(raw) {
    let words = noWhen(raw.replace(/\([^)\n]*\)/g, ' ')).split(/[\s,·:;•○●■□▶◦※*\-–~]+/).filter(Boolean);
    let cut = -1;
    words.forEach((w, i) => { if (STOP.test(w)) cut = i; });
    words = words.slice(cut + 1).filter((w) => !FILLER.test(w) && /[가-힣A-Za-z]/.test(w)).slice(-3);
    const direct = /[을를]$/.test(words.at(-1) || '');
    const noun = words.map((w) => (w.length > 2 ? w.replace(/(?:을|를|은|는)$/, '') : w));
    return { noun, direct };
  }
  function actions(body, base) {
    const out = [];
    for (const s of String(body || '').replace(/\r/g, '').split(/\n|(?<=[가-힣)])[.!?]+(?=\s|$)/)) {
      if (/문의|궁금/.test(s)) continue;
      let from = 0; let last = [];
      let m;
      ACT.lastIndex = 0;
      const start = out.length;
      while ((m = ACT.exec(s))) {
        const raw = s.slice(from, m.index);
        const o = object(raw);
        // '보고서를 작성 후 제출' → 제출할 것도 보고서
        const noun = o.noun.length ? o.noun : last;
        if (o.direct) last = o.noun.slice(-2);
        const verb = m[1] || NATIVE.find((n) => n[0] === m[2])[1];
        out.push({ noun, verb, raw });
        from = m.index + m[0].length;
        // 이어지는 '주시기 바랍니다' 같은 말은 다음 일의 대상이 아님
        const rest = /^\s*(?:드립|시기|시어|시고|세요|십시오|주시[기고어면]?|주세요|주십시오|바랍|부탁|합니다|[가-힣]*니다)[가-힣]*/.exec(s.slice(from));
        if (rest) from += rest[0].length;
      }
      for (const a of out.slice(start)) {
        const d = new RegExp(DAY).test(a.raw) ? DD.parseDue(a.raw, base, null) : null;
        if (d) a.due = d;
      }
    }
    return out;
  }
  function msgBody(item) {
    if (item.sentKey || !(item.msgKey || item.from)) return ''; // 내가 보낸 쪽지는 남에게 부탁한 글이라 빼기
    const src = item.src && typeof item.src.t === 'string' ? item.src.t : '';
    const nl = src.indexOf('\n');
    const b = nl >= 0 ? src.slice(nl + 1) : src;
    const note = typeof item.note === 'string' ? item.note : '';
    return note.length > b.length ? note : b;
  }
  function fromMessage(item, today) {
    const title = String(item.text || '');
    const base = item.src && item.src.b ? new Date(item.src.b) : new Date();
    const acts = actions(msgBody(item), base).filter((a) => !(a.verb === '확인' && a.noun.length < 2));
    if (!acts.length) return [];
    const weak = (v) => v === '안내' || v === '공지' || v === '확인'; // 제목의 '안내'는 할 일이 아님
    const inTitle = (a) => !weak(a.verb) && title.includes(a.verb);
    // 제목에 나온 일이 지금 할 일. 제목에 없으면 처음 부탁한 일로 봄
    const now = Math.max(0, acts.findIndex(inTitle));
    const name = core(title).replace(new RegExp(`\\s*(?:${VERB})\\s*$`), '').trim();
    return acts.slice(now + 1)
      .filter((a) => !(inTitle(a) && (!a.noun.length || a.noun.some((w) => title.includes(w)))))
      .map((a) => {
        const noun = a.noun.length ? a.noun.join(' ') : name.length <= 20 ? name : '';
        return { text: `${noun} ${a.verb}`.trim().slice(0, 60), why: '쪽지', ...(a.due && a.due >= today ? { due: a.due } : {}) };
      });
  }

  // ---------- 3) 보통 이어지는 일 ----------
  // 품의는 추천하지 않고 pumui.js 가 바로 이어 줌
  const USUAL = [
    [/(안내문|통신문|안내장|계획서?|보고서|기안|공문).{0,8}(작성|만들|쓰기)/, '결재 올리기'],
    [/(안내문|통신문|안내장).{0,12}(결재|상신)/, '가정에 안내문 보내기'],
    [/(동의서|신청서|회신서|조사서|희망서).{0,12}(배부|발송|보내|나눠|안내)/, '회신 모으기'],
    [/(수합|취합|모으기|걷기|수요\s*조사|희망\s*조사)/, '모은 결과 정리해서 내기'],
  ];
  const fromUsual = (item) => USUAL.filter(([re]) => re.test(item.text)).map(([, text]) => ({ text, why: '보통' }));

  // 돌려주는 값: [{ text, due?, why: '전에'|'쪽지'|'보통' }] 최대 3개
  function suggest(item, list, now = new Date()) {
    const seen = new Set([squash(item.text), ...list.filter((x) => x.prev === item.id || (item.msgKey && x.msgKey === item.msgKey)).map((x) => squash(x.text))]);
    const out = [];
    const take = (arr, max) => { for (const s of arr) { const k = squash(s.text); if (out.length >= max || !k || seen.has(k)) continue; seen.add(k); out.push({ text: s.text, why: s.why, ...(s.due ? { due: s.due } : {}) }); } };
    take(fromHistory(item, list), 2); // 쪽지 추천 자리는 남겨 둠
    take(fromMessage(item, ymd(now)), MAX);
    if (!out.length) take(fromUsual(item), MAX);
    return out;
  }

  const api = { suggest, msgBody, similar, squash, noWhen, VERB, _actions: actions }; // 뒤의 것들은 coolmsg/title-suggest.js 도 씀
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FlowSuggest = api;
})(typeof window !== 'undefined' ? window : globalThis);
