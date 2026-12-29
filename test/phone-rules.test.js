// 폰 화면의 계산이 PC와 같은지 (phone/rules.js), PC↔폰 이어진 할 일 (src/phone-sync.js, src/phone-inbox-ui.js)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const R = require('../phone/rules');
const O = require('../src/todo-order');
const { buildSnapshot } = require('../src/phone-sync');
const { parseOp } = require('../src/phone-inbox');

test('날짜 묶음은 PC와 같다', () => {
  assert.deepStrictEqual(R.GROUPS, O.GROUPS);
  for (let n = 0; n < 7; n++) {
    const now = new Date(2026, 11, 21 + n, 10);
    for (let k = -3; k < 20; k++) {
      const d = new Date(2026, 11, 21 + n + k);
      const due = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      assert.strictEqual(R.group({ due }, now), O.group({ due }, now), `${now} ${due}`);
    }
  }
  assert.strictEqual(R.group({}, new Date()), 'none');
  assert.strictEqual(R.group({ fav: true, due: '2026-01-01' }, new Date()), 'fav');
});

const L = (n, done = {}) => Array.from({ length: n }, (_, i) => ({ t: `${i + 1}단원`, done: !!done[i], ...(done[i] ? { date: done[i] } : {}) }));
const tt = { showSat: false, times: [['09:00', '09:45'], ['10:00', '10:45'], ['11:00', '11:45']], cells: { '1-0': '1-3 국어', '1-1': '1-4 국어', '2-0': '1-3 국어', '2-2': '1-3 국어', '3-0': '1-3 국어' } };

test('같은 반 수업이 여러 번이면 차례로 다음 차시', () => {
  const c = { id: 1, name: '1-3', subject: '국어', lessons: L(4, { 0: '2026-12-21' }), marks: { '2026-12-21#0': { k: 'O', i: 0 } } };
  const now = new Date(2026, 11, 22, 9, 10); // 화요일 1교시 중
  const f = R.forecast(tt, [c], R.weekStart(now), 7, now);
  assert.deepStrictEqual(f.map((r) => [r.d, r.p, R.cellText(r)]), [[1, 0, '○ 1차시'], [2, 0, '2차시'], [2, 2, '3차시'], [3, 0, '4차시']]);
  // 폰에서 방금 △ 를 눌렀으면 같은 차시를 이어서
  const t = R.forecast(tt, [R.withMarks(c, [{ slot: '2026-12-22#0', mark: 'T' }])], R.weekStart(now), 7, now);
  assert.deepStrictEqual(t.map(R.cellText), ['○ 1차시', '△ 2차시', '2차시', '3차시']);
  // ○ 를 ✕ 로 고치면 그 차시가 다시 남음
  const x = R.withMarks(c, [{ slot: '2026-12-21#0', mark: 'X' }]);
  assert.strictEqual(x.next, 0);
  assert.strictEqual(c.lessons[0].done, true); // 원래 자료는 그대로
});
test('안 적은 지난 수업, 반 이름이 겹칠 때', () => {
  const c = { id: 1, name: '1-3', subject: '국어', lessons: L(3, { 0: '2026-12-21' }), marks: {} };
  const now = new Date(2026, 11, 22, 12);
  assert.strictEqual(R.forecast(tt, [c], R.weekStart(now), 7, now)[0].kind, 'miss');
  const only = { id: 2, name: '3반', subject: '', lessons: L(1) };
  assert.strictEqual(R.matchCell('1-3 국어', [only, c])[0], c);
  assert.deepStrictEqual(R.matchCell('창체', [c]), []);
});

const snapOf = (checklist) => buildSnapshot({ settings: {}, checklist }).todos;
test('이어진 할 일을 폰으로 보낸다', () => {
  const [a, b, c, d] = snapOf([
    { id: 1, text: '안내문 쓰기', done: true, doneAt: 5 }, { id: 2, text: '결재', done: false, prev: 1, next: '발송', nextDue: '2026-12-30' },
    { id: 3, text: '과학실 물품 품의', done: false }, { id: 4, text: '전화', done: false }]);
  assert.deepStrictEqual([a.doneAt, a.after], [5, ['결재']]);
  assert.deepStrictEqual([b.prev, b.next, b.nextDue], ['안내문 쓰기', '발송', '2026-12-30']);
  assert.strictEqual(c.pay, ''); assert.match(c.step, /결재 기다림/);
  assert.ok(!('pay' in d) && !('step' in d) && !('next' in d));
});

