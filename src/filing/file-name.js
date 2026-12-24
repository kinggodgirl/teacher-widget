// 업무 폴더에 넣는 복사본의 이름 짓기 (메인·화면·시험에서 함께 씀)
// 규칙(사용자 확정): [종류] 대상_내용_YYMMDD_표시(_부서)   예: [평가계획] 1학년 수학_양식_261224_받음_교무부.hwp
// - _ 는 칸을 나눌 때만, [ ] 는 맨 앞 종류에 한 번만. (2)·복사본은 쓰지 않고, 같은 날 두 번째 판은 261224-2
(function (root) {
  // 종류와 찾는 말 ('폴더 정리' 프로젝트와 맞춘 규칙, 2026-12-24). 여러 개가 맞으면 위쪽 것. 바꾸려면 여기만 고치면 됨
  const KEYWORDS = [
    ['평가계획', ['평가계획']], ['원안', ['원안', '문항']], ['수행평가', ['수행평가']], ['과세특', ['과세특', '세부능력']],
    ['주제선택', ['주제선택']], ['행특', ['행특', '행동특성']], ['정산', ['정산', '집행']], ['회의록', ['회의록', '협의록']],
    ['명단', ['명렬', '명단', '연락처']], ['신청서', ['신청서', '동의서', '희망']], ['점검', ['점검']],
    ['보고', ['보고', '결과', '평가표']], ['계획', ['계획']], ['안내', ['안내', '알림']],
  ];
  const TYPES = [...KEYWORDS.map(([t]) => t), '활동지', '자율', '진로', '상담', '동아리']; // 뒤의 다섯은 직접 고를 때만
  const findType = (s) => (KEYWORDS.find(([, words]) => words.some((w) => String(s || '').normalize('NFC').includes(w))) || [''])[0];

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${pad(d.getFullYear() % 100)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`; // '261224'
  const squeeze = (s) => s.replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-.,·~]+|[\s\-.,·~]+$/g, '');
  // 한 칸에 넣을 글: 파일 이름에 못 쓰는 글자, 규칙에서 따로 쓰는 _ [ ], 그림 글자를 뺌
  const field = (s, max = 80) => squeeze(String(s || '').normalize('NFC').replace(/[\\/:*?"<>|_[\]【】\x00-\x1f]|\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, ' ')).slice(0, max).trim();
  const splitExt = (name) => { const m = /^(.+)(\.[^.\s]{1,8})$/.exec(name); return m ? [m[1], m[2]] : [name, '']; };

  // 이름 속 날짜(261220, 2026.12.20 …) 빼기. 날짜는 받은 날로 새로 붙임
  const dropDates = (s) => s.replace(/(?<!\d)(?:20)?\d{2}([.\-_]?)(\d{2})\1(\d{2})\.?(?!\d)/g,
    (all, _sep, m, d) => (+m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 ? ' ' : all));

  const TARGET = /(?<!\d)[1-3]학년(?!도)(?:\s*\d{1,2}반)?(?:\s*(?:국어|수학|영어|사회|역사|도덕|과학|기술가정|기가|정보|체육|음악|미술|한문|진로|보건)(?=$|[\s()\-.,·]))?|(?<![가-힣])(?:전교생|전학년|학부모|교직원|전교직원|학급담임|담임교사)(?=$|[\s()\-.,·])/;

  // 이미 규칙대로 지은 이름인지. 그런 이름은 다시 바꾸지 않음
  const RULED = /^(?:\[[^\]_]+\] ?)?[^_[\]]+(?:_[^_[\]]+)?_\d{6}(?:-\d+)?_(받음|보냄)(?:_[^_[\]]+)?$/;
  const ruledMark = (name) => { const m = RULED.exec(splitExt(String(name || '').normalize('NFC'))[0]); return m ? m[1] : ''; };

  // 원래 파일 이름 → 칸별 글. 종류는 파일 이름에서, 없으면 쪽지 제목(title)에서 찾음. 모르는 칸은 비워 둠
  // asIs: 이미 규칙에 맞는 이름이라 그대로 쓸 이름 (칸을 고치면 화면이 지움)
  function guess(name, { title = '', mark = '받음' } = {}) {
    let [s] = splitExt(String(name || '').normalize('NFC'));
    const asIs = ruledMark(name) === mark ? s : '';
    s = s.replace(/_(?:20)?\d{6}(?:-\d+)?_(?:받음|보냄)(?:_[^_]*)?$/, '');
    let type = '';
    s = s.replace(/^\s*[[【]([^\]】]*)[\]】]/, (all, t) => { if (!TYPES.includes(t.trim())) return all; type = t.trim(); return ' '; });
    s = s.replace(/[\s\-_]*복사본(?=$|[\s(_])/g, ' ');
    s = s.replace(/(?:\s*\(\d{1,2}\))+\s*$/, ''); // 끝의 (2)
    s = field(dropDates(s), 200);
    if (!type) type = findType(s) || findType(title);
    const t = takeTarget(s);
    let content = t.rest;
    // 종류와 똑같은 낱말은 내용에서 뺌 ('운영계획', '협의록'처럼 다른 뜻이 붙은 말은 그대로 둠)
    if (type) {
      const rest = squeeze(content.replace(new RegExp(`(^|\\s)${type}(?:서|안|문|표)?(?=$|[\\s()\\-.,·])`), ' '));
      if (rest || t.target) content = rest;
    }
    return { type, target: t.target, content: field(content), dept: '', asIs };
  }
  function takeTarget(s) {
    const t = TARGET.exec(s);
    return t ? { target: squeeze(t[0]), rest: squeeze(`${s.slice(0, t.index)} ${s.slice(t.index + t[0].length)}`) } : { target: '', rest: s };
  }

  // 쪽지 제목 → 첨부 여러 개를 담을 폴더의 칸별 글. 폴더에는 [종류]를 붙이지 않음
  // '< 평가계에서 알립니다 > ☑ 요약 1. 교과협의록' → 내용 '교과협의록', 부서 '평가계'
  function guessFolder(title) {
    let s = String(title || '').normalize('NFC');
    const dept = (/(?:^|[\s<([【])([가-힣]{1,6}(?:부|계|실))(?:에서|입니다)/.exec(s) || [])[1] || '';
    const head = s.replace(/^\s*(?:<[^>]*>|\[[^\]]*\]|【[^】]*】)/, ' ');
    if (field(head)) s = head;
    s = field(dropDates(s), 200);
    const short = squeeze(s.replace(/^요약(?=\s)/, '').replace(/^\s*\d{1,2}[.)]\s*/, ''));
    const t = takeTarget(short || s);
    return { type: '', target: t.target, content: field(t.rest, 40) || (t.target ? '' : '첨부'), dept };
  }

  // 받는 곳: 부서(없으면 이름). 모두 같은 부서면 그 부서, 아니면 '교무부 외 3명'
  function receivers(list) {
    const one = (x) => x.dept || x.name;
    if (!list.length) return '';
    const names = [...new Set(list.map(one))];
    return names.length === 1 ? names[0] : `${names[0]} 외 ${list.length - 1}명`;
  }

  // 칸별 글 → 파일(폴더) 이름. no: 같은 날 몇 번째 판인지
  function build(parts, { date = new Date(), ext = '', mark = '받음', no = 1 } = {}) {
    const p = parts || {};
    if (p.asIs && ruledMark(`${p.asIs}.x`) === mark && !/[\\/:*?"<>|\x00-\x1f]/.test(p.asIs)) {
      return (no > 1 ? p.asIs.replace(/_(\d{6})(?:-\d+)?(?=_(?:받음|보냄))/, `_$1-${no}`) : p.asIs) + ext;
    }
    const type = TYPES.includes(p.type) ? p.type : '';
    const body = [field(p.target, 40), field(p.content)].filter(Boolean).join('_') || '이름 없음';
    const dept = field(p.dept, 20);
    return `${type ? `[${type}] ` : ''}${body}_${ymd(date)}${no > 1 ? `-${no}` : ''}_${mark}${dept ? `_${dept}` : ''}${ext}`;
  }

  const api = { TYPES, ymd, field, splitExt, ruledMark, guess, guessFolder, receivers, build };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.FileName = api;
})(typeof window !== 'undefined' ? window : globalThis);
