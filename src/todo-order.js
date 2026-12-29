// 할 일 순서 규칙 (화면 없이 계산만. 할 일 탭·오늘 화면이 함께 씀)
// - ★ 자주 하는 일이 맨 위, 그다음 마감 빠른 순, 마감 없는 일은 맨 뒤.
// - 마감이 같은 일끼리는 적은 순서. 끌어서 옮긴 일은 그 자리의 순번(ord)을 따릅니다.
// - 마감이 같으면 품의(제목에 '품의')끼리 먼저 모으고, 끌기도 품의는 품의끼리만 됩니다. (2026-12-25)
// 폰(phone/app.js 의 byOrder)에도 같은 규칙이 있으니 고칠 때 함께 고쳐야 합니다.
(function (root) {
  // 번호(id)는 적은 시각: Date.now() 또는 Date.now()*1000+난수(폰, 번호 다시 붙인 옛 자료)
  const born = (x) => (typeof x.id !== 'number' ? 0 : x.id > 1e14 ? x.id / 1000 : x.id);
  const rank = (x) => (Number.isFinite(x.ord) ? x.ord : born(x));
  // 끌어서 순서를 바꿀 수 있는 묶음: ★끼리, 같은 마감일의 품의끼리, 나머지끼리
  const pum = (x) => String(x.text || '').includes('품의');
  const bucket = (x) => (x.fav ? '★' : `${x.due || ''}${pum(x) ? '품의' : ''}`);
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  function compare(a, b) {
    if (!a.fav !== !b.fav) return a.fav ? -1 : 1;
    if (!a.fav) { const d = cmp(a.due || '9999', b.due || '9999'); if (d) return d; if (pum(a) !== pum(b)) return pum(a) ? -1 : 1; }
    return rank(a) - rank(b);
  }

  const GROUPS = [['fav', '★ 자주 하는 일'], ['over', '지난 일'], ['today', '오늘'], ['week', '이번 주'], ['next', '다음 주'], ['later', '나중'], ['none', '날짜 없음']];
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // 주는 월요일부터 일요일까지 (due-quick.js 와 같음)
  function group(x, now = new Date()) {
    if (x.fav) return 'fav';
    if (!x.due) return 'none';
    const today = ymd(now);
    if (x.due < today) return 'over';
    if (x.due === today) return 'today';
    const sunday = (n) => ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((7 - now.getDay()) % 7) + n));
    return x.due <= sunday(0) ? 'week' : x.due <= sunday(7) ? 'next' : 'later';
  }

  // list(같은 묶음, 보이는 순서)에서 item 이 옮겨 간 자리에 맞게 ord 를 정합니다.
  // 보통은 옮긴 일 하나만 바뀌고(두 PC 합치기에 유리), 사이에 틈이 없을 때만 모두 다시 매깁니다.
  function place(list, item) {
    const i = list.indexOf(item);
    if (i < 0 || list.length < 2) return;
    const prev = list[i - 1]; const next = list[i + 1];
    const lo = prev ? rank(prev) : rank(next) - 2000;
    const hi = next ? rank(next) : rank(prev) + 2;
    const mid = (lo + hi) / 2;
    if (mid > lo && mid < hi) { item.ord = mid; return; }
    const base = Math.min(...list.map(rank));
    list.forEach((x, k) => { x.ord = base + k; });
  }

  const api = { compare, group, bucket, place, rank, GROUPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TodoOrder = api;
})(typeof window !== 'undefined' ? window : globalThis);
