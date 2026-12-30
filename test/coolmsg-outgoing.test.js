// 새 쪽지: 받는 사람 확인, 붙일 파일 확인
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const load = Module._load;
Module._load = (id, ...a) => (id === 'electron' ? { ipcMain: {}, dialog: {} } : load(id, ...a));
const { checkFiles, resolveTo } = require('../src/coolmsg/outgoing.js');

test('받는 사람은 번호로 찾고, 같은 이름이 있으면 표시한다', () => {
  const people = [{ id: '1', name: '김가람', dept: '교무부', no: '3' }, { id: '2', name: '김가람', dept: '1학년', no: '4' }, { id: '3', name: '박나래', dept: '보건실', no: '' }];
  assert.deepEqual(resolveTo(['2', '3', 2], people).to, [{ name: '김가람', dept: '1학년', no: '4', dup: true }, { name: '박나래', dept: '보건실', no: '', dup: false }]);
  assert.equal(resolveTo(['1', '9'], people).ok, false); // 한 분이라도 모르면 보내지 않음
  assert.equal(resolveTo([], people).ok, false);
});

test('붙일 수 없는 파일이 하나라도 있으면 멈춘다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-out-'));
  const a = path.join(dir, 'a.txt'); fs.writeFileSync(a, 'hi');
  const e = path.join(dir, 'empty.txt'); fs.writeFileSync(e, '');
  assert.deepEqual(checkFiles([a, a]), { ok: true, files: [{ path: a, name: 'a.txt', size: 2 }], error: undefined });
  for (const bad of [dir, e, path.join(dir, 'none.txt'), 'a.txt']) assert.equal(checkFiles([a, bad]).ok, false);
  assert.deepEqual(checkFiles(undefined).files, []);
  fs.rmSync(dir, { recursive: true, force: true });
});
