// 밀린 쪽지 정리에서 처음에 골라 둘 쪽지 (화면 없이 계산만). 창은 batch-ui.js
(function (root) {
  const MAX = 20; // 한 번에 보낼 수
  // 학생 형편이나 징계처럼 민감할 수 있는 말. 이런 쪽지는 처음에 꺼 두고 선생님이 켜야만 보냄
  const PRIVATE = /상담|학폭|학교\s*폭력|자해|자살|위기|학대|폭행|징계|선도\s*위|생활\s*교육\s*위|교권|진단서|정신\s*건강|우울|입원|가정\s*폭력|성폭력|성희롱|성추행|수급|차상위|한부모|특수교육\s*대상|대외비|비밀|비공개/;
  const sensitive = (m) => PRIVATE.test(`${m.title || ''}\n${m.full || ''}\n${m.text || ''}`);
  const first = (list) => new Set(list.filter((m) => !sensitive(m)).slice(0, MAX).map((m) => m.key));
  const api = { MAX, sensitive, first };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AiBatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
