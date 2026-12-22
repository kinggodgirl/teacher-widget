// node test/store.test.js : data.json 저장·백업·되살리기
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createStore } = require('../src/store.js');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fresh = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tw-store-')), 'data.json');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const backups = (f) => { try { return fs.readdirSync(path.join(path.dirname(f), 'backups')).sort(); } catch { return []; } };

const tests = {
  '처음 쓰는 PC면 빈 자료로 시작한다'() {
    const s = createStore({ file: fresh() });
    assert.deepStrictEqual(s.load(), { data: {}, status: 'new' });
  },
  '저장한 것을 다시 읽는다'() {
    const file = fresh();
    const s = createStore({ file });
    s.save({ memo: '가' }); s.flush();
    assert.deepStrictEqual(createStore({ file }).load(), { data: { memo: '가' }, status: 'ok' });
  },
  async '잇달아 저장하면 마지막 내용으로 한 번만 쓴다'() {
    const file = fresh();
    let writes = 0;
    const s = createStore({ file, delay: 30, fsx: { ...fs, renameSync: (a, b) => { writes++; fs.renameSync(a, b); } } });
    const d = {};
    for (let i = 1; i <= 10; i++) { d.n = i; s.save(d); }
    assert.strictEqual(fs.existsSync(file), false);
    await wait(90);
    assert.strictEqual(read(file).n, 10);
    assert.strictEqual(writes, 1);
  },
  async '계속 저장해도 쓰기가 끝없이 미뤄지지 않는다'() {
    const file = fresh();
    const s = createStore({ file, delay: 60 });
    for (let i = 0; i < 8; i++) { s.save({ i }); await wait(20); }
    assert.ok(fs.existsSync(file));
    s.flush();
  },
  '깨진 파일은 따로 남기고 가장 최근 백업으로 되살린다'() {
    const file = fresh();
    const dir = path.join(path.dirname(file), 'backups');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'data-2026-12-20.json'), '{"n":20}');
    fs.writeFileSync(path.join(dir, 'data-2026-12-21.json'), '{"n":21}');
    fs.writeFileSync(path.join(dir, 'data-2026-12-22.json'), '\0\0\0'); // 백업도 깨질 수 있음
    fs.writeFileSync(file, '\0\0\0\0');
    const r = createStore({ file }).load();
    assert.deepStrictEqual(r, { data: { n: 21 }, status: 'restored', from: '2026-12-21' });
    assert.deepStrictEqual(read(file), { n: 21 }); // 곧바로 꺼져도 되살린 것이 남게 바로 씀
    const kept = fs.readdirSync(path.dirname(file)).filter((n) => /^data\.broken-/.test(n));
    assert.strictEqual(kept.length, 1);
    assert.strictEqual(fs.readFileSync(path.join(path.dirname(file), kept[0]), 'utf8'), '\0\0\0\0');
  },
  '깨졌는데 백업도 없으면 원본을 남기고 알린다'() {
    const file = fresh();
    fs.writeFileSync(file, '{"checklist":[{"te');
    const r = createStore({ file }).load();
    assert.deepStrictEqual(r, { data: {}, status: 'lost' });
    assert.ok(fs.readdirSync(path.dirname(file)).some((n) => /^data\.broken-/.test(n)));
  },
  '다른 프로그램이 잠깐 잡고 있으면 기다렸다 읽는다'() {
    const file = fresh();
    fs.writeFileSync(file, '{"n":1}');
    let left = 2;
    const readFileSync = (f, e) => { if (f === file && left-- > 0) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return fs.readFileSync(f, e); };
    assert.deepStrictEqual(createStore({ file, fsx: { ...fs, readFileSync } }).load(), { data: { n: 1 }, status: 'ok' });
  },
  '바꿔 넣기가 잠깐 막혀도 다시 해서 저장한다'() {
    const file = fresh();
    let left = 2;
    const renameSync = (a, b) => { if (b === file && left-- > 0) throw Object.assign(new Error('locked'), { code: 'EPERM' }); fs.renameSync(a, b); };
    const s = createStore({ file, fsx: { ...fs, renameSync } });
    s.save({ n: 1 });
    assert.strictEqual(s.flush(), true);
    assert.strictEqual(read(file).n, 1);
  },
  async '끝내 못 쓰면 던지지 않고 나중에 다시 쓴다'() {
    const file = fresh();
    let blocked = true;
    const errors = [];
    const renameSync = (a, b) => { if (blocked) throw Object.assign(new Error('locked'), { code: 'EPERM' }); fs.renameSync(a, b); };
    const s = createStore({ file, retryDelay: 30, onError: (e) => errors.push(e.code), fsx: { ...fs, renameSync } });
    s.save({ n: 1 });
    assert.strictEqual(s.flush(), false);
    assert.deepStrictEqual(errors, ['EPERM']);
    blocked = false;
    await wait(90);
    assert.strictEqual(read(file).n, 1);
  },
  '하루에 하나씩 백업하고 7개만 남긴다'() {
    const file = fresh();
    let day = 1;
    const s = createStore({ file, now: () => new Date(2026, 11, day, 9) });
    for (day = 1; day <= 10; day++) for (const k of [1, 2]) { s.save({ day, k }); s.flush(); }
    const names = backups(file);
    assert.strictEqual(names.length, 7);
    assert.strictEqual(names.at(-1), 'data-2026-12-10.json');
    // 그날 처음 쓰기 직전 = 전날 마지막 내용
    assert.deepStrictEqual(read(path.join(path.dirname(file), 'backups', names.at(-1))), { day: 9, k: 2 });
  },
};

(async () => {
  for (const [name, fn] of Object.entries(tests)) {
    try { await fn(); } catch (e) { console.error(`✗ ${name}`); throw e; }
  }
  console.log('store ok');
})();
