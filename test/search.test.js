// node test/search.test.js : 업무 폴더 맞춤 검색 계산 부분 (src/search/core.js)
const C = require('../src/search/core.js');
const cfg = require('../src/search/scopes.default.json');
const assert = require('assert');
const path = require('path');

// 학년도: 2월은 전 학년도, 3월부터 새 학년도
assert.strictEqual(C.schoolYear(new Date(2027, 0, 15)), 2026);
assert.strictEqual(C.schoolYear(new Date(2027, 1, 28)), 2026);
assert.strictEqual(C.schoolYear(new Date(2027, 2, 1)), 2027);

// 환경 변수 (대소문자 무시)
assert.strictEqual(C.expandEnv('%userprofile%\\x', { USERPROFILE: 'C:\\Users\\a' }), 'C:\\Users\\a\\x');

// 가짜 폴더 구조
const R = '/u/OneDrive - 대청중학교';
const dirs = {
  [R + '/10_2026학년도']: ['1_수학', '2_담임', '80_개인', '메모', '10_새 역할'],
  [R]: ['00_임시보관함', '10_2026학년도', '30_학습지', '80_개인', '90_보관'],
  [R + '/90_보관']: ['10_2024학년도', '10_2025학년도', '옛것'],
};
const all = new Set([R, R + '/10_2026학년도', R + '/10_2026학년도/2_담임', R + '/30_학습지', R + '/90_보관', R + '/90_보관/10_2025학년도/2_담임']);
const fsx = { exists: (p) => all.has(p), listDirs: (p) => dirs[p] || [] };
const env = { USERPROFILE: '/u' };
const cfgL = { ...cfg, root: '%USERPROFILE%/OneDrive - 대청중학교' };

let res = C.resolve(cfgL, { env, now: new Date(2026, 11, 19), fsx });
assert.strictEqual(res.yearFolder, '10_2026학년도');
const hr = res.scopes.find((s) => s.label === '담임');
assert.strictEqual(hr.path, path.join(R, '10_2026학년도', '2_담임'));
assert.strictEqual(hr.exists, true);
assert.strictEqual(hr.sub, '2_담임');
// 올해 폴더 단추는 실제 폴더를 따름: 번호 붙은 것만, 번호 차례로, 80_개인은 빼고. 예전 scopes.json 의 없는 폴더(1_수업)는 빠짐
const old = { ...cfgL, scopes: [cfg.scopes[0], { id: 'class', label: '수업', path: '{yearFolder}\\1_수업' }, { id: 'homeroom', label: '우리 반', path: '{yearFolder}\\2_담임' }, ...cfg.scopes.slice(1)] };
assert.deepStrictEqual(res.scopes.slice(0, 4).map((s) => s.label), ['올해 업무', '수학', '담임', '새 역할']);
assert.deepStrictEqual(C.resolve(old, { env, now: new Date(2026, 11, 19), fsx }).scopes.slice(0, 4).map((s) => s.label), ['올해 업무', '우리 반', '수학', '새 역할']);
assert.strictEqual(res.scopes.find((s) => s.id === 'all').path, R);
assert(res.scopes.find((s) => s.id === 'worksheet').groupYears);

// 2027학년도 폴더를 아직 안 만들었으면 가장 최근 학년도 폴더로
res = C.resolve(cfgL, { env, now: new Date(2027, 3, 1), fsx });
assert.strictEqual(res.yearFolder, '10_2026학년도');

// 지난 자료: 90_보관\10_2025학년도\2_담임 (있는 것만)
res = C.resolve(cfgL, { env, now: new Date(2026, 11, 19), fsx });
assert.deepStrictEqual(C.targets(cfgL, res, 'year:2_담임', { fsx }), [hr.path]);
assert.deepStrictEqual(C.targets(cfgL, res, 'year:2_담임', { includeArchive: true, fsx }), [hr.path, R + '/90_보관/10_2025학년도/2_담임']);
assert.deepStrictEqual(C.targets(cfgL, res, 'all', { includeArchive: true, fsx }), [R]);

// 제외 규칙
assert.deepStrictEqual(C.exclusions(cfg), ['00_임시보관함', '80_개인', '90_보관']);
assert.deepStrictEqual(C.exclusions(cfg, { includeInbox: true, includeArchive: true }), ['80_개인']);
const args = C.buildArgs({ dir: 'C:\\x', words: C.splitWords(' 수행평가  "채점 기준" '), exclude: ['80_개인', '새 폴더'], exts: ['hwp', 'pdf'] });
assert.deepStrictEqual(args, ['-path', 'C:\\x', '-n', '500', '-sort', 'date-modified-descending', '수행평가', '채점 기준', 'ext:hwp;pdf', '!\\80_개인\\', '!\\새?폴더\\']);

assert.deepStrictEqual(C.splitWords('-검토 /ad 가-나 "" "a b'), ['검토', 'ad', '가-나', 'a', 'b']); // 옵션으로 읽히지 않게
assert.deepStrictEqual(C.buildArgs({ words: ['가'], matchPath: true, limit: 9 }), ['-n', '9', '-sort', 'date-modified-descending', '-p', '가']);

// PC 전체
assert(C.insideAny('C:\\Users\\a\\appdata\\x.txt', ['AppData']) && !C.insideAny('C:\\AppData2\\x', ['AppData']));
assert(C.under('C:\\A\\b.txt', 'c:\\a\\') && !C.under('C:\\AB\\b.txt', 'C:\\A'));
assert(C.nameMatches('수학 평가계획.hwp', ['평가', '수학']) && !C.nameMatches('a.hwp', ['*.hwp']));
assert(C.nameMatches('가나.hwp'.normalize('NFD'), ['가나']));
{
  const f = (p, mtime) => ({ path: p, name: path.basename(p), mtime });
  const got = C.arrangePc([f('/d/계획.hwp', 9), f('/w/새 계획.hwp', 5), f('/w/계획.hwp', 1), f('/w/최근 계획.hwp', 2)],
    { root: '/w', words: ['계획'], recent: [f('/w/최근 계획.hwp', 2)] });
  assert.deepStrictEqual(got.map((r) => [r.sec, r.name]), [['recent', '최근 계획.hwp'], ['work', '계획.hwp'], ['work', '새 계획.hwp'], ['pc', '계획.hwp']]);
}

// 한글 출력 풀기: UTF-8(BOM 포함), CP949
const s = 'C:\\가\\261218_채점기준_최종.hwp';
assert.strictEqual(C.decodeOutput(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(s)])), s);
assert.strictEqual(C.decodeOutput(Buffer.from(s)), s);
const cp949 = Buffer.from([0xb0, 0xa1, 0xb3, 0xaa]); // '가나'
assert.strictEqual(C.decodeOutput(cp949), '가나');

// 이름 규칙
assert.deepStrictEqual(C.parseName('261218_1학년 수행평가 채점기준_최종.hwp').date, '2026-12-18');
assert.strictEqual(C.parseName('261218_x.hwp').final, false);
assert.strictEqual(C.parseName('261318_x.hwp').date, '');
assert.strictEqual(C.parseName('01_소인수분해_26.hwp').yy, '26');

// 학습지 연도 묶기
const rows = ['소인수분해 학습지_25.hwp', '소인수분해 학습지_26.hwp', '다른것.hwp', '소인수분해 학습지_26.pdf']
  .map((name) => ({ name, parent: '/w', path: '/w/' + name, dir: false }));
const g = C.groupYears(rows);
assert.strictEqual(g.length, 3);
assert.deepStrictEqual(g[0].map((r) => r.yy), ['26', '25']);
console.log('search ok');
