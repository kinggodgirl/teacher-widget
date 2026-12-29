// node test/todo-tag.test.js : 할 일 앞머리
const assert = require('assert');
const T = require('../src/todo-tag.js');
const P = require('../src/flow/pumui.js');
const F = require('../src/flow/flow.js');
for (const [t, want] of [
  ['간식 품의', '[품의] 간식'], ['토너 품의서 작성', '[품의] 토너 작성'], ['간식 품의 직접 결제', '[품의] 간식 직접 결제'], ['품의: 토너', '[품의] 토너'],
  ['품의하기', '품의하기'], ['품의 양식 받기', '품의 양식 받기'],
  ['연수 실적 공문 제출', '[공문] 연수 실적 공문 제출'], ['1학년 수학 평가계획 제출', '[평가] 1학년 수학 평가계획 제출'], ['수행평가 채점', '[평가] 수행평가 채점'], ['기말고사 문항 검토', '[평가] 기말고사 문항 검토'],
  ['방학 안내문 배부', '[안내] 방학 안내문 배부'], ['수행평가 안내문 배부', '[안내] 수행평가 안내문 배부'], ['방과후 동의서 걷기', '[신청서] 방과후 동의서 걷기'],
  ['학부모 상담', '[상담] 학부모 상담'], ['부장회의 자료 준비', '[회의] 부장회의 자료 준비'], ['반 아이들 자리 안내', '[안내] 반 아이들 자리 안내'],
  // 맞는 말이 없거나 다른 뜻이거나 이미 앞머리가 있으면 그대로
  ['출석부 정리', '출석부 정리'], ['회의실 청소', '회의실 청소'], ['상담실 열쇠 반납', '상담실 열쇠 반납'], ['교원능력개발평가 참여', '교원능력개발평가 참여'], ['[긴급] 회의 준비', '[긴급] 회의 준비'], ['', ''],
]) assert.strictEqual(T.add(t), want, t);
// 쪽지 제목의 '안내'는 보낸 사람이 하는 말
assert.strictEqual(T.add('안전 연수 안내', { msg: true }), '안전 연수 안내');
assert.strictEqual(T.add('학생들에게 방학 일정 안내', { msg: true }), '[안내] 학생들에게 방학 일정 안내');
assert.strictEqual(T.add('교직원 회의 안내', { msg: true }), '[회의] 교직원 회의 안내');
// 클로드가 고른 앞머리: 제목이 그대로면 그것(없음이면 안 붙임), 고쳤으면 글에서 다시 찾고 못 찾으면 클로드 것
for (const [t, ai, want] of [
  ['자료 제출', { tag: '회의', title: '자료 제출' }, '[회의] 자료 제출'], ['학부모 상담', { tag: '', title: '학부모 상담' }, '학부모 상담'],
  ['간식 품의', { tag: '회의', title: '자료 제출' }, '[품의] 간식'], ['자료 두 부 제출', { tag: '회의', title: '자료 제출' }, '[회의] 자료 두 부 제출'],
  ['자료 제출', { tag: '이상한 것', title: '자료 제출' }, '자료 제출'], ['간식 구입', { tag: '품의', title: '간식 구입' }, '[품의] 간식 구입'],
]) assert.strictEqual(T.add(t, { msg: true, ai }), want, t);
assert.deepStrictEqual(require('../src/ai/tasks').TAGS, T.TAGS);
// 클로드가 제안한 다음 할 일: 앞머리만 다른 이미 한 일은 뺌
assert.deepStrictEqual(require('../src/ai/tasks').cleanNext({ steps: [{ text: '학부모 상담' }, { text: '상담 기록 쓰기' }] }, { text: '[상담] 학부모 상담' }, (x) => x).map((x) => x.text), ['상담 기록 쓰기']);
// 두 번 붙지 않고, 떼면 돌아옴. 다른 [ ] 는 떼지 않음
assert.strictEqual(T.add(T.add('학부모 상담')), '[상담] 학부모 상담');
assert.strictEqual(T.strip('[상담] 학부모 상담'), '학부모 상담');
assert.strictEqual(T.strip('[긴급] 회의'), '[긴급] 회의');
// 앞머리가 붙은 품의도 흐름과 결제 방법을 알아봄
for (const t of ['간식 품의', '간식 품의 직접 결제', '간식 품의 올리기']) assert.strictEqual(P.after({ text: T.add(t) }).text, '[품의] 간식 결재 기다림', t);
assert.strictEqual(P.wayOf({ text: T.add('간식 품의 직접 결제') }), 'visit');
{ // 미리 적은 다음 할 일에도 붙고, 체크를 풀면 도로 들어감. 추천을 그대로 고른 것은 고친 것으로 치지 않음
  const now = new Date(2026, 11, 29, 10);
  const p = { id: 1, text: '명단 정리', done: true, next: '학부모 상담', nextSug: { shown: [{ t: '학부모 상담', w: '전에' }], pick: '학부모 상담' } };
  const { list } = F.settle([p], now);
  assert.strictEqual(list[1].text, '[상담] 학부모 상담');
  assert.ok(F.toText(list, { now, sug: true }).includes('추천을 고름'));
  p.done = false;
  assert.strictEqual(F.settle(list, now).list.length, 1);
}
console.log('todo-tag ok');
