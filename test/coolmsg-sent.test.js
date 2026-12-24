// node test/coolmsg-sent.test.js : 보낸 쪽지 읽기, 60개 밖의 분류 안 한 쪽지까지 읽기
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const reader = require('../src/coolmsg/reader.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-sent-'));
const db = new DatabaseSync(path.join(dir, 'me.udb'));
db.exec('CREATE TABLE tbl_recv (MessageKey INTEGER, Sender TEXT, ReceiveDate TEXT, Title TEXT, MessageText TEXT, FilePath TEXT, IsUnRead INTEGER, DeletedDate TEXT)');
const recv = db.prepare('INSERT INTO tbl_recv VALUES (?,?,?,?,?,?,?,?)');
for (let i = 1; i <= 100; i++) recv.run(i, '교무(kim)', '2026/12/01 09:00:00 (화)', `제목${i}`, '내용', '', 0, i === 20 ? '2026/12/02' : null);
db.exec('CREATE TABLE tbl_send (MessageKey INTEGER, Receiver TEXT, SendDate TEXT, Title TEXT, MessageText TEXT, FilePath TEXT)');
const send = db.prepare('INSERT INTO tbl_send VALUES (?,?,?,?,?,?)');
send.run(1, '김교무(kim)', '2026/12/20 10:00:00 (일)', '명단 부탁', '명단 보내 주세요', '');
send.run(2, '12) 교무기획부(김교무); 3학년(이보건); 7) 정보부(박정보);', '2026/12/21 10:00:00 (월)', '', '회신 바랍니다', '');
db.close();

const keys = (o) => reader.readRecent({ customDir: dir, limit: 60, ...o }).messages.map((m) => m.key);
assert.strictEqual(keys({}).length, 60);
assert.deepStrictEqual([keys({}).at(0), keys({}).at(-1)], [100, 41]);
const more = keys({ sinceKey: 15 }); // 지운 20번 빼고 15~100
assert.deepStrictEqual([more.length, more.at(-1), more.includes(20), new Set(more).size], [85, 15, false, 85]);
assert.strictEqual(keys({ sinceKey: 70 }).length, 60); // 60개 안이면 그대로

const s = reader.readSent({ customDir: dir });
assert.ok(s.ok, s.error);
assert.deepStrictEqual(s.messages.map((m) => m.to), [['김교무', '이보건', '박정보'], ['김교무']]);
assert.deepStrictEqual(s.messages[1].toIds, ['kim']);
assert.strictEqual(s.messages[1].title, '명단 부탁');

// 열 이름을 모르면 있는 칸을 알려 주고 멈춤
const db2 = new DatabaseSync(path.join(dir, 'me.udb'));
db2.exec('DROP TABLE tbl_send; CREATE TABLE tbl_send (MessageKey INTEGER, Zzz TEXT)');
db2.close();
const bad = reader.readSent({ customDir: dir });
assert.ok(!bad.ok && bad.error.includes('Zzz'));
fs.rmSync(dir, { recursive: true, force: true });
console.log('all ok');
