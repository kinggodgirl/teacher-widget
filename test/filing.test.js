// node test/filing.test.js : 첨부 이름 정리와 업무 폴더에 넣기
const FileName = require('../src/filing/file-name.js');
const { roles, put, folder } = require('../src/filing/filing.js');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const date = new Date(2026, 11, 24);
const auto = (name, more, title) => FileName.build({ ...FileName.guess(name, { title }), ...more }, { date, ext: FileName.splitExt(name)[1] });

// 확정된 예
assert.strictEqual(auto('1학년 수학 평가계획 양식.hwp', { dept: '교무부' }), '[평가계획] 1학년 수학_양식_261224_받음_교무부.hwp');
const cases = {
  '1학년_수학_평가계획(양식) (2).hwp': '[평가계획] 1학년 수학_(양식)_261224_받음.hwp',
  '2026학년도 겨울방학 운영계획 - 복사본.hwpx': '[계획] 2026학년도 겨울방학 운영계획_261224_받음.hwpx',
  '261220_수행평가 활동지.pdf': '[수행평가] 활동지_261224_받음.pdf',
  '2026.12.20. 학부모 상담 명단.xlsx': '[명단] 학부모_상담_261224_받음.xlsx',
  '[긴급] 회의 자료.pdf': '긴급 회의 자료_261224_받음.pdf',
  '[평가계획] 1학년 수학_양식_261201_받음_교무부.hwp': '[평가계획] 1학년 수학_양식_261201_받음_교무부.hwp', // 이미 규칙에 맞음
  '12월 교과협의록(○○과)_고사실시과.hwp': '[회의록] 12월 교과협의록(○○과) 고사실시과_261224_받음.hwp',
  '1학년 명렬표.xlsx': '[명단] 1학년_명렬표_261224_받음.xlsx',
  '2학년 3반 출석부.v1.2.xlsx': '2학년 3반_출석부.v1.2_261224_받음.xlsx',
  '안내.hwp': '[안내] 안내_261224_받음.hwp',
  '보고서식 991399.hwp': '[보고] 보고서식 991399_261224_받음.hwp',
};
for (const [from, to] of Object.entries(cases)) assert.strictEqual(auto(from), to, from);
assert.strictEqual(FileName.build({ type: '없는종류', content: 'a/b:c_[d]' }, { date, ext: '.hwp', no: 2 }), 'a b c d_261224-2_받음.hwp');

// 업무 폴더: 번호 붙은 폴더만, 쿨메세지는 빼고, 괄호 안은 뺀 이름으로
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-filing-'));
const year = path.join(root, '10_2026학년도');
for (const d of ['1_수학', '2_담임', '3_보직(1학년부장)', '6_교원 개인', '9_쿨메세지', '99_기타', '임시']) fs.mkdirSync(path.join(year, d), { recursive: true });
assert.deepStrictEqual(roles(year).map((r) => r.label), ['수학', '담임', '보직', '교원 개인', '기타']);
assert.deepStrictEqual(roles(path.join(root, '없음')), []);

const month = path.join(year, '9_쿨메세지'); const math = path.join(year, '1_수학'); const home = path.join(year, '2_담임');
const src = path.join(month, '1학년 수학 평가계획 양식.hwp'); fs.writeFileSync(src, 'A');
const parts = FileName.guess(path.basename(src));
const ls = (d) => fs.readdirSync(d).sort();

// 복사: 원본 그대로, 두 번 눌러도 하나
const c1 = put(src, math, parts, { date });
assert.deepStrictEqual([ls(math), c1.already, fs.existsSync(src)], [['[평가계획] 1학년 수학_양식_261224_받음.hwp'], false, true]);
assert.strictEqual(put(src, math, parts, { date, prev: c1.path }).already, true);
// 부서를 적어 다시 누르면 하나 더 만들지 않고 이름만 바뀜
const c2 = put(src, math, { ...parts, dept: '교무부' }, { date, prev: c1.path });
assert.deepStrictEqual(ls(math), ['[평가계획] 1학년 수학_양식_261224_받음_교무부.hwp']);
// 같은 날 다른 판은 -2, 앞 판은 그대로
fs.writeFileSync(src, 'B');
put(src, math, { ...parts, dept: '교무부' }, { date });
assert.deepStrictEqual(ls(math), ['[평가계획] 1학년 수학_양식_261224-2_받음_교무부.hwp', '[평가계획] 1학년 수학_양식_261224_받음_교무부.hwp']);
assert.strictEqual(fs.readFileSync(c2.path, 'utf8'), 'A');

