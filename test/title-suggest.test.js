// node test/title-suggest.test.js : 쪽지로 할 일 제목 추천 (글은 모두 지어낸 것)
const assert = require('assert');
const { suggest, learn, boot } = require('../src/coolmsg/title-suggest.js');
const top = (t, b, m) => suggest(t, b, m)[0].text;

// 제목에서 군말 떼기, 날짜는 마감 칸에 나오므로 빼기
assert.strictEqual(top('[교무부] 예방교육 실적 제출 안내', '실적을 12/28(월)까지 제출해 주세요.'), '예방교육 실적 제출');
assert.strictEqual(top('(긴급) 12월 28일까지 연수 이수증 제출 요청드립니다', ''), '연수 이수증 제출');
// 제목에 할 일이 없으면 본문에서 부탁한 일을 붙임
assert.strictEqual(top('방과후 수강 희망 조사서 관련 안내', '조사서를 학생들에게 배부해 주세요.'), '방과후 수강 희망 조사서 배부');
// 제목이 인사나 문장이면 본문에서
assert.strictEqual(top('안녕하세요. 교무부입니다.', '안녕하세요. 교무부입니다.\n동아리 결과 보고서를 금요일까지 제출해 주시기 바랍니다.'), '동아리 결과 보고서 제출');
// 부탁한 일이 없는 알림은 제목만, 언제인지는 남김
assert.strictEqual(top('12/28(월) 교직원 회의 안내', '15:30 시청각실에서 회의가 있습니다.'), '12/28(월) 교직원 회의');
// 원래 제목은 늘 고를 수 있고, 같은 글이 두 번 나오지 않음
for (const [t, b] of [['[교무부] 실적 제출 안내', '실적을 제출해 주세요.'], ['회의', '모입니다'], ['', '첫 줄입니다 길게\n둘째 줄'], ['안녕하세요', '']]) {
  const s = suggest(t, b);
  assert.ok(s.length >= 1 && s.length <= 4);
  assert.strictEqual(new Set(s.map((x) => x.text.replace(/\s/g, ''))).size, s.length);
  if (t && t !== '안녕하세요') assert.ok(s.some((x) => x.text === t));
}
// 인사말 제목 + 행사 알림: 언제 무슨 행사인지. 제목이 글 중간에서 끊겨도, 인사말은 후보에도 없음
const party = '담임 선생님, 안녕하세요😊\n1월 7일(목) 방과 후에 겨울 합창 발표회가 열립니다.\n해당 학생들이 바로 이동할 수 있도록 안내 부탁드립니다.\n* 장소: 음악실';
for (const t of ['안녕하세요😊', '담임 선생님, 안녕하세요😊', '담임 선생님, 안녕하세요😊 1월 7일(목) 방과 후에', '안녕하세요😊 1월 7일(목) 방과 후에', '']) {
  assert.strictEqual(top(t, party), '1월 7일(목) 방과 후 겨울 합창 발표회');
  assert.ok(!suggest(t, party).some((x) => /안녕/.test(x.text)));
}
// 제목 칸이 비면 쿨메신저가 본문 앞 30자를 제목으로 넣음: 본문의 머리글이나 부탁한 일에서 찾음
const auto = (b) => top(b.replace(/\s+/g, ' ').slice(0, 30), b);
assert.strictEqual(auto('안녕하세요. 시설부입니다.\n<사물함 열쇠 반납 안내>\n졸업생 사물함 열쇠를 모으고 있습니다.\n행정실 앞 상자에 넣어 주세요.'), '사물함 열쇠 반납');
assert.strictEqual(auto('**3월 4일(목) 하루 계획**\n- 1교시 입학식\n- 2교시 학급 활동\n- 3교시 정상 수업'), '3월 4일(목) 하루 계획');
assert.strictEqual(auto('담임 선생님, 총무부입니다.\n주문한 달력이 도착했습니다.\n교무실 책상에 두었으니 학생들에게 배부해 주세요.\n모자란 반이 있다면 내일까지 추가 신청 부탁드립니다.'), '주문한 달력 배부');
assert.strictEqual(auto('선생님들 안녕하세요~ 도서부입니다.\n다음 주 독서모임은 3월 4일(목) 2시에 하도록 하겠습니다.\n따뜻한 차를 준비해 두겠습니다.'), '3월 4일(목) 2시 독서모임');
// 받는 사람('홍길동 B 선생님께')이나 한 글자는 제목이 아님. '12시간'은 때가 아니라 분량
for (const who of ['홍길동 B 선생님께', '홍길동B 선생님께', '홍길동 선생님께', '교무부 홍길동에게']) {
  const s = suggest('', `선생님~\n내년 동아리 운영계획서안에 안전교육 내용이 들어갑니다.\n운영 시간 중 안전교육에 해당하는 12시간 작성하셔서 주시면 됩니다.\n참고하시라고 작년 파일도 보냅니다.\n제출일은 3월 4일입니다. 작성하셔서 ${who} 보내주시면 됩니다.`);
  assert.match(s[0].text, /안전교육 12시간 작성$/);
  assert.ok(!s.some((c) => c.why !== '원래' && /홍길동|^\S\s|제출일은|참고/.test(c.text)), JSON.stringify(s));
}
assert.ok(!suggest('', '선생님~\n확인하시고 홍길동 B 선생님께 보내주시면 됩니다.').some((c) => /^B /.test(c.text)));
assert.strictEqual(top('', '선생님~ 안녕하세요.\n도서실 책을 금요일까지 반납해 주세요.'), '도서실 책 반납');

