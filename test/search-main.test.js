// 파일 검색의 메인 쪽(src/search/main.js): 가짜 es·Everything 과 가짜 electron 으로 PC 전체 검색을 끝까지 돌려 봄
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

test('PC 전체 검색', { skip: process.platform === 'win32' }, async () => {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-search-test-'));
  const home = path.join(T, 'home'), root = path.join(home, 'work'), pc = path.join(T, 'pc');
  const put = (p, day) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); fs.utimesSync(p, day * 86400, day * 86400); return p; };
  const work = put(path.join(root, '10_2026학년도', '1_수학', '평가계획.hwp'), 100);
  const down = put(path.join(pc, '다운로드', '평가계획 받은 것.hwp'), 200);
  const priv = put(path.join(root, '80_개인', '평가계획 비밀.hwp'), 300);
  const app = put(path.join(pc, 'Program Files', '평가계획 도움말.txt'), 400);
  const linked = put(path.join(pc, '바탕화면', '어제 본 평가계획.pdf'), 50);
  const all = [work, down, priv, app, linked];

  // 가짜 es: 켜져 있다는 표시 파일이 없으면 8. -path 와 낱말(이름, -p 면 경로)과 !\폴더\ 를 흉내 냄
  const on = path.join(T, 'on'), log = path.join(T, 'log');
  const es = path.join(T, 'es');
  fs.writeFileSync(es, `#!${process.execPath}
const fs = require('fs'), path = require('path'); const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
if (!fs.existsSync(${JSON.stringify(on)})) process.exit(8);
const val = { '-path': 1, '-n': 1, '-sort': 1, '-export-txt': 1, '-timeout': 1 }; const o = {}; const words = [];
for (let i = 0; i < a.length; i++) { if (val[a[i]]) o[a[i]] = a[++i]; else if (/^-|^\\/a/.test(a[i])) o[a[i]] = 1; else words.push(a[i]); }
const hit = ${JSON.stringify(all)}.filter((p) => (!o['-path'] || p.startsWith(o['-path'] + '/')) && words.every((w) => w[0] === '!' ? !p.split('/').includes(w.slice(2, -1)) : (o['-p'] ? p : path.basename(p)).includes(w)));
if (o['-export-txt']) fs.writeFileSync(o['-export-txt'], '\\ufeff' + hit.join('\\r\\n'));
`, { mode: 0o755 });
  const ev = path.join(T, 'Everything');
  fs.writeFileSync(ev, `#!/bin/sh\necho "$@" > "${on}"\n`, { mode: 0o755 });
  const lnk = path.join(T, 'recent'); fs.mkdirSync(lnk); fs.writeFileSync(path.join(lnk, 'a.lnk'), linked);

  const cfg = { ...require('../src/search/scopes.default.json'), root, everythingPath: ev };
  fs.writeFileSync(path.join(T, 'scopes.json'), JSON.stringify(cfg));
  Object.assign(process.env, { TW_ES_PATH: es, TW_RECENT_DIR: lnk });
  const handlers = {}, events = {};
  const electron = { app: { on() {} }, shell: { readShortcutLink: (p) => ({ target: fs.readFileSync(p, 'utf8') }) }, globalShortcut: { register: () => true, unregister() {} }, clipboard: {}, Menu: {}, nativeImage: {} };
  const orig = Module._load;
  Module._load = function (id, ...r) { return id === 'electron' ? electron : orig.call(this, id, ...r); };
  let api;
  try {
    api = require('../src/search/main').init({
      app: { getPath: () => T, isReady: () => true, whenReady: () => Promise.resolve() },
      ipcMain: { handle: (n, f) => { handlers[n] = f; }, on: (n, f) => { events[n] = f; } }, getWin: () => null, bringFront() {},
    });
  } finally { Module._load = orig; }
  const brief = (r) => (r.groups || []).map(([x]) => [x.sec, x.name]);

  // Everything 이 꺼져 있으면 창 없이 켜고, 그동안에도 최근에 연 파일은 보임
  let r = await api.search({ seq: 90, text: '평가계획' });
  assert.strictEqual(r.error.kind, 'starting');
  assert.deepStrictEqual(brief(r), [['recent', '어제 본 평가계획.pdf']]);
  assert.strictEqual(await handlers['search:ready'](), true);
  assert.strictEqual(fs.readFileSync(on, 'utf8').trim(), '-startup');

  // 화면을 다시 열어 seq 가 1부터 시작해도 결과가 나옴. 80_개인과 Program Files 는 빠짐
  r = await api.search({ seq: 1, text: '평가계획' });
  assert.strictEqual(r.error, undefined);
  assert.deepStrictEqual(brief(r), [['recent', '어제 본 평가계획.pdf'], ['work', '평가계획.hwp'], ['pc', '평가계획 받은 것.hwp']]);

  // 시스템 파일까지: Program Files 도. 80_개인은 그래도 빠짐
  r = await api.search({ seq: 2, text: '평가계획', includeSystem: true });
  assert.deepStrictEqual(brief(r).map((x) => x[1]).sort(), ['어제 본 평가계획.pdf', '평가계획 도움말.txt', '평가계획 받은 것.hwp', '평가계획.hwp'].sort());

  // 이름에 없으면 폴더 이름까지
  r = await api.search({ seq: 3, text: '다운로드 평가계획' });
  assert.deepStrictEqual(brief(r), [['pc', '평가계획 받은 것.hwp']]);
  assert(r.note);

  // 위젯에서 연 파일은 다음부터 맨 위 묶음에
  events['search:opened'](null, work);
  r = await api.search({ seq: 4, text: '' });
  assert.deepStrictEqual(brief(r), [['recent', '평가계획.hwp'], ['recent', '어제 본 평가계획.pdf']]);

  // 잇따라 치면 앞의 것은 버림
  const [a, b] = await Promise.all([api.search({ seq: 5, text: '평' }), api.search({ seq: 6, text: '평가계획' })]);
  assert(a.stale && !b.stale);
  fs.rmSync(T, { recursive: true, force: true });
});
