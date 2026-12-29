// 쪽지를 할 일로 만들 때 제목 추천 (화면 없이 계산만). 이 PC 안에서 글의 규칙과 배운 것으로만 찾고, 글을 밖으로 보내지 않습니다.
// - 전에: 비슷한 쪽지에 선생님이 직접 적었던 제목
// - 제목: 쪽지 제목에서 인사·'안내' 같은 말을 뺀 것. 제목에 할 일이 없으면 본문에서 부탁한 일을 붙임
// - 본문: 본문에서 부탁한 일 ('실적 제출'). 제목이 '안녕하세요…'처럼 문장일 때 씀
//         부탁한 일 없이 행사를 알리는 쪽지면 언제 무슨 행사인지 ('1월 4일(월) 방과 후 마지막 학생회')
// - 원래: 쪽지 제목 그대로. 인사말이거나 글 중간에서 끊긴 제목이면 다른 후보가 있을 때 보여 주지 않음
// 고치면 배웁니다(learn, data.json 의 titleModel). 처음에는 규칙 점수만으로 고릅니다.
//   { n: 배운 횟수, v: 규칙 판, kinds: { 제목·합침·행사·본문·짧게·원래: 점수 }, tail: '제출' 대신 '제출하기'로 적은 정도, pairs: [{ k: 쪽지 제목, t: 적은 제목 }], boot: 이미 만든 할 일로 배웠음 }
(function (root) {
  const node = typeof module === 'object' && module.exports;
  const DD = node ? require('./duedate') : root.DueDate;
  const FS = node ? require('../flow/suggest') : root.FlowSuggest;
  const MAX = 3; // 맨 위 하나는 칸에 채우고 나머지를 단추로
  const BASE = { 제목: 10, 합침: 8, 행사: 9, 본문: 7, 짧게: 5, 원래: 3 };
  const WHY = { 합침: '제목', 짧게: '제목', 행사: '본문' }; // 화면에는 묶어서
  const K_MAX = 8, MAX_PAIRS = 300, LIKE = 0.7;

  const one = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const VERB = `${FS.VERB}|답장|응답|답변|확정|파악|청소|정비|기재|체크|마감|주문|구입|보관|수령|이용|선정|추천|설치|삭제|숙지|공유|저장|지도`;
  const VERB_RE = new RegExp(`(?:${VERB})(?!\\s*(?:된|한|할|용|자|처|물|란|시|여부|기한|기간|일정|방법|양식|수량|명단|결과|시간)|구역|[서표지문실함])`);
  const TAIL_RE = new RegExp(`(?:${VERB})$`);

  // ---------- 쪽지 제목 다듬기 ----------
  const TAG = /^\s*(?:re|fw|fwd|전달|회신)\s*[:：]\s*|^\s*[[【<(][^\])】>]{0,16}[\])】>]\s*/i;
  const EXTRA = /\s*[[(【<][^\])】>]*(?:안내|요청|필독|긴급|중요|재송|수정본|까지|마감|담당|대상|[~∼]|\d\s*[/.]\s*\d)[^\])】>]*[\])】>]/g;
  const DECO = /[\p{Extended_Pictographic}\uFE0F\u200D★☆♥♡●○■□◆◇▶▷※♣♧!~^]+|[ㅠㅜㅋㅎ]+|(?:필독|긴급|중요)(?=\s*[★☆!\])】])/gu;
  const END = /\s*(?:관련|에\s*대한|에\s*관한)?\s*(?:(?:재|추가|긴급)?\s*(?:안내|알림|공지|요청|부탁|협조|독려|전달\s*사항)(?:\s*의)?(?:\s*(?:건|사항|말씀|좀|드립니다|드려요|드릴게요|합니다|해요|입니다|바랍니다))*|의?\s*건|관련)\s*[.]*$/;
  const PLEASE = /\s*(?:해|하여)\s*(?:주세요|주십시오|주시기\s*바랍니다|주시면\s*감사하겠습니다)\s*[.]*$/;
  const SENTENCE = /(?:니다|세요|셔요|까요|에요|예요|어요|아요|어서요|는데요|십시오|시오|드려요|습니까|[,…])[\s.!~?^]*$|\.{2,}$/;
  const GREETING = /^(?:(?:[\d가-힣]+\s*)?(?:담임|부장)?\s*선생님(?:들)?(?:께|[\s,]|$)|[가-힣\s]{1,12}입니다|안녕|수고|선생님|샘들|쌤들|교직원\s*여러분|전체|여러분|죄송|감사|급합|급해|급한|바쁘|고생|좋은\s|즐거운\s|행복한\s)/;
  function tidy(title) {
    let v = one(title).replace(DECO, ' ').replace(/^\s*(?:필독|긴급|중요)\s+/, '');
    v = one(v).replace(/^(?:선생님(?:들)?|샘들|쌤들)\s*[,.]*\s+(?=\S)/, '').replace(/^안녕하세요\s*[,.]*\s+(?=\S)/, '');
    for (let i = 0; i < 3; i++) { // '[교무부] (긴급) …'. 학년·반을 적은 꼬리표는 남김
      const m = TAG.exec(v);
      if (!m || /\d\s*(?:학년|반)/.test(m[0])) break;
      v = v.slice(m[0].length);
    }
    v = v.replace(EXTRA, ' ').trim();
    for (let i = 0; i < 3; i++) { const w = v.replace(PLEASE, '').replace(END, '').trim(); if (w === v) break; v = w; }
    return one(v.replace(/[\s.,!~:;·\-]+$/, ''));
  }
  const vague = (title, topic) => topic.length < 2 || GREETING.test(topic) || SENTENCE.test(topic) || /\.{2,}$|…$/.test(one(title));

  // ---------- 본문에서 부탁한 일 ----------
  // 다음 할 일 추천(flow/suggest.js)은 낱낱의 단계를 뽑고, 여기서는 쪽지 하나를 대표하는 '무엇을 어떻게'를 찾습니다.
  const NATIVE = [['보내', '보내기'], ['올려', '올리기'], ['모아', '모으기'], ['걷어', '걷기'], ['나눠', '나눠 주기'], ['나누어', '나눠 주기'], ['알려', '알리기'], ['적어', '적기'], ['챙겨', '챙기기'], ['넣어', '넣기'], ['비워', '비우기'], ['답', '답하기'], ['내', '내기']];
  const ASKED = '해\\s*(?:주|보시)|하여|하고|하신\\s*(?:후|뒤|다음)|하시[어고기]|하셔서|하시면\\s*(?:됩|감사)|하면\\s*됩|한\\s*(?:후|뒤|다음)|할\\s*것|바랍|바라|부탁|요망|요청|후(?![가-힣])|뒤(?![가-힣])|및(?![가-힣])|주시|주세요|주십|주셔';
  const ACT = new RegExp(`(${VERB})(?:을|를)?\\s*(?:${ASKED})|(?<![가-힣])(${NATIVE.map((n) => n[0]).join('|')})(?:서(?![가-힣])|\\s*(?:주[시세십실셔]|줘)|\\s*(?:후|뒤)(?![가-힣]))`, 'g');
  const SEND = /^(?:제출|회신|답장|응답|반납|보내기|내기|답하기)$/;
  const WEAK = /^(?:확인|안내|공지|참석|참여|진행|실시|준비|지도|알리기|체크|숙지|답하기)$/;
  const HAND = /^(?:배부|배포|수합|취합|걷기|모으기|나눠 주기)$/; // 학생에게 하는 일: 제목의 '신청'은 학생이 하는 것
  const IF = /(?:있으면|있으시면|있을\s*경우|있는\s*경우|필요하면|필요하시면|원하시면|생기면|어려우시면)/;
  const PLEAD = /주[세시십실셔]|줘|바라|바랍|부탁|요망|요청|할\s*것|하시?면\s*(?:됩|감사)/;
  const SKIP = /^(?:꼭|반드시|빠짐없이|바로|그리고|그런데|그래서|또는|또한|및|이를|이후|후|뒤|다음|먼저|각자|각|각각|모두|모든|다|전부|함께|직접|미리|다시|최대한|빨리|가급적|가능한|가능하면|혹시|아직|아래|해당|잘|제|저|저희|우리|좀|정도|등|이번|이|그|전에|후에|때|다름이|기한|내|내로|이상|금일|오늘|내일|첨부|첨부한|첨부된|붙임|함께)$/;
  const PLAIN = /^(?:첨부파일|파일|양식|서식|내용|링크|붙임|자료|것|사항|부분|항목|답|답장|연락|바쁘시겠지만)$/; // 이것만으로는 무엇인지 모르는 말
  const PERSON = /(?:선생님|선생님들|담임|분|분들|교사|교과|학급|부서|학생|학생들|담당자|여러분)(?:께서|에서)?$/;
  const CUT = /(?:아니라|아니고|려고|니다|오니|으니|므로|때문에|면|경우|하여|하고|하며|이며|인데|는데|지만|니까|어서|아서|해서|셔서|있어|서요|네요|데요|고요|어요|아요|까요|도록|더라도|시고|시어|드리며)[,.!?]*$/;
  const MODIFY = /(?:하는|되는|있는|시는|없는|된|될|할|갈|던|드린|하실|않은|하신|않으신|실시한|작성한|나온|위한|대한)$/;
  const WHERE = /(?:[가-힣]{2,}(?:으로|로|에|에서|까지|부터|씩|별로|마다|대로|맞게)|[가-힣]+(?:에게|께))$/;

  // '…께서는 요양호 학생을 파악하여 첨부한 명단에' → 부탁한 말 바로 앞의 '무엇을'
  function thing(raw) {
    const words = FS.noWhen(raw.replace(/\([^)\n]*\)|https?:\S+|[가-힣]+[와과]\s*(?:함께|같이)/g, ' ')).split(/[\s,·:;•●■□▶◦※*~^!?."'ㅠㅜ]+/).filter((w) => /[가-힣A-Za-z0-9]/.test(w));
    let from = 0;
    words.forEach((w, i) => { if (CUT.test(w) || MODIFY.test(w) || (/(?:은|는|께서)$/.test(w) && (w.length > 2 || w === '분은') && (i < words.length - 1 || PERSON.test(w.replace(/(?:은|는)$/, ''))))) from = i + 1; });
    // '노트북은 12/30까지 반납해 주세요': 뒤에 남은 물건이 없으면 '은' 앞의 말이 무엇
    if (from && /[은는]$/.test(words[from - 1]) && !PERSON.test(words[from - 1].slice(0, -1)) && words.slice(from).every((w) => SKIP.test(w) || WHERE.test(w))) from--;
    let rest = words.slice(from);
    const to = /(?:에게|께)(?:\s|$)/.test(rest.join(' ')); // 누구에게 하는 일인지
    let end = -1;
    rest.forEach((w, i) => { if (/[을를]$/.test(w)) end = i; });
    const direct = end >= 0;
    if (direct) rest = rest.slice(0, end + 1);
    rest = rest.filter((w) => !SKIP.test(w) && !WHERE.test(w) && !/^\d+$/.test(w)).slice(-4)
      .map((w, i, all) => (i === all.length - 1 && w.length > 2 ? w.replace(/(?:을|를|은|는)$/, '') : w.replace(/[을를]$/, ''))).filter((w) => w && !SKIP.test(w));
    if (rest.every((w) => PERSON.test(w))) rest = []; // '학급 학생들에게'
    if (rest.length && PLAIN.test(rest.at(-1))) rest = rest.length > 1 ? rest : [];
    return { noun: rest, direct, to };
  }
  function asks(body) {
    const out = [];
    let last = []; // 앞에서 말한 '무엇을': '신청서를 배부합니다. 나눠주시고' → 신청서
    for (const s of String(body || '').replace(/\r/g, '').split(/\n|(?<=[가-힣)ㅠ~!])[.!?~]+(?=\s|$)/)) {
      if (/문의|궁금/.test(s)) continue;
      let from = 0, m, any = false;
      ACT.lastIndex = 0;
      while ((m = ACT.exec(s))) {
        const raw = s.slice(from, m.index);
        const verb = m[1] || NATIVE.find((n) => n[0] === m[2])[1];
        from = m.index + m[0].length;
        const rest = /^[가-힣]*(?:\s*(?:드립|주시|주세요|주십시오|바랍|부탁|감사)[가-힣]*)*/.exec(s.slice(from));
        if (rest) { from += rest[0].length; ACT.lastIndex = Math.max(m.index + m[0].length, ACT.lastIndex); }
        if (!PLEAD.test(s.slice(m.index + (m[1] || m[2]).length))) continue; // '수정하여 배부합니다'는 보낸 사람이 하는 일
        if (IF.test(raw)) continue; // '이상 있으면 알려 주세요'
        const o = thing(raw);
        any = true;
        const noun = o.noun.length ? o.noun : last;
        if (o.noun.length) last = o.noun;
        out.push({ noun, verb, to: o.to, own: o.noun.length > 0 });
      }
      if (any) continue;
      // 부탁이 아닌 문장: '수행평가 점수 다 입력하셨을까요?', '업무분장 희망서를 받고 있습니다', '송별회를 합니다'
      const v = new RegExp(`^(.*?)(?:${VERB})(?:하[셨지]|을?\\s*(?:안|못|받|진행|실시)|합니다)`).exec(s);
      const g = /^(.*[가-힣][을를])(?=\s|$)/.exec(s);
      const o = thing((v && v[1]) || (g && g[1]) || '');
      if (o.noun.length) last = o.noun;
    }
    return out;
  }
  // 쪽지를 대표하는 일: 내는 일이 있으면 그것, 없으면 처음 부탁한 일 ('확인'·'참석' 같은 말은 나중에)
  const main = (acts) => acts.find((a) => SEND.test(a.verb) && a.verb !== '답하기') || acts.find((a) => !WEAK.test(a.verb)) || acts[0];

  // ---------- 본문에서 알리는 행사 ----------
  // '1월 4일(월) 방과 후에 마지막 학생회가 열립니다' → '1월 4일(월) 방과 후 마지막 학생회'. 언제인지가 중요하므로 날짜를 남김
  const HELD = /^(?:열립니다|열려요|열릴|열리[니며오]|개최|있습니다|있어요|있을\s*예정|있사오니|있으니|예정입니다|합니다|해요|실시|진행|갖습니다|갖겠|됩니다|시작)/;
  const DAY_AT = /(?:(?:20\d\d\s*[.년]\s*)?\d{1,2}\s*(?:월\s*\d{1,2}\s*일|[./]\s*\d{1,2}\.?(?!\d))|\d{1,2}일|(?:이번|다음|다다음)\s*주\s*(?:[월화수목금토일]요일)?|[월화수목금토일]요일|오늘|금일|내일|명일|모레)\s*(?:\([^)\n]{1,5}\))?/;
  const MORE_AT = /^\s*,?\s*(?:\([^)\n]{1,5}\)|(?:오전|오후)?\s*\d{1,2}\s*(?::\s*\d{2}|시(?:\s*\d{1,2}\s*분|\s*반)?)|오전|오후|아침|점심\s*시간|방과\s*후|종례\s*후|조회\s*(?:시간|때)|\d\s*(?:[~∼-]\s*\d\s*)?교시(?:\s*후)?|[월화수목금토일]요일)/;
  function event(body) {
    for (const s of String(body || '').replace(/\r/g, '').split(/\n|(?<=[가-힣)])[.!?~]+(?=\s|$)/)) {
      const d = DAY_AT.exec(s);
      if (!d) continue;
      let at = d[0], rest = s.slice(d.index + at.length), m;
      while ((m = MORE_AT.exec(rest))) { at += m[0]; rest = rest.slice(m[0].length); }
      if (/^\s*(?:까지|이전|전까지|중으로|부터\s*$|내로|은|는|이라|입)/.test(rest)) continue; // 마감은 행사가 아님
      rest = rest.replace(/^\s*(?:부터|에|엔|에는)(?=\s)/, ' ');
      const h = /^(.*?[가-힣])(?:이|가|을|를)\s+(?=(.*))/.exec(rest);
      if (!h || !HELD.test(h[2].replace(/^[가-힣\d\s]{1,12}에서\s+/, ''))) continue;
      const words = h[1].split(/\s+/).filter((w) => w && !/[가-힣]{2,}에서$/.test(w));
      let from = 0;
      words.forEach((w, i) => { if (CUT.test(w) || /[을를은는]$/.test(w)) from = i + 1; });
      const what = words.slice(from).slice(-5).join(' ').replace(/^[\s,]+/, '');
      if (what.length >= 2 && !/(?:분|선생님|것|수|일|경우|학생|문제|변경)$/.test(what)) return one(`${at} ${what}`);
    }
    return null;
  }

  // 제목 칸을 비우면 쿨메신저가 본문 앞부분을 제목으로 넣음: 글 중간에서 끊긴 것은 제목으로 보지 않음
  function clipped(title, body) {
    const sq = (x) => x.replace(/[\s.…]+/g, '');
    const t = sq(title), at = t.length < 12 ? -1 : sq(body.slice(0, 400)).indexOf(t);
    if (at < 0 || at > 40) return false;
    let n = 0;
    for (const line of body.split('\n')) { n += sq(line).length; if (n >= at + t.length) return n > at + t.length; }
    return false;
  }
  // 부탁도 행사도 못 찾았을 때: 인사 다음 첫 문장을 줄여서. '내일 급식은 간편식으로 제공됩니다' → '내일 급식은 간편식으로 제공'
  function gist(body) {
    for (const x of String(body || '').split(/\n|(?<=[가-힣)])[.!?~]+(?=\s|$)/)) {
      const v = tidy(x);
      if (v.length < 6 || GREETING.test(v) || /(?:많으십니다|많으시|감사|죄송|부탁|입니다|바랍니다)[\s.!~]*$/.test(v)) continue;
      return v.replace(/\s*(?:\s수\s*있[가-힣]*|되었습니다|하였습니다|했습니다|됐습니다|됩니다|합니다|드립니다|되었어요|했어요|돼요|해요)$/, '').slice(0, 40);
    }
    return null;
  }

  // ---------- 후보 ----------
  function rules(title, body) {
    const raw = one(title);
    const text = String(body || '').replace(/\r/g, '');
    const topic = tidy(raw);
    const held = event(text);
    const blur = vague(raw, topic) || clipped(raw, text);
    // 제목이 본문 첫 줄을 옮긴 것이면 같은 말을 두 번 보지 않게
    const src = blur && raw && !one(text).startsWith(raw.replace(/[.…]+$/, '')) ? `${raw}\n${text}` : text;
    const acts = asks(src);
    const out = [];
    const add = (kind, t) => { const v = one(t).slice(0, 80); if (v.length >= 2) out.push({ kind, text: v }); };
    const goal = main(acts);
    const say = (a) => `${a.noun.join(' ')} ${a.verb}`;
    if (!blur) {
      const bare = FS.noWhen(topic); // 날짜는 마감 칸에 따로 나오므로 할 일 제목에서는 뺌
      const name = bare.length >= 2 ? bare : topic;
      const hand = acts.length && HAND.test(acts[0].verb) && !topic.includes(acts[0].verb) && /(?:신청|조사|동의)$/.test(topic) ? acts[0] : null;
      if (hand && hand.noun.length) add('합침', say(hand));
      else if (VERB_RE.test(topic) || /사항$/.test(topic)) add('제목', name);
      else if (goal && topic.length <= 40) {
        const more = goal.noun.filter((w) => !topic.includes(w.slice(0, 2)));
        const same = goal.noun.length && topic.includes(goal.noun.at(-1).slice(0, 2)); // 제목에 이미 나온 것
        const extra = same || !goal.own ? '' : more.join(' ');
        if (`${name} ${extra}`.length <= 22) add('합침', `${name} ${extra} ${goal.verb}`);
        else if (WEAK.test(goal.verb) && !goal.own) add('합침', `${name} ${goal.verb}`);
      }
      if (!VERB_RE.test(topic) || hand) add('짧게', topic);
    }
    // 행사를 알리고 '안내·참석'만 부탁한 쪽지면 언제 무슨 행사인지가 제목
    if (held && blur) add(goal && !WEAK.test(goal.verb) ? '짧게' : '행사', held);
    const good = acts.filter((a) => a.noun.length);
    for (const a of [goal, ...good].filter((x, i, all) => x && x.noun.length && all.indexOf(x) === i).slice(0, 2)) add('본문', say(a));
    if (!out.length) { const g = gist(text); if (g) add('본문', g); }
    // 인사말이나 중간에 끊긴 제목은 고를 일이 없으므로 다른 것이 있으면 보여 주지 않음
    const first = DD.suggestTitle(title, text), plain = tidy(first);
    if (!out.length || !(GREETING.test(plain) || plain.length < 2 || clipped(raw, text))) add('원래', first);
    return out;
  }

  // ---------- 전에 적은 제목 ----------
  const MONTH = /\d{1,2}(?=\s*월(?!\s*\d))/;
  const keyOf = (title) => FS.squash(tidy(title));
  function before(title, model) {
    if (!model?.pairs?.length || vague(title, tidy(title))) return null; // '안녕하세요'끼리는 비슷한 쪽지가 아님
    const me = keyOf(title);
    let best = null;
    for (const p of model.pairs) { // 최근 것부터
      const s = FS.similar(me, p.k);
      if (s >= LIKE && (!best || s > best.s)) best = { s, p };
    }
    if (!best) return null;
    // '11월 급식 점검'으로 적었던 것을 12월 쪽지에는 12월로. 다른 날짜는 뺌
    const mon = MONTH.exec(title);
    const t = FS.noWhen(best.p.t);
    return one(mon ? t.replace(MONTH, mon[0]) : t);
  }

  // 후보 만드는 규칙이 크게 바뀌면(RULES) 예전 후보로 배운 점수는 버리고, 직접 적은 제목(pairs)과 끝말(tail)만 이어 씀
  const RULES = 2;
  const kindsOf = (model) => (model?.v === RULES && model.kinds) || {};
  const styled = (t, model) => ((model?.tail || 0) >= 2 && TAIL_RE.test(t) ? `${t}하기` : t);
  function ranked(title, body, model) {
    const seen = new Set();
    const list = rules(title, body).map((c, i) => ({ ...c, i, score: BASE[c.kind] + (kindsOf(model)[c.kind] || 0) }))
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .map(({ kind, text }) => ({ kind, text: kind === '원래' ? text : styled(text, model) }));
    const old = before(title, model);
    if (old && old.length >= 2) list.unshift({ kind: '전에', text: old });
    return list.filter(({ text }) => { const k = text.replace(/\s/g, ''); return !seen.has(k) && seen.add(k); });
  }

  // 돌려주는 값: [{ text, why: '전에'|'제목'|'본문'|'원래' }] 첫째가 칸에 채울 것. 쓸 만한 원래 제목은 늘 남겨 둠
  function suggest(title, body, model) {
    const text = String(body || '').trim();
    if (!one(title) && !text.includes('\n') && text.length <= 40) return text ? [{ text, why: '원래' }] : []; // 직접 고른 짧은 글은 그대로
    const all = ranked(title, text, model);
    const top = all.slice(0, MAX);
    const raw = all.find((c) => c.kind === '원래');
    if (raw && !top.includes(raw)) top.push(raw);
    return top.map((c) => ({ text: c.text, why: WHY[c.kind] || c.kind }));
  }

  // ---------- 고치면 배우기 ----------
  // chosen: 선생님이 정한 제목. 추천과 같으면 배울 것이 없음
  function learn(old, title, body, chosen) {
    const want = one(chosen).slice(0, 80);
    const model = { ...old, v: RULES, n: old?.n || 0, kinds: { ...kindsOf(old) }, pairs: [...((old && old.pairs) || [])] };
    const list = ranked(title, body, model);
    const top = list[0];
    if (!want || !one(title) || !top || top.text === want) return { model: old, learned: false };
    const same = (a, b) => a.replace(/\s/g, '') === b.replace(/\s/g, '');
    const stem = (t) => t.replace(/\s*하기$/, '');
    if (same(stem(top.text), stem(want))) { // 끝말만 다름: '제출' ↔ '제출하기'
      const longer = /하기$/.test(want);
      if (longer !== /하기$/.test(top.text)) model.tail = Math.max(-3, Math.min(4, (model.tail || 0) + (longer ? 1 : -1)));
    } else {
      const good = list.find((c) => c.kind !== '전에' && same(stem(c.text), stem(want)));
      const bump = (k, d) => { const v = Math.max(-K_MAX, Math.min(K_MAX, (model.kinds[k] || 0) + d)); if (v) model.kinds[k] = v; else delete model.kinds[k]; };
      if (good) { bump(good.kind, 1); if (top.kind !== '전에') bump(top.kind, -1); }
      const k = keyOf(title);
      if (k.length >= 2 && !vague(title, tidy(title))) model.pairs = [{ k, t: want }, ...model.pairs.filter((p) => p.k !== k)].slice(0, MAX_PAIRS);
    }
    model.n++;
    return { model, learned: true };
  }

  // 처음 한 번: 이미 쪽지로 만든 할 일에서, 예전 추천(쪽지 제목)을 직접 고쳐 적었던 것으로 미리 배움
  function boot(list) {
    let model = { n: 0, boot: 1 };
    for (const x of list || []) {
      const t = x && x.msgKey && x.src && typeof x.src.t === 'string' ? x.src.t : '';
      const nl = t.indexOf('\n');
      if (nl < 1) continue;
      const title = t.slice(0, nl), body = t.slice(nl + 1);
      if (one(x.text) === one(DD.suggestTitle(title, body))) continue; // 그대로 넣은 것은 골랐다고 볼 수 없음
      model = learn(model, title, body, x.text).model;
    }
    return model;
  }

  const api = { suggest, learn, boot, _tidy: tidy };
  if (node) module.exports = api;
  else root.TitleSuggest = api;
})(typeof window !== 'undefined' ? window : globalThis);
