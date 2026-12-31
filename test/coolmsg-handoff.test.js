// 클로드가 써 준 쪽지: 사람 찾기, 파일 찾기, 폴더에서 읽기
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const load = Module._load;
Module._load = (id, ...a) => (id === 'electron' ? { ipcMain: {}, dialog: {} } : load(id, ...a));
const { create, findPeople, findFiles } = require('../src/coolmsg/handoff.js');

const P = [{ id: '1', name: '김가람', dept: '교무기획부' }, { id: '2', name: '김가람', dept: '1학년 2반' }, { id: '3', name: '박나래', dept: '보건실' }];
const all = { ok: true, people: P, groups: [{ name: '1학년부', people: [P[1], P[2]] }] };

test('이름으로 사람을 찾고, 헷갈리면 넣지 않는다', () => {
  const ids = (l) => { const r = findPeople(l, all); return [r.to.map((p) => p.id), r.notes.length]; };
  assert.deepEqual(ids(['박나래 선생님', '박나래']), [['3'], 0]);
  assert.deepEqual(ids(['교무기획부 김가람', '김가람(1학년 2반)']), [['1', '2'], 0]);
  assert.deepEqual(ids(['김가람']), [[], 1]);
  assert.deepEqual(ids(['행정실 박나래', '없는사람', '']), [[], 2]);
  assert.deepEqual(ids([{ group: '1학년부' }, { group: '없는 묶음' }]), [['2', '3'], 1]);
  assert.deepEqual(ids(undefined), [[], 0]);
});

test('폴더에 놓인 쪽지를 한 번만 받아 새 쪽지로 넘긴다', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-hand-'));
  const dir = path.join(base, 'ai', '보낼쪽지'); fs.mkdirSync(path.dirname(dir));
  fs.writeFileSync(path.join(base, '계획.hwpx'), 'x');
  const data = {}; const sent = []; let db = false;
  const hand = create({ getData: () => data, saveData: () => {}, roots: () => [{ dir: base }], people: () => all, hasDb: () => db, send: (n) => sent.push(n) });
  hand.tick(); assert.equal(fs.existsSync(dir), false); // 쿨메신저가 없는 PC
  db = true; hand.tick();
  fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ to: ['박나래', '김가람'], text: '안녕하세요', files: ['계획.hwpx', '../밖.txt', '없음.txt'] }));
  fs.writeFileSync(path.join(dir, 'b.json'), '{ "to": ["박나'); // 쓰는 중
  hand.tick(); hand.tick();
  assert.deepEqual(sent, [1]);
  assert.deepEqual(fs.readdirSync(dir), ['b.json']);
  const r = hand.take();
  assert.deepEqual([r.draft.to.map((p) => p.id), r.draft.text, r.draft.files.map((f) => f.name), r.left], [['3'], '안녕하세요', ['계획.hwpx'], 0]);
  assert.match(r.note, /김가람.*여러 분.*밖\.txt.*없음\.txt/);
  assert.equal(hand.take().ok, false);
  assert.equal(findFiles([path.join(os.tmpdir(), 'x')], [base]).files.length, 0);
  fs.rmSync(base, { recursive: true, force: true });
});
