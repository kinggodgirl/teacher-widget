// node test/coolmsg-notify.test.js : 새 쪽지 알림 고르기, 읽음 미루기
const assert = require('assert');
const Module = require('module');
const load = Module._load;
Module._load = (id, ...a) => (id === 'electron' ? { Notification: class {} } : load(id, ...a));
const { plan } = require('../src/coolmsg/notify.js');
const { create } = require('../src/coolmsg/read-later.js');

const msg = (key, o = {}) => ({ key, sender: `교사${key}`, senderId: `t${key}`, title: `제목${key}`, text: '', files: [], unread: true, ...o });

// 오래된 것부터 하나씩, 이미 알린 것·읽은 것·늘 넘김은 빼고
const got = plan([msg(5), msg(4, { unread: undefined }), msg(3), msg(2), msg(1)], { after: 1, rules: { t3: { a: 'skip' }, t5: { a: 'top' } } });
assert.deepStrictEqual(got.map((x) => x.key), [2, 5]);
assert.deepStrictEqual(got[0], { key: 2, title: '교사2', body: '제목2' });
assert.strictEqual(plan([msg(9, { files: ['a.hwp'] })])[0].body, '제목9 📎1');
assert.deepStrictEqual(plan([msg(1)], { after: 1 }), []);
// 네 개부터는 하나로 묶음
const many = plan([msg(5), msg(4), msg(3), msg(2), msg(1, { sender: '교사2' })]);
assert.deepStrictEqual(many, [{ key: 0, title: '새 쪽지 5개', body: '교사5, 교사4, 교사3 외 1명' }]);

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
