// node test/coolmsg-files.test.js : 쿨메신저 첨부파일 찾기
const { locate, coolDownPath, workRoot, places, followMonth, toMonthDir, monthDirs } = require('../src/coolmsg/recv-files.js');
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

// 월 폴더: 학년도는 3월에 바뀌고 번호는 3월=01 … 2월=12
const work = path.join(root, 'OneDrive'); const y26 = path.join(work, '10_2026학년도');
const dec = path.join(y26, '9_쿨메세지', '10_12월');
fs.mkdirSync(path.join(dec, '기본'), { recursive: true }); fs.mkdirSync(path.join(dec, '중요'));
const at = (y, m, d = 5) => new Date(y, m - 1, d);
const rel = (d) => path.relative(work, places(dec, d).monthDir).split(path.sep).join('/');
assert.strictEqual(rel(at(2026, 12)), '10_2026학년도/9_쿨메세지/10_12월');
assert.strictEqual(rel(at(2027, 1)), '10_2026학년도/9_쿨메세지/11_1월');
assert.strictEqual(rel(at(2027, 2)), '10_2026학년도/9_쿨메세지/12_2월');
assert.strictEqual(rel(at(2027, 3)), '10_2027학년도/9_쿨메세지/01_3월');

// 저장 폴더가 월 폴더 속 '기본'을 가리켜도 그 안에 10_12월 을 또 만들지 않음 (실제로 있었던 문제)
let reg = path.join(dec, '기본');
const month = (d) => followMonth({ now: d, get: () => reg, set: (p) => { reg = p; return true; } });
assert.deepStrictEqual(month(at(2026, 12)), { dir: dec, changed: true, from: path.join(dec, '기본') });
assert.deepStrictEqual(fs.readdirSync(path.join(dec, '기본')), []);
assert.strictEqual(month(at(2026, 12)).changed, false);
month(at(2027, 1)); assert.strictEqual(path.basename(reg), '11_1월'); assert.ok(fs.existsSync(reg), '없는 달 폴더는 만듦');
assert.strictEqual(workRoot(path.join(dec, '기본', '10_12월', '중요')), work);
// 학년도 폴더를 안 쓰는 PC 는 건드리지 않음
reg = now; assert.deepStrictEqual(month(at(2026, 12)), { dir: now, changed: false });
assert.strictEqual(places('', at(2026, 12)), null);

// 예전에 나눠 담은 폴더에서도 찾고, 새로 받은 것은 월 폴더로
const old1 = put(path.join(dec, '중요'), '바.hwp', 3);
assert.strictEqual(locate(monthDirs(work), '바.hwp', 3), old1);
const g = put(now, '사.hwp', 4);
assert.strictEqual(toMonthDir(g, dec), path.join(dec, '사.hwp')); assert.ok(!fs.existsSync(g));
const g2 = put(now, '사.hwp', 5);
assert.strictEqual(toMonthDir(g2, dec), g2, '같은 이름이 있으면 덮어쓰지 않음'); assert.strictEqual(fs.statSync(path.join(dec, '사.hwp')).size, 4);

if (process.platform !== 'win32') assert.strictEqual(coolDownPath(), '');
fs.rmSync(root, { recursive: true });
console.log('ok');
