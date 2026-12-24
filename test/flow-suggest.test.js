// node test/flow-suggest.test.js : 다음 할 일 추천
const assert = require('assert');
const { suggest } = require('../src/flow/suggest.js');
const now = new Date(2026, 11, 24, 10, 0);
const msg = (title, body, x = {}) => ({ id: 1, text: title, msgKey: 7, from: '김교무', src: { t: `${title}\n${body}`, b: now.toISOString() }, ...x });
const texts = (it, list = []) => suggest(it, list, now).map((s) => s.text);

// 쪽지: 부탁한 일을 순서대로, 지금 할 일(제목에 있거나 맨 처음) 뒤의 것만
const a = suggest(msg('방과후 수강 신청서 안내', '방과후 수강 신청서를 학생들에게 배부하신 후, 12월 28일(월)까지 수합하여 교무실로 제출해 주시기 바랍니다.'), [], now);
assert.deepStrictEqual(a, [{ text: '방과후 수강 신청서 수합', why: '쪽지', due: '2026-12-28' }, { text: '교무실로 제출', why: '쪽지' }]);
assert.deepStrictEqual(texts(msg('동아리 결과 보고서 제출', '보고서를 작성하여 12/29(화)까지 제출해 주세요. 제출하신 후 활동 사진은 공유 폴더에 업로드 부탁드립니다.')), ['사진 공유 폴더에 업로드']);
assert.deepStrictEqual(texts(msg('학부모 상담 안내', '1. 희망 조사서를 배부해 주세요.\n2. 조사서를 걷어서 시간표를 작성해 주세요.')), ['조사서 걷기', '시간표 작성']);
// 보낸 사람이 하는 말, 이름씨, 문의처는 추천하지 않음
assert.deepStrictEqual(texts(msg('급식 만족도 조사', '설문을 안내드립니다. 제출 기한은 금요일입니다. 이미 제출하신 분은 안 하셔도 됩니다. 문의는 영양 선생님께 전달해 주세요.')), []);
assert.deepStrictEqual(texts(msg('회의 안내', '15:30 시청각실에서 회의가 있습니다. 많은 참석 바랍니다.')), []);
// 내가 보낸 쪽지에서 만든 기다림은 쪽지 글을 쓰지 않음
assert.deepStrictEqual(texts({ id: 1, text: '자료 요청', sentKey: 3, note: '보고서를 작성하여 제출해 주세요. 사진을 업로드해 주세요.' }), []);

// 전에 이어 적은 일: 날짜가 달라도 비슷한 일이면, 날짜는 떼고. 이미 이어 적은 것은 빼고
const old = [
  { id: 10, text: '11월 급식 안내문 작성', done: true }, { id: 11, prev: 10, text: '금요일까지 부장님 결재 받기', done: true },
  { id: 20, text: '체육대회 준비', done: true }, { id: 21, prev: 20, text: '물품 주문', done: true },
];
const it = { id: 30, text: '12월 급식 안내문 작성', done: true };
assert.deepStrictEqual(suggest(it, [...old, it], now), [{ text: '부장님 결재 받기', why: '전에' }]);
assert.ok(!texts(it, [...old, it, { id: 31, prev: 30, text: '부장님 결재 받기' }]).includes('부장님 결재 받기'));
// 아무 기록도 없으면 흔한 순서, 그것도 없으면 빈 목록
assert.deepStrictEqual(suggest(it, [it], now), [{ text: '결재 올리기', why: '보통' }]);
assert.deepStrictEqual(texts({ id: 1, text: '책상 정리' }), []);
assert.deepStrictEqual(texts({ id: 1, text: '' }), []);
console.log('flow-suggest ok');
