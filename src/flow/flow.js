// 후속 할 일과 업무 흐름 (화면 없이 계산만. 화면은 flow-ui.js, 체크 뒤 칸은 coolmsg/after-done.js)
// - 할 일의 next(글)·nextDue(날짜, 없으면 끝낸 날): 미리 적어 둔 다음 할 일. 앞의 일을 체크하면 그때 새 할 일로 나옵니다.
// - 새로 나온 일의 prev = 앞의 할 일 번호(id). 이것만 따라가면 '안내문 작성 → 결재 → 발송' 흐름이 됩니다.
// - 체크를 풀면 저절로 나왔던 일(auto)은 손대지 않았을 때만 다시 들어갑니다. 그러려고 나온 글을 nextUsed 에 남겨 둡니다.
// - 이어 적은 일의 sug = { shown: [{ t, w }](그때 보인 추천), pick(고른 추천의 글) }. 미리 적어 둔 동안에는 앞의 일의 nextSug.
//   추천 규칙(suggest.js)을 선생님과 함께 고칠 때 보려고 남기는 기록이고, '추천 기록'을 켜야만 내보냅니다.
// - 클로드가 제안한 순서에서 골랐으면 그 뒤에 남은 일이 plan([{ text, due? }])으로 따라가, 다시 묻지 않아도 추천에 나옵니다. 미리 적어 둔 동안에는 nextPlan.
// - 품의는 미리 적지 않아도 다음 단계가 나옵니다(pumui.js). 나온 뒤에는 앞의 일에 pumUsed 가 남아 두 번 나오지 않습니다.
// - 체크는 오늘 화면·할 일·달력·폰 어디서든 할 수 있어서, 목록을 그릴 때마다(renderer.js renderList) settle 로 맞춥니다.
(function (root) {
  const tag = () => (typeof module !== 'undefined' && module.exports ? require('../todo-tag') : root.TodoTag);
  const pumui = () => (typeof module !== 'undefined' && module.exports ? require('./pumui') : root.Pumui);
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const line = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  // 기다리는 일을 확인할 날: 사흘 뒤, 주말이면 월요일
  function checkDay(now = new Date()) {
    const d = new Date(now); d.setDate(d.getDate() + 3);
    if (d.getDay() === 6) d.setDate(d.getDate() + 2);
    if (d.getDay() === 0) d.setDate(d.getDate() + 1);
    return ymd(d);
  }

  // 앞의 일 번호 바로 다음 번호. 두 PC가 폰의 같은 체크를 함께 받아도 번호가 같아 하나로 합쳐집니다.
  function nextId(list, id) {
    const used = new Set(list.map((x) => x.id));
    let n = typeof id === 'number' ? id + 1 : Date.now();
    while (used.has(n)) n++;
    return n;
  }
  function make(list, parent, text, due, now = new Date()) {
    const t = now.getTime();
    return { id: nextId(list, parent.id), text: tag().add(line(text).slice(0, 290)), done: false, ...(due ? { due } : {}), prev: parent.id, at: t, ord: t };
  }
  const childrenOf = (list, id) => list.filter((x) => x.prev === id);
  const parentOf = (list, x) => (x.prev == null ? null : list.find((p) => p.id === x.prev && p !== x) || null);

  // 방금 체크한 품의의 다음 단계. 예전에 끝내 둔 품의에서는 나오지 않게 오늘 끝낸 것만 봄 (doneAt 은 조금 뒤 gtd.js 가 적음)
  function pumStep(list, p, now) {
    if (p.pumUsed || p.nextUsed || (p.doneAt != null && ymd(new Date(p.doneAt)) !== ymd(now))) return null;
    if (!p.fav && childrenOf(list, p.id).length) return null; // 직접 이어 적었으면 그것만
    return pumui().after(p);
  }
  const untouched = (c) => !c.done && !c.next && !c.nextUsed && !c.pumUsed;

  // 끝낸 일의 '미리 적은 다음 할 일'을 꺼내고, 체크를 푼 일의 것은 다시 넣기. 바뀌면 changed: true
  function settle(list, now = new Date()) {
    let out = list;
    let changed = false;
    for (const p of list) {
      if (p.done && p.next) {
        const child = make(out, p, p.next, p.nextDue || ymd(now), now);
        child.auto = true;
        if (p.nextSug) child.sug = p.nextSug;
        if (p.nextPlan?.length) child.plan = p.nextPlan;
        out = [...out, child];
        p.nextUsed = child.text; delete p.next;
        changed = true;
      } else if (p.done) {
        const step = pumStep(out, p, now);
        if (!step) continue;
        const child = Object.assign(make(out, p, step.text, step.gtd ? checkDay(now) : ymd(now), now), step, { auto: true });
        out = [...out, child];
        p.pumUsed = child.text;
        changed = true;
      } else if (p.pumUsed) {
        const c = out.find((x) => x.prev === p.id && x.auto);
        if (c && untouched(c) && c.text === p.pumUsed && c.gtd === pumui().after(p)?.gtd) out = out.filter((x) => x !== c);
        else if (c) delete c.auto;
        delete p.pumUsed;
        changed = true;
      } else if (p.nextUsed) {
        const c = out.find((x) => x.prev === p.id && x.auto);
        if (c && untouched(c) && !c.gtd && c.text === line(p.nextUsed)) {
          out = out.filter((x) => x !== c);
          if (!p.next) p.next = p.nextUsed;
        } else if (c) delete c.auto;
        delete p.nextUsed;
        changed = true;
      }
    }
    return { list: out, changed };
  }
  // ★ 자주 하는 일의 체크가 다음 날 저절로 풀릴 때: 나온 일은 그대로 두고, 다음번에 또 나오게
  function rearm(list, p) {
    if (!p.nextUsed && !p.pumUsed) return;
    for (const c of childrenOf(list, p.id)) delete c.auto;
    delete p.pumUsed;
    if (!p.nextUsed) return;
    if (!p.next) p.next = p.nextUsed;
    delete p.nextUsed; delete p.nextDue;
  }

  // ---------- 흐름으로 묶기 ----------
  // [{ items: [{ item, depth }], linked }]. from(시각)이 있으면 그 뒤에 끝냈거나 아직 남은 일이 든 흐름만
  function flows(list, from = null) {
    const ids = new Set(list.map((x) => x.id));
    const kids = new Map();
    for (const x of list) if (x.prev != null && ids.has(x.prev)) { if (!kids.has(x.prev)) kids.set(x.prev, []); kids.get(x.prev).push(x); }
    const out = [];
    for (const r of list) {
      if (r.prev != null && ids.has(r.prev)) continue;
      const items = [];
      const walk = (x, depth) => {
        items.push({ item: x, depth });
        for (const c of (kids.get(x.id) || []).sort((a, b) => (a.at || 0) - (b.at || 0))) walk(c, depth + 1);
      };
      walk(r, 0);
      if (from != null && !items.some(({ item: x }) => !x.done || (x.doneAt || 0) >= from)) continue;
      out.push({ items, linked: items.length > 1 || !!r.next });
    }
    return out;
  }

  // ---------- 외부 AI에 줄 글 ----------
  // 할 일 글·날짜·상태만 씁니다. 쪽지 본문(note·src)·보낸 사람(from)·파일 경로(links)는 절대 넣지 않습니다.
  const born = (x) => x.at || (typeof x.id !== 'number' ? 0 : x.id > 1e14 ? x.id / 1000 : x.id > 1e12 ? x.id : 0);
  function describe(x, opts = {}) {
    const bits = [];
    if (x.done) bits.push(x.doneAt ? `완료 ${ymd(new Date(x.doneAt))}` : '완료, 날짜 모름');
    else if (x.gtd === 'wait') bits.push(opts.who && x.who ? `${line(x.who)}의 답을 기다리는 중` : '남의 답을 기다리는 중');
    else if (x.gtd === 'some') bits.push('언젠가 할 일');
    else bits.push('진행 전');
    const b = born(x);
    if (b) bits.push(`적은 날 ${ymd(new Date(b))}`);
    if (x.due) bits.push(`${x.gtd === 'wait' ? '확인할 날' : '마감'} ${x.due}`);
    if (x.fav) bits.push('자주 하는 일');
    return `${line(x.text)} (${bits.join(', ')})`;
  }
  // 이어 적을 때 추천을 어떻게 썼는지. 앞의 일이나 그 일을 뺐으면 함께 빠짐
  function sugLines(list, items, skip) {
    const out = [];
    for (const x of items) {
      const p = parentOf(list, x);
      if (!x.sug || !p || skip.has(x.id) || skip.has(p.id)) continue;
      const { pick, shown = [] } = x.sug;
      const kind = (t) => shown.find((s) => s.t === t)?.w || '추천';
      const rest = shown.filter((s) => s.t !== pick).map((s) => `${line(s.t)}[${s.w}]`).join(', ');
      const how = !pick ? `직접 적음 "${line(x.text)}"` : tag().strip(line(x.text)) === tag().strip(line(pick)) ? `추천을 고름 "${line(pick)}"[${kind(pick)}]` : `추천을 고쳐 넣음 "${line(pick)}"[${kind(pick)}] → "${line(x.text)}"`;
      out.push(`- "${line(p.text)}" 다음: ${how}. ${rest ? `안 고른 추천: ${rest}` : pick ? '다른 추천 없음' : '추천 없었음'}`);
    }
    return out;
  }
  // opts: { from, now, skip: 뺄 번호 Set, who: 기다리는 사람 이름 넣기, sug: 추천 기록 넣기 }
  function toText(list, opts = {}) {
    const now = opts.now || new Date();
    const skip = opts.skip || new Set();
    const linked = []; const ended = []; const open = []; const sugs = [];
    for (const f of flows(list, opts.from)) {
      if (f.items.every(({ item }) => skip.has(item.id))) continue;
      if (opts.sug) sugs.push(...sugLines(list, f.items.map(({ item }) => item), skip));
      if (!f.linked) { (f.items[0].item.done ? ended : open).push(`- ${describe(f.items[0].item, opts)}`); continue; }
      const rows = [];
      for (const { item, depth } of f.items) {
        const off = skip.has(item.id);
        rows.push(`${'  '.repeat(depth)}- ${off ? '(뺀 단계)' : describe(item, opts)}`);
        if (item.next && !off) rows.push(`${'  '.repeat(depth + 1)}- ${line(item.next)} (앞의 일을 끝내면 할 일${item.nextDue ? `, 마감 ${item.nextDue}` : ''})`);
      }
      linked.push(rows.join('\n'));
    }
    const part = (title, rows, gap = '\n') => (rows.length ? `\n## ${title}\n\n${rows.join(gap)}\n` : '');
    const body = part('이어진 일', linked, '\n\n') + part('다음 할 일을 적지 않고 끝낸 일', ended) + part('이어진 일 없이 남은 일', open)
      + part('다음 할 일 추천 기록', sugs);
    const period = opts.from != null ? `${ymd(new Date(opts.from))}부터 ${ymd(now)}까지` : `${ymd(now)}까지 전체`;
    return `# 업무 흐름 기록 (${period})

나는 교사이고, 아래는 내 할 일 기록이야. 안쪽으로 들어간 줄은 바로 앞의 일을 끝낸 뒤 이어서 한 일이야.
이 기록을 보고 내 업무 흐름을 함께 점검해 줘.

1. 빠진 단계가 있어 보이는 흐름 (예: 결재는 받았는데 안내가 없음)
2. 오래 걸리거나 마감을 넘긴 곳
3. 되풀이되어서 순서를 정해 두면 좋을 일
${sugs.length ? '4. 맨 아래 추천 기록을 보고, 추천 규칙에서 고칠 점 (쪽지: 쪽지 글에서 찾음, 전에: 전에 이어 적은 일, 보통: 흔한 순서)\n' : ''}
기록에 없는 것은 짐작이라고 밝히고, 확인이 필요하면 나에게 물어봐 줘.
${body || '\n(고른 기간에 넣을 일이 없어요.)\n'}`;
  }

  const api = { settle, checkDay, rearm, make, childrenOf, parentOf, flows, toText, describe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Flow = api;
})(typeof window !== 'undefined' ? window : globalThis);
