// node test/coolmsg-files.test.js : 쿨메신저 첨부파일 찾기
const { locate, coolDownPath, SLOTS, monthDirName, monthDirs, copyToSlot } = require('../src/coolmsg/recv-files.js');
const { parseAttachFull } = require('../src/coolmsg/reader.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-files-'));
const now = path.join(root, 'now'); const old = path.join(root, 'old');
fs.mkdirSync(now); fs.mkdirSync(old);
const put = (d, n, size) => { const p = path.join(d, n); fs.writeFileSync(p, Buffer.alloc(size)); return p; };
const dirs = [now, path.join(root, '없는폴더'), old];

// 실제 형식: |개수|전체;크기1;크기2|경로|이름|숫자|경로|이름|숫자|
assert.deepStrictEqual(parseAttachFull('|2|30;10;20|C:\\a\\가.hwp|가.hwp|71|C:\\a\\나.pdf|나.pdf|50|'),
  [{ name: '가.hwp', size: 10 }, { name: '나.pdf', size: 20 }]);

const a = put(now, '가.hwp', 10); const b = put(old, '나.pdf', 20);
assert.strictEqual(locate(dirs, '가.hwp', 10), a);
assert.strictEqual(locate(dirs, '나.pdf', 20), b, '예전 폴더에서도 찾음');
assert.strictEqual(locate(dirs, '다.hwp', 1), null);
assert.strictEqual(locate(dirs, '../now/가.hwp', 10), a, '폴더 밖으로 못 나감');

// 이름은 같고 크기가 다르면, 크기가 맞는 쪽이 먼저
put(now, '라.hwp', 5); const d2 = put(old, '라.hwp', 7);
assert.strictEqual(locate(dirs, '라.hwp', 7), d2);
const e1 = put(now, '마 (1).hwp', 9); put(now, '마.hwp', 8);
assert.strictEqual(locate(dirs, '마.hwp', 9), e1);

// 달별 폴더에 나눠 담기
fs.mkdirSync(path.join(now, '10_12월', '중요'), { recursive: true });
const dec = new Date(2026, 11, 22); const slot = SLOTS.find((s) => s.name === '중요');
assert.strictEqual(monthDirName(now, 12), '10_12월');
assert.deepStrictEqual([1, 2, 3].map((m) => monthDirName(now, m)), ['11_1월', '12_2월', '01_3월']);
const c1 = copyToSlot(a, now, dec, slot);
assert.deepStrictEqual(c1, { path: path.join(now, '10_12월', '중요', '가.hwp'), already: false });
assert.ok(fs.existsSync(a), '원본은 남음');
assert.strictEqual(copyToSlot(a, now, dec, slot).already, true);
fs.writeFileSync(a, Buffer.alloc(11));
assert.strictEqual(path.basename(copyToSlot(a, now, dec, slot).path), '가 (2).hwp', '덮어쓰지 않음');
assert.strictEqual(fs.statSync(c1.path).size, 10);
assert.ok(copyToSlot(a, now, new Date(2027, 0, 3), slot).path.includes('11_1월'), '없는 달 폴더는 만듦');
fs.unlinkSync(a);
assert.ok(locate([now, ...monthDirs(now)], '가.hwp', 10), '원본을 지워도 달별 폴더에서 찾음');

if (process.platform !== 'win32') assert.strictEqual(coolDownPath(), '');
fs.rmSync(root, { recursive: true });
console.log('ok');
