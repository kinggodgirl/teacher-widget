// node test/coolmsg-search.test.js : 지난 쿨메신저 쪽지까지 검색
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const reader = require('../src/coolmsg/reader.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-search-'));
const file = path.join(dir, 'me.udb');
let db = new DatabaseSync(file);
db.exec(`CREATE TABLE tbl_recv (MessageKey INTEGER, Sender TEXT, ReceiveDate TEXT, Title TEXT, MessageText TEXT, MessageBody TEXT, FilePath TEXT, IsUnRead INTEGER, DeletedDate TEXT)`);
const ins = db.prepare('INSERT INTO tbl_recv VALUES (?,?,?,?,?,?,?,?,?)');
ins.run(1, '평가3 3-5(lee)', '2025/04/30 15:49:39 (수)', '중간고사 성적처리 안내', '학생답정오표 출력 후 배부', '', '|1|1000;1000||성적일정.hwp|50|', 0, null);
ins.run(2, '교무(kim)', '2025/09/01 09:00:00 (월)', '2학기 시간표', '시간표 변경 안내', '', '', 0, null);
ins.run(3, '교무(kim)', '2026/03/02 09:00:00 (월)', '지운 쪽지', '성적 안내', '', '', 0, '2026/03/03');
ins.run(4, '보건(park)', '2026/12/18 11:16:00 (금)', 'Re: 검진', '안내 드립니다\n634) 1학년부장 1-1님이 보낸글 >>\n앞 글의 성적 이야기', '', '', 645, null);
db.close();

// 낱말 하나, 최근 것부터, 지운 쪽지 빼고, 인용된 앞 글까지
let r = reader.search('성적', { customDir: dir });
assert.ok(r.ok, r.error);
assert.deepStrictEqual(r.messages.map((m) => m.key), [4, 1]);
assert.strictEqual(r.total, 2);
assert.strictEqual(r.all, 3);
assert.strictEqual(r.first.slice(0, 4), '2025');
assert.strictEqual(r.messages[0].unread, true);
assert.strictEqual(r.messages[0].text, '안내 드립니다');

// 띄어 쓴 낱말은 모두 들어 있어야, 영어는 대소문자 무시, 보낸 사람·첨부 이름에서도
assert.deepStrictEqual(reader.search('성적 출력', { customDir: dir }).messages.map((m) => m.key), [1]);
assert.deepStrictEqual(reader.search('KIM', { customDir: dir }).messages.map((m) => m.key), [2]);
assert.deepStrictEqual(reader.search('성적일정.hwp', { customDir: dir }).messages.map((m) => m.key), [1]);
assert.strictEqual(reader.search('없는말', { customDir: dir }).total, 0);
assert.strictEqual(reader.search('   ', { customDir: dir }).total, 0);

// 나눠 받기
r = reader.search('안내', { customDir: dir, limit: 1 });
assert.strictEqual(r.total, 3);
assert.deepStrictEqual(r.messages.map((m) => m.key), [4]);
assert.deepStrictEqual(reader.search('안내', { customDir: dir, limit: 1, offset: 1 }).messages.map((m) => m.key), [2]);

// 새 쪽지가 오면 다시 읽음
db = new DatabaseSync(file);
db.prepare('INSERT INTO tbl_recv VALUES (?,?,?,?,?,?,?,?,?)').run(5, '교무(kim)', '2026/12/22 08:00:00 (화)', '방학 안내', '성적 마감', '', '', 0, null);
db.close();
const later = new Date(Date.now() + 5000);
fs.utimesSync(file, later, later);
assert.deepStrictEqual(reader.search('성적', { customDir: dir }).messages.map((m) => m.key), [5, 4, 1]);

fs.rmSync(dir, { recursive: true, force: true });
console.log('coolmsg-search ok');
