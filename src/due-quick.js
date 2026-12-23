// 자주 쓰는 마감일 단추: 오늘 · 내일 · 이번 주/다음 주 + 월~금 · 없음 · 📅(직접)
// 위젯(할 일 추가 칸, 📅 배지)과 빠른 추가 창(coolmsg/quickadd.html)이 함께 씁니다.
(function (root) {
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

  function today(now) { return ymd(day0(now || new Date())); }
  function tomorrow(now) { return ymd(addDays(day0(now || new Date()), 1)); }
  // 주는 월요일부터. week 0 = 이번 주, 1 = 다음 주. wd 1(월)~5(금)
  function weekday(week, wd, now) {
    const t = day0(now || new Date());
    const mon = addDays(t, -((t.getDay() + 6) % 7));
    return ymd(addDays(mon, week * 7 + (wd - 1)));
  }
  // 'YYYY-MM-DD' → '12/19 (금)'
  function label(v) {
    if (!v) return '마감 없음';
    const d = parse(v);
    return `${d.getMonth() + 1}/${d.getDate()} (${DAYS[d.getDay()]})`;
  }
  // 그 날짜가 이번 주(0)/다음 주(1)/그 밖(-1)
  function weekOf(v, now) {
    if (!v) return -1;
    const t = day0(now || new Date());
    const mon = addDays(t, -((t.getDay() + 6) % 7));
    const diff = Math.round((parse(v) - mon) / 86400000);
    return diff >= 0 && diff < 7 ? 0 : diff >= 7 && diff < 14 ? 1 : -1;
  }

  // 단추 줄 만들기. opts: { value, onPick(v|null), none: true, custom: true, event: false(일정 날짜면 '마감·까지'를 안 씀) }
  // 돌려주는 요소에 .set(v) 가 붙어 있어 밖에서 값을 바꿀 수 있습니다.
  function build(opts = {}) {
    let value = opts.value || null;
    const now = () => new Date();
    // 주말이면 이번 주 평일은 다 지났으니 다음 주를 먼저 보여 줌
    let week = weekOf(value, now()) === 1 || [0, 6].includes(now().getDay()) ? 1 : 0;
    const box = document.createElement('div');
    box.className = 'dq';
    // 단추를 눌러도 입력 칸의 포커스를 뺏지 않게
    box.addEventListener('mousedown', (e) => { if (e.target.tagName === 'BUTTON') e.preventDefault(); });
    const btn = (text, cls, title, onClick) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = cls; b.textContent = text;
      if (title) b.title = title;
      b.addEventListener('click', onClick);
      box.append(b);
      return b;
    };
    const pick = (v) => { value = v; draw(); opts.onPick && opts.onPick(v); };

    const bToday = btn('오늘', 'dq-b', '', () => pick(today()));
    const bTom = btn('내일', 'dq-b', '', () => pick(tomorrow()));
    const bWeek = btn('', 'dq-b dq-wk', '이번 주 ↔ 다음 주', () => { week = 1 - week; draw(); });
    const bDays = [1, 2, 3, 4, 5].map((wd) => btn(DAYS[wd], 'dq-b dq-d', '', () => pick(weekday(week, wd))));
    const bNone = opts.none === false ? null : btn('없음', 'dq-b dq-none', '마감 없음', () => pick(null));
    let bCustom = null;
    if (opts.custom !== false) {
      bCustom = btn('📅', 'dq-b dq-cal', '날짜 직접 고르기', () => {
        const inp = document.createElement('input');
        inp.type = 'date'; inp.className = 'dq-date'; inp.value = value || '';
        bCustom.replaceWith(inp);
        inp.focus(); try { inp.showPicker(); } catch {}
        let fin = false;
        const done = () => { if (fin) return; fin = true; inp.replaceWith(bCustom); if (inp.value && inp.value !== value) pick(inp.value); };
        inp.addEventListener('change', done);
        inp.addEventListener('blur', done);
        inp.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(); } });
      });
    }

    function draw() {
      const n = now(), t = today(n);
      bToday.classList.toggle('on', value === t);
      bTom.classList.toggle('on', value === tomorrow(n));
      bWeek.textContent = week ? '다음 주' : '이번 주';
      bWeek.classList.toggle('next', week === 1);
      bDays.forEach((b, i) => {
        const v = weekday(week, i + 1, n);
        b.disabled = v < t; // 이번 주에서 이미 지난 요일
        b.classList.toggle('on', value === v && value !== t && value !== tomorrow(n));
        b.title = `${week ? '다음 주' : '이번 주'} ${label(v)}${opts.event ? '' : '까지'}`;
      });
      if (bNone) bNone.classList.toggle('on', !value);
      if (bCustom) {
        const other = value && weekOf(value, n) === -1 && value !== t && value !== tomorrow(n);
        bCustom.classList.toggle('on', !!other);
        bCustom.textContent = other ? `📅 ${label(value).replace(/ \(.\)$/, '')}` : '📅';
      }
      box.title = value ? `${opts.event ? '날짜' : '마감'} ${label(value)}` : '마감 없음';
    }
    box.set = (v) => { value = v || null; if (weekOf(value, now()) >= 0) week = weekOf(value, now()); draw(); };
    box.get = () => value;
    draw();
    return box;
  }

  const api = { build, today, tomorrow, weekday, label, weekOf };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DueQuick = api;
})(typeof window !== 'undefined' ? window : globalThis);
