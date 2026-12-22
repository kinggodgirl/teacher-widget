// 폰에서 적은 것 받기 (src/phone-inbox.js) 시험: node test/phone-inbox.test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { init, parseOp, readInbox, removeFiles, SUBDIR } = require('../src/phone-inbox');

const id = 1766055000000123;
assert.deepStrictEqual(parseOp(JSON.stringify({ type: 'teacher-widget-op', op: 'add', id, text: '  견적 전화 ', due: '2026-12-21', at: '2026-12-18T11:00:00Z' })),
  { op: 'add', id, text: '견적 전화', due: '2026-12-21', at: '2026-12-18T11:00:00Z' });
assert.deepStrictEqual(parseOp(JSON.stringify({ type: 'teacher-widget-op', op: 'add', id, text: 'x', due: '내일' })), { op: 'add', id, text: 'x', at: '' });
assert.deepStrictEqual(parseOp(JSON.stringify({ type: 'teacher-widget-op', op: 'done', id, done: false })), { op: 'done', id, done: false, at: '' });
assert.strictEqual(parseOp('{"type":"teacher-widget-op","op":"add","id":1,"text":"   "}'), null);
assert.strictEqual(parseOp('{"type":"other","op":"add","id":1,"text":"a"}'), null);
assert.strictEqual(parseOp('{"type":"teacher-widget-op","op":"rm","id":1}'), null);
assert.strictEqual(parseOp('{"type":"teacher-widget-op","op":"done","id":"abc"}'), null);
assert.strictEqual(parseOp('not json'), null);

const op = (o) => parseOp(JSON.stringify({ type: 'teacher-widget-op', id: 7, ...o }));
assert.deepStrictEqual(op({ op: 'mark', slot: '2026-12-22#2', mark: 'O' }), { op: 'mark', id: 7, slot: '2026-12-22#2', mark: 'O', at: '' });
assert.strictEqual(op({ op: 'mark', slot: '2026-12-22#2', mark: 'Z' }), null);
assert.strictEqual(op({ op: 'mark', slot: '../x', mark: 'O' }), null);
assert.deepStrictEqual(op({ op: 'note', slot: '2026-12-22#2', text: ' 숙제 ' }), { op: 'note', id: 7, slot: '2026-12-22#2', text: '숙제', at: '' });
assert.deepStrictEqual(op({ op: 'sort', to: 'wait', who: '교무', due: '2026-12-25' }), { op: 'sort', id: 7, to: 'wait', who: '교무', due: '2026-12-25', at: '' });
assert.deepStrictEqual(op({ op: 'sort', to: 'some', who: 'x' }), { op: 'sort', id: 7, to: 'some', at: '' });
assert.strictEqual(op({ op: 'sort', to: 'rm' }), null);
assert.deepStrictEqual(op({ op: 'hr', hr: false }), { op: 'hr', id: 7, hr: false, at: '' });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-inbox-'));
assert.deepStrictEqual(readInbox(dir), []); // 폴더 없음
fs.mkdirSync(path.join(dir, SUBDIR));
fs.writeFileSync(path.join(dir, SUBDIR, 'b.json'), JSON.stringify({ type: 'teacher-widget-op', op: 'done', id, done: true }));
fs.writeFileSync(path.join(dir, SUBDIR, 'a.json'), JSON.stringify({ type: 'teacher-widget-op', op: 'add', id, text: '가' }));
fs.writeFileSync(path.join(dir, SUBDIR, 'c.json'), 'broken');
fs.writeFileSync(path.join(dir, SUBDIR, 'note.txt'), 'x');
const got = readInbox(dir);
assert.deepStrictEqual(got.map((f) => f.name), ['a.json', 'b.json', 'c.json']);
assert.strictEqual(got[2].op, null);
removeFiles(dir, ['a.json', '../note.txt', 'note.txt']);
assert.deepStrictEqual(fs.readdirSync(path.join(dir, SUBDIR)).sort(), ['b.json', 'c.json', 'note.txt']);

// 화면이 반영했어도 자료 파일에 쓰기 전에는 받은 파일을 지우지 않음 (그 사이 꺼지면 사라지므로)
let written = false;
const handlers = {};
init({ ipcMain: { handle: (k, f) => { handlers[k] = f; } }, getData: () => ({ settings: { phoneSync: { on: true, dir } } }), getWin: () => null, flush: () => written });
handlers['phoneInbox:applied'](null, ['b.json']);
assert.ok(fs.existsSync(path.join(dir, SUBDIR, 'b.json')));
written = true;
handlers['phoneInbox:applied'](null, ['b.json']);
assert.ok(!fs.existsSync(path.join(dir, SUBDIR, 'b.json')));
fs.rmSync(dir, { recursive: true, force: true });
console.log('all ok');