// 옮기기: 원본이 없어짐. 옮긴 파일을 다시 다른 폴더로, 같은 폴더에서 이름만
const m1 = put(src, home, parts, { date, move: true });
assert.deepStrictEqual([fs.existsSync(src), !!m1.left, fs.readFileSync(m1.path, 'utf8')], [false, false, 'B']);
assert.strictEqual(put(m1.path, home, parts, { date, move: true }).path, m1.path);
assert.ok(fs.existsSync(m1.path), '제자리로 옮겨도 안 지워짐');
const m2 = put(m1.path, home, { ...parts, content: '최종' }, { date });
assert.deepStrictEqual(ls(home), [path.basename(m2.path)]);

// 고친 작업본: 다시 눌러도 원본으로 되돌리거나 하나 더 만들지 않고, 이름만 바꿔도 고친 내용 그대로
const club = path.join(year, '6_교원 개인'); fs.writeFileSync(src, 'C');
const w1 = put(src, club, parts, { date }); fs.writeFileSync(w1.path, '고침');
assert.strictEqual(put(src, club, parts, { date, prev: w1.path }).path, w1.path);
const w2 = put(src, club, { ...parts, dept: '교무부' }, { date, prev: w1.path });
assert.deepStrictEqual([ls(club), fs.readFileSync(w2.path, 'utf8'), fs.readFileSync(src, 'utf8')], [[path.basename(w2.path)], '고침', 'C']);
const w3 = put(src, club, { ...parts, dept: '교무부' }, { date, prev: w2.path, move: true });
assert.deepStrictEqual([w3.left, fs.existsSync(src)], ['differs', true], '내용이 다른 원본은 지우지 않음');

// 첨부 여러 개: 쪽지 제목으로 지은 폴더
const f1 = FileName.guessFolder('< 평가계에서 알립니다 > ☑️ 요약 1. 교과협의록');
assert.strictEqual(FileName.build(f1, { date }), '교과협의록_261224_받음_평가계');
assert.strictEqual(FileName.build(FileName.guessFolder('🌸'), { date }), '첨부_261224_받음');
assert.strictEqual(FileName.guessFolder('제출 12/23.수요일').content, '제출 12 23.수요일', '제목의 점 뒤를 확장자로 보지 않음');
assert.strictEqual(FileName.build(FileName.guessFolder('[안내]'), { date }), '안내_261224_받음');
assert.strictEqual(auto('붙임1.hwp', {}, '학부모 동의서 부탁드립니다'), '[신청서] 붙임1_261224_받음.hwp', '이름에 없으면 제목에서');
const etc = path.join(year, '99_기타');
const d1 = folder(etc, f1, { date }); fs.writeFileSync(path.join(d1, 'a'), '1');
assert.strictEqual(folder(etc, f1, { date, cur: d1 }), d1);
const d2 = folder(etc, f1, { date }); assert.ok(d2.includes('_261224-2_'), '다른 쪽지와 섞지 않음');
const d3 = folder(etc, { ...f1, dept: '평가부' }, { date, cur: d1 });
assert.deepStrictEqual([fs.existsSync(d1), fs.readdirSync(d3), path.basename(d3).endsWith('_평가부')], [false, ['a'], true], '이름만 바꿈');

// 보낸 파일: 받는 곳, 이름만 바꾸기
const who = (...a) => FileName.receivers(a.map(([dept, name]) => ({ dept, name })));
assert.deepStrictEqual([who(['교무부', '김']), who(['', '김교무']), who(['1학년', '김'], ['1학년', '이']), who(['교무부', '김'], ['1학년', '이'], ['2학년', '박'], ['', '최'])],
  ['교무부', '김교무', '1학년', '교무부 외 3명']);
const { rename, roleOf, findIn } = require('../src/filing/filing.js');
const s1 = path.join(math, '묶음'); fs.mkdirSync(s1); const s2 = path.join(s1, '[평가계획] 1학년 수학_양식_261221_받음_평가계.hwp'); fs.writeFileSync(s2, 'S');
assert.deepStrictEqual([roleOf(year, s2), roleOf(year, path.join(month, 'x.hwp')), roleOf(year, path.join(root, 'x.hwp')), roleOf(year, math)], ['1_수학', '', '', '']);
assert.strictEqual(findIn(year, path.basename(s2), 1), s2);
const sp = { ...FileName.guess(path.basename(s2), { mark: '보냄' }), dept: '교무부' };
assert.strictEqual(sp.asIs, '', '받음 이름은 보냄으로 바꿈');
const s3 = rename(s2, sp, { date }); assert.strictEqual(path.basename(s3), '[평가계획] 1학년 수학_양식_261224_보냄_교무부.hwp');
assert.strictEqual(rename(s3, sp, { date }), s3);
fs.writeFileSync(s2, 'S2'); assert.ok(path.basename(rename(s2, sp, { date })).includes('_261224-2_보냄_'), '같은 날 다시 보내면 -2');

fs.rmSync(root, { recursive: true });
console.log('ok');
