// node test/dom.test.js : 화면 파일들이 함께 쓰는 날짜·시각 도우미
const assert = require('assert');
const { pad, iso, compact, toMin, hhmm } = require('../src/ui/dom.js');

const d = new Date(2026, 2, 5, 23, 59);
assert.strictEqual(pad(7), '07');
assert.strictEqual(iso(d), '2026-03-05'); // 한국 시간 그대로 (UTC로 바뀌지 않음)
assert.strictEqual(compact(d), '20260305');
assert.match(iso(), /^\d{4}-\d{2}-\d{2}$/);
assert.strictEqual(toMin('09:55'), 595);
assert.strictEqual(hhmm(595), '09:55');
assert.strictEqual(hhmm(24 * 60 + 5), '00:05');
console.log('dom ok');
