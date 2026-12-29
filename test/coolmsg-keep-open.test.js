// node test/coolmsg-keep-open.test.js : 관리함을 미리 열어도 되는 때만 여는지
const assert = require('assert');
const { create, safeToOpen } = require('../src/coolmsg/keep-open.js');

assert.strictEqual(safeToOpen([], []), true);
assert.strictEqual(safeToOpen(null, [3]), false); // 쪽지 파일을 못 읽으면 열지 않음
assert.strictEqual(safeToOpen([1, 3], []), false);
assert.strictEqual(safeToOpen([1, 3], [1]), false); // 저절로 읽힐 3번을 아직 안 봄
assert.strictEqual(safeToOpen([1, 3], [3]), true);

(async () => {
  let t = 1; let quiet = false; let unread = [5]; let ok = true; let seen = []; const log = [];
  const k = create({ now: () => t, quiet: () => quiet, unread: () => unread, seen: () => seen, prepare: async () => { log.push('open'); return { ok }; }, flush: () => log.push('flush') });
  await k.tick(); assert.deepStrictEqual(log, []); // 쓰는 중이거나 수업 중
  quiet = true; await k.tick(); assert.deepStrictEqual(log, []); // 안 본 쪽지가 있음
  unread = []; await k.tick(); assert.deepStrictEqual(log, []); // 너무 자주 보지 않음
  t += 10 * 60 * 1000; ok = false; await k.tick(); assert.deepStrictEqual(log, ['open']); // 쿨메신저가 꺼져 있음: 읽음 목록은 그대로
  t += 10 * 60 * 1000; ok = true; await Promise.all([k.tick(), k.tick()]); assert.deepStrictEqual(log, ['open', 'open', 'flush']);
  t += 10 * 60 * 1000; await k.tick(); assert.strictEqual(log.length, 3);
  t += 20 * 60 * 1000; unread = [7]; seen = [7]; await k.tick(); assert.strictEqual(log.length, 5);
  console.log('all ok');
})().catch((e) => { console.error(e); process.exit(1); });
