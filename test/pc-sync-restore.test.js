// node test/pc-sync-restore.test.js : 자료 파일을 백업으로 되살렸을 때 다른 PC의 자료가 지워지지 않는지
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const pcSync = require('../src/pc-sync.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-pcs-'));
const shared = path.join(tmp, 'onedrive');
const todo = (id) => ({ id, text: `일 ${id}`, done: false });

function pc(name, checklist, main) {
  const userData = path.join(tmp, name); fs.mkdirSync(userData, { recursive: true });
  const me = { data: { checklist, settings: { pcSync: { on: true, dir: shared, main } } }, handlers: {}, order: [] };
  const metaFile = path.join(userData, 'pc-sync-meta.json');
  me.sync = pcSync.init({
    ipcMain: { handle: (k, f) => { me.handlers[k] = f; } }, app: { getPath: () => userData, getVersion: () => 'test' }, dialog: {}, getWin: () => null,
    getData: () => me.data,
    saveData: () => { me.order.push(fs.existsSync(metaFile) ? Object.keys(JSON.parse(fs.readFileSync(metaFile, 'utf8')).items) : []); },
  });
  me.now = () => me.handlers['pcsync:now']();
  me.ids = () => me.data.checklist.map((x) => x.id).sort();
  return me;
}

const school = pc('school', [todo(1), todo(2)], true);
const home = pc('home', [], false);
school.now(); home.now();
assert.deepStrictEqual(home.ids(), [1, 2]);

// 받은 것을 자료 파일에 쓰기 전에 '받았다'고 적으면, 그 사이 꺼졌을 때 지운 것으로 오해함
assert.ok(!home.order[0].includes('todo:1'), '자료를 먼저 쓰고 기록은 나중에');

// 학교 PC: 할 일 3을 적어 합친 뒤 파일이 깨져서 어제 백업(1만 있음)으로 되살림
school.data.checklist.push(todo(3)); school.now(); home.now();
assert.deepStrictEqual(home.ids(), [1, 2, 3]);
school.data.checklist = [todo(1)];
school.sync.resetMeta();
school.now(); home.now(); school.now();
assert.deepStrictEqual(home.ids(), [1, 2, 3], '집 PC 자료가 지워지면 안 됨');
assert.deepStrictEqual(school.ids(), [1, 2, 3], '집 PC에서 다시 받아 옴');

// 그 뒤로는 지우기가 평소처럼 옮겨 감
home.data.checklist = home.data.checklist.filter((x) => x.id !== 2);
home.now(); school.now();
assert.deepStrictEqual(school.ids(), [1, 3]);
console.log('pc-sync-restore ok');
process.exit(0);
