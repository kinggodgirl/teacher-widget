// 폰 화면의 계산 (화면 없이). PC 위젯과 같은 규칙이라 PC 쪽을 고치면 여기도 함께 고쳐야 합니다. 시험: test/phone-rules.test.js
// - group: 할 일 날짜 묶음 (PC src/todo-order.js)
// - matchCell·forecast: 시간표 칸마다 몇 차시를 할 차례인지 (PC src/progress.js)
// - withMarks: 폰에서 누른 ○△✕를 PC가 반영하기 전에 미리 넣어 보기 (PC src/progress.js mark)
(function (root) {
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const day = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  // ---------- 할 일 묶음 ----------
  const GROUPS = [['fav', '★ 자주 하는 일'], ['over', '지난 일'], ['today', '오늘'], ['week', '이번 주'], ['next', '다음 주'], ['later', '나중'], ['none', '날짜 없음']];
  function group(x, now = new Date()) {
    if (x.fav) return 'fav';
    if (!x.due) return 'none';
    const today = ymd(now);
    if (x.due < today) return 'over';
    if (x.due === today) return 'today';
    const sunday = (n) => ymd(day(now, ((7 - now.getDay()) % 7) + n));
    return x.due <= sunday(0) ? 'week' : x.due <= sunday(7) ? 'next' : 'later';
  }

  // ---------- 시간표 칸 ↔ 진도 반 ----------
  function classKey(text) {
    const s = String(text || '');
    let m = s.match(/(\d+)\s*(?:-|학년|\.|_)\s*(\d+)/);
    if (m) return `${Number(m[1])}-${Number(m[2])}`;
    m = s.match(/(\d+)\s*반/);
    return m ? String(Number(m[1])) : '';
  }
  const sameClass = (a, b) => !!a && !!b && (a === b || ((!a.includes('-') || !b.includes('-')) && a.split('-').pop() === b.split('-').pop()));
  const norm = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();
  // 한 칸에 든 반들. "1-3 국어 / 1-4 국어"처럼 여럿일 수 있음. 진도 목록에 없는 반은 빠짐
  function matchCell(text, classes) {
    const out = [];
    for (const seg of String(text || '').split(/\s*[/,]\s*/).filter(Boolean)) {
      const key = classKey(seg);
      let c = classes.filter((x) => (key ? sameClass(classKey(x.name), key) : norm(x.name) && norm(seg).includes(norm(x.name))));
      if (c.length > 1) {
        const subj = c.filter((x) => x.subject && norm(seg).includes(norm(x.subject)));
        if (subj.length) c = subj;
        const exact = c.filter((x) => classKey(x.name) === key);
        if (exact.length) c = exact;
      }
      if (c[0]) out.push(c[0]);
    }
    return out;
  }

  // ---------- 차시 예정 ----------
  const nextIdx = (c) => c.lessons.findIndex((l) => !l.done);
  // c 에 폰의 표시 [{ slot, mark }] 를 차례로 넣은 새 반
  function withMarks(c, list) {
    if (!list.length) return c;
    const lessons = c.lessons.map((l) => ({ ...l }));
    const marks = { ...(c.marks || {}) };
    for (const { slot, mark } of list) {
      const old = marks[slot];
      if ((old ? old.k : '') === mark) continue;
      if (old && old.k === 'O' && lessons[old.i]) { lessons[old.i].done = false; delete lessons[old.i].date; }
      delete marks[slot];
      const i = lessons.findIndex((l) => !l.done);
      if (mark === 'X') marks[slot] = { k: 'X' };
      else if (mark && i >= 0) {
        marks[slot] = { k: mark, i };
        if (mark === 'O') Object.assign(lessons[i], { done: true, date: slot.slice(0, 10) });
      }
    }
    return { ...c, lessons, marks, next: lessons.findIndex((l) => !l.done) };
  }
  // 날짜 범위의 수업 칸마다 { slot, d, p, cls, kind, idx }. 같은 반이 여러 번이면 차례로 다음 차시
  // kind: done ○ · part △ · skip ✕ · miss 안 적음 · past 진도 적기 전의 지난 수업 · plan 할 차시 · end 모두 끝
  function forecast(tt, classes, from, days, now = new Date()) {
    const ptr = new Map();
    const out = [];
    for (let k = 0; k < days; k++) {
      const date = day(from, k); const d = date.getDay();
      if (d < 1 || d > (tt.showSat ? 6 : 5)) continue;
      const slots = tt.times.map((t, p) => ({ t, p })).sort((a, b) => String(a.t[0]).padStart(5, '0').localeCompare(String(b.t[0]).padStart(5, '0')));
      for (const { t, p } of slots) {
        const slot = `${ymd(date)}#${p}`;
        for (const cls of matchCell(tt.cells[`${d}-${p}`], classes)) {
          const row = { slot, d, p, cls };
          out.push(row);
          const m = (cls.marks || {})[slot];
          if (m) { Object.assign(row, { kind: { O: 'done', T: 'part', X: 'skip' }[m.k], idx: m.i }); continue; }
          const [hh, mm] = String(t[1]).split(':').map(Number);
          if (new Date(date.getFullYear(), date.getMonth(), date.getDate(), hh, mm) <= now) {
            const track = cls.lessons.reduce((a, l) => (l.done && l.date && (!a || l.date < a) ? l.date : a), '');
            row.kind = track && ymd(date) >= track ? 'miss' : 'past';
            continue;
          }
          if (!ptr.has(cls)) ptr.set(cls, nextIdx(cls));
          const i = ptr.get(cls);
          if (i < 0) { row.kind = 'end'; continue; }
          Object.assign(row, { kind: 'plan', idx: i });
          ptr.set(cls, cls.lessons.findIndex((l, j) => j > i && !l.done));
        }
      }
    }
    return out;
  }
  // 시간표가 보여 주는 주의 월요일 (일요일이면 다음 날부터)
  const weekStart = (now = new Date()) => day(now, 1 - now.getDay());
  // 시간표 칸에 붙일 짧은 말
  const cellText = (r) => ({ plan: `${r.idx + 1}차시`, done: `○ ${r.idx + 1}차시`, part: `△ ${r.idx + 1}차시`, end: '끝', miss: '안 적음', skip: '✕ 못 나감' }[r.kind] || '');

  const api = { GROUPS, group, matchCell, withMarks, forecast, weekStart, cellText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TWRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
