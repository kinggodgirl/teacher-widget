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
