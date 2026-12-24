// 할 일 순서 규칙 (src/todo-order.js) 시험: node test/todo-order.test.js
const assert = require('assert');
const O = require('../src/todo-order');
const T = 1766300000000;
const it = (n, due, more) => ({ id: T + n * 1000, text: String(n), ...(due ? { due } : {}), ...more });
const order = (l) => [...l].sort(O.compare).map((x) => x.text).join(' ');

// ★ → 마감 빠른 순 → 마감 없음, 같은 날은 적은 순서. ★끼리는 마감을 보지 않음
const list = [it(1), it(2, '2026-12-25'), it(3, '2026-12-22'), it(4, '2026-12-20'), it(5, '2026-12-22'), it(6, '2026-12-30', { fav: true }), it(7, '2026-12-01', { fav: true })];
assert.strictEqual(order(list), '6 7 4 3 5 2 1');
// 폰에서 적은 일(번호가 시각×1000+난수)도 적은 순서대로
assert.strictEqual(order([it(9, '2026-12-22'), { id: (T + 8000) * 1000 + 5, text: '폰', due: '2026-12-22' }]), '폰 9');

// 묶음: 2026-12-22 는 화요일
const g = (due, now = new Date(2026, 11, 22, 9)) => O.group({ due }, now);
assert.deepStrictEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-27', '2026-12-28', '2027-01-03', '2027-01-04', undefined].map((d) => g(d)),
  ['over', 'today', 'week', 'week', 'next', 'next', 'later', 'none']);
const sun = new Date(2026, 11, 27, 9); // 일요일: 이번 주는 오늘로 끝
assert.deepStrictEqual(['2026-12-27', '2026-12-28', '2027-01-04'].map((d) => g(d, sun)), ['today', 'next', 'later']);
assert.strictEqual(O.group({ fav: true, due: '2026-12-01' }), 'fav');

// 끌기: 옮긴 일 하나만 바뀜
const move = (l, from, to) => { const [x] = l.splice(from, 1); l.splice(to, 0, x); O.place(l, x); return l; };
const d = '2026-12-22';
for (const [from, to, want] of [[2, 0, '3 1 2'], [0, 2, '2 3 1'], [0, 1, '2 1 3']]) {
  const l = move([it(1, d), it(2, d), it(3, d)], from, to);
  assert.strictEqual(order(l), want);
  assert.strictEqual(l.filter((x) => 'ord' in x).length, 1);
}
// 같은 틈에 계속 끼워 넣어도 순서가 지켜짐 (틈이 없어지면 다시 매김)
let l = [it(1, d), it(2, d), it(3, d)];
for (let i = 0; i < 200; i++) { l = move(l, 2, 1); assert.strictEqual(order(l), l.map((x) => x.text).join(' ')); }
// 맨 아래로 옮긴 뒤 새로 적은 일은 그 아래
l = move([it(1, d), it(2, d)], 0, 1);
assert.strictEqual(order([...l, it(3, d)]), '2 1 3');
// 품의: 같은 마감일 안에서 먼저 모이고, 마감이 다르거나 ★면 섞이지 않음. 끌기도 품의끼리만
const p = (n, due, more) => it(n, due, { text: `[품의] ${n}`, ...more });
assert.strictEqual(order([it(1, d), p(2, d), it(3, d), p(4, d), p(5, '2026-12-23'), it(6, '2026-12-21')]), '6 [품의] 2 [품의] 4 1 3 [품의] 5');
assert.strictEqual(order([it(1, d, { fav: true }), p(2, d, { fav: true })]), '1 [품의] 2');
assert.notStrictEqual(O.bucket(p(1, d)), O.bucket(it(1, d)));
assert.strictEqual(O.bucket(p(1, d)), O.bucket(p(2, d)));
console.log('ok');
