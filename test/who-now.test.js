const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const Module = require('node:module');
const { statusOf } = require('../src/who-now');
const times = [['09:00', '09:45'], ['09:55', '10:40'], ['10:50', '11:35']];
const at = (h, m) => new Date(2026, 11, 30, h, m); // 수요일
const board = { names: ['', '김가람', '박나*', '이다솜', '이다솜'], cells: [{}, { '3-1': '2-3', '3-2': '1-1' }, { '3-0': '3-2' }, { '3-0': '1-1' }, {}], at: at(8, 0).getTime() };

test('지금 수업 중인지', () => {
  assert.deepEqual(statusOf(board, '김가람', times, at(9, 10)), { now: false, text: '지금 수업 없음, 2교시(09:55)부터 수업' });
  assert.deepEqual(statusOf(board, '김가람(교무부)', times, at(10, 0)), { now: true, text: '수업 중(2-3), 10:40까지. 3교시도 수업' });
  assert.equal(statusOf(board, '박나래', times, at(9, 0)).text, '수업 중(3-2), 09:45까지');
  assert.equal(statusOf(board, '박나래', times, at(9, 45)).text, '오늘 남은 수업 없음');
});
test('모르면 보이지 않는다: 동명이인, 없는 사람, 수업 뒤, 어제 받은 시간표', () => {
  assert.equal(statusOf(board, '이다솜', times, at(9, 10)), null);
  assert.equal(statusOf(board, '최바다', times, at(9, 10)), null);
  assert.equal(statusOf(board, '김가람', times, at(12, 0)), null);
  assert.equal(statusOf({ ...board, at: at(8, 0) - 864e5 }, '김가람', times, at(9, 10)), null);
});
test('컴시간 자료에서 전교 시간표를 뽑는다', () => {
  const load = Module._load;
  Module._load = (id, ...a) => (id === 'electron' ? {} : load(id, ...a));
  const { EXTRACT } = require('../src/comci');
  Module._load = load;
  const w = { __twCap: { 교사수: 2, a: ['*', '김가람', '박나래'], s: [2, '국어', '수학'], t: [0, [5, [2, 0, 1203], [2, '>2101', 0]], [5, [2, 1101, 0]]] } };
  const r = vm.runInNewContext(EXTRACT(1), { window: w, localStorage: { getItem: () => '' } });
  assert.deepEqual(JSON.parse(JSON.stringify(r.all)), [{}, { '1-1': '2-3', '2-0': '1-1' }, { '1-0': '1-1' }]);
  assert.deepEqual(JSON.parse(JSON.stringify([r.cells, r.changed])), [{ '1-1': '2-3 국어', '2-0': '1-1 수학' }, ['2-0']]);
});
