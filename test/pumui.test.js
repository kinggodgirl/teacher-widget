// node test/pumui.test.js : 품의 흐름
const assert = require('assert');
const F = require('../src/flow/flow.js');
const P = require('../src/flow/pumui.js');
const now = new Date(2026, 11, 24, 10, 0); // 목요일

// 품의를 올리는 일인지, 무엇을 사는지
for (const [t, want] of [
  ['과학실 물품 품의', '과학실 물품'], ['복사용지 품의 올리기', '복사용지'], ['금요일까지 체육대회 상품 품의서 작성', '체육대회 상품'],
  ['품의: 토너', '토너'], ['품의하기', ''], ['[품의] 간식', '간식'], ['[품의] 간식 품의', '간식'], ['[품의]', ''], ['[품의] 간식 결제', null], ['간식 품의 결재 올리기', '간식'],
  ['과학실 물품 구입', null], ['품의서 양식 받기', null], ['품의한 물건 배송 확인', null], ['품의 결재 기다림', null], ['', null],
]) assert.strictEqual(P.subject(t), want, t);

const check = (list, x) => { x.done = true; return F.settle(list, now).list; };
{ // 인터넷 결제: 네 단계가 차례로, 기다리는 단계는 '기다림'으로
  let list = [{ id: 100, text: '과학실 물품 품의', done: false }];
  assert.strictEqual(F.settle(list, now).changed, false);
  for (const [text, gtd, who, due] of [
    ['[품의] 과학실 물품 결재 기다림', 'wait', '결재', '2026-12-28'], ['[품의] 과학실 물품 결제', undefined, undefined, '2026-12-24'],
    ['[품의] 과학실 물품 배송 기다림', 'wait', '배송', '2026-12-28'], ['[품의] 과학실 물품 배송 후 운반', undefined, undefined, '2026-12-24'],
  ]) {
    const n = list.length; const last = list.at(-1);
    list = check(list, last);
    assert.strictEqual(list.length, n + 1);
    const c = list.at(-1);
    assert.deepStrictEqual([c.text, c.gtd, c.who, c.due, c.prev, c.done], [text, gtd, who, due, last.id, false]);
    assert.strictEqual(F.settle(list, now).changed, false);
  }
  assert.strictEqual(check(list, list.at(-1)).length, 5);
}
{ // 글로 적은 결제 방법: 알아듣고, 이름에서는 뺌
  for (const [t, way, b] of [
    ['간식 품의 직접 결제', 'visit', '간식'], ['간식 품의(직접결제)', 'visit', '간식'], ['직접 가서 결제 꽃다발 품의', 'visit', '꽃다발'], ['간식 품의 직접', 'visit', '간식'],
    ['토너 품의 온라인 주문', 'online', '토너'], ['토너 품의 (인터넷)', 'online', '토너'], ['온라인 수업 물품 품의', null, '온라인 수업 물품'],
  ]) assert.deepStrictEqual([P.wayOf({ text: t }), P.subject(t)], [way, b], t);
}
{ // 직접 결제: 품의 때 고르면 결재 뒤 '직접 가서 결제'로 끝. 단추가 글보다 먼저
  for (const [text, way] of [['간식 품의', 'visit'], ['간식 품의 직접 결제', null], ['간식 품의 온라인 주문', 'visit']]) {
    const p = { id: 1, text, done: false };
    if (way) P.setWay(p, way);
    assert.strictEqual(p.text, text);
    let list = check([p], p);
    list = check(list, list[1]);
    assert.strictEqual(list[2].text, '[품의] 간식 직접 가서 결제');
    assert.strictEqual(check(list, list[2]).length, 3);
  }
}
{ // 결제 단계에서 바꾸기, 이름을 고치면 고친 이름으로
  const p = { id: 1, text: '간식 품의', done: false };
  let list = check([p], p);
  list = check(list, list[1]);
  const pay = list[2];
  assert.ok(P.canPick(pay) && !P.wayOf(pay));
  P.setWay(pay, 'visit');
  assert.deepStrictEqual([pay.text, P.after(pay)], ['[품의] 간식 직접 가서 결제', null]);
  P.setWay(pay, 'online');
  assert.strictEqual(pay.text, '[품의] 간식 결제');
  for (const t of ['학생 간식 결제', '[품의] 학생 간식 결제']) { pay.text = t; assert.strictEqual(P.after(pay).text, '[품의] 학생 간식 배송 기다림'); }
  pay.text = '학생 간식 결제';
  assert.strictEqual(P.after(pay).text, '[품의] 학생 간식 배송 기다림');
}
{ // 체크를 풀면 도로 들어가고, 이미 손댄 단계는 남음. 다시 체크해도 겹치지 않음
  const p = { id: 1, text: '토너 품의', done: false };
  let list = check([p], p);
  p.done = false;
  assert.deepStrictEqual(F.settle(list, now).list, [{ id: 1, text: '토너 품의', done: false }]);
  list = check([p], p);
  list[1].text = '토너 결재 확인';
  p.done = false; list = F.settle(list, now).list;
  assert.strictEqual(list.length, 2);
  assert.strictEqual(check(list, p).length, 2);
}
{ // 뺀 단계는 다시 나오지 않고, 예전에 끝낸 품의에서는 나오지 않음
  const p = { id: 1, text: '토너 품의', done: true };
  F.settle([p], now);
  assert.strictEqual(F.settle([p], now).changed, false);
  for (const doneAt of [0, new Date(2026, 11, 23).getTime()]) assert.strictEqual(F.settle([{ id: 1, text: '토너 품의', done: true, doneAt }], now).changed, false);
  assert.strictEqual(F.settle([{ id: 1, text: '토너 품의', done: true, doneAt: now.getTime() }], now).changed, true);
}
{ // 미리 적어 둔 다음 할 일이 있으면 그것만
  const { list } = F.settle([{ id: 1, text: '토너 품의', done: true, next: '행정실에 알리기' }], now);
  assert.deepStrictEqual(F.settle(list, now).list.map((x) => x.text), ['토너 품의', '행정실에 알리기']);
}
{ // ★ 자주 하는 품의: 체크가 풀려도 나온 단계는 남고, 다음번에 또 나옴
  const p = { id: 1, text: '복사용지 품의', fav: true, done: true };
  let { list } = F.settle([p], now);
  p.done = false; F.rearm(list, p);
  assert.strictEqual((list = F.settle(list, now).list).length, 2);
  assert.strictEqual(check(list, p).length, 3);
}
// 이름 없는 품의, 1.44.0에서 [품의] 없이 나온 단계
assert.strictEqual(P.after({ text: '품의하기' }).text, '[품의] 결재 기다림');
assert.strictEqual(P.after({ text: '품의 결재 기다림', pum: { s: 'ask', b: '' } }).text, '[품의] 결제');
assert.strictEqual(P.after({ text: '토너 결재 기다림', pum: { s: 'ask', b: '토너' } }).text, '[품의] 토너 결제');
console.log('pumui ok');
