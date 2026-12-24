// node test/flow.test.js : 후속 할 일과 흐름 내보내기
const assert = require('assert');
const F = require('../src/flow/flow.js');
const now = new Date(2026, 11, 24, 10, 0);
const at = (d) => new Date(2026, 11, d, 9, 0).getTime();

{ // 체크하면 미리 적은 일이 나오고, 풀면 도로 들어감. 두 번 불러도 하나만
  const p = { id: 100, text: '안내문 작성', done: true, doneAt: at(24), next: '결재 올리기' };
  let r = F.settle([p], now);
  assert.strictEqual(r.list.length, 2);
  const c = r.list[1];
  assert.deepStrictEqual([c.id, c.text, c.due, c.prev, c.done], [101, '결재 올리기', '2026-12-24', 100, false]);
  assert.strictEqual(F.settle(r.list, now).changed, false);
  p.done = false;
  r = F.settle(r.list, now);
  assert.deepStrictEqual(r.list, [p]);
  assert.strictEqual(p.next, '결재 올리기');
}
{ // 나온 일을 고쳤거나 이미 했으면 체크를 풀어도 지우지 않음
  const p = { id: 1, text: 'ㄱ', done: true, next: 'ㄴ', nextDue: '2026-12-31' };
  const { list } = F.settle([p], now);
  assert.strictEqual(list[1].due, '2026-12-31');
  list[1].text = 'ㄴ 고침';
  p.done = false;
  const r = F.settle(list, now);
  assert.strictEqual(r.list.length, 2);
  assert.ok(!p.next && !p.nextUsed);
}
{ // ★ 자주 하는 일: 다음 날 체크가 풀려도 나온 일은 남고, 다음번에 또 나옴
  const p = { id: 1, text: '주간 계획', fav: true, done: true, next: '결재' };
  let { list } = F.settle([p], now);
  p.done = false; F.rearm(list, p);
  list = F.settle(list, now).list;
  assert.strictEqual(list.length, 2);
  p.done = true;
  list = F.settle(list, now).list;
  assert.strictEqual(list.length, 3);
  assert.strictEqual(new Set(list.map((x) => x.id)).size, 3);
}
{ // 내보낼 글
  const list = [
    { id: at(1), text: '안내문 작성', done: true, doneAt: at(20), from: '김보낸', note: '비밀 본문', src: { t: '비밀 원문' }, links: ['C:\\비밀.hwp'] },
    { id: at(1) + 1, prev: at(1), at: at(20), text: '결재', done: true, doneAt: at(21) },
    { id: at(1) + 2, prev: at(1) + 1, at: at(21), text: '가정에 발송', done: false, due: '2026-12-26', next: '회신 모으기' },
    { id: at(2), text: '출결 마감', done: true, doneAt: at(22) },
    { id: at(3), text: '회의록 요청', done: false, gtd: 'wait', who: '박부장' },
    { id: at(4), text: '옛날 일', done: true, doneAt: 0 },
  ];
  const t = F.toText(list, { from: at(10), now, skip: new Set([at(1) + 1]) });
  assert.ok(t.includes('- 안내문 작성 (완료 2026-12-20, 적은 날 2026-12-01)\n  - (뺀 단계)\n    - 가정에 발송 (진행 전, 적은 날 2026-12-21, 마감 2026-12-26)\n      - 회신 모으기 (앞의 일을 끝내면 할 일)'), t);
  assert.match(t, /적지 않고 끝낸 일\n\n- 출결 마감/);
  for (const w of ['비밀', '김보낸', '박부장', '결재 (', '옛날 일']) assert.ok(!t.includes(w), w);
  assert.ok(F.toText(list, { now, who: true }).includes('박부장의 답'));
  assert.ok(F.toText(list, { now }).includes('옛날 일 (완료, 날짜 모름'));
}
{ // 추천 기록: 켰을 때만, 뺀 일은 빼고
  const shown = [{ t: '명단 보내기', w: '쪽지' }, { t: '결재', w: '전에' }];
  const p = { id: 1, text: '신청서 배부', done: true, doneAt: at(23), next: '명단 보내기', nextSug: { shown, pick: '명단 보내기' } };
  const { list } = F.settle([p], now);
  list.push({ id: 5, prev: 1, text: '직접 쓴 일', done: false, sug: { shown } });
  assert.ok(!F.toText(list, { now }).includes('추천'));
  let t = F.toText(list, { now, sug: true });
  assert.ok(t.includes('- "신청서 배부" 다음: 추천을 고름 "명단 보내기"[쪽지]. 안 고른 추천: 결재[전에]'), t);
  assert.ok(t.includes('직접 적음 "직접 쓴 일". 안 고른 추천: 명단 보내기[쪽지], 결재[전에]'), t);
  list[1].text = '학생 명단 보내기';
  assert.ok(F.toText(list, { now, sug: true }).includes('고쳐 넣음 "명단 보내기"[쪽지] → "학생 명단 보내기"'));
  assert.ok(!F.toText(list, { now, sug: true, skip: new Set([1]) }).includes('추천 기록'));
}
console.log('flow ok');
