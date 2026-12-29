// node test/title-log.test.js : 쪽지와 정한 제목 기록 (글은 모두 지어낸 것)
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { create } = require('../src/coolmsg/title-log.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlog-'));
const log = create(dir);
assert.deepStrictEqual({ n: log.stat().n, edited: log.stat().edited }, { n: 0, edited: 0 });
// 예전 할 일에서 한 번만 옮김: 쪽지로 만든 것만
assert.strictEqual(log.backfill([
  { text: '열쇠 반납', msgKey: 3, src: { t: '사물함 안내\n열쇠를 반납해 주세요.', b: '2026-12-01T00:00:00Z' } },
  { text: '직접 적은 일', src: { t: '직접 적은 일', b: '2026-12-01T00:00:00Z' } },
  { text: '글이 없는 일', msgKey: 4 },
]), 1);
assert.strictEqual(log.backfill([{ text: '또', msgKey: 9, src: { t: '가\n나' } }]), 0);
// 추천 그대로 쓴 것과 고친 것
assert.ok(log.add({ t: '당번표 안내\n당번표를 확인해 주세요.', c: '당번표 확인', s: ['당번표 확인', '당번표'], k: 5 }));
assert.ok(log.add({ t: '안녕하세요\n달력을 나눠 주세요.', c: '  달력   나누기 ', s: ['달력 나눠 주기'], k: 6 }));
assert.ok(!log.add({ t: '본문 없음', c: '제목' }));
assert.ok(!log.add({ t: '가\n나', c: '   ' }));
const s = log.stat();
assert.deepStrictEqual({ n: s.n, edited: s.edited }, { n: 3, edited: 2 });
const all = log.all();
assert.strictEqual(all[2].c, '달력 나누기');
assert.strictEqual(all[0].old, 1);
assert.strictEqual(all[1].k, 5);
// 깨진 줄이 있어도 나머지는 읽음, 지우면 비움
fs.appendFileSync(log.file, '{깨진 줄\n');
assert.strictEqual(log.stat().n, 3);
assert.ok(log.clear());
assert.strictEqual(log.stat().n, 0);
assert.strictEqual(log.backfill([{ text: '또', msgKey: 9, src: { t: '가\n나' } }]), 0); // 지운 뒤 다시 옮기지 않음
fs.rmSync(dir, { recursive: true, force: true });
console.log('title-log ok');
