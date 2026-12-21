// node test/coolmsg-unread.test.js : 쿨메신저 안 읽음(IsUnRead) 읽기
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const reader = require('../src/coolmsg/reader.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-unread-'));
const db = new DatabaseSync(path.join(dir, 'me.udb'));
db.exec(`CREATE TABLE tbl_recv (MessageKey INTEGER, Sender TEXT, ReceiveDate TEXT, Title TEXT, MessageText TEXT, MessageBody TEXT, FilePath TEXT, IsUnRead INTEGER, DeletedDate TEXT)`);
const ins = db.prepare('INSERT INTO tbl_recv VALUES (?,?,?,?,?,?,?,?,NULL)');
ins.run(1, '김교무(kim)', '2026/12/21 10:26:49 (월)', '읽은 쪽지', '본문', '', '', 0);
ins.run(2, '김교무(kim)', '2026/12/21 10:26:52 (월)', '안 읽은 쪽지', '본문', '', '', 645); // 실제로 1이 아닌 수가 들어감
db.close();

const r = reader.readRecent({ customDir: dir });
assert.ok(r.ok, r.error);
const by = Object.fromEntries(r.messages.map((m) => [m.key, m]));
assert.strictEqual(by[1].unread, undefined);
assert.strictEqual(by[2].unread, true);
assert.strictEqual(reader.isUnread(2, { customDir: dir }), true);
assert.strictEqual(reader.isUnread(1, { customDir: dir }), false);
assert.strictEqual(reader.isUnread(99, { customDir: dir }), null);
assert.strictEqual(reader.readOne(2, { customDir: dir }).receiveRaw.slice(0, 19), '2026/12/21 10:26:52');
assert.deepStrictEqual(reader.unreadKeys({ customDir: dir }), [2]);
fs.rmSync(dir, { recursive: true, force: true });
console.log('coolmsg-unread ok');
