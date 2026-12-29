// 제목 추천 규칙을 다듬을 때 볼 글 만들기 (화면 없이 계산만, 메인 프로세스가 부름)
// 아는 이름을 지우는 것만으로는 빠뜨리기 쉬워서, 반대로 '여러 사람이 여러 번 쓴 말'만 남기고 나머지는 모두 ○○ 로 가립니다.
// - 숫자는 모두 0, 주소·메일·영어 낱말은 가림
// - 주고받은 사람 이름과, 글에서 '○○○ 학생'·'0반 ○○○'처럼 쓰인 이름은 자주 나와도 가림
// - 성씨로 시작하는 세 글자 낱말은 더 많은 사람이 썼을 때만 남김
// 보낸 사람·받은 때·첨부 이름은 아예 넣지 않습니다. 결과는 화면에 보여 주기만 하고, 보낼지는 선생님이 정합니다.
const FS = require('../flow/suggest');
const TS = require('./title-suggest');
const TodoTag = require('../todo-tag');

const HIDE = '○○';
const MIN = { msgs: 10, people: 5 };
const MIN_NAME = { msgs: 30, people: 12 }; // 이름처럼 생긴 말 ('안내문', '이수증'은 이 정도로 흔함)
const COUNT = 300; // 클로드가 하나씩 알맞은 제목(정답)을 정하고, 그것으로 규칙과 점수를 맞춤
const SURNAME = /^[김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국은편용]/;
const NOT_NAME = new Set(['선생', '선생님', '담임', '담당', '부장', '전체', '모든', '해당', '우리', '신입', '전입', '전학', '전출', '재학', '졸업', '남', '여', '정보', '연구', '안전', '진로', '인성', '전산', '방과후', '학부모', '고객', '주무관', '실무사']);
const JOSA = /(?:에서는|으로는|에게는|께서는|이라고|에서|에게|께서|으로|까지|부터|이나|이며|이고|입니다|이랑|처럼|마다|은|는|이|가|을|를|의|에|와|과|도|만|로|나|께)$/;
const VERBS = new Set(FS.VERB.split('|'));
// 부탁하는 말투는 드물어도 남김 ('제출해', '주시기', '바랍니다')
const SAFE = new RegExp(`^(?:(?:${FS.VERB})(?:해|하여|하고|하신|하시기|하셔서|합니다)?|주세요|주시기|주시면|주십시오|바랍니다|부탁드립니다|부탁드려요|감사합니다|안녕하세요)$`);
const TOKEN = /[가-힣]+|[ㄱ-ㅎㅏ-ㅣ]+|[A-Za-z]+|\d+/g;
const URL = /(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;

const stem = (w) => { const s = w.replace(JOSA, ''); return s.length >= 2 ? s : w; };
const all = (m) => `${m.title || ''}\n${m.text || ''}`;

// 가릴 이름 모으기: 주고받은 사람 + 글 속에서 이름 자리에 쓰인 말
function findNames(messages, given) {
  const names = new Set();
  const role = (w) => NOT_NAME.has(w) || VERBS.has(w);
  for (const n of given) for (const w of String(n || '').match(/[가-힣]{2,4}/g) || []) if (SURNAME.test(w) && !role(w)) names.add(w);
  const spots = [
    /([가-힣]{2,4}?)\s*(?:학생|어머니|아버지|어머님|아버님|학부모|선생|샘|쌤|님|군(?![가-힣])|양(?![가-힣])|교사|부장)/g,
    /(?:\d\s*반|\d\s*번|\d{4,5})\s*[)\].,:]?\s*([가-힣]{2,4})(?![가-힣])/g,
  ];
  for (const m of messages) for (const re of spots) for (const [, w] of all(m).matchAll(re)) {
    const s = w.length === 4 ? stem(w) : w;
    if (s.length === 3 && SURNAME.test(s) && !role(s)) names.add(s);
  }
  return names;
}

