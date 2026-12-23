// 쪽지 글에서 일정(날짜·시간·장소·내용)을 뽑아 추천합니다. 이 PC 안에서 글의 규칙으로만 찾고, 글을 밖으로 보내지 않습니다.
// 날짜 후보는 duedate.js 가 찾은 것을 쓰되, 마감일과 반대로 '까지'가 붙은 날짜는 뒤로 미룹니다.
// 확실하지 않으면 비워 둡니다. 추가 창(quickadd)에서 선생님이 보고 고칩니다.
(function (root) {
  const DD = typeof module === 'object' && module.exports ? require('./duedate') : root.DueDate;
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const EVENT = '협의회|회의|연수회|연수|설명회|간담회|총회|교육|행사|대회|축제|공연|체험학습|수련회|워크숍|워크샵|세미나|특강|강연|모임|회식|송별회|환영회|면담|상담|평가회|심의|위원회|훈련|검진|시험|고사|입학식|졸업식|종업식|방학식|개학식|발표회|공개수업|점검|촬영|조회|직원회';
  const EVENT_RE = new RegExp(EVENT);
  const BY = /^\s*(\([^)\n]{0,8}\))?\s*(까지|이전|전까지|이내|내로|마감)/; // 시각·날짜 바로 뒤의 마감 말

  // ---------- 시각 ----------
  // '15:30', '오후 3시 30분', '3시 반', '6교시'. 오전·오후가 없는 1~6시는 학교 일과로 보아 오후
  const AMPM = '(오전|오후|낮|저녁|아침)?\\s*';
  const TIME_SRC = `${AMPM}(?:(\\d{1,2})\\s*:\\s*([0-5]\\d)(?!\\d)|(\\d{1,2})\\s*시(?!\\s*간)(?:\\s*(\\d{1,2})\\s*분|\\s*(반)(?=에|부터|까지|[^가-힣]|$))?)|(\\d)\\s*교시`;
  function toTime(m, periods, end, prevPm) {
    if (m[7]) { const p = periods && periods[+m[7] - 1]; return p ? p[end ? 1 : 0] : null; }
    let h = +(m[2] ?? m[4]);
    const min = m[3] ? +m[3] : m[5] ? +m[5] : m[6] ? 30 : 0;
    if (h > 24 || min > 59) return null;
    if (/오후|저녁|낮/.test(m[1] || '')) { if (h < 12 && !(m[1] === '낮' && h === 11)) h += 12; }
    else if (/오전|아침/.test(m[1] || '')) { if (h === 12) h = 0; }
    else if (h >= 1 && h <= 6 && !/^0/.test(m[2] || '')) h += 12;
    else if (prevPm && h < 12 && h >= 7) h += 12; // 오후 6시~8시
    return h > 23 ? null : `${pad(h)}:${pad(min)}`;
  }
  // 글 속 시각들: { index, len, time, end, by(까지) }
  function findTimes(text, periods) {
    const re = new RegExp(`(?<![\\d:])${TIME_SRC}`, 'g');
    const raw = [];
    let m;
    while ((m = re.exec(text))) raw.push({ m, index: m.index, len: m[0].length });
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const a = raw[i], b = raw[i + 1];
      let len = a.len, end = null;
      // '6교시 후'는 6교시가 끝나는 때
      const afterPeriod = a.m[7] && /^\s*(후|이후|끝나|마치)/.test(text.slice(a.index + a.len));
      const time = toTime(a.m, periods, afterPeriod);
      if (!time) continue;
      const between = b ? text.slice(a.index + a.len, b.index) : '';
      if (b && /^\s*([~∼～〜\-–—]|부터)\s*$/.test(between)) {
        end = toTime(b.m, periods, true, time >= '12:00' && !b.m[1]);
        if (end && end <= time) end = null;
        len = b.index + b.len - a.index;
        i++;
      } else if (a.m[7] && !afterPeriod) end = toTime(a.m, periods, true);
      // '3~4시', '5~6교시': 앞 숫자에 단위가 없음
      const lead = !end || a.m[7] ? text.slice(Math.max(0, a.index - 8), a.index).match(/(?<!\d)(\d{1,2})\s*[~∼～\-]\s*$/) : null;
      let start = time, index = a.index;
      if (lead && (a.m[4] || a.m[7])) {
        const s = toTime(a.m[7] ? [0, , , , , , , lead[1]] : [0, a.m[1], , , lead[1]], periods, false);
        if (s && s < time) { start = s; if (!a.m[7]) end = time; index -= lead[0].length; len += lead[0].length; }
      }
      const by = !end && BY.test(text.slice(index + len, index + len + 14));
      out.push({ index, len, time: start, end, by });
    }
    return out;
  }

  // ---------- 날짜 ----------
  const lineStart = (t, i) => t.lastIndexOf('\n', i - 1) + 1;
  const lineEnd = (t, i) => { const e = t.indexOf('\n', i); return e < 0 ? t.length : e; };
  const near = (h, t) => t.index >= h.index + h.len && t.index - (h.index + h.len) <= 14;
  function pickDate(text, base, times) {
    const titleEnd = text.indexOf('\n');
    const from = new Date(base.getFullYear(), base.getMonth(), base.getDate());
    const to = new Date(from); to.setDate(to.getDate() + 400);
    const hits = DD._findAll(text, base).filter((h) => h.date >= from && h.date <= to);
    for (const h of hits) {
      const before = text.slice(lineStart(text, h.index), h.index);
      const after = text.slice(h.index + h.len, h.index + h.len + 30);
      const line = text.slice(lineStart(text, h.index), lineEnd(text, h.index));
      h.score = 0;
      if (/(일\s*시|일\s*자|날\s*짜|때|언제|기간)\s*[:：\])】>]?\s*(20\d\d\s*[.년]\s*)?$/.test(before)) h.score += 30;
      if (times.some((t) => !t.by && near(h, t))) h.score += 15;
      if (h.strong === 2 || times.some((t) => t.by && near(h, t))) h.score -= 25;
      if (/(제출|회신|신청|접수|마감|기한|작성|입력)/.test(line)) h.score -= 10;
      if (EVENT_RE.test(line)) h.score += 6;
      if (h.index < titleEnd) h.score += 3;
      if (/^\s*(\([^)]*\))?\s*에/.test(after)) h.score += 2;
    }
    hits.sort((a, b) => b.score - a.score || a.index - b.index);
    return hits[0] || null;
  }

  function pickTime(text, times, date) {
    const ok = times.filter((t) => !t.by);
    if (date) { const t = ok.find((x) => near(date, x)); if (t) return t; }
    const labeled = ok.find((t) => /(시\s*간|시\s*각|일\s*시)\s*[:：\])】>]?\s*$/.test(text.slice(lineStart(text, t.index), t.index)));
    if (labeled) return labeled;
    if (date) { const s = lineStart(text, date.index), e = lineEnd(text, date.index); const t = ok.find((x) => x.index >= s && x.index < e); if (t) return t; }
    return ok[0] || null;
  }

  // ---------- 장소 ----------
  const ROOM = '(?:[가-힣A-Za-z0-9]{0,8}(?:교무실|교무센터|회의실|협의실|연수실|시청각실|컴퓨터실|과학실|음악실|미술실|기술실|가사실|상담실|보건실|방송실|교장실|교감실|행정실|도서실|도서관|체육관|강당|운동장|급식실|식당|다목적실|멀티실|학습실|특별실|전산실|휴게실|연구실|교육지원청|교육청|연수원|문화회관|회관|센터|교실))';
  const PRE = '(?:(?:본관|별관|신관|후관|구관|서관|동관)\\s*)?(?:지하\\s*)?(?:\\d\\s*층\\s*)?(?:\\d\\s*-\\s*\\d{1,2}\\s*|\\d\\s*학년\\s*(?:\\d{1,2}\\s*반\\s*)?|제\\s*\\d\\s*)?';
  const PLACE = `${PRE}${ROOM}(?:\\s*\\([^)\\n]{1,15}\\))?`;
  const clean = (s) => s.replace(/\s+/g, ' ').replace(/^[\s:：\-–·,]+|[\s.,;!~\-–·]+$/g, '').trim();
  function pickPlace(text, time) {
    // '장소: 2층 협의실', '장소는 시청각실입니다'
    const lab = /(?:^|[\n\s,.·•○●■□▶◦※*\-)\]①-⑳(])(?:장\s*소|곳|위\s*치)\s*(?:[:：\])】>]|은|는|\s-)\s*([^\n]{1,60})/g;
    let m;
    while ((m = lab.exec(text))) {
      let v = m[1].split(/\s{3,}|\t|[;,/]|\s[-·•○●■□▶◦※]|\s[①-⑳]|\s\d[.)]\s|\.\s|\s*(?:일\s*시|일\s*자|시\s*간|대\s*상|내\s*용|참\s*석)\s*[:：]/)[0];
      v = clean(v.replace(/(?:입니다|이에요|예요|이며|이고|에서|으로).*$/, ''));
      if (!v || /추후|미정|별도|개별/.test(v)) return '';
      return v.slice(0, 40);
    }
    // 시각 바로 뒤: '15:30 시청각실'
    if (time) {
      const a = text.slice(time.index + time.len, time.index + time.len + 40).split('\n')[0].match(new RegExp(`^[\\s,/(·)에]{0,4}(${PLACE})(?!\\s*(?:으?로)?\\s*(?:제출|회신|반납))`));
      if (a) return clean(a[1]);
    }
    // '시청각실에서 회의가 있습니다', '교무실로 모여 주세요'
    const act = new RegExp(`(${PLACE})\\s*(?:에서\\s*[^\\n.]{0,20}?(?:있|실시|진행|개최|열|합니다|하겠|할\\s*예정|예정|모|뵙|만나|갖|${EVENT})|(?:으)?로\\s*[^\\n.]{0,8}?(?:모|오시|와\\s*주|집합|참석)|에\\s*(?:모|집합))`).exec(text);
    if (act) return clean(act[1]);
    // '(시청각실)'
    const par = new RegExp(`[(\\[@]\\s*(${PRE}${ROOM})\\s*[)\\]]`).exec(text);
    return par ? clean(par[1]) : '';
  }

  // ---------- 내용 ----------
  function tidy(s) {
    let v = String(s || '').replace(/\s+/g, ' ').trim();
    v = v.replace(/^\s*(?:[[(【<]\s*(?:안내|알림|공지|필독|중요|긴급|협조|요청|재안내|수정)[^\])】>]{0,8}[\])】>]\s*)+/, '');
    // 앞에 붙은 날짜·시각: '12/28(월) 15:30 교직원 회의' → '교직원 회의'
    v = v.replace(/^(?:20\d\d\s*[-./년]\s*)?\d{1,2}\s*(?:[/.]|월)\s*\d{1,2}\s*[일.]?\s*(?:\([^)]{1,4}\))?\s*(?:에|,)?\s+/, '')
      .replace(/^(?:오늘|금일|내일|명일|모레)\s*(?:\([^)]{1,8}\))?\s*(?:은|에|,)?\s+/, '')
      .replace(new RegExp(`^(?:${TIME_SRC})\\s*(?:에|,)?\\s+`), '');
    v = v.replace(/\s*(?:관련)?\s*(?:개최|실시|참석|일정)?\s*(?:재?안내|알림|공지|알려\s*드립니다|안내\s*드립니다|안내합니다|공지합니다)(?:의\s*건)?\s*(?:입니다|드립니다)?[.!~\s]*$/, '');
    return v.replace(/[\s.,!~:]+$/, '').trim();
  }
  const VAGUE = /^(?:안내|알림|공지|협조|부탁|요청|전달|긴급|필독|안녕|수고|죄송|선생님)/;
  function pickText(title, body) {
    const t = tidy(title);
    if (t.length >= 2 && !VAGUE.test(t)) return t.slice(0, 80);
    const lab = /(?:행사명|회의명|연수명|과정명|주\s*제|안\s*건|내\s*용)\s*[:：\])】>]\s*([^\n]{2,60})/.exec(body);
    if (lab) return clean(lab[1]).slice(0, 80);
    // 글 속의 '○○ 협의회'
    const ev = new RegExp(`((?:[가-힣A-Za-z0-9]{1,10}\\s){0,2}[가-힣A-Za-z0-9]{0,10}(?:${EVENT}))`).exec(
      body.replace(new RegExp(`${PLACE}\\s*(?:에서|으?로)`, 'g'), '\n').replace(new RegExp(`(?:${TIME_SRC})\\s*(?:에|부터)?`, 'g'), '\n').replace(/(\d{1,2}\s*[/.월]\s*)?\d{1,2}\s*일?\s*(\([^)]{1,4}\))|\d{1,2}\s*월\s*\d{1,2}\s*일|오늘|금일|내일|명일|모레|[월화수목금토일]요일(에)?|(이번|다음)\s*주/g, '\n'));
    if (ev) return clean(ev[1]).slice(0, 80);
    return (tidy(DD.suggestTitle(title, body)) || DD.suggestTitle(title, body)).slice(0, 80);
  }

  // periods: 교시 시간 [['09:00','09:45'], …] ('6교시'를 시각으로)
  // 돌려주는 값: { date|null, time|'', end|'', place|'', text }
  function parse(title, body, baseDate, periods) {
    title = String(title || ''); body = String(body || '').replace(/\r/g, '');
    let base = baseDate ? new Date(baseDate) : new Date();
    if (isNaN(base)) base = new Date();
    const all = `${title}\n${body}`;
    const times = findTimes(all, periods);
    const d = pickDate(all, base, times);
    const t = pickTime(all, times, d);
    return {
      date: d ? fmt(d.date) : t ? fmt(base) : null, // 시각만 있으면 쪽지를 받은 날
      time: t ? t.time : '', end: t && t.end ? t.end : '',
      place: pickPlace(all, t), text: pickText(title, body),
    };
  }

  const api = { parse, _findTimes: findTimes };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EventParse = api;
})(typeof window !== 'undefined' ? window : globalThis);