// '결재 부탁'의 '재'를 '재부탁'으로 잘못 떼지 않음
assert.strictEqual(top('물품 검수 결재 부탁드립니다', '물품 검수 결재 부탁드립니다'), '물품 검수 결재');

// 자신 없으면 줄이다 만 제목 대신 쪽지의 문장을 그대로 (AI를 쓰지 않으므로 뜻을 모르는 쪽지가 있음)
{
  const s = suggest('', '선생님들 안녕하세요~\n어제 퇴근하다가 우연히 온실 창문이 열려 있는 것을 보게 되었습니다.\n비가 많이 온다고 합니다.');
  assert.strictEqual(s[0].why, '문장');
  assert.match(s[0].text, /^어제 퇴근하다가 우연히 온실 창문이/);
  assert.ok(s[0].text.length <= 47);
}
// 부르는 말·곳·'모일 수' 같은 말은 빼고
assert.strictEqual(auto('안녕하세요. 시설부입니다.\n교무실 칠판에 9,10월 당번표 붙여두었습니다.\n고맙습니다.'), '9,10월 당번표');
assert.strictEqual(auto('선생님들께 알려드립니다.\n3월 4일 목요일은 월요일 시간표(6교시)로 운영됩니다.\n학생들에게 알려 주세요.'), '3월 4일 목요일 월요일 시간표');

// 까지로 끝나는 날은 행사가 아니라 마감, 보낸 사람이 하는 일은 부탁이 아님
assert.strictEqual(top('안녕하세요', '안녕하세요\n업무분장 희망서를 받고 있습니다.\n첨부 파일을 작성하셔서 12/29(화)까지 메신저로 보내주시면 감사하겠습니다.'), '업무분장 희망서 보내기');
assert.strictEqual(top('선생님~', '선생님~ 수행평가 점수 다 입력하셨을까요? 입력 부탁드립니다!'), '수행평가 점수 입력');
assert.strictEqual(top('연수 이수증 제출 안내(~12/30)', ''), '연수 이수증 제출');
assert.strictEqual(top('★필독★ 업무 처리 일정', '확인하시고 처리해 주시기 바랍니다.'), '업무 처리 일정 확인');
// 고른 짧은 글은 그대로, 빈 글은 없음
assert.deepStrictEqual(suggest('', '실적 제출 안내'), [{ text: '실적 제출 안내', why: '원래' }]);
assert.deepStrictEqual(suggest('', ''), []);

// 배우기: 비슷한 쪽지가 또 오면 전에 적은 제목으로, 달만 바꿔서
let r = learn(null, '11월 급식 검수 일정 안내', '확인 바랍니다.', '11월 급식 검수하러 가기');
assert.ok(r.learned);
assert.deepStrictEqual(suggest('12월 급식 검수 일정 안내', '확인 바랍니다.', r.model)[0], { text: '12월 급식 검수하러 가기', why: '전에' });
assert.notStrictEqual(suggest('체육대회 물품 신청 안내', '', r.model)[0].why, '전에');
// 그대로 넣으면 안 배움. 빈 제목(끌어온 글)도
assert.ok(!learn(null, '실적 제출 안내', '', '실적 제출').learned);
assert.ok(!learn(null, '', '긴 글\n둘째 줄', '아무 제목').learned);
// '제출하기'로 두 번 고치면 다른 쪽지에도 '하기'
let m = learn(null, '실적 제출 안내', '', '실적 제출하기').model;
assert.strictEqual(top('명단 제출 안내', '', m), '명단 제출');
m = learn(m, '계획서 제출 안내', '', '계획서 제출하기').model;
assert.strictEqual(top('명단 제출 안내', '', m), '명단 제출하기');
// 원래 제목으로 자꾸 되돌리면 원래 제목이 먼저
m = null;
for (const w of ['가', '나', '다', '라', '마']) m = learn(m, `[${w}부] ${w}${w} 보고서 제출 안내`, '', `[${w}부] ${w}${w} 보고서 제출 안내`).model;
assert.strictEqual(top('[행정실] 물품 반납 안내', '', m), '[행정실] 물품 반납 안내');
// 받은 model 은 고치지 않음
// 예전 규칙에서 배운 점수(v 없음)는 쓰지 않음
assert.strictEqual(top('[행정실] 물품 반납 안내', '', { n: 5, kinds: { 원래: 8, 제목: -8 }, pairs: [] }), '물품 반납');
const frozen = Object.freeze({ n: 1, kinds: Object.freeze({}), pairs: Object.freeze([]) });
assert.strictEqual(learn(frozen, '실적 제출 안내', '', '실적 엑셀로 내기').model.n, 2);

// 이미 만든 할 일로 미리 배우기: 직접 고쳐 적은 것만
const b = boot([
  { msgKey: 1, text: '전입생 서류 챙기기', src: { t: '전입생 서류 협조 안내\n서류를 준비해 주세요.' } },
  { msgKey: 2, text: '연수 안내', src: { t: '연수 안내\n내용' } },
  { text: '직접 적은 일' }, null,
]);
assert.strictEqual(b.n, 1);
assert.strictEqual(top('전입생 서류 협조 재안내', '', b), '전입생 서류 챙기기');
assert.deepStrictEqual(boot(undefined), { n: 0, boot: 1 });
console.log('title-suggest ok');