test('폰이 보낸 파일 읽기', () => {
  const op = (o) => parseOp(JSON.stringify({ type: 'teacher-widget-op', id: 7, ...o }));
  assert.deepStrictEqual(op({ op: 'due', due: '' }), { op: 'due', id: 7, due: '', at: '' });
  assert.strictEqual(op({ op: 'due', due: '내일' }), null);
  assert.strictEqual(op({ op: 'due' }), null);
  assert.deepStrictEqual(op({ op: 'next', text: ' 결재  올리기 ' }), { op: 'next', id: 7, text: '결재 올리기', at: '' });
  assert.strictEqual(op({ op: 'pay', way: 'x' }), null);
  assert.strictEqual(op({ op: 'add', text: 'a', auto: true }).auto, true);
});

// PC 화면(phone-inbox-ui.js)에 넣어 보기
function pc(checklist) {
  const w = { state: { checklist } };
  const files = ['ui/dom.js', 'coolmsg/duedate.js', 'flow/pumui.js', 'flow/suggest.js', 'flow/flow.js', 'todo-tag.js', 'phone-inbox-ui.js'];
  let onOps;
  Object.assign(w, { window: w, console, save() {}, api: { phoneInbox: { onOps: (f) => { onOps = f; }, applied() {} } },
    renderList() { w.state.checklist = w.Flow.settle(w.state.checklist).list; } });
  vm.createContext(w);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(__dirname, '../src', f), 'utf8'), w);
  return { send: (...ops) => onOps(ops.map((op) => ({ name: 'x.json', op }))), list: () => JSON.parse(JSON.stringify(w.state.checklist)) };
}
const at = '2026-12-22T01:00:00.000Z'; // 화요일
test('폰에서 적은 글 속 날짜가 마감이 된다, 단추를 눌렀으면 그대로', () => {
  const p = pc([]);
  p.send({ op: 'add', id: 1, text: '금요일까지 출결 정리', due: '2026-12-22', auto: true, at }, { op: 'add', id: 2, text: '금요일까지 출결 정리', due: '2026-12-22', at }, { op: 'add', id: 3, text: '전화', due: '2026-12-22', auto: true, at });
  assert.deepStrictEqual(p.list().map((x) => x.due), ['2026-12-25', '2026-12-22', '2026-12-22']);
});
test('다음 할 일: 미리 적기, 끝낸 뒤 적기, 두 번 받아도 하나', () => {
  const p = pc([{ id: 1, text: '안내문 쓰기', done: false }, { id: 5, text: '전화', done: false }]);
  p.send({ op: 'next', id: 1, text: '발송', at }, { op: 'done', id: 1, done: true, at });
  assert.deepStrictEqual(p.list().filter((x) => x.prev === 1).map((x) => [x.text, x.done]), [['발송', false]]);
  const after = { op: 'next', id: 5, text: '결과 알리기', at };
  p.send({ op: 'done', id: 5, done: true, at }, after); p.send(after);
  assert.strictEqual(p.list().filter((x) => x.prev === 5).length, 1);
});
test('마감과 품의 결제 방법 바꾸기', () => {
  const p = pc([{ id: 1, text: '간식 품의', done: false, due: '2026-12-22' }]);
  p.send({ op: 'due', id: 1, due: '2026-12-28', at }, { op: 'pay', id: 1, way: 'visit', at });
  assert.deepStrictEqual([p.list()[0].due, p.list()[0].pay], ['2026-12-28', 'visit']);
  p.send({ op: 'due', id: 1, due: '', at });
  assert.ok(!('due' in p.list()[0]));
});
