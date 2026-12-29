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
  const BASE = { 제목: 10, 합침: 8, 행사: 9, 본문: 7, 짧게: 5, 원래: 3, 문장: 20 };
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
  const END = /\s*(?:관련|에\s*대한|에\s*관한)?\s*(?:(?:(?<![가-힣])재|추가|긴급)?\s*(?:안내|알림|공지|요청|부탁|협조|독려|전달\s*사항)(?:\s*의)?(?:\s*(?:건|사항|말씀|좀|드립니다|드려요|드릴게요|합니다|해요|입니다|바랍니다))*|의?\s*건|관련)\s*[.]*$/;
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

  // ---------- 본문을 문장으로 ----------
  // 부르는 말, 인사, 누가 보냈는지는 제목이 될 수 없으므로 뺌. 문장 중간에서 바뀐 줄은 이어 붙임
  const CALL = /^(?:(?:[\d,~\s]*학년(?:\s*\d반)?|각|전체|학급|안녕하세요|안녕하십니까|네|넵|넹|좋은\s*아침)[\s,.!^]*)*(?:(?:담임|교과|부장|교장|교감|소속|담당|교직원)\s*)*(?:선생님|부장님|교장님|교감님|담임님|쌤|샘)(?:들)?(?:께서는|께서|께|은|는)?(?=[\s,.!~^?:]|$|[가-힣]{2})[\s,.!~^?:ㅠㅜ]*/;
  const HELLO = /^(?:.{0,25}(?:선생님|부장님)\s*안녕하|안녕|수고|고생|죄송|감사|반갑|더운|추운|무더|화창|날씨|좋은\s|즐거운\s|행복한\s|바쁘|바쁜|오늘도\s|항상\s|늘\s|다름이|다름\s*아니|\(?다시\s*보내|자꾸\s)|(?:많으[십시셨]|고생하[십시셨]|수고하[십시셨]|감사합니다|감사드립니다|감사해요|(?:고생|수고)\s*(?:가|이)?\s*많[가-힣]*|보내세요|되세요|보내셔요)[^가-힣]*$/;
  const FROM = /^[가-힣\d\s,&]{0,16}(?:실|부|계|과|팀|교사|담임|튜터)(?:에서|의)?\s*(?:(?:[가-힣]{3}[AB]?\s*)?(?:입니다|이에요|예요)|(?:안내|알림|알려|알립|말씀|공지)[가-힣\s]*(?:니다|드려요))(?:\s*(?:선생님|담임).*)?[^가-힣]*$|^[가-힣\d\s]{1,14}\s[가-힣]{2}(?![건안일획표료용서본문])[가-힣][AB]?\s*입니다[^가-힣]*$|^(?:안내|알려|알립|추가\s*안내|말씀)[가-힣\s]*(?:니다|드려요|안내)?[^가-힣]*$/;
  const BULLET = /^\s*(?:\d{1,2}\s*[.)]|[가-하]\s*[.)]|[-*•·●■□▶◦※①-⑳<[【(★+]|\(\d)/;
  const TO = /^[<[\s]*.{0,30}(?:선생님|부장님|담임)(?:들)?께[>\]\s]*$/; // '<1학년 담임 선생님께>'
  function sentences(body) {
    const lines = [];
    for (const l of String(body || '').replace(/\r/g, '').replace(/https?:\S+/g, ' ').replace(/([가-힣][이가은는을를])(?=[A-Z]{2})/g, '$1 ').replace(/([가-힣]{2}에서)(?=[가-힣]{3})(?!는|도|의|만|부터)/g, '$1 ').replace(/(^|\s)(오는)\s*(?=\d|[월화수목금]요일)/g, '$1')
      .replace(/(까지|에게|께서는|으로|있으신|있는|했던)(?=(?:[가-힣]{2,}))(?!까지|부터|서|써|도|는|만|의)/g, '$1 ').split('\n')) {
      const v = l.replace(/[ \t\u00a0]+/g, ' ').trim();
      const up = lines.at(-1);
      if (up && v && !BULLET.test(v) && !BULLET.test(up) && !/(?:[.!?~:)>\]^*ㅠㅜㅎㅋ]|[니시]다|요|님|님들|님께|\p{Extended_Pictographic}|\uFE0F)$/u.test(up) && up.length >= 8 && !/^\S+$/.test(up)) lines[lines.length - 1] = `${up} ${v}`;
      else lines.push(v);
    }
    const out = [];
    for (const l of lines) {
      for (let x of l.split(/(?<=[가-힣)ㅠ~!^\p{Extended_Pictographic}\uFE0F])(?:[.!?~^]+|(?<=[~!?^]))\s+|(?<=[가-힣](?:니다|세요|어요|아요|드려요))\s+(?=[가-힣0-9])/u)) {
        x = x.replace(/^[*#=\-\s]+(?=\S)/, '').replace(/[\s*=]+$/, '');
        for (let i = 0; i < 3; i++) x = x.replace(CALL, '').trim();
        x = x.replace(/^(?:다름이?\s*아니라|그리고|그런데|혹시|또한|\+)\s*,?\s*/, '');
        if (x.replace(/[^가-힣A-Za-z0-9]/g, '').length < 2 || HELLO.test(x) || FROM.test(x) || TO.test(x) || /^[가-힣]{2,6}에서\s*(?:안내|알려|알립|공지)[가-힣\s]*(?:\([^)]{0,8}\))?[^가-힣]*$/.test(x)) continue;
        out.push(x);
      }
    }
    return out;
  }

  // ---------- 본문에서 제목 노릇을 하는 말 ----------
  // '<사물함 열쇠 반납 안내>', '독감 예방접종 관련 동의서 제출 안내드립니다', '3월 당번표입니다'
  const NOTE = /^(.{3,60}?)\s*(?:관련(?:하여|해서|으로|된|한)?|에\s*대한|에\s*대해|에\s*관한|에\s*관해)?\s*(?:한\s*(?:번|가지)\s*더|다시)?\s*(?:추가\s*|재)?(?:안내|공지|공고|알림|협조)(?:\s*말씀)?\s*(?:사항)?\s*(?:입니다|드립니다|드려요|합니다|해\s*드립니다|부탁\s*드립니다)?[^가-힣]*$/;
  const IS = /^(.{3,60}?)\s*(?:관련\s*)?(?:건\s*)?(?:입니다|이에요|예요)[^가-힣]*$/;
  const GIVE = /^(.{3,50}?)(?:을|를)?\s*(?:보내|첨부|전달|올려)\s*(?:해\s*)?(?:드립니다|드려요|드렸습니다|합니다|했습니다|하였습니다|보냅니다|보내요|냅니다)[^가-힣]*$|^(.{3,50}?)(?:을|를)?\s*(?:보냅니다|보내요)[^가-힣]*$/;
  const LATE = /\s*(?:제출\s*)?(?:기한|마감|제출)\s*(?:이|은|일은|일이)?\s*(?:오늘|내일|금일).*$|(?:제출|신청)일$/;
  const LABEL = /^\s*\d{1,2}\s*[.)]?\s*(?:개요|목적|일시|장소|대상)\s*$/;
  const NAME = /[가-힣]\s*(?:방법|일정|계획|시간표|유의\s*사항|명단|신청|제출|현황)$/;
  function headline(list) {
    for (let i = 0; i < Math.min(list.length, 5); i++) {
      let v = list[i];
      const box = /^\s*[<【★*「[]+\s*([^<>【】★*[\]]{3,50}?)\s*[>】★*\]」]+\s*$/.exec(v);
      if (box && !/^(?:중요|추가\s*안내|필독|긴급|주인을|감사)|선생님/.test(box[1]) && !/드립니다|니다$/.test(box[1])) return tidyBody(box[1]);
      v = v.replace(DECO, ' ').replace(/^[\s*<\-•·●■□▶◦※]+/, '').replace(/^\d\s*[.)](?!\d)\s*/, '').trim();
      v = v.replace(/\s*\([^)\n]{8,}\)\s*$/, '');
      const m = NOTE.exec(v) || GIVE.exec(v) || IS.exec(v);
      let t = m ? m[1] || m[2] : v.length <= 45 && (NAME.test(v) || (i + 1 < list.length && LABEL.test(list[i + 1]))) ? v : '';
      if (/^\(?.{0,4}(?:일시|장소|대상|시간)/.test(t)) t = '';
      t = tidyBody(t.replace(/[을를]\s.*(?:하여|해서)(?:\s*다시)?$/, '').replace(/^(?:다음은|아래는?|첨부는?)\s+/, ''));
      if (LATE.test(t)) t = t.replace(LATE, ' 제출').replace(/제출(?:\s*제출)+/, '제출');
      if (t.length < 4 || CUT.test(t) || PLEAD.test(t) || PERSON.test(t) || /선생님(?:들)?께|^참고|하시라|^(?:제출|마감|신청)?\s*(?:일|기한|마감)[은는]\s|(?:에게|한테|께|가지)$|감사의|메[세시]지$|\d[가-힣]{3}$/.test(t) || /(?:있|없|하|되|보내|드리|경우|학생|있는|하는|고사일|활동일)$/.test(t) || t.length > 45) continue;
      return one(t);
    }
    return '';
  }
  // 앞에 붙은 '오늘은', '지난번에 안내드렸던' 같은 말은 떼고
  const AND = /\s*및\s*(?:교직원|담임|학생)\s*$/;
  const tidyBody = (t) => tidy(t.replace(/\((?![월화수목금토일](?:요일)?\))[^)\n]*\)?/g, ' ').replace(/^\d{1,2}\s*\.\s*\d{1,2}\s*\.?\s*(?:\([월화수목금토일]\))?\s*/, '').replace(/^(?:오늘은|이번\s*주말은)\s+/, '').replace(/^.*드(?:렸던|린)\s+/, '').replace(/\s*(?:건|취합\s*중|(?:요약\s*)?해)$/, '').replace(/^.*(?:니다|하여|되어|하시고|위해|위하여|으로)\s*[,.]?\s+(?=\S{2,}\s+\S)/, '')).replace(AND, '').replace(/^.*(?:시던|하던)\s+/, '').replace(/^.*(?:이후에|[가-힣]{2}에서)\s+(?=\S{2,}\s\S)/, '').replace(/\s+관련\s+/, ' ').replace(/(\S{2,})\s+(?:공문|파일)$/, '$1');

  // ---------- 본문에서 부탁한 일 ----------
  // 다음 할 일 추천(flow/suggest.js)은 낱낱의 단계를 뽑고, 여기서는 쪽지 하나를 대표하는 '무엇을 어떻게'를 찾습니다.
  const NATIVE = [['보내', '보내기'], ['올려', '올리기'], ['모아', '모으기'], ['걷어', '걷기'], ['나눠', '나눠 주기'], ['나누어', '나눠 주기'], ['알려', '알리기'], ['적어', '적기'], ['챙겨', '챙기기'], ['넣어', '넣기'], ['비워', '비우기'], ['답', '답하기'], ['눌러', '누르기'], ['가져가', '가져가기'], ['내', '내기']];
  const ASKED = '해\\s*(?:주|보시)|하여|하고|하신\\s*(?:후|뒤|다음)|하시[어고기]|하셔서|하시면\\s*(?:됩|감사)|하면\\s*됩|\\s*가능|한\\s*(?:후|뒤|다음)|할\\s*것|바랍|바라|부탁|요망|요청|후(?![가-힣])|뒤(?![가-힣])|및(?![가-힣])|주시|주세요|주십|주셔';
  const ACT = new RegExp(`(${VERB})(?:을|를)?\\s*(?:${ASKED})|(?<![가-힣])(${NATIVE.map((n) => n[0]).join('|')})(?:서(?![가-힣])|\\s*(?:주[시세십실셔]|줘)|\\s*(?:후|뒤)(?![가-힣]))`, 'g');
  const SEND = /^(?:제출|회신|답장|응답|반납|보내기|내기|답하기)$/;
  const WEAK = /^(?:확인|안내|공지|참석|참여|진행|실시|준비|지도|알리기|체크|숙지|답하기)$/;
  const HAND = /^(?:배부|배포|수합|취합|걷기|모으기|나눠 주기)$/; // 학생에게 하는 일: 제목의 '신청'은 학생이 하는 것
  const IF = /(?:있으면|있다면|있으시다면|있으시면|있을\s*경우|있는\s*경우|필요하면|필요하시면|원하시면|생기면|어려우시면)/;
  const PLEAD = /주[세시십실셔]|줘|바라|바랍|부탁|요망|요청|할\s*것|가능하[실신]|하시?면\s*(?:됩|감사)/;
  const SKIP = /^(?:꼭|반드시|빠짐없이|바로|그리고|그런데|그래서|또는|또한|및|이를|이후|후|뒤|다음|먼저|각자|각|각각|모두|모든|다|전부|함께|직접|미리|다시|최대한|빨리|가급적|가능한|가능하면|혹시|아직|아래|해당|잘|제|저|저희|우리|기존|많은|같이|기|하니|인해|안내한|하나만|한번|한|번|더|\d층|위의|전체|본인|좀|정도|등|이번|이|그|전에|후에|때|다름이|기한|내|내로|이상|금일|오늘|내일|첨부|첨부한|첨부된|붙임|함께|제게|저에게|여기|종례|조례|때|중|의|에게|쿨|시|주|건|가장|에|을|를|이|가|은|이상있음|발생함|바쁘시더라도|충분히|개별적으로|일괄|완료|수고로우시겠지만|퇴근|점심|[ㄱ-ㅎㅏ-ㅣ]+)$/;
  const PLAIN = /^(?:첨부파일|파일|양식|서식|내용|링크|붙임|자료|것|사항|부분|항목|답|답장|연락|메시지|메세지|쪽지|컴시간|컴시간\s?알리미|알리미|나이스|홈페이지|공문|방과후|종례시간|조례시간|한\s*번|파란색|빨간색|표시|바쁘시겠지만)$/; // 이것만으로는 무엇인지 모르는 말
  const PERSON = /(?:선생님|선생님들|담임|분|분들|교사|교과|학급|학교|부서|학생|학생들|담당자|여러분)(?:께서|에서)?$/;
  const CUT = /(?:아니라|아니고|려고|니다|오니|으니|므로|때문에|면|경우|하여|하고|하며|이며|인데|는데|지만|니까|어서|아서|해서|셔서|있어|빠져|들어가|내려오|서요|네요|데요|고요|어요|아요|까요|도록|더라도|시고|시어|드리며|느라|드리니|말고|고자|하지|하시라|는지|[할될]\s?수|다고|라고|해야|의해|어도|맞춰|듯이|다시피|면서)[,.!?]*$/;
  const MODIFY = /(?:하는|되는|있는|시는|없는|사라진|이신|으신|마친|중인|시간인|해드리|된|될|할|갈|던|드린|하실|않은|하신|않으신|실시한|작성한|나온|위한|대한|관한|맛있는|강력한|계획이신|발생함|적힌|정해진|희망하는|하|가능한|관련하여|관련해서)$/;
  const WHERE = /(?:[가-힣]{1,}(?:으로|로|에|에서|까지|부터|씩|별로|마다|대로|맞게)|[가-힣]+(?:에게|께))$/;

  // '…께서는 요양호 학생을 파악하여 첨부한 명단에' → 부탁한 말 바로 앞의 '무엇을'
  // 받는 사람은 무엇이 될 수 없음: '홍길동 B 선생님께', '교무부 홍길동에게'
  const WHO = /(?:[가-힣]{2,4}\s*[A-Z]?\s*)?(?:[가-힣]{0,4}(?:선생님|부장님|교장님|교감님|계원님|주무관님|실장님)|쌤|샘)(?:들)?\s*(?:께|에게|한테)(?:로)?(?=[\s,]|$)/g;
  const ONE = /^(?:[A-Za-z]|(?![책표빵컵옷돈공펜짐문약꽃떡상])[가-힣])$/; // 뜻이 없는 한 글자
  function thing(raw, again) {
    // '17시간'은 때가 아니라 분량이므로 '17시'로 읽지 않게 잠시 바꿔 둠
    const words = FS.noWhen(raw.replace(WHO, ' ').replace(/(\d+)\s*시간(?!표)/g, '$1ⓗ').replace(/(\d)\s?,\s?(?=\d\s?(?:월|학년))/g, '$1‚').replace(/\S+(?:부|계|과|실)\s+[가-힣]{2,4}(?:에게|께)(?=\s|$)/g, ' ').replace(/\([^)\n]*\)(?=[가-힣])/g, '').replace(/\([^)\n]*\)?|[^\s(]*\)|https?:\S+|[가-힣]+[와과]\s*(?:함께|같이)/g, ' ')).split(/[\s,·:;•●■□▶◦※*~^!?."'ㅠㅜ]+/).filter((w) => /[가-힣A-Za-z0-9]/.test(w));
    let from = 0;
    words.forEach((w, i) => { if (CUT.test(w) || MODIFY.test(w) || (/(?:은|는|께서)$/.test(w) && (w.length > 2 || w === '분은') && (i < words.length - 1 || PERSON.test(w.replace(/(?:은|는)$/, ''))))) from = i + 1; });
    // '학생이', '모일 수 있도록'은 무엇이 아님
    const l = (w) => { const c = w ? w.charCodeAt(w.length - 1) - 0xAC00 : -1; return c >= 0 && c % 28 === 8; };
    words.forEach((w, i) => { if (i < words.length - 1 && (/(?:쌤|샘|님|학생|학생들|^제|저희)(?:이|가)$/.test(w) || (w === '수' && l(words[i - 1])))) from = Math.max(from, i + 1); });
    if (words.length > 1 && words.at(-1) === '수' && l(words.at(-2))) words.length = Math.max(from, words.length - 2);
    // '노트북은 12/30까지 반납해 주세요': 뒤에 남은 물건이 없으면 '은' 앞의 말이 무엇
    if (from && /[은는]$/.test(words[from - 1]) && !/(?:하|되|있|시|드리|없)는$/.test(words[from - 1]) && !PERSON.test(words[from - 1].slice(0, -1)) && words.slice(from).every((w) => SKIP.test(w) || WHERE.test(w))) from--;
    let rest = words.slice(from);
    const to = /(?:에게|께)(?:\s|$)/.test(rest.join(' ')); // 누구에게 하는 일인지
    let end = -1;
    rest.forEach((w, i) => { if (/[을를]$/.test(w)) end = i; });
    const direct = end >= 0;
    if (direct) rest = rest.slice(0, end + 1);
    rest = rest.filter((w) => !SKIP.test(w) && !WHERE.test(w) && !/^\d+$/.test(w)).slice(-4)
      .map((w, i, all) => (i === all.length - 1 && w.length > 2 ? w.replace(/(?:을|를|은|는)$/, '').replace(/([가-힣]{3,}[담항류안건표문서])[이가]$/, '$1').replace(/^((?!.*어린이)[가-힣]{4,})이$/, '$1') : w.replace(/[을를]$/, ''))).filter((w) => w && !SKIP.test(w) && !/해드리$/.test(w));
    rest = rest.filter((w) => !/^(?:학생|선생님|담임)(?:들)?[이가은는]$/.test(w));
    rest = rest.map((w) => w.replace('ⓗ', '시간').replace(/‚/g, ','));
    if (rest.every((w) => PERSON.test(w) || ONE.test(w) || /^\d+시간$/.test(w) || /[가-힣](?:에게|한테|께)$/.test(w))) rest = []; // '학급 학생들에게'
    if (rest.length && PLAIN.test(rest.at(-1))) rest = rest.length > 1 ? rest : [];
    // '당번 이름 아래 표로 들어가셔서 입력해 주세요': 무엇이 앞 마디에 있음. '교무실 책상에 두었으니'의 교무실은 곳
    if (!rest.length && from > 1 && !again) {
      let k = from - 1;
      while (k > 0 && (PERSON.test(words[k].replace(/(?:께서는|께서|은|는)$/, '')) || CUT.test(words[k]) || MODIFY.test(words[k]) || SKIP.test(words[k]) || WHERE.test(words[k]))) k--;
      const o = thing(words.slice(0, k + 1).join(' ').replace(/ⓗ/g, '시간').replace(/‚/g, ',').replace(/([가-힣]{2,})[이가]$/, '$1'), true);
      if (o.noun.length && o.noun.join('').length >= 2 && !/^[가-힣]{1,3}(?:실|함)$/.test(o.noun.at(-1))) return { ...o, to };
    }
    return { noun: rest, direct, to };
  }
  function asks(list) {
    const out = [];
    let doc = null; // '신청서에 준비물 내용이 들어갑니다' → 신청서 준비물
    let last = []; // 앞에서 말한 '무엇을': '신청서를 배부합니다. 나눠주시고' → 신청서
    for (const [at, s] of list.entries()) {
      if (/문의|궁금/.test(s)) continue;
      let from = 0, m, any = false;
      ACT.lastIndex = 0;
      while ((m = ACT.exec(s))) {
        // '행사 준비 중 준비물에 해당하는 3시간 작성' → 준비물 3시간
        const raw = s.slice(from, m.index).replace(/(?:^.*\s중\s+)?([가-힣]{2,})에\s*해당하는\s+/, '$1 ');
        const verb = m[1] || NATIVE.find((n) => n[0] === m[2])[1];
        from = m.index + m[0].length;
        const rest = /^[가-힣]*(?:\s*(?:드립|주시|주세요|주십시오|바랍|부탁|감사)[가-힣]*)*/.exec(s.slice(from));
        if (rest) { from += rest[0].length; ACT.lastIndex = Math.max(m.index + m[0].length, ACT.lastIndex); }
        if (!PLEAD.test(s.slice(m.index + (m[1] || m[2]).length))) continue; // '수정하여 배부합니다'는 보낸 사람이 하는 일
        if (IF.test(raw)) continue; // '이상 있으면 알려 주세요'
        const o = thing(/^참[여석]$/.test(verb) ? raw.replace(/([가-힣]{3,})에(?=\s)/, '$1를') : raw);
        any = true;
        if (doc && o.noun.includes(doc.at(-1))) o.noun = [...doc.slice(0, -1), ...o.noun].slice(-5);
        const noun = o.noun.length ? o.noun : last;
        if (o.noun.length) last = o.noun;
        out.push({ noun, verb, to: o.to, own: o.noun.length > 0, direct: o.direct, at });
      }
      if (any) continue;
      const d = /^(.*[가-힣])에(?:는|도)?\s+([가-힣]{2,}(?:\s[가-힣]{2,})?)\s*(?:이|가)\s*(?:들어갑|들어가|포함)/.exec(s);
      if (d) {
        const o = thing(d[1].replace(/\d{2,4}\s*(?:학년도|년도|년)/g, ' ')).noun, what = d[2].replace(/\s*(?:내용|부분|항목)$/, '');
        if (o.length && what.length >= 2) { doc = last = [...o.slice(0, -1), o.at(-1).replace(/(서|표)안$/, '$1'), what]; continue; }
      }
      // '당번표를 오늘 중 쿨로 부탁드립니다'
      const w = /^(.*[가-힣)])(?:을|를)\s.*(?:쿨|메신저|저에게|제게|저한테|메일)(?:로)?\s.*(?:부탁|주세요|바랍)/.exec(s);
      if (w) { const o = thing(w[1]); if (o.noun.length) { last = o.noun; out.push({ noun: o.noun, verb: '보내기', to: o.to, own: true, direct: true, at }); continue; } }
      // 부탁이 아닌 문장: '수행평가 점수 다 입력하셨을까요?', '업무분장 희망서를 받고 있습니다', '송별회를 합니다'
      const v = new RegExp(`^(.*?)(?:${VERB})(?:하[셨지]|(?:을\\s*|\\s+)(?:안|못)|을?\\s*(?:받|진행|실시)|합니다)`).exec(s);
      const g = /^(.*[가-힣][을를])(?=\s|$)/.exec(s);
      const c = /^(.*[가-힣])(?:이|가)\s*(?:도착|나왔|왔습|준비되|완성)/.exec(s); // '달력이 도착했습니다. 배부 부탁드립니다'
      const o = thing((v && v[1]) || (g && g[1]) || (c && c[1]) || '');
      if (o.noun.length) last = o.noun;
      else if (!last.length) { // '사물함이 신청한 수보다 많습니다. 확인 부탁드려요'
        const u = /^((?:[가-힣A-Za-z\d]+\s){0,2}?[가-힣]{3,})(?:이|가)\s/.exec(s);
        if (u && !PERSON.test(u[1]) && !/[가-힣]{2}(?:에|에서|은|는|로|한|된)\s/.test(u[1])) last = u[1].split(' ');
      }
    }
    return out;
  }
  // 쪽지를 대표하는 일: 내는 일이고, 무엇인지 그 문장에 적혀 있고, 앞에 나온 것
  function main(acts) {
    const score = (a) => (SEND.test(a.verb) && a.verb !== '답하기' ? 3 : WEAK.test(a.verb) ? 0 : 2)
      + (a.noun.length ? 2 : 0) - (a.own ? 0 : 0.5) + (a.noun.join('').length >= 5 ? 1 : 0) - Math.min(a.at, 8) * 0.5;
    return acts.reduce((x, y) => (!x || score(y) > score(x) ? y : x), null) || undefined;
  }

  // ---------- 본문에서 알리는 행사 ----------
  // '1월 4일(월) 방과 후에 마지막 학생회가 열립니다' → '1월 4일(월) 방과 후 마지막 학생회'. 언제인지가 중요하므로 날짜를 남김
  const HELD = /^(?:열립니다|열려요|열릴|열리[니며오]|개최|있습니다|있어요|있을\s*예정|있사오니|있으니|예정입니다|합니다|해요|실시|진행|갖습니다|갖겠|됩니다|시작)/;
  const DAY_AT = /(?:(?:20\d\d\s*[.년]\s*)?\d{1,2}\s*(?:월\s*\d{1,2}\s*일|[./]\s*\d{1,2}\.?(?!\d))|\d{1,2}일|(?:이번|다음|다다음)\s*주\s*(?:[월화수목금토일]요일)?|[월화수목금토일]요일|오늘|금일|내일|명일|모레)\s*(?:\([^)\n]{1,5}\))?/;
  const MORE_AT = /^\s*,?\s*(?:\([^)\n]{1,5}\)|(?:오전|오후)?\s*\d{1,2}\s*(?::\s*\d{2}|시(?:\s*\d{1,2}\s*분|\s*반)?)|오전|오후|아침|점심\s*시간|방과\s*후|종례\s*후|조회\s*(?:시간|때)|\d\s*(?:[~∼-]\s*\d\s*)?교시(?:\s*후)?|[월화수목금토일]요일)/;
  function event(list) {
    for (const s of list.slice(0, 6)) {
      // '다음 주 독서모임은 3월 4일(목) 2시에 합니다' → '3월 4일(목) 2시 독서모임'
      const np = /([가-힣]{2,12}(?:\s[가-힣]{2,8})?)(?:은|는)\s+(\d{1,2}월\s*\d{1,2}일\s*(?:\([^)]{1,3}\))?\s*(?:\d{1,2}시(?:\s*\d{1,2}분|\s*반)?)?)\s*에\s*(?:하도록|합니다|하겠|열|진행|있)/.exec(s);
      if (np) return one(`${np[2]} ${np[1].replace(/^(?:다음|이번)\s*주?\s*|^주\s/, '')}`);
      const run = new RegExp(`^(?:오는\\s*)?((?:${DAY_AT.source})(?:\\s*[월화수목금토일]요일)?)은\\s+([^,]{3,24}?)(?:\\([^)]*\\))?(?:으로|로)\\s*(?:운영|진행|변경)`).exec(s.replace(/요일\s*\(\d+일\)/, '요일'));
      if (run && !/아래|다음|같이/.test(run[2])) return one(`${run[1]} ${run[2]}`);
      const d = DAY_AT.exec(s);
      if (!d) continue;
      let at = d[0], rest = s.slice(d.index + at.length), m;
      while ((m = MORE_AT.exec(rest))) { at += m[0]; rest = rest.slice(m[0].length); }
      if (/^\s*(?:까지|이전|전까지|중으로|부터\s*$|내로|은|는|이라|입)/.test(rest)) continue; // 마감은 행사가 아님
      rest = rest.replace(/^\s*(?:부터|에|엔|에는)(?=\s)/, ' ');
      const h = /^(.*?[가-힣])(?:이|가|을|를)\s+(?=(.*))/.exec(rest);
      if (!h || !HELD.test(h[2].replace(/^[가-힣\d\s]{1,12}에서\s+/, ''))) continue;
      const words = h[1].split(/\s+/).filter((w) => w && !/[가-힣]{2,}(?:에서|으로|로)$/.test(w));
      let from = 0;
      words.forEach((w, i) => { if (CUT.test(w) || /[을를은는]$/.test(w)) from = i + 1; });
      const what = words.slice(from).slice(-4).join(' ').replace(/^[\s,]+/, '');
      if (what.length >= 2 && !/(?:분|선생님|것|수|일|경우|학생|문제|변경)$/.test(what)) return one(`${at} ${what}`);
    }
    return null;
  }

  // 제목 칸을 비우면 쿨메신저가 본문 앞 30자를 제목으로 넣음(대부분의 쪽지가 그럼). 그런 것은 제목으로 보지 않고 본문에서 찾음
  function clipped(title, body) {
    const sq = (x) => x.replace(/[\s.…]+/g, '');
    const t = sq(title), b = sq(body.slice(0, 600));
    if (t.length < 12 || b.length < 6) return false;
    const at = b.indexOf(t.slice(0, Math.min(t.length, b.length)));
    return (at >= 0 && at <= 40) || t.startsWith(b);
  }
  // 부탁도 행사도 못 찾았을 때: 인사 다음 첫 문장을 줄여서. '내일 급식은 간편식으로 제공됩니다' → '내일 급식은 간편식으로 제공'
  function gist(list) {
    for (const x of list) {
      let v = tidy(x);
      if (v.length < 6 || GREETING.test(v)) continue;
      // '교무실 칠판에 당번표 붙여두었습니다' → 당번표
      const put = /^(?:.*[가-힣](?:에|에다)\s+)?(\S.{2,28}?)(?:을|를)?\s*(?:부착|게시|비치|업로드|첨부|배부|탑재|공람|붙여|올려|넣어)(?:해|하여)?\s*(?:두었|뒀|놓았|놨|드렸|했|하였|드립|둡)/.exec(v);
      if (put && !/[이가은는]\s/.test(put[1])) return { text: put[1], sure: true };
      if (v.length > 24) { // 긴 문장은 처음 나오는 '무엇을'만
        const g = /^(.{4,40}?[가-힣])(?:을|를)(?=\s)/.exec(x), o = g && thing(`${g[1]}를`).noun;
        if (o && o.join('').length >= 4) return { text: o.join(' ') };
      }
      v = v.replace(/\s*(?:\s수\s*있[가-힣]*|되었습니다|하였습니다|했습니다|됐습니다|됩니다|합니다|드립니다|바랍니다|되었어요|했어요|돼요|해요)$/, '').replace(/\s*(?:요약\s*)?해$/, '');
      return { text: v.length > 40 ? v.slice(0, 40).replace(/\s+\S*$/, '') : v }; // 낱말 중간에서 끊지 않음
    }
    return null;
  }

  // ---------- 후보 ----------
  // 다듬다 만 것처럼 보이는 제목: '온실 창문 때문에 열려', '총무부 홍길동/ 안내'. 이런 것을 앞에 내세우지 않음
  const NOUNLIKE = /(?:회의|차이|추이|어린이|나이|높이|종이|놀이|평가|휴가|여가|참가|국가|추가|증가|전문가|단가|물가|마을|나라|자라|센터에|각자|언제나|세라)$/;
  const HANGS = /[가-힣]{2}(?:은|는|이|가|을|를|에서|하게|에게|으로|에|라|한테|해서|하고|하며|되어|이고|따라|면서|시면|위해|어도|맞춰|듯이|다시피)$/;
  const ENDS = /(?:[하되보없있할된는만]|경우|에서|에게|[다요까]|꼭|모두|이후|들께|때문|면서|시면|하면|위해|어도|맞춰|하게|알게)$/;
  function rough(text) {
    const t = text.replace(/\d{1,2}월\s*\d{1,2}일(?:\s*\([^)]*\))?은?|\([^)]*\)|「[^」]*」/g, ' ').trim();
    const w = t.split(/\s+/);
    return text.length > 40 || /[/]$|[/]\s|[ㄱ-ㅎㅏ-ㅣ]/.test(t) || ENDS.test(t) || w.slice(0, -1).some((x, i) => HANGS.test(x) && !NOUNLIKE.test(x) && !(/[이가을를]$/.test(x) && MODIFY.test(w[i + 1]))); // '열쇠를 잃은 학생'은 괜찮음
  }
  // 자신 없을 때 대신 보여 줄 쪽지 속 문장. 길면 낱말 사이에서 끊음(부탁한 문장은 끝쪽이 중요하므로 뒤에서부터)
  function sentence(list, at) {
    const v = one((list[at ?? Math.max(0, list.findIndex((x) => !/^[<(【].*[>)】]\W*$/.test(x)))] || '').replace(DECO, ' ')).replace(/[\s.,!]+$/, '');
    if (v.length <= 45) return v;
    const words = v.split(' ');
    let out = '';
    if (at === undefined) { for (const w of words) { if (`${out} ${w}`.length > 45) break; out = one(`${out} ${w}`); } return `${out}…`; }
    for (const w of words.reverse()) { if (`${w} ${out}`.length > 45) break; out = one(`${w} ${out}`); }
    return `…${out}`;
  }
  function rules(title, body) {
    const raw = one(title);
    const text = String(body || '').replace(/\r/g, '');
    const auto = vague(raw, tidy(raw)) || clipped(raw, text);
    const list = sentences(auto && raw && !clipped(raw, text) && !one(text).startsWith(raw.replace(/[.…]+$/, '')) ? `${raw}\n${text}` : text);
    const held = event(list);
    const topic = auto ? headline(list) : tidy(raw);
    const blur = !topic;
    const acts = asks(list);
    const out = [];
    let guess = false; // 부탁도 머리글도 못 찾아 첫 문장을 줄인 것
    const add = (kind, t) => { const v = one(t).slice(0, 80); if (v.length >= 2 && !(kind !== '원래' && ONE.test(v.split(' ')[0]) && v.split(' ').length <= 2 && TAIL_RE.test(v))) out.push({ kind, text: v }); };
    const goal = main(acts);
    const say = (a) => `${a.noun.at(-1) === a.verb ? a.noun.slice(0, -1).join(' ') : a.noun.join(' ')} ${a.verb}`;
    if (!blur) {
      const dated = auto && /^(?:\d{1,2}월\s*)?\d{1,2}일/.test(topic) && FS.noWhen(topic).length <= 10; // '3월 4일(목) 하루 계획'은 날짜가 이름
      const bare = dated || (auto && !/까지/.test(topic)) ? topic : FS.noWhen(topic); // 날짜는 마감 칸에 따로 나오므로 할 일 제목에서는 뺌
      const name = bare.length >= 2 ? bare : topic;
      const hand = acts.length && HAND.test(acts[0].verb) && !topic.includes(acts[0].verb) && /(?:신청|조사|동의)$/.test(topic) ? acts[0] : null;
      if (hand && hand.noun.length) add('합침', say(hand));
      else if (VERB_RE.test(topic) || /(?:사항|업무|행사|계획|결과|방법|연수|자료|양식)$/.test(topic)) add('제목', name);
      else if (goal && topic.length <= 40) {
        const more = goal.noun.filter((w) => !topic.includes(w.slice(0, 2)));
        const same = goal.noun.length && topic.includes(goal.noun.at(-1).slice(0, 2)); // 제목에 이미 나온 것
        const extra = same || !goal.own ? '' : more.join(' ');
        if (`${name} ${extra}`.length <= 22) add('합침', `${name} ${extra} ${goal.verb}`);
        else if (WEAK.test(goal.verb) && !goal.own) add('합침', `${name} ${goal.verb}`);
        else if (auto && WEAK.test(goal.verb)) add('제목', name); // 여러 가지를 알리는 쪽지는 머리글이 대표
      }
      if (!VERB_RE.test(topic) || hand) add('짧게', topic);
    }
    // 행사를 알리고 '안내·참석'만 부탁한 쪽지면 언제 무슨 행사인지가 제목
    const told = held && auto && topic && (!goal || WEAK.test(goal.verb)) && topic.split(' ').some((w) => w.length >= 2 && held.includes(w));
    if (told) out.unshift({ kind: '제목', text: held });
    if (held && blur) add(goal && !WEAK.test(goal.verb) ? '짧게' : '행사', held);
    const good = acts.filter((a) => a.noun.length);
    for (const a of [goal, ...good].filter((x, i, all) => x && x.noun.length && all.indexOf(x) === i).slice(0, 2)) add('본문', say(a));
    if (!out.length) { const g = gist(list); if (g) { add('본문', g.text); guess = !g.sure && g.text.length > 20; } }
    // 인사말이나 중간에 끊긴 제목은 고를 일이 없으므로 다른 것이 있으면 보여 주지 않음
    const first = DD.suggestTitle(title, text), plain = tidy(first);
    if (!out.length || !(GREETING.test(plain) || plain.length < 2 || auto)) add('원래', first);
    for (const c of out) c.rough = c.kind !== '원래' && (guess || rough(c.text));
    // 내세울 만한 것이 없으면 어설프게 줄이지 않고 쪽지의 문장을 그대로
    if (auto && list.length && out.every((c) => c.rough || c.kind === '원래')) out.unshift({ kind: '문장', text: sentence(list, goal && goal.own ? goal.at : undefined) }); // '전달 부탁드립니다'만으로는 무엇인지 모르므로 첫 문장
    return out.some((c) => !c.rough) ? out.filter((c) => !c.rough) : out;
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
  const RULES = 3;
  const kindsOf = (model) => (model?.v === RULES && model.kinds) || {};
  const styled = (t, model) => ((model?.tail || 0) >= 2 && TAIL_RE.test(t) ? `${t}하기` : t);
  function ranked(title, body, model) {
    const seen = new Set();
    const list = rules(title, body).map((c, i) => ({ ...c, i, score: BASE[c.kind] + (kindsOf(model)[c.kind] || 0) }))
      .sort((a, b) => b.score - a.score || a.i - b.i)
      
      .map(({ kind, text }) => ({ kind, text: kind === '원래' || kind === '문장' ? text : styled(text, model) }));
    const old = before(title, model);
    if (old && old.length >= 2) list.unshift({ kind: '전에', text: old });
    return list.filter(({ text }) => { const k = text.replace(/\s/g, ''); return !seen.has(k) && seen.add(k); });
  }

  // 돌려주는 값: [{ text, why: '전에'|'제목'|'본문'|'문장'|'원래' }] 첫째가 칸에 채울 것. 쓸 만한 원래 제목은 늘 남겨 둠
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
