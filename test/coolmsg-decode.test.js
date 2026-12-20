// node test/coolmsg-decode.test.js : 쿨메신저 쪽지 본문(MessageBody) 풀기
const { decodeBody } = require('../src/coolmsg/reader.js');
const assert = require('assert');
const zlib = require('zlib');
const crypto = require('crypto');

const pack = (html) => '{COMP}' + zlib.deflateSync(Buffer.from(html, 'utf16le')).toString('base64');

// 쿨메신저가 실제로 쓰는 모양: '{COMP}' + base64(zlib(UTF-16LE HTML))
const html = '<div style="line-height: 1.5;"><b>수업 공개</b> 참관록 제출 안내</div><table><tr><td>12/18</td></tr></table>';
assert.strictEqual(decodeBody(pack(html)), html);
assert.strictEqual(decodeBody('  ' + pack(html) + '\r\n'), html);

// 표시 없이 base64만 있는 경우, 이미 HTML인 경우
assert.strictEqual(decodeBody(zlib.deflateSync(Buffer.from(html, 'utf16le')).toString('base64')), html);
assert.strictEqual(decodeBody('<b>안녕</b>'), '<b>안녕</b>');

// 풀 수 없는 값은 깨진 글자 대신 빈 값 (화면은 평문으로 대신 보여 줌)
for (let i = 0; i < 50; i++) {
  assert.strictEqual(decodeBody('{COMP}' + crypto.randomBytes(3000).toString('base64')), '');
}
assert.strictEqual(decodeBody(''), '');
assert.strictEqual(decodeBody(null), '');

console.log('coolmsg-decode ok');
