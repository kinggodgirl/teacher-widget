// 할 일 앞머리: 제목을 보고 [품의]·[공문]·[평가]·[안내]·[신청서]·[상담]·[회의] 를 붙임 (화면 없이 계산만. 사용자 확정, 2026-12-29)
// - 할 일을 새로 넣을 때 한 번만 붙입니다. 나중에 지우거나 고치면 그대로 두고, 이미 있던 할 일도 건드리지 않습니다.
// - 쪽지를 클로드로 정리해서 넣은 일은 클로드가 고른 앞머리를 씁니다. 안 썼거나 못 썼으면 아래 규칙으로.
// - 맞는 말이 없거나 이미 [ ] 로 시작하면 그대로 둡니다. 말을 바꾸려면 RULES 만 고치면 됩니다.
(function (root) {
  const pumui = () => (typeof module === 'object' && module.exports ? require('./flow/pumui') : root.Pumui);
  // 위에서부터 처음 맞는 것. 품의는 pumui.js 의 규칙을 그대로 씀
  const RULES = [
    ['공문', /공문|기안문|시행문/],
    ['신청서', /신청서|동의서|희망서|회신서|조사서|참가서|희망\s*조사|수요\s*조사/],
    ['안내', /안내문|안내장|통신문/],
    ['평가', /평가\s*계획|수행\s*평가|지필|(?:중간|기말)\s*(?:고사|평가)|원안|문항|채점|출제|시험/],
    ['회의', /회의(?!실|적|감)|협의회|간담회/],
    ['상담', /상담(?!실|사)/],
  ];
  // 남이 보낸 쪽지 제목의 '안내'는 대개 보낸 사람이 안내한다는 말이라, 내가 안내하는 일로 보일 때만
  const TELL = /(?:학생|학부모|가정|반|아이들)(?:들)?(?:에게|께|에)\s.*안내|안내하기/;
  const TELL_MINE = /안내(?!받|\s*(?:받|확인|읽))/;
  const TAGS = ['품의', ...RULES.map(([t]) => t)];
  const HEAD = new RegExp(`^\\[(?:${TAGS.join('|')})\\]\\s*`);

  function find(text, msg) {
    if (pumui().subject(text)) return '품의';
    const hit = RULES.find(([, re]) => re.test(text));
    return hit ? hit[0] : (msg ? TELL : TELL_MINE).test(text) ? '안내' : '';
  }
  // msg: 쪽지로 만든 할 일
  // ai: 클로드가 쪽지를 정리하며 고른 { tag, title }. tag 가 ''면 맞는 것이 없다고 본 것이라 규칙으로도 붙이지 않음.
  //     그 제목을 사용자가 고쳤으면 고친 글에서 다시 찾고, 못 찾을 때만 클로드가 고른 것을 씀
  function add(text, { msg = false, ai = null } = {}) {
    const s = String(text || '').trim();
    if (!s || s.startsWith('[')) return s;
    const picked = TAGS.includes(ai?.tag) ? ai.tag : '';
    const tag = ai && s === String(ai.title || '').trim() ? picked : find(s, msg) || picked;
    if (!tag) return s;
    // '간식 품의' → '[품의] 간식'. 다른 앞머리는 적은 글을 그대로 둠
    const rest = tag === '품의' ? s.replace(/품의(?:서(?![가-힣]))?\s*:?/, ' ').replace(/\s+/g, ' ').trim() : s;
    return `[${tag}] ${rest}`;
  }
  const strip = (text) => String(text || '').replace(HEAD, '');

  const api = { add, strip, TAGS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TodoTag = api;
})(typeof window !== 'undefined' ? window : globalThis);
