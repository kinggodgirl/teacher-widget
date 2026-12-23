// node test/coolmsg-reuse.test.js : 쪽지를 열 때마다 쪽지 파일 전체를 다시 복사하지 않음
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-reuse-'));
os.tmpdir = () => tmp; // 복사본이 생기는 곳을 따로 봄
const reader = require('../src/coolmsg/reader.js');
const dbCopy = require('../src/coolmsg/db-copy.js');

const dir = fs.mkdtempSync(path.join(tmp, 'memo-'));
const file = path.join(dir, 'me.udb');
const write = (fn) => { const db = new DatabaseSync(file); fn(db); db.close(); };
write((db) => {
  db.exec('CREATE TABLE tbl_recv (MessageKey INTEGER, Sender TEXT, ReceiveDate TEXT, Title TEXT, MessageText TEXT, MessageBody TEXT, FilePath TEXT, IsUnRead INTEGER, DeletedDate TEXT)');
  db.prepare('INSERT INTO tbl_recv VALUES (1,?,?,?,?,?,?,0,NULL)').run('교무(kim)', '2026/12/21 09:00:00 (월)', '첫 쪽지', '본문', '', '');
});

let copies = 0;
const copyFileSync = fs.copyFileSync;
fs.copyFileSync = (a, b, ...r) => { if (a === file) copies++; return copyFileSync(a, b, ...r); };
const left = () => fs.readdirSync(tmp).filter((n) => n.startsWith('tw-coolmsg-'));

assert.ok(reader.readRecent({ customDir: dir }).ok);
copies = 0;
assert.strictEqual(reader.readOne(1, { customDir: dir }).title, '첫 쪽지');
assert.strictEqual(reader.readOne(1, { customDir: dir }).title, '첫 쪽지');
assert.strictEqual(copies, 0, '목록을 읽을 때 만든 복사본을 다시 씀');

// 파일이 바뀌면 새로 복사
write((db) => db.prepare('INSERT INTO tbl_recv VALUES (2,?,?,?,?,?,?,0,NULL)').run('보건(park)', '2026/12/22 09:00:00 (화)', '둘째 쪽지', '본문', '', ''));
assert.strictEqual(reader.readOne(2, { customDir: dir }).title, '둘째 쪽지');
assert.strictEqual(copies, 1);
assert.strictEqual(left().length, 1, '복사본은 하나만 남김');

// 읽음 확인은 늘 새 복사본으로 (방금 바뀐 것을 놓치지 않게)
assert.strictEqual(reader.isUnread(2, { customDir: dir }), false);
assert.strictEqual(copies, 2);

// 끌 때 지움
dbCopy.dropCopy();
assert.deepStrictEqual(left(), []);

// 지난번에 비정상 종료로 남은 복사본 정리 (다른 프로그램 것은 두고, 방금 만든 것도 둠)
const old = path.join(tmp, 'tw-coolmsg-old'); const now = path.join(tmp, 'tw-coolmsg-now');
fs.mkdirSync(old); fs.writeFileSync(path.join(old, 'copy.udb'), 'x'); fs.mkdirSync(now);
fs.utimesSync(old, new Date(Date.now() - 2 * 86400000), new Date(Date.now() - 2 * 86400000));
dbCopy.cleanOldCopies();
assert.deepStrictEqual(left(), ['tw-coolmsg-now']);
console.log('coolmsg-reuse ok');
