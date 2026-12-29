const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const P = require('../src/coolmsg/people');

test('마이리스트와 사람 목록을 사람 번호로 잇는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-people-'));
  const db = new DatabaseSync(path.join(dir, 'me.udb'));
  db.exec('CREATE TABLE tbl_recv (MessageKey INTEGER); INSERT INTO tbl_recv VALUES (1); CREATE TABLE tbl_member (K_MemberID INTEGER, MemberID TEXT, MemberName TEXT)');
  const add = db.prepare('INSERT INTO tbl_member VALUES (?,?,?)');
  add.run(501, '김가람', '12) 2학년 3반'); add.run(502, '박나래', '7) 교무기획부'); add.run(503, '김가람', '행정실');
  db.close();
  const g = path.join(dir, 'CoolMessenger Files', 'GroupMap'); fs.mkdirSync(g, { recursive: true });
  const ini = '[Group]\r\nGroupCount=2\r\nGroupID_0=1\r\nGroupID_1=2\r\n[1]\r\nName=뒤 묶음\r\nOrder=2\r\nMemberCount=1\r\nMemberID_0=10\r\n[2]\r\nName=학년\r\nOrder=1\r\nMemberID_0=11\r\nMemberID_1=10\r\n[MemberKey_10]\r\nSourceID=502\r\nName=7) 옛 부서(박나래)\r\n[MemberKey_11]\r\nSourceID=900\r\nName=30) 1학년부(이다솜)\r\n';
  fs.writeFileSync(path.join(g, 'srv_a'), Buffer.from(`\uFEFF${ini}`, 'utf16le'));
  fs.writeFileSync(path.join(g, 'srv_b'), Buffer.from('\uFEFF[1]\r\nbOpen=1\r\n', 'utf16le'));
  const r = P.read({ customDir: dir, docs: [dir, path.join(dir, 'none')] });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.groups.map((x) => [x.name, x.people.map((p) => `${p.name}/${p.dept}`)]), [['학년', ['이다솜/1학년부', '박나래/교무기획부']], ['뒤 묶음', ['박나래/교무기획부']]]);
  assert.deepEqual(r.people.map((p) => p.id).sort(), ['501', '502', '503', '900']);
  assert.equal(P.read({ customDir: dir }).people.length, 3);
});
