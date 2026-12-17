const S = require('../src/pc-sync.js');
const assert = require('assert');
const clone = (x) => JSON.parse(JSON.stringify(x));
function pc(id, main, data) { return { id, main, data, meta: { id, items: {}, tomb: {}, started: false } }; }
function step(p, now) { const first = !p.meta.started; S.stamp(p.meta, S.collect(p.data), now, first); p.meta.started = true; }
function doc(p) { return clone(S.exportDoc(p.meta, S.collect(p.data), { main: p.main })); }
function pull(p, from) { const r = S.merge(p.meta, doc(from), { localMain: p.main }); S.apply(p.data, r); return r; }
const school = pc('s', true, { checklist: [{ id: 1, text: 'A', done: false, src: { t: '쪽지원문', b: 'x' } }, { id: 2, text: 'B', done: false }], memos: [{ id: 10, text: 'M1', color: 'yellow' }], timetable: { '1-0': '국어 1반' }, settings: { times: [['09:00','09:45']], showSat: false }, coolmsgFav: [{ secret: 1 }] });
const home = pc('h', false, { checklist: [{ id: 99, text: 'Z', done: false }], timetable: { '1-0': '옛날 과목', '2-0': '집에서' }, settings: { times: [['08:50','09:35']] } });
step(school, 1000); step(home, 1000);
assert(JSON.stringify(doc(school)).includes('쪽지원문'), 'todo src should travel');
assert(!JSON.stringify(doc(school)).includes('secret'), 'coolmsg leaked');
pull(home, school); step(home, 1001);
assert.deepStrictEqual(home.data.checklist.map((x) => x.text), ['Z', 'A', 'B']);
assert.strictEqual(home.data.timetable['1-0'], '국어 1반'); // main wins tie
assert.deepStrictEqual(home.data.settings.times, [['09:00','09:45']]);
pull(school, home); step(school, 1002);
assert.deepStrictEqual(school.data.checklist.map((x) => x.text), ['A', 'B', 'Z']);
assert.strictEqual(school.data.timetable['2-0'], '집에서');
assert.strictEqual(school.data.checklist[0].src.t, '쪽지원문');
assert.strictEqual(home.data.checklist.find((x) => x.id === 1).src.t, '쪽지원문'); // 할 일로 고른 쪽지는 다른 PC로
// edits
home.data.checklist.find((x) => x.id === 1).done = true; home.data.checklist = home.data.checklist.filter((x) => x.id !== 2); step(home, 2000);
school.data.memos[0].text = 'M1 고침'; school.data.checklist.push({ id: 3, text: 'C', done: false }); step(school, 2100);
pull(school, home); pull(home, school); step(school, 2200); step(home, 2200);
for (const p of [school, home]) {
  const t = p.data.checklist.map((x) => x.text + (x.done ? '✓' : '')).sort().join(',');
  assert.strictEqual(t, 'A✓,C,Z', p.id + ' ' + t);
  assert.strictEqual(p.data.memos[0].text, 'M1 고침');
}
assert.strictEqual(school.data.checklist.find((x) => x.id === 1).src.t, '쪽지원문'); // local src kept
// concurrent edit same item: later wins
school.data.memos[0].text = 'S편집'; step(school, 3000);
home.data.memos[0].text = 'H편집'; step(home, 3050);
pull(school, home); pull(home, school);
assert.strictEqual(school.data.memos[0].text, 'H편집'); assert.strictEqual(home.data.memos[0].text, 'H편집');
// delete vs older edit: delete later wins
school.data.checklist.find((x) => x.id === 3).text = 'C2'; step(school, 4000);
home.data.checklist = home.data.checklist.filter((x) => x.id !== 3); step(home, 4100);
pull(school, home); pull(home, school);
assert(!school.data.checklist.some((x) => x.id === 3) && !home.data.checklist.some((x) => x.id === 3));
// timetable cell delete
school.data.timetable = { ...school.data.timetable }; delete school.data.timetable['2-0']; step(school, 5000);
pull(home, school); assert(!('2-0' in home.data.timetable));
// idempotent: re-merge yields nothing
step(home, 6000); step(school, 6000);
const r = S.merge(home.meta, doc(school), {}); assert.strictEqual(Object.keys(r.set).length + r.del.length, 0);
assert.strictEqual(S.stamp(home.meta, S.collect(home.data), 6001), false);
console.log('all ok');
