// node test/coolmsg-notify.test.js : 새 쪽지 팝업, 읽음 미루기
const assert = require('assert');
const Module = require('module');
const load = Module._load;
Module._load = (id, ...a) => (id === 'electron' ? {} : load(id, ...a));
const { plan, view, inClass } = require('../src/coolmsg/notify.js');
const { create } = require('../src/coolmsg/read-later.js');

const msg = (key, o = {}) => ({ key, sender: `교사${key}`, senderId: `t${key}`, title: `제목${key}`, text: '', files: [], unread: true, ...o });

// 이미 알린 것·읽은 것·늘 넘김은 빼고 최근 것부터
const got = plan([msg(5), msg(4, { unread: undefined }), msg(3), msg(2), msg(1)], { after: 1, rules: { t3: { a: 'skip' }, t5: { a: 'top' } } });
assert.deepStrictEqual(got.map((x) => x.key), [5, 2]);
assert.deepStrictEqual(got[1], { key: 2, sender: '교사2', title: '제목2', files: 0 });
assert.deepStrictEqual(plan([msg(1)], { after: 1 }), []);

// 팝업 내용: 셋까지 보이고 나머지는 개수로. 수업 중에는 이름·제목이 하나도 없어야 함
const five = plan([msg(5), msg(4), msg(3), msg(2), msg(1)]);
assert.deepStrictEqual([view(five).head, view(five).rows.length, view(five).more], ['새 쪽지 5개', 3, '2개 더 보기']);
assert.strictEqual(view(five.slice(0, 1)).head, '새 쪽지');
assert.deepStrictEqual(view(five, true), { head: '새 쪽지 5개', rows: [], more: '눌러서 보기' });

// 내 수업 시간인지 (2026-12-23 은 수요일)
const tt = { timetable: { '3-0': '3-5 과학', '3-1': ' ' }, settings: { times: [['09:00', '09:45'], ['09:55', '10:40']] } };
assert.strictEqual(inClass(tt, new Date(2026, 11, 23, 9, 0)), true);
assert.strictEqual(inClass(tt, new Date(2026, 11, 23, 9, 45)), false);
assert.strictEqual(inClass(tt, new Date(2026, 11, 23, 10, 0)), false); // 공강
assert.strictEqual(inClass(tt, new Date(2026, 11, 24, 9, 10)), false);
assert.strictEqual(inClass({}, new Date()), false);

(async () => {
  let saved; const un = new Set([1, 2, 3, 4]); const calls = []; let closedAt = null;
  const later = create({
    get: () => saved, set: (v) => { saved = v; }, isUnread: (k) => un.has(k),
    read: async (k) => { calls.push(k); if (k === closedAt) return { ok: false, code: 'managerClosed' }; if (k === 3) return { ok: false, error: '못 찾음' }; un.delete(k); return { ok: true }; },
  });
  [1, 2, 2, 3, 4, 9].forEach(later.add);
  assert.deepStrictEqual(saved, [1, 2, 3, 4, 9]);
  // 관리함이 닫혀 있으면 거기서 멈추고 남겨 둠
  closedAt = 2;
  assert.deepStrictEqual(await later.flush(), [1]);
  assert.deepStrictEqual(saved, [2, 3, 4, 9]);
  // 다시 열리면 이어서. 못 찾는 쪽지(3)는 되풀이하지 않고, 이미 읽은 쪽지(9)는 조작 없이 뺌
  closedAt = null; calls.length = 0;
  assert.deepStrictEqual(await later.flush(), [2, 4, 9]);
  assert.deepStrictEqual(calls, [2, 3, 4]);
  assert.deepStrictEqual(saved, []);
  console.log('coolmsg-notify ok');
})().catch((e) => { console.error(e); process.exit(1); });
