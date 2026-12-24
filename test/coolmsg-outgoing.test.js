// node test/coolmsg-outgoing.test.js : 새 쪽지의 받는 사람 후보, 붙일 파일 확인
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { DatabaseSync } = require('node:sqlite');
const load = Module._load;
Module._load = (id, ...a) => (id === 'electron' ? { ipcMain: {}, dialog: {} } : load(id, ...a));
const reader = require('../src/coolmsg/reader.js');
const { checkFiles } = require('../src/coolmsg/outgoing.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-out-'));
const db = new DatabaseSync(path.join(dir, 'me.udb'));
db.exec('CREATE TABLE tbl_recv (MessageKey INTEGER, Sender TEXT, ReceiveDate TEXT, MessageText TEXT); CREATE TABLE tbl_send (MessageKey INTEGER, Receiver TEXT, SendDate TEXT)');
const y = new Date().getFullYear();
const recv = db.prepare("INSERT INTO tbl_recv VALUES (?,?,?,'')");
recv.run(1, '옛사람(old)', '2001/01/01 09:00:00 (월)');
recv.run(2, '김교무(kim)', `${y}/12/31 09:00:00 (화)`);
recv.run(3, '알림', `${y}/12/31 09:00:00 (화)`);
const send = db.prepare('INSERT INTO tbl_send VALUES (?,?,?)');
send.run(1, '1) 교무부(김교무); 보건실(이보건);', `${y}/12/31 10:00:00 (화)`);
send.run(2, '2) 보건실(이보건);', `${y}/12/31 10:00:00 (화)`);
db.close();
const p = reader.people({ customDir: dir });
assert.ok(p.ok, p.error);
assert.deepStrictEqual(p.people.map(({ name, id, dept }) => [name, id, dept]), [['김교무', 'kim', '교무부'], ['이보건', '', '보건실'], ['옛사람', 'old', '']]);
assert.deepStrictEqual(reader.parseReceivers('김교무(kim),이보건(lee)').map((x) => x.id), ['kim', 'lee']);

const a = path.join(dir, 'a.txt'); fs.writeFileSync(a, 'hi');
const e = path.join(dir, 'empty.txt'); fs.writeFileSync(e, '');
assert.deepStrictEqual(checkFiles([a, a]), { ok: true, files: [{ path: a, name: 'a.txt', size: 2 }], error: undefined });
for (const bad of [dir, e, path.join(dir, 'none.txt'), 'a.txt']) assert.strictEqual(checkFiles([a, bad]).ok, false);
assert.deepStrictEqual(checkFiles(undefined).files, []);
fs.rmSync(dir, { recursive: true, force: true });
console.log('all ok');
