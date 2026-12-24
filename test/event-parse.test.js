// 쪽지에서 일정 뽑기 (src/coolmsg/event-parse.js): node test/event-parse.test.js
const assert = require('assert');
const { parse, learn } = require('../src/coolmsg/event-parse');
const BASE = '2026-12-24T09:00:00'; // 목요일
const P = [['09:00', '09:45'], ['09:55', '10:40'], ['10:50', '11:35'], ['11:45', '12:30'], ['13:20', '14:05'], ['14:15', '15:00'], ['15:10', '15:55']];
const cases = [
  // [제목, 본문, 날짜, 시작, 끝, 장소, 내용]
  ['[안내] 12월 교직원 회의 안내', '선생님들 안녕하세요.\n일시: 2026. 12. 28.(월) 15:30~16:30\n장소: 본관 2층 시청각실\n대상: 전 교직원', '2026-12-28', '15:30', '16:30', '본관 2층 시청각실', '12월 교직원 회의'],
  ['학년 협의회', '12월 29일(화) 오후 3시 30분에 3학년 교무실에서 협의회가 있습니다.', '2026-12-29', '15:30', '', '3학년 교무실', '학년 협의회'],
  ['', '안녕하세요. 내일 3시에 도서관에서 교과 협의회 있습니다.', '2026-12-25', '15:00', '', '도서관', '교과 협의회'],
  ['연수 참석 회신', '참석 여부를 12/26까지 회신 바랍니다.\n연수는 12/30(수) 14시 컴퓨터실에서 합니다.', '2026-12-30', '14:00', '', '컴퓨터실', '연수 참석 회신'],
  ['졸업식 예행연습', '○ 일  시 : 2027년 1월 5일(화) 5~6교시\n○ 장  소 : 체육관(1층)\n○ 준비물 : 없음', '2027-01-05', '13:20', '15:00', '체육관(1층)', '졸업식 예행연습'],
  ['협조 부탁드립니다', '오늘 6교시 후 교무실로 모여 주세요.', '2026-12-24', '15:00', '', '교무실', null],
  ['성적 입력', '성적은 12월 28일 17시까지 교무실로 제출해 주세요. 2시간 정도 걸립니다.', '2026-12-28', '', '', '', '성적 입력'],
  ['간단 회의', '3시 반에 잠깐 모일게요. 장소는 추후 공지합니다.', '2026-12-24', '15:30', '', '', '간단 회의'],
  ['학부모 상담 1:1 신청', '신청하세요', null, '', '', '', '학부모 상담 1:1 신청'],
  ['12/28(월) 15:30 교직원 회의 (시청각실)', '참석 바랍니다.', '2026-12-28', '15:30', '', '시청각실', '교직원 회의 (시청각실)'],
  ['송년회', '일시: 12.30(수) 오후 6시~8시, 장소: 대청식당, 회비 없음', '2026-12-30', '18:00', '20:00', '대청식당', '송년회'],
  ['소방 훈련', '시간: 10:00 - 11:00\n날짜: 12월 31일', '2026-12-31', '10:00', '11:00', '', '소방 훈련'],
];
let bad = 0;
for (const [title, body, date, time, end, place, text] of cases) {
  const r = parse(title, body, BASE, P);
  const want = { date, time, end, place, text: text ?? r.text };
  try { assert.deepStrictEqual(r, want); } catch { bad++; console.error(title || body, '\n  나온 값', JSON.stringify(r), '\n  맞는 값', JSON.stringify(want)); }
}
assert.strictEqual(bad, 0);
// 교시 시간을 모르면 교시는 건너뜀
assert.strictEqual(parse('회의', '내일 6교시', BASE).time, '');

// ---------- 고치면 배우기 ----------
const teach = (m, t, body, chosen) => learn(m, { t: `${t}\n${body}`, b: BASE }, P, chosen);
const see = (m, t, body) => parse(t, body, BASE, P, m);
// 추천 그대로 넣으면 배우지 않음
assert.strictEqual(teach(null, '회의', '일시: 12/28(월) 15:30\n장소: 도서관', { date: '2026-12-28', time: '15:30', place: '도서관' }).learned, false);
// 글에 없던 날짜로 미루면 배우지 않음
assert.strictEqual(teach(null, '회의', '일시: 12/28(월) 15:30', { date: '2027-01-08' }).learned, false);
// 날짜: 비슷한 쪽지가 오면 고친 쪽을 고름
{
  const body = (a, b) => `사전 모임 ${a} 14시\n본 행사 ${b} 10시`;
  assert.strictEqual(see(null, '축제', body('12/28(월)', '12/30(수)')).date, '2026-12-28');
  const m = teach(null, '축제', body('12/28(월)', '12/30(수)'), { date: '2026-12-30', time: '10:00' }).model;
  const r = see(m, '체육대회', body('1/5(화)', '1/7(목)'));
  assert.deepStrictEqual([r.date, r.time], ['2027-01-07', '10:00']);
}
// 시각: 등록 시간 대신 시작 시간
{
  const body = '12월 29일\n등록 13:30\n시작 14:00';
  assert.strictEqual(see(null, '연수', body).time, '13:30');
  const m = teach(null, '연수', body, { time: '14:00' }).model;
  assert.strictEqual(see(m, '설명회', '12월 30일\n등록 9:30\n시작 10:00').time, '10:00');
}
// 7시를 오후로 고치면 다음에도 오후, '오전 7시'는 그대로
{
  const m = teach(null, '모임', '내일 7시에 봬요', { time: '19:00' }).model;
  assert.deepStrictEqual(['내일 7시에 봬요', '내일 7시 30분', '내일 오전 7시'].map((b) => see(m, '모임', b).time), ['19:00', '19:30', '07:00']);
}
// 장소: 규칙으로 못 찾던 이름을 기억, 제출하라는 곳은 아님
{
  assert.strictEqual(see(null, '회의', '내일 3시 도담터에서 봬요').place, '');
  const m = teach(null, '회의', '내일 3시 도담터에서 봬요', { place: '도담터' }).model;
  assert.strictEqual(see(m, '협의회', '모레 4시에 도담터에서 만나요').place, '도담터');
  assert.strictEqual(see(m, '협의회', '모레 4시, 도담터').place, '도담터');
  assert.strictEqual(see(m, '서류', '도담터로 제출해 주세요').place, '');
  assert.strictEqual(see(m, '협의회', '장소: 강당').place, '강당'); // 글에 적힌 장소가 먼저
}
// 장소를 줄여 적으면 다음에도 그렇게, 되돌리면 원래대로
{
  const b = '일시: 12/28 15:30\n장소: 본관 2층 시청각실';
  let m = teach(null, '회의', b, { place: '시청각실' }).model;
  assert.strictEqual(see(m, '연수', b).place, '시청각실');
  m = teach(m, '회의', b, { place: '본관 2층 시청각실' }).model;
  assert.strictEqual(see(m, '연수', b).place, '본관 2층 시청각실');
}
// 저장했다 읽어도 같고, 원래 모델은 건드리지 않음
{
  const m0 = { n: 1, w: {}, hours: {}, places: ['강당'], rename: {} }, before = JSON.stringify(m0);
  const m = teach(m0, '회의', '내일 3시 도담터에서', { place: '도담터' }).model;
  assert.strictEqual(JSON.stringify(m0), before);
  assert.deepStrictEqual([m.n, JSON.parse(JSON.stringify(m)).places], [2, ['도담터', '강당']]);
}
console.log('ok');