function masker(messages, given) {
  const names = findNames(messages, given);
  // '김민수'를 '민수'로만 부른 것도. '수정'처럼 일 이름과 같은 것은 빼고
  const firsts = [...names].filter((n) => n.length === 3).map((n) => n.slice(1)).filter((f) => !VERBS.has(f));
  const firstSet = new Set(firsts);
  const heads = new Map(); // 앞 두 글자 → 이름들 (낱말마다 이름 전체를 훑지 않게)
  for (const n of names) { const k = n.slice(0, 2); if (!heads.has(k)) heads.set(k, []); heads.get(k).push(n); }
  const isName = (w) => {
    for (let i = 0; i < w.length - 1; i++) for (const n of heads.get(w.slice(i, i + 2)) || []) if (w.startsWith(n, i)) return true;
    return firstSet.has(w.slice(0, 2)) && (w.length === 2 || JOSA.test(w.slice(2)) || /^(?:이|아|야|샘|쌤|님|학생|선생)/.test(w.slice(2)));
  };
  const count = new Map(); // 낱말 → { n: 쪽지 수, who: 보낸 사람들 }
  for (const m of messages) {
    for (const w of new Set((all(m).replace(URL, ' ').match(/[가-힣]+/g) || []).map(stem))) {
      let c = count.get(w);
      if (!c) count.set(w, c = { n: 0, who: new Set() });
      c.n++; if (c.who.size < MIN_NAME.people) c.who.add(m.sender);
    }
  }
  const common = (w) => {
    if (isName(w)) return false;
    const s = stem(w), c = count.get(s);
    if (SAFE.test(w) || VERBS.has(s)) return true;
    const min = (s.length === 3 || s.length === 2) && SURNAME.test(s) ? MIN_NAME : MIN;
    return !!c && c.n >= min.msgs && c.who.size >= min.people;
  };
  return (text) => String(text || '').replace(URL, HIDE)
    .replace(TOKEN, (w) => (/\d/.test(w) ? '0' : /^[가-힣]/.test(w) && common(w) ? w : HIDE))
    .replace(/[^\s가-힣0○.,:;!?~()[\]/<>【】·\-]/g, '')
    .replace(/○○(?:[\s·,]*○○)+/g, HIDE)
    .replace(/[^\S\n]+/g, ' ').trim();
}

const share = (t) => { const k = (t.match(/[가-힣]{2,}/g) || []).length, h = (t.match(/○○/g) || []).length; return k / (k + h || 1); };
const ASKING = /주세요|주십시오|주시|바랍|바라|부탁|요망|요청/;

// messages: [{ key, sender, title, text }] 최근 것부터, names: 주고받은 사람, todos: 할 일(쪽지로 만든 것에서 적은 제목을 봄)
// 돌려주는 값: { text, n: 넣은 쪽지 수 }
function make(messages, { names = [], todos = [], model = null, count = COUNT } = {}) {
  const hide = masker(messages, names);
  const wrote = new Map((todos || []).filter((x) => x && x.msgKey).map((x) => [Number(x.msgKey), TodoTag.strip(x.text)]));
  const seen = new Set();
  const rows = [];
  // 할 일로 만든 쪽지 먼저 (내가 적은 제목을 견줄 수 있음)
  for (const m of [...messages.filter((x) => wrote.has(x.key)), ...messages.filter((x) => !wrote.has(x.key))]) {
    if (rows.length >= count) break;
    const asks = String(m.text || '').split(/\n|(?<=[가-힣)])[.!?]+(?=\s|$)/).filter((s) => ASKING.test(s) && s.trim().length <= 150).slice(0, 3).map(hide);
    if (!wrote.has(m.key) && !asks.length) continue;
    const title = hide(m.title);
    const body = `${title}\n${asks.join(' / ')}`;
    if (share(body) < 0.4 || seen.has(body)) continue; // 거의 다 가려졌거나 같은 글
    seen.add(body);
    const pick = TS.suggest(m.title, m.text, model)[0]?.text || '';
    rows.push([`${rows.length + 1}. 제목: ${title || '(없음)'}`, asks.length ? `   부탁: ${asks.join(' / ')}` : '', `   추천: ${hide(pick)}`,
      wrote.has(m.key) ? `   내가 적은 제목: ${hide(wrote.get(m.key))}` : ''].filter(Boolean).join('\n'));
  }
  return {
    n: rows.length,
    text: rows.length ? `# 할 일 제목 추천 연습용 글\n\n나는 교사이고, 받은 쪽지에서 할 일 제목을 뽑는 규칙을 다듬으려고 해. 이름·숫자·드문 말은 ○○와 0으로 가렸어.\n번호마다 알맞은 제목을 정하고, 추천이 그 제목과 다르면 어떤 규칙을 고치면 될지 알려 줘.\n\n${rows.join('\n\n')}\n` : '',
  };
}

module.exports = { make, findNames, _masker: masker };
