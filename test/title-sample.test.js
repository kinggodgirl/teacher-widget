// node test/title-sample.test.js : 제목 연습용 글에서 이름·숫자·드문 말 가리기 (글과 이름은 모두 지어낸 것)
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { make } = require('../src/coolmsg/title-sample.js');
const reader = require('../src/coolmsg/reader.js');

const people = ['김가람', '박나래', '이다온', '최라온', '정마루', '한바다', '윤사랑', '장아름', '임자람', '오차돌', '서하늘', '신가온', '권나루'];
const messages = [];
for (let i = 0; i < 60; i++) {
  messages.push({ key: 1000 - i, sender: people[i % people.length], title: `예방교육 실적 제출 안내`,
    text: `안녕하세요. ${people[i % people.length]}입니다.\n예방교육 실적을 12월 ${1 + (i % 28)}일까지 제출해 주세요. 문의 010-1234-56${10 + i}` });
}
// 자주 나와도 이름은 가려야 함: 여러 사람이 되풀이해 적은 학생 이름, 이름만 부르기, 명단
for (let i = 0; i < 40; i++) {
  messages.push({ key: 900 - i, sender: people[i % people.length], title: `조민들레 아님 조별이 학생 예방교육 실적 제출`,
    text: `3학년 2반 문보라 예방교육 실적을 제출해 주세요. 별이는 어제 제출해 주세요.` });
}
// 한두 사람만 쓴 말, 주소, 메일
messages.push({ key: 1, sender: '김가람', title: '예방교육 실적 제출 우울증상담', text: '예방교육 실적을 제출해 주세요 https://example.com/abc secret@example.com ADHD 30215' });

const r = make(messages, { names: [...people, '교무기획부(노을빛)'], todos: [{ msgKey: 1000, text: '예방교육 실적 제출하기 김가람' }] });
assert.ok(r.n >= 2);
const body = r.text.split('\n\n').slice(2).join('\n');
for (const bad of [...people, ...people.map((p) => p.slice(1)), '조별이', '별이', '문보라', '보라', '우울증', 'example', 'secret', 'ADHD', '노을빛']) assert.ok(!body.includes(bad), `남은 말: ${bad}\n${body}`);
assert.ok(!/\d/.test(body.replace(/^\d+\. /gm, '').replace(/0/g, '')), '숫자가 남음');
// 흔한 업무 말은 남아서 규칙을 볼 수 있음
assert.ok(body.includes('제목: 예방교육 실적 제출'));
assert.ok(body.includes('내가 적은 제목: 예방교육 실적'));
// 쪽지가 적으면(흔한 말을 알 수 없으면) 부탁하는 말투만 남음
const few = make(messages.slice(-1), { names: [] }).text.split('\n\n').slice(2).join('\n');
assert.ok(!/예방|우울|김가람|실적/.test(few), few);
assert.deepStrictEqual(make([], {}), { n: 0, text: '' });

// 읽기: 보낸 쪽지를 못 읽으면(받는 사람 이름을 모르면) 멈춤
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-sample-'));
const db = new DatabaseSync(path.join(dir, 'me.udb'));
db.exec('CREATE TABLE tbl_recv (MessageKey INTEGER, Sender TEXT, ReceiveDate TEXT, Title TEXT, MessageText TEXT)');
db.prepare('INSERT INTO tbl_recv VALUES (?,?,?,?,?)').run(1, '김가람(a)', '2026/12/18 11:16:00 (금)', '제목', '글');
assert.strictEqual(reader.everything({ customDir: dir }).ok, false);
db.exec('CREATE TABLE tbl_send (MessageKey INTEGER, Receiver TEXT, SendDate TEXT, Title TEXT, MessageText TEXT)');
db.prepare('INSERT INTO tbl_send VALUES (?,?,?,?,?)').run(1, '1) 교무기획부(박나래);', '2026/12/18 11:16:00 (금)', '제목', '글');
db.close();
const e = reader.everything({ customDir: dir });
assert.ok(e.ok, e.error);
assert.deepStrictEqual(e.names, ['김가람', '박나래']);
fs.rmSync(dir, { recursive: true, force: true });
console.log('title-sample ok');
