// node test/coolmsg-auto-get.test.js : 위젯이 따로 하는 읽음 표시, 새 쪽지의 첨부 미리 받기
const assert = require('assert');
let data = {};
const io = { getData: () => data, saveData: (d) => { data = d; } };

// 읽음 표시
const seen = require('../src/coolmsg/seen.js').create(io);
const unread = () => seen.mark([{ key: 1 }, { key: 2, unread: true }, { key: 3 }]).filter((m) => m.unread).map((m) => m.key);
assert.deepStrictEqual(unread(), [2]); // 처음에는 쿨메신저를 따름
seen.touch([3]);
assert.deepStrictEqual(unread(), [2, 3]); // 위젯이 받느라 쿨메신저에서만 읽음이 됨
seen.open(3); seen.open(2);
assert.deepStrictEqual(unread(), []); // 위젯에서 열어 봄 (쿨메신저에서 아직 안 읽음이어도)
seen.open(3); assert.deepStrictEqual(data.coolmsgOpened, [3, 2]);

// 미리 받기
(async () => {
  data = {}; let t = 1; let on = true; let quiet = true; let ok = true; const got = [];
  const g = require('../src/coolmsg/auto-get.js').create({ ...io, now: () => t, on: () => on, quiet: () => quiet, get: async (k) => { got.push(k); return { ok }; } });
  const msg = (key, size = 10, senderId = 'a') => ({ key, senderId, fileInfo: size ? [{ name: 'f', size }] : [] });
  g.add([msg(1)], 1); await g.tick(); assert.deepStrictEqual(got, []); // 처음 켤 때 지난 쪽지는 받지 않음
  g.add([msg(6), msg(5, 0), msg(4, 200 * 1024 * 1024), msg(3, 10, 'skip'), msg(2), msg(1)], 6, { skip: { a: 'skip' } });
  assert.deepStrictEqual(data.coolmsgGetWait, [2, 6]); // 첨부 없음, 너무 큼, 늘 넘김, 이미 본 번호는 뺌
  quiet = false; await g.tick(); assert.deepStrictEqual(got, []);
  quiet = true; await Promise.all([g.tick(), g.tick()]); assert.deepStrictEqual(got, [2, 6]);
  assert.deepStrictEqual(data.coolmsgGetWait, []);
  ok = false; g.add([msg(7)], 7); got.length = 0;
  for (let i = 0; i < 5; i++) { await g.tick(); await g.tick(); t += 10 * 60 * 1000; }
  assert.deepStrictEqual(got, [7, 7, 7]); // 세 번 안 되면 그만둠
  on = false; g.add([msg(8)], 8); on = true; assert.deepStrictEqual([data.coolmsgGetWait, data.coolmsgGetLast], [[], 8]); // 꺼 둔 동안 온 것은 받지 않음
  console.log('all ok');
})().catch((e) => { console.error(e); process.exit(1); });
