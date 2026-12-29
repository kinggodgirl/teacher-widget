const test = require('node:test');
const assert = require('node:assert');
const mask = require('../src/ai/mask');
const T = require('../src/ai/tasks');
const C = require('../src/ai/claude');
const R = require('../src/ai/record');

test('이름과 전화번호를 가리고 그대로 되돌린다', () => {
  const src = '김가람 선생님, 30215 박나래 학생이 010-1234-5678로 연락했어요. 가람샘께 a.b@school.kr 또는 https://x.kr/a?b=1 로 12월 29일 3시, 2026-12-30까지.';
  const k = mask.create(['김가람'], [src]);
  const out = k.hide(src);
  for (const w of ['가람', '나래', '1234', '30215', 'school.kr', 'x.kr']) assert.ok(!out.includes(w), `${w}: ${out}`);
  for (const w of ['12월 29일 3시', '2026-12-30']) assert.ok(out.includes(w), out);
  assert.equal(k.show(out), src);
  assert.equal(k.show('[이름 1] [이름99]').includes('[이름99]'), true);
  assert.ok(!/\[이름|나래|가람/.test(k.blank(src)));
});
test('두 글자 이름은 다른 낱말 속에서 가리지 않는다', () => {
  const k = mask.create(['이준']);
  assert.equal(k.hide('이준비물은 이준이 챙김'), '이준비물은 [이름1]이 챙김');
});
test('정리한 답을 다듬고 이상한 날짜는 버린다', () => {
  const y = new Date().getFullYear();
  const r = T.cleanTidy({ summary: ['하나', '', '둘', '셋', '넷'], title: ' 점검표  제출 ', tag: '없음', due: '내일', event: { text: '회의', date: `${y}-02-30`, time: '', end: '', place: '' } }, (s) => s);
  assert.deepEqual(r, { summary: ['하나', '둘', '셋'], title: '점검표 제출', tag: '', due: '', event: null });
  const d = `${y}-12-15`;
  const e = T.cleanTidy({ summary: [], title: '', due: d, event: { text: '회의', date: d, time: '14:00', end: '13:00', place: '' } }, (s) => s);
  assert.equal(e.due, d); assert.deepEqual(e.event, { text: '회의', date: d, time: '14:00', end: '', place: '' });
});
test('다듬은 뒤 달라진 숫자와 이름을 찾는다', () => {
  assert.deepEqual(T.changed('3시에 [이름1]께 12명', '[이름1]께 4시에 12명'), { gone: ['3'], added: ['4'] });
  assert.deepEqual(T.changed('3시 [이름1]', '3시'), { gone: ['[이름1]'], added: [] });
});
test('클로드 답 읽기: 로그인, 사용량, 정상', () => {
  const say = (o) => C.readAnswer({ out: JSON.stringify(o) });
  assert.deepEqual(say({ structured_output: { a: 1 }, result: '' }), { ok: true, value: { a: 1 } });
  assert.equal(say({ is_error: true, result: 'Not logged in · Please run /login' }).need, 'login');
  assert.match(say({ is_error: true, result: "You've hit your session limit" }).error, /사용량/);
  assert.equal(C.readAnswer({ missing: true }).need, 'install');
  assert.equal(C.readAnswer({ out: '', late: true }).ok, false);
  assert.deepEqual(C.cleanEnv({ ANTHROPIC_API_KEY: 'x', CLAUDE_CODE_USE_BEDROCK: '1', PATH: 'p' }), { PATH: 'p' });
});
test('업무 기록: 미룬 마감을 적고 담임 일과 보낸 사람은 뺀다', () => {
  const now = new Date(2026, 11, 30, 10);
  const a = [{ id: 1, text: '계획서 제출', due: '2026-12-28', done: false }, { id: 2, text: '비밀 상담', hr: true, done: false }, { id: 3, text: '명단 답', gtd: 'wait', who: '김가람', due: '2026-12-29', done: false, from: '박나래', note: '본문글' }];
  const prev = R.snap(a.map((x) => ({ ...x, due: x.id === 1 ? '2026-12-24' : x.due })));
  const log = R.diff(prev, a, now);
  assert.deepEqual(log.map((e) => [e.k, e.a, e.b]), [['due', '2026-12-24', '2026-12-28']]);
  const t = R.report({ checklist: a, calEvents: [{ date: '2027-01-05', text: '교무 회의', time: '14:00' }] }, log, { now });
  assert.match(t, /2026-12-28 ~ 2027-01-03/);
  assert.match(t, /계획서 제출 \(마감 12\/28\(월\), 2일 지남, 마감을 1번 미룸\)/);
  assert.match(t, /1\/5\(화\).*교무 회의/); assert.match(t, /담임 일 1개/);
  for (const w of ['비밀', '김가람', '박나래', '본문글']) assert.ok(!t.includes(w), w);
  assert.deepEqual(R.diff(R.snap(a), a.map((x) => ({ ...x, hr: x.id === 1 || x.hr })), now), []);
});
test('밀린 쪽지 정리: 번호대로 잇고, 없는 번호·겹친 번호는 버리고, 이름은 되돌린다', () => {
  const ms = [{ key: 71, title: '점검표', text: '김가람 선생님 내일까지 제출 부탁드립니다', date: '2026-12-28' }, { key: 72, title: '문의', text: '몇 명인가요?' }, { key: 73, title: '알림', text: '급식 변경' }];
  const k = mask.create(['김가람'], ms.map((m) => m.text));
  const input = T.batchInput(ms, k.hide);
  assert.ok(!input.includes('가람')); assert.match(input, /번호="3"/);
  const due = `${new Date().getFullYear()}-12-29`;
  const x = (n, o) => ({ n, kind: 'read', line: '줄', title: '제목', tag: '공문', due: '', meet: false, ...o });
  const out = T.cleanBatch({ items: [x(1, { kind: 'todo', line: '[이름1]에게 제출', due }), x(1), x(9), x(0), x(3)] }, ms, k.show);
  assert.deepEqual(out, [
    { key: 71, kind: 'todo', line: '김가람에게 제출', title: '제목', tag: '공문', due, meet: false },
    { key: 73, kind: 'read', line: '줄', title: '', tag: '', due: '', meet: false }]);
});
test('민감해 보이는 쪽지는 처음에 고르지 않고, 20개까지만 고른다', () => {
  const B = require('../src/ai/batch');
  const ms = Array.from({ length: 25 }, (_, i) => ({ key: i, title: i === 0 ? '학생 상담 내용' : '알림', text: i === 1 ? '학교 폭력 사안' : '글' }));
  const s = B.first(ms);
  assert.equal(s.size, 20); assert.ok(!s.has(0) && !s.has(1) && s.has(2) && s.has(21) && !s.has(22));
});
test('다음 할 일: 지금 일과 이미 적은 일은 빼고 순서대로 세 개까지', () => {
  const t = { text: '동의서 걷기', before: ['동의서 배부'], after: [], body: '김가람 담당', date: '' };
  const k = mask.create(['김가람'], [t.body]);
  assert.ok(!T.nextInput(t, k.hide).includes('가람'));
  const s = (text, due = '') => ({ text, due });
  assert.deepEqual(T.cleanNext({ steps: [s('동의서  걷기'), s('동의서 배부'), s('명단 정리', '2000-01-01'), s('[이름1]께 제출'), s('ㄱ'), s('ㄴ')] }, t, k.show),
    [{ text: '명단 정리' }, { text: '김가람께 제출' }, { text: 'ㄱ' }]);
});
test('클로드가 제안한 나머지 순서는 나온 할 일로 따라간다', () => {
  const F = require('../src/flow/flow');
  const p = { id: 1, text: '걷기', done: true, next: '정리', nextPlan: [{ text: '제출' }] };
  assert.deepEqual(F.settle([p]).list[1].plan, [{ text: '제출' }]);
});

const A = require('../src/ai/agy');
const Who = require('../src/ai/who');
const fs = require('fs'), os = require('os'), path = require('path');
test('AI 고르기: 기본은 클로드, 안티그래비티는 표시해야 보낸다', () => {
  assert.equal(Who.of({}).key, 'claude'); assert.equal(Who.of({ aiWho: '엉뚱' }).key, 'claude');
  assert.equal(Who.ready({}), true);
  assert.equal(Who.ready({ aiWho: 'agy' }), false); assert.equal(Who.ready({ aiWho: 'agy', aiAgyOk: true }), true);
});
test('안티그래비티 답 읽기: 정상, 로그인, 사용량, 옛 판', () => {
  const say = (o, x) => A.readAnswer({ out: `${JSON.stringify({ event: 'init', init: {} })}\n${JSON.stringify({ event: 'result', result: o })}\n`, err: '', ...x });
  assert.deepEqual(say({ status: 'SUCCESS', structured_output: { a: 1 } }), { ok: true, value: { a: 1 } });
  assert.equal(say({ status: 'SUCCESS', response: '글' }).ok, false);
  assert.equal(say({ status: 'ERROR', error: 'authentication required' }).need, 'login');
  assert.match(say({ status: 'ERROR', error: { message: 'RESOURCE_EXHAUSTED' } }).error, /사용량/);
  assert.equal(A.readAnswer({ out: '', err: 'flags provided but not defined: --settings\nflag provided but not defined: -settings', code: 2 }).need, 'update');
  assert.equal(A.readAnswer({ missing: true }).need, 'install');
  assert.deepEqual(A.cleanEnv({ GEMINI_API_KEY: 'x', GOOGLE_APPLICATION_CREDENTIALS: 'x', PATH: 'p' }), { PATH: 'p' });
});
test('안티그래비티 부르기: 글은 표준 입력으로만, 도구는 모두 거부', { skip: process.platform === 'win32' }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-'));
  const exe = path.join(d, 'agy');
  fs.writeFileSync(exe, `#!${process.execPath}
const fs = require('fs'), a = process.argv.slice(2), v = (k) => a[a.indexOf(k) + 1];
if (a[0] === 'login') process.exit(1);
const got = JSON.parse(fs.readFileSync(0, 'utf8'));
console.log(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', structured_output: { args: a.join(' '), text: got.message.content, deny: JSON.parse(fs.readFileSync(v('--settings'))).permissions.deny, schema: JSON.parse(fs.readFileSync(v('--json-schema'))) } } }));`, { mode: 0o755 });
  const r = await A.ask(T.POLISH, '비밀글', { cwd: d, files: d, exe });
  assert.equal(r.ok, true, r.error);
  assert.ok(r.value.text.endsWith('비밀글')); assert.ok(!r.value.args.includes('비밀글'));
  assert.deepEqual(r.value.schema, T.POLISH.schema);
  for (const t of ['read_file(*)', 'write_file(*)', 'command(*)', 'read_url(*)', 'mcp(*)']) assert.ok(r.value.deny.includes(t), t);
  assert.equal((await A.status({ cwd: d, exe })).need, 'login');
  fs.rmSync(d, { recursive: true });
});
