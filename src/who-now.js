// 지금 수업 중인지 (쪽지 자세히 창의 보낸 사람 옆). 컴시간에서 내 시간표를 받을 때 함께 온 전교 시간표로 계산합니다 (comci.js).
// 출장·조퇴는 알 수 없습니다. 주말·휴업일이거나, 오늘 받은 시간표가 아니거나, 이름이 하나로 정해지지 않으면 아무것도 보이지 않습니다.
(function (root) {
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  const nameOf = (s) => (String(s || '').match(/^[가-힣]{2,4}/) || [''])[0];
  // 컴시간은 이름 끝을 '김가*'처럼 가리기도 함
  const same = (listed, who) => listed === who || (/\*/.test(listed) && listed.length === who.length && [...listed].every((c, i) => c === '*' || c === who[i]));

  /** board: { names, cells: [{ '요일-교시(0부터)': '2-3' }], at }, times: [[시작, 끝]] → { text, now } 또는 null */
  function statusOf(board, who, times, now = new Date()) {
    const name = nameOf(who);
    if (!board || !name || new Date(board.at).toDateString() !== now.toDateString()) return null;
    const hits = board.names.map((n, i) => (i && n && same(n, name) ? i : 0)).filter(Boolean);
    if (hits.length !== 1) return null;
    const cells = board.cells[hits[0]] || {}, day = now.getDay(), m = now.getHours() * 60 + now.getMinutes();
    if (!Object.keys(cells).length || !times.length || m < toMin(times[0][0]) - 60 || m >= toMin(times[times.length - 1][1])) return null;
    for (let i = 0; i < times.length; i++) {
      const cls = cells[`${day}-${i}`];
      if (!cls || m >= toMin(times[i][1])) continue;
      if (m < toMin(times[i][0])) return { now: false, text: `지금 수업 없음, ${i + 1}교시(${times[i][0]})부터 수업` };
      return { now: true, text: `수업 중(${cls}), ${times[i][1]}까지${cells[`${day}-${i + 1}`] ? `. ${i + 2}교시도 수업` : ''}` };
    }
    return { now: false, text: '오늘 남은 수업 없음' };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { statusOf }; return; }

  // 오늘이 쉬는 날인지 (나이스 학사일정). 하루 한 번만 받고, 못 받으면 쉬는 날이 아닌 것으로 봄
  let off = null; // { day, wait }
  function dayOff() {
    const day = root.TW.compact(new Date()), s = state.settings;
    if (off?.day === day) return off.wait;
    const wait = !s.neisSchool ? Promise.resolve(false) : root.api.neis.schedule(s.neisSchool, day, day, s.neisKey || '')
      .then((r) => { if (!r.ok) off = null; return (r.data || []).some((e) => e.date === day && (/휴업|공휴|휴일/.test(e.kind || '') || /(?:방학|공휴일|대체휴일|재량휴업일?)$/.test(e.name || ''))); })
      .catch(() => { off = null; return false; });
    off = { day, wait };
    return wait;
  }
  // 쿨메신저에 같은 이름이 둘 이상이면 누구인지 몰라 보이지 않음
  let twins = null;
  const sameNames = () => (twins ||= root.api.coolPeople().then((r) => {
    if (!r.ok) { twins = null; return new Set(); }
    const n = r.people.map((p) => p.name);
    return new Set(n.filter((x, i) => n.indexOf(x) !== i));
  }).catch(() => { twins = null; return new Set(); }));
  /** 이름 → statusOf 의 답을 주는 함수 (사람 목록처럼 여러 명을 볼 때) */
  async function look() {
    const [board, rest, dup] = await Promise.all([root.api.comciBoard(), dayOff(), sameNames()]);
    return (who) => (rest || dup.has(nameOf(who)) ? null : statusOf(board, who, state.settings.times || []));
  }
  async function show(at, who) {
    try {
      const r = (await look())(who);
      if (!r || !at.isConnected) return;
      at.textContent = r.text; at.classList.toggle('on', r.now);
      at.title = '컴시간 시간표로 계산했어요. 출장이나 조퇴는 알 수 없어요.';
    } catch (e) { console.error('수업 여부를 알 수 없음:', e); }
  }
  root.WhoNow = { show, look, statusOf };
})(typeof window !== 'undefined' ? window : globalThis);
