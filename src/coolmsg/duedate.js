// 글 속의 마감일을 찾아 'YYYY-MM-DD'로 돌려줍니다. (렌더러와 메인 둘 다에서 씀)
// 예: "12월 20일까지", "12/20(금)", "2026. 12. 20.", "내일", "모레", "금요일까지", "다음 주 월요일"
(function (root) {
  const DOW = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => { const x = day0(d); x.setDate(x.getDate() + n); return x; };
  const valid = (y, m, d) => { const x = new Date(y, m - 1, d); return x.getMonth() === m - 1 && x.getDate() === d ? x : null; };

  // 연도가 없을 때: 기준일보다 두 달 넘게 지난 날짜면 내년으로 봄 (12월에 받은 "1월 5일"은 내년)
  function withYear(base, m, d) {
    let x = valid(base.getFullYear(), m, d);
    if (x && x < addDays(base, -60)) x = valid(base.getFullYear() + 1, m, d);
    return x;
  }

  const DEADLINE = /^[\s)\]]*(\([^)]{0,6}\))?\s*(\d{1,2}\s*[:시]\s*\d{0,2}\s*분?\s*)?(오전|오후)?\s*(\d{1,2}\s*[:시]\s*\d{0,2}\s*분?)?\s*(까지|마감|이전|전까지|내|한)/;
  const NEAR_WORD = /(마감|제출|기한|회신|까지|신청|접수|완료)/;

  function findAll(text, base) {
    const hits = []; // { date, index, len, strong }
    let kind = '';
    const push = (date, m) => { if (date) hits.push({ date, index: m.index, len: m[0].length, kind }); };
    let m;
    // 2026-12-20, 2026.12.20, 2026/12/20, 2026. 12. 20.
    kind = '연월일';
    const reYmd = /(20\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?/g;
    while ((m = reYmd.exec(text))) push(valid(+m[1], +m[2], +m[3]), m);
    const taken = (i) => hits.some((h) => i >= h.index && i < h.index + h.len);
    // 12월 20일
    kind = '월일';
    const reMd = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/g;
    while ((m = reMd.exec(text))) if (!taken(m.index)) push(withYear(base, +m[1], +m[2]), m);
    // 12/20, 12.20 (뒤에 요일 괄호나 '까지'가 오거나, 앞뒤가 숫자가 아닐 때)
    kind = '월/일';
    const reSlash = /(?<![\d./])(\d{1,2})\s*[/.]\s*(\d{1,2})(?![\d./%])(?=\s*(\([월화수목금토일]\)|[월화수목금토일]요일|까지|마감|\s|$|[,)]))/g;
    while ((m = reSlash.exec(text))) if (!taken(m.index)) {
      const mo = +m[1], d = +m[2];
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) push(withYear(base, mo, d), m);
    }
    // 20일까지 / 20일(금) — 월 없이 일만
    kind = '일만';
    const reD = /(?<!\d)(?<!월\s*)(\d{1,2})\s*일\s*(?=(\([월화수목금토일]\)|까지|마감|\s*[월화수목금토일]요일|\s*(오전|오후)?\s*\d{1,2}\s*(시|:\d)))/g;
    while ((m = reD.exec(text))) if (!taken(m.index)) {
      const d = +m[1];
      let x = valid(base.getFullYear(), base.getMonth() + 1, d);
      if (x && x < day0(base)) { const nm = new Date(base.getFullYear(), base.getMonth() + 1, 1); x = valid(nm.getFullYear(), nm.getMonth() + 1, d); }
      push(x, m);
    }
    // 오늘 / 내일 / 모레 / 글피
    kind = '오늘내일';
    const reRel = /(오늘|금일|내일|명일|모레|글피)/g;
    const REL = { 오늘: 0, 금일: 0, 내일: 1, 명일: 1, 모레: 2, 글피: 3 };
    while ((m = reRel.exec(text))) if (!taken(m.index)) push(addDays(base, REL[m[1]]), m);
    // (이번 주|다음 주|다다음 주)? 금요일
    kind = '요일';
    const reDow = /(이번\s*주|금주|다음\s*주|차주|다다음\s*주)?\s*(?<![가-힣])([월화수목금토일])요일/g;
    while ((m = reDow.exec(text))) if (!taken(m.index)) {
      const target = DOW[m[2]];
      const b = day0(base);
      const cur = b.getDay();
      let x;
      if (!m[1]) { // 다가오는 그 요일 (오늘 포함)
        x = addDays(b, (target - cur + 7) % 7);
      } else {
        const monday = addDays(b, -((cur + 6) % 7));
        const week = /다다음/.test(m[1]) ? 2 : /다음|차주/.test(m[1]) ? 1 : 0;
        x = addDays(monday, week * 7 + ((target + 6) % 7));
      }
      push(x, m);
    }
    for (const h of hits) {
      const after = text.slice(h.index + h.len, h.index + h.len + 24);
      const around = text.slice(Math.max(0, h.index - 12), h.index + h.len + 16);
      h.strong = DEADLINE.test(after) ? 2 : NEAR_WORD.test(around) ? 1 : 0;
    }
    return hits;
  }

  // ---------- 고치면 배우는 마감일 고르기 (퍼셉트론) ----------
  // 날짜 후보마다 둘레 낱말을 '특징'으로 붙이고, 특징 점수(가중치)를 더해 가장 높은 후보를 고릅니다.
  // 처음 가중치는 예전 규칙과 같습니다: '까지/마감'이 바로 붙음 20점, 근처에 '제출/마감…' 10점, 나머지 낱말 0점.
  // 선생님이 마감일을 고치면 고른 날짜의 특징은 +1, 앱이 잘못 고른 날짜의 특징은 -1 합니다.
  const RULE_W = { '규칙:까지붙음': 20, '규칙:근처마감말': 10 };
  const W_MAX = 60;        // 한 낱말 점수가 너무 커지지 않게
  const MAX_FEATS = 3000;  // data.json 이 커지지 않게 (넘으면 점수가 작은 것부터 버림)
  let modelGetter = () => null;
  const useModel = (fn) => { modelGetter = typeof fn === 'function' ? fn : () => fn; };
  const weightOf = (model, f) => {
    const w = model && model.w;
    if (w && Object.prototype.hasOwnProperty.call(w, f)) return w[f];
    return RULE_W[f] || 0;
  };

  // 한글 낱말 → 특징 이름들 (낱말 그대로 + 앞 두 글자: '제출해주세요' → '제출해주세요', '제출~')
  const words = (s) => (String(s).match(/[가-힣A-Za-z]+/g) || []).filter((x) => x.length >= 2 || /[가-힣]/.test(x));
  const wordFeats = (prefix, word, out) => {
    const x = word.slice(0, 8);
    out.add(`${prefix}:${x}`);
    if (x.length > 2) out.add(`${prefix}:${x.slice(0, 2)}~`);
  };
  const LEAD = /^[\s)\]]*(\([^)]{0,6}\))?\s*((오전|오후)\s*)?(\d{1,2}\s*[:시]\s*\d{0,2}\s*분?\s*)?((오전|오후)\s*)?(\d{1,2}\s*[:시]\s*\d{0,2}\s*분?\s*)?/;

  function featuresOf(text, h, titleEnd) {
    const out = new Set();
    out.add(`모양:${h.kind}`);
    if (h.strong === 2) out.add('규칙:까지붙음');
    else if (h.strong === 1) out.add('규칙:근처마감말');
    if (h.index < titleEnd) out.add('위치:제목');
    // 날짜 바로 뒤 낱말 (요일 괄호, 시각은 건너뜀): "12/20(금) 17시까지" → 뒤:까지
    const after = text.slice(h.index + h.len, h.index + h.len + 30).replace(LEAD, '');
    const aw = after.match(/^[가-힣A-Za-z]+/);
    if (aw) wordFeats('뒤', aw[0], out); else out.add('뒤:(없음)');
    // 날짜 바로 앞 낱말: "제출 기한: 12/20" → 앞:기한
    const before = text.slice(Math.max(0, h.index - 20), h.index).replace(/[\s:：~\-(]+$/, '');
    const bw = before.match(/[가-힣A-Za-z]+$/);
    if (bw) wordFeats('앞', bw[0], out);
    // 앞뒤 10글자 안의 낱말들
    const near = text.slice(Math.max(0, h.index - 10), h.index) + ' ' + text.slice(h.index + h.len, h.index + h.len + 10);
    for (const w of words(near)) wordFeats('근처', w, out);
    return [...out];
  }

  // 후보 목록 (점수 높은 순). 같은 점수면: 점수가 0보다 크면 글에서 먼저 나온 것, 아니면 가장 이른 날짜
  function candidates(text, baseDate, model) {
    if (!text) return null;
    const base = baseDate ? new Date(baseDate) : new Date();
    if (isNaN(base)) return null;
    text = String(text);
    const nl = text.indexOf('\n');
    const titleEnd = nl < 0 ? 0 : nl; // 첫 줄이 제목 (쪽지는 "제목\n본문"으로 들어옴)
    const hits = findAll(text, base).filter((h) => h.date >= addDays(base, -1) && h.date <= addDays(base, 400));
    if (!hits.length) return null;
    const m = model === undefined ? modelGetter() : model;
    for (const h of hits) {
      h.feats = featuresOf(text, h, titleEnd);
      h.score = h.feats.reduce((s, f) => s + weightOf(m, f), 0);
      h.ymd = fmt(h.date);
    }
    hits.sort((a, b) => b.score - a.score || (b.score > 0 ? a.index - b.index : a.date - b.date));
    return hits;
  }

  // 가장 그럴듯한 마감일 하나
  // 돌려주는 값: { date: 'YYYY-MM-DD', strong: 0~2, score }
  //   strong: 2 = '까지/마감'만큼 확실(점수 20 이상), 1 = 마감일 같음(점수 0 초과), 0 = 그냥 날짜
  function parseDueInfo(text, baseDate, model) {
    const c = candidates(text, baseDate, model);
    if (!c) return null;
    const top = c[0];
    return { date: top.ymd, strong: top.score >= 20 ? 2 : top.score > 0 ? 1 : 0, score: top.score };
  }
  const parseDue = (text, baseDate, model) => parseDueInfo(text, baseDate, model)?.date || null;

  // 선생님이 마감일을 chosen('YYYY-MM-DD')으로 정했을 때 배우기.
  // model 을 고쳐서 돌려줍니다. 배울 것이 없으면(이미 맞혔거나, 고른 날짜가 글 속 후보가 아니면) 그대로.
  function learn(model, text, baseDate, chosen) {
    model = model && typeof model === 'object' ? model : {};
    if (!model.w || typeof model.w !== 'object') model.w = {};
    if (!chosen || !/^\d{4}-\d{2}-\d{2}$/.test(chosen)) return { model, learned: false };
    const c = candidates(text, baseDate, model);
    if (!c) return { model, learned: false };
    const good = c.find((h) => h.ymd === chosen);
    const bad = c[0];
    if (!good || bad.ymd === chosen) return { model, learned: false };
    const delta = new Map();
    for (const f of good.feats) delta.set(f, (delta.get(f) || 0) + 1);
    for (const f of bad.feats) delta.set(f, (delta.get(f) || 0) - 1);
    for (const [f, d] of delta) {
      if (!d) continue;
      const v = Math.max(-W_MAX, Math.min(W_MAX, weightOf(model, f) + d));
      if (v === (RULE_W[f] || 0)) delete model.w[f]; else model.w[f] = v;
    }
    const keys = Object.keys(model.w);
    if (keys.length > MAX_FEATS) {
      keys.sort((a, b) => Math.abs(model.w[a]) - Math.abs(model.w[b]));
      for (const k of keys.slice(0, keys.length - MAX_FEATS)) delete model.w[k];
    }
    model.n = (model.n || 0) + 1;
    return { model, learned: true, from: bad.ymd, to: chosen };
  }

  // 설정 화면용: 가장 많이 배운 낱말들 (규칙·모양 말고 낱말만)
  function learnedWords(model, k = 6) {
    const w = (model && model.w) || {};
    return Object.entries(w)
      .filter(([f]) => /^(뒤|앞|근처):/.test(f) && !f.endsWith('~'))
      .map(([f, v]) => ({ word: f.replace(/^[^:]+:/, ''), where: f.split(':')[0], w: v }))
      .sort((a, b) => Math.abs(b.w) - Math.abs(a.w))
      .filter((x, i, all) => all.findIndex((y) => y.word === x.word) === i) // 같은 낱말은 한 번만
      .slice(0, k);
  }

  // 할 일 문구 추천: 제목이 있으면 제목, 없으면 인사말을 건너뛴 첫 줄
  const GREET = /^(안녕|수고|좋은\s*(아침|하루|오후)|선생님들?\s*[,.!~]*\s*$|.{0,12}(입니다|이에요|예요)[.!~\s]*$|교직원\s*여러분|여러분)/;
  function suggestTitle(title, body) {
    const t = (title || '').trim();
    if (t && !/^(re|fw|fwd)\s*:?\s*$/i.test(t)) return t.replace(/^\s*\[[^\]]{0,10}\]\s*/, (s) => s).slice(0, 80);
    const lines = String(body || '').replace(/\r/g, '').split('\n').map((x) => x.trim()).filter(Boolean);
    const line = lines.find((x) => !GREET.test(x) && x.length >= 4) || lines[0] || '';
    return line.length > 80 ? line.slice(0, 78) + '…' : line;
  }

  // 'YYYY-MM-DD' → { label: 'D-3' | '오늘' | 'D+2', cls: 'soon' | 'today' | 'over' | '' }
  function dday(due, now) {
    if (!due) return null;
    const [y, mo, d] = due.split('-').map(Number);
    const diff = Math.round((new Date(y, mo - 1, d) - day0(now || new Date())) / 86400000);
    if (diff === 0) return { label: '오늘', cls: 'today', diff };
    if (diff < 0) return { label: `D+${-diff}`, cls: 'over', diff };
    return { label: `D-${diff}`, cls: diff <= 3 ? 'soon' : '', diff };
  }

  const api = { parseDue, parseDueInfo, suggestTitle, dday, learn, useModel, learnedWords, _candidates: candidates, _findAll: findAll, _features: featuresOf };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DueDate = api;
})(typeof window !== 'undefined' ? window : globalThis);
