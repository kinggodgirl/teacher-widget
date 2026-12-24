// 업무 폴더에 넣는 복사본의 이름 짓기 (메인·화면·시험에서 함께 씀)
// 규칙(사용자 확정): [종류] 대상_내용_YYMMDD_표시(_부서)   예: [평가계획] 1학년 수학_양식_261224_받음_교무부.hwp
// - _ 는 칸을 나눌 때만, [ ] 는 맨 앞 종류에 한 번만. (2)·복사본은 쓰지 않고, 같은 날 두 번째 판은 261224-2
(function (root) {
  // 종류 후보. 바꾸려면 여기만 고치면 됨
  const TYPES = ['평가계획', '원안', '수행평가', '활동지', '과세특', '주제선택', '행특', '자율', '진로', '상담', '점검', '동아리',
    '계획', '안내', '명단', '신청서', '회의록', '정산', '보고'];

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${pad(d.getFullYear() % 100)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; // '261224'
  const squeeze = (s) => s.replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-.,·~]+|[\s\-.,·~]+$/g, '');
  // 한 칸에 넣을 글: 파일 이름에 못 쓰는 글자, 규칙에서 따로 쓰는 _ [ ], 그림 글자를 뺌
  const field = (s, max = 80) => squeeze(String(s || '').normalize('NFC').replace(/[\\/:*?"<>|_[\]【】\x00-\x1f]|\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, ' ')).slice(0, max).trim();
  const splitExt = (name) => { const m = /^(.+)(\.[^.\s]{1,8})$/.exec(name); return m ? [m[1], m[2]] : [name, '']; };

  // 이름 속 날짜(261220, 2026.12.20 …) 빼기. 날짜는 받은 날로 새로 붙임
  const dropDates = (s) => s.replace(/(?<!\d)(?:20)?\d{2}([.\-_]?)(\d{2})\1(\d{2})\.?(?!\d)/g,
    (all, _sep, m, d) => (+m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? ' ' : all));

  // 낱말 끝에 있는 종류 말 가운데 가장 뒤의 것 ('수행평가 활동지' → 활동지). 끝이 같으면 긴 것
  function findType(s) {
    let best = null;
    for (const t of TYPES) {
      const re = new RegExp(`${t}(?:서|안|문|표)?(?=$|[\\s()\\-.,·])`, 'g');
      for (let m; (m = re.exec(s));) {
        const end = m.index + m[0].length;
        if (!best || end > best.end || (end === best.end && m.index < best.at)) best = { type: t, at: m.index, end };
      }
    }
    return best;
  }

  const TARGET = /(?<!\d)[1-3]학년(?!도)(?:\s*\d{1,2}반)?(?:\s*(?:국어|수학|영어|사회|역사|도덕|과학|기술가정|기가|정보|체육|음악|미술|한문|진로|보건)(?=$|[\s()\-.,·]))?|(?<![가-힣])(?:전교생|전학년|학부모|교직원|전교직원|학급담임|담임교사)(?=$|[\s()\-.,·])/;

  // 원래 파일 이름 → 칸별 글. 이름에 적힌 말만 쓰고, 모르는 칸은 비워 둠
  function guess(name, { hasExt = true } = {}) {
    let s = String(name || '').normalize('NFC');
    if (hasExt) [s] = splitExt(s);
    s = s.replace(/_(?:20)?\d{6}(?:-\d+)?_(?:받음|보냄)(?:_[^_]*)?$/, ''); // 이미 규칙대로 지은 이름
    let type = '';
    s = s.replace(/^\s*[[【]([^\]】]*)[\]】]/, (all, t) => { if (!TYPES.includes(t.trim())) return all; type = t.trim(); return ' '; });
    s = s.replace(/[\s\-_]*복사본(?=$|[\s(_])/g, ' ');
    s = s.replace(/(?:\s*\(\d{1,2}\))+\s*$/, ''); // 끝의 (2)
    s = field(dropDates(s), 200);
    const t = TARGET.exec(s);
    let target = '';
    if (t) { target = squeeze(t[0]); s = squeeze(`${s.slice(0, t.index)} ${s.slice(t.index + t[0].length)}`); }
    if (!type) {
      const hit = findType(s);
      if (hit) {
        type = hit.type;
        // 따로 떨어진 낱말이면 내용에서 뺌 ('운영계획'처럼 붙어 있으면 그대로 둠)
        if (hit.at === 0 || /\s/.test(s[hit.at - 1])) {
          const rest = squeeze(`${s.slice(0, hit.at)} ${s.slice(hit.end)}`);
          if (rest || target) s = rest;
        }
      }
    }
    return { type, target, content: field(s), dept: '' };
  }

  // 칸별 글 → 파일 이름. no: 같은 날 몇 번째 판인지
  function build(parts, { date = new Date(), ext = '', mark = '받음', no = 1 } = {}) {
    const p = parts || {};
    const type = TYPES.includes(p.type) ? p.type : '';
    const body = [field(p.target, 40), field(p.content)].filter(Boolean).join('_') || '이름 없음';
    const dept = field(p.dept, 20);
    return `${type ? `[${type}] ` : ''}${body}_${ymd(date)}${no > 1 ? `-${no}` : ''}_${mark}${dept ? `_${dept}` : ''}${ext}`;
  }

  // 쪽지 제목 → 첨부 여러 개를 담을 폴더의 칸별 글. 경로가 너무 길어지지 않게 내용은 40자까지
  function guessFolder(title) {
    const p = guess(title, { hasExt: false });
    p.content = field(p.content, 40) || (p.target ? '' : '첨부');
    return p;
  }

  const api = { TYPES, ymd, field, splitExt, guess, guessFolder, build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FileName = api;
})(typeof window !== 'undefined' ? window : globalThis);
