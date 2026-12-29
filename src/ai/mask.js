// 클로드에게 보내기 전에 이름·전화번호·주소를 '[이름1]' 같은 표로 바꾸고, 돌아온 글에서 되돌리기 (화면 없이 계산만)
// 표와 원래 말의 짝은 이 PC 안에만 있습니다. 아는 이름과 이름 자리에 쓰인 말만 찾으므로 완벽하지는 않습니다.
const { findNames } = require('../coolmsg/title-sample');

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CALL = '(?=(?:이|아|야|양|군|샘|쌤|님|학생|선생)(?:[^가-힣]|$|이|은|는|을|를|가|께|한테|의|도|과|와))';
const AFTER = '(?=$|[^가-힣]|(?:이|가|은|는|을|를|의|께|도|과|와|샘|쌤|님|학생|선생|교사|부장)(?![가-힣]{3}))';
const SECRETS = [
  ['메일', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  ['주소', /(?:https?:\/\/|www\.)[^\s가-힣<>"')\]]+/gi],
  ['번호', /(?<!\d)\d{6}\s*-\s*[1-4]\d{6}(?!\d)/g], // 주민등록번호
  ['전화', /(?<!\d)0\d{1,2}[-. )]*\d{3,4}[-. ]?\d{4}(?!\d)/g],
  ['번호', /(?<![\d-])(?!(?:19|20)\d\d-\d\d?-\d\d?(?!\d))\d{2,6}-\d{2,6}-\d{2,8}(?:-\d{1,6})?(?![\d-])/g], // 계좌
];

/** known: 주고받은 사람 이름들. 여러 글을 한 표로 가리려면 hide 를 여러 번 부름 */
function create(known = [], texts = []) {
  const names = [...findNames(texts.map((t) => ({ title: '', text: String(t || '') })), known)].sort((a, b) => b.length - a.length);
  const list = []; // [{ tag, word }]
  const tag = (kind, word) => {
    let e = list.find((x) => x.word === word);
    if (!e) { e = { word, tag: `[${kind}${list.filter((x) => x.tag.startsWith(`[${kind}`)).length + 1}]` }; list.push(e); }
    return e.tag;
  };
  function hide(text) {
    let v = String(text || '');
    for (const [kind, re] of SECRETS) v = v.replace(re, (w) => tag(kind, w));
    for (const n of names) {
      if (!v.includes(n.length === 3 ? n.slice(1) : n)) continue;
      v = v.replace(n.length > 2 ? new RegExp(esc(n), 'g') : new RegExp(`(?<![가-힣])${esc(n)}${AFTER}`, 'g'), () => tag('이름', n));
      if (n.length === 3) v = v.replace(new RegExp(`(?<![가-힣])${esc(n.slice(1))}${CALL}`, 'g'), (w) => tag('이름', w)); // '민수가', '민수야'
    }
    return v.replace(/(?<!\d)[1-3]\d{4}(?=\s*[)\].,:]?\s*\[이름)/g, (w) => tag('번호', w)); // 이름 앞의 학번
  }
  const show = (text) => String(text || '').replace(/\[\s*(이름|메일|주소|번호|전화)\s*(\d+)\s*\]/g, (w, k, n) => list.find((x) => x.tag === `[${k}${n}]`)?.word ?? w);
  /** 되돌리지 않을 글(업무 기록): 표 대신 ○○ */
  const blank = (text) => hide(text).replace(/\[(?:이름|메일|주소|번호|전화)\d+\]/g, '○○');
  return { hide, show, blank };
}
module.exports = { create };
