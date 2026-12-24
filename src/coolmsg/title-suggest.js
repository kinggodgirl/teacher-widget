// 쪽지를 할 일로 만들 때 제목 추천 (화면 없이 계산만). 이 PC 안에서 글의 규칙과 배운 것으로만 찾고, 글을 밖으로 보내지 않습니다.
// - 전에: 비슷한 쪽지에 선생님이 직접 적었던 제목
// - 제목: 쪽지 제목에서 인사·'안내' 같은 말을 뺀 것. 제목에 할 일이 없으면 본문에서 부탁한 일을 붙임
// - 본문: 본문에서 부탁한 일 ('실적 제출'). 제목이 '안녕하세요…'처럼 문장일 때 씀
// - 원래: 쪽지 제목 그대로
// 고치면 배웁니다(learn, data.json 의 titleModel). 처음에는 규칙 점수만으로 고릅니다.
//   { n: 배운 횟수, kinds: { 제목·합침·본문·짧게·원래: 점수 }, tail: '제출' 대신 '제출하기'로 적은 정도, pairs: [{ k: 쪽지 제목, t: 적은 제목 }], boot: 이미 만든 할 일로 배웠음 }
(function (root) {
  const node = typeof module === 'object' && module.exports;
  const DD = node ? require('./duedate') : root.DueDate;
  const FS = node ? require('../flow/suggest') : root.FlowSuggest;
  const MAX = 3; // 맨 위 하나는 칸에 채우고 나머지를 단추로
  const BASE = { 제목: 10, 합침: 8, 본문: 7, 짧게: 5, 원래: 3 };
  const WHY = { 합침: '제목', 짧게: '제목' }; // 화면에는 묶어서
  const K_MAX = 8, MAX_PAIRS = 300, LIKE = 0.7;

  const one = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const VERB_RE = new RegExp(`(?:${FS.VERB})(?!\\s*(?:된|한|할|용|자|처|물|란|기한|기간|일정|방법|양식)|[서표지문실함])`);
  const TAIL_RE = new RegExp(`(?:${FS.VERB})$`);

  // ---------- 쪽지 제목 다듬기 ----------
  const TAG = /^\s*(?:re|fw|fwd|전달|회신)\s*[:：]\s*|^\s*[[【<(][^\])】>]{0,16}[\])】>]\s*/i;
  const EXTRA = /\s*[[(【<][^\])】>]*(?:안내|요청|필독|긴급|중요|재송|수정본|까지|마감|\d\s*[/.]\s*\d)[^\])】>]*[\])】>]/g;
  const END = /\s*(?:관련|에\s*대한|에\s*관한)?\s*(?:(?:재|추가|긴급)?\s*(?:안내|알림|공지|요청|부탁|협조|독려|전달\s*사항)(?:\s*의)?(?:\s*(?:건|사항|말씀|드립니다|드려요|드릴게요|합니다|입니다))*|의?\s*건|관련)\s*[.!~]*$/;
  const SENTENCE = /(?:니다|세요|셔요|까요|에요|예요|어요|아요|십시오|시오|드려요|습니까|[,…])[\s.!~?^]*$|\.{2,}$/;
  const GREETING = /^(?:안녕|수고|선생님|샘들|쌤들|교직원|여러분|죄송|감사|좋은\s|즐거운\s|행복한\s)/;
  function tidy(title) {
    let v = one(title).replace(/^(?:선생님(?:들)?|샘들|쌤들)\s*[~,!.]+\s*/, '');
    for (let i = 0; i < 3; i++) { // '[교무부] (긴급) …'. 학년·반을 적은 꼬리표는 남김
      const m = TAG.exec(v);
      if (!m || /\d\s*(?:학년|반)/.test(m[0])) break;
      v = v.slice(m[0].length);
    }
    v = v.replace(EXTRA, ' ');
    for (let i = 0; i < 3; i++) { const w = v.replace(END, ''); if (w === v) break; v = w; }
    return one(v.replace(/[\s.,!~:;·\-]+$/, ''));
  }
  const vague = (title, topic) => topic.length < 2 || GREETING.test(topic) || SENTENCE.test(topic) || /\.{2,}$|…$/.test(one(title));

  // ---------- 후보 ----------
  function rules(title, body) {
    const raw = one(title);
    const text = String(body || '').replace(/\r/g, '');
    const topic = tidy(raw);
    const blur = vague(raw, topic);
    // 제목이 본문 첫 줄을 옮긴 것이면 같은 말을 두 번 보지 않게
    const src = blur && raw && !one(text).startsWith(raw.replace(/[.…]+$/, '')) ? `${raw}\n${text}` : text;
    const acts = FS._actions(src, new Date()).filter((a) => a.noun.length || !/^(?:확인|안내|공지|참석|참여|진행|실시|준비)$/.test(a.verb));
    const out = [];
    const add = (kind, t) => { const v = one(t).slice(0, 80); if (v.length >= 2) out.push({ kind, text: v }); };
    if (!blur) {
      const bare = FS.noWhen(topic); // 날짜는 마감 칸에 따로 나오므로 할 일 제목에서는 뺌
      if (VERB_RE.test(topic)) add('제목', bare.length >= 2 ? bare : topic);
      else {
        const a = acts.find((x) => !/^(?:안내|공지)$/.test(x.verb));
        // 본문에서 부탁한 것이 제목과 다른 물건이면 붙이지 않음 ('근무조 편성' + '희망일을 적어서')
        const thing = a && a.noun.filter((w) => !/(?:에게|께|으로|로)$/.test(w)).at(-1);
        const about = a && (!thing || (thing.length >= 2 && topic.includes(thing.slice(0, 2))));
        if (about && topic.length <= 40) add('합침', `${bare.length >= 2 ? bare : topic} ${a.verb}`);
        add('짧게', topic);
      }
    }
    for (const a of acts.slice(0, 2)) if (a.noun.length) add('본문', `${a.noun.join(' ')} ${a.verb}`);
    add('원래', DD.suggestTitle(title, text));
    return out;
  }

  // ---------- 전에 적은 제목 ----------
  const MONTH = /\d{1,2}(?=\s*월(?!\s*\d))/;
  const keyOf = (title) => FS.squash(tidy(title));
  function before(title, model) {
    if (!model?.pairs?.length || vague(title, tidy(title))) return null; // '안녕하세요'끼리는 비슷한 쪽지가 아님
    const me = keyOf(title);
    let best = null;
    for (const p of model.pairs) { // 최근 것부터
      const s = FS.similar(me, p.k);
      if (s >= LIKE && (!best || s > best.s)) best = { s, p };
    }
    if (!best) return null;
    // '11월 급식 점검'으로 적었던 것을 12월 쪽지에는 12월로. 다른 날짜는 뺌
    const mon = MONTH.exec(title);
    const t = FS.noWhen(best.p.t);
    return one(mon ? t.replace(MONTH, mon[0]) : t);
  }

  const styled = (t, model) => ((model?.tail || 0) >= 2 && TAIL_RE.test(t) ? `${t}하기` : t);
  function ranked(title, body, model) {
    const seen = new Set();
    const list = rules(title, body).map((c, i) => ({ ...c, i, score: BASE[c.kind] + (model?.kinds?.[c.kind] || 0) }))
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .map(({ kind, text }) => ({ kind, text: kind === '원래' ? text : styled(text, model) }));
    const old = before(title, model);
    if (old && old.length >= 2) list.unshift({ kind: '전에', text: old });
    return list.filter(({ text }) => { const k = text.replace(/\s/g, ''); return !seen.has(k) && seen.add(k); });
  }

  // 돌려주는 값: [{ text, why: '전에'|'제목'|'본문'|'원래' }] 첫째가 칸에 채울 것. 원래 제목은 늘 남겨 둠
  function suggest(title, body, model) {
    const text = String(body || '').trim();
    if (!one(title) && !text.includes('\n') && text.length <= 40) return text ? [{ text, why: '원래' }] : []; // 직접 고른 짧은 글은 그대로
    const all = ranked(title, text, model);
    const top = all.slice(0, MAX);
    const raw = all.find((c) => c.kind === '원래');
    if (raw && !top.includes(raw)) top.push(raw);
    return top.map((c) => ({ text: c.text, why: WHY[c.kind] || c.kind }));
  }

  // ---------- 고치면 배우기 ----------
  // chosen: 선생님이 정한 제목. 추천과 같으면 배울 것이 없음
  function learn(old, title, body, chosen) {
    const want = one(chosen).slice(0, 80);
    const model = { ...old, n: old?.n || 0, kinds: { ...(old && old.kinds) }, pairs: [...((old && old.pairs) || [])] };
    const list = ranked(title, body, model);
    const top = list[0];
    if (!want || !one(title) || !top || top.text === want) return { model: old, learned: false };
    const same = (a, b) => a.replace(/\s/g, '') === b.replace(/\s/g, '');
    const stem = (t) => t.replace(/\s*하기$/, '');
    if (same(stem(top.text), stem(want))) { // 끝말만 다름: '제출' ↔ '제출하기'
      const longer = /하기$/.test(want);
      if (longer !== /하기$/.test(top.text)) model.tail = Math.max(-3, Math.min(4, (model.tail || 0) + (longer ? 1 : -1)));
    } else {
      const good = list.find((c) => c.kind !== '전에' && same(stem(c.text), stem(want)));
      const bump = (k, d) => { const v = Math.max(-K_MAX, Math.min(K_MAX, (model.kinds[k] || 0) + d)); if (v) model.kinds[k] = v; else delete model.kinds[k]; };
      if (good) { bump(good.kind, 1); if (top.kind !== '전에') bump(top.kind, -1); }
      const k = keyOf(title);
      if (k.length >= 2 && !vague(title, tidy(title))) model.pairs = [{ k, t: want }, ...model.pairs.filter((p) => p.k !== k)].slice(0, MAX_PAIRS);
    }
    model.n++;
    return { model, learned: true };
  }

  // 처음 한 번: 이미 쪽지로 만든 할 일에서, 예전 추천(쪽지 제목)을 직접 고쳐 적었던 것으로 미리 배움
  function boot(list) {
    let model = { n: 0, boot: 1 };
    for (const x of list || []) {
      const t = x && x.msgKey && x.src && typeof x.src.t === 'string' ? x.src.t : '';
      const nl = t.indexOf('\n');
      if (nl < 1) continue;
      const title = t.slice(0, nl), body = t.slice(nl + 1);
      if (one(x.text) === one(DD.suggestTitle(title, body))) continue; // 그대로 넣은 것은 골랐다고 볼 수 없음
      model = learn(model, title, body, x.text).model;
    }
    return model;
  }

  const api = { suggest, learn, boot, _tidy: tidy };
  if (node) module.exports = api;
  else root.TitleSuggest = api;
})(typeof window !== 'undefined' ? window : globalThis);
