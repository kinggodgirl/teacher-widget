// 화면 파일들이 함께 쓰는 작은 도우미 (window.TW). index.html 에서 다른 화면 파일보다 먼저 불러옵니다.
(function (root) {
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // '2026-12-22'
  const compact = (d) => iso(d).replace(/-/g, ''); // '20261222' (나이스)
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; }; // '09:55' → 595
  const hhmm = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`; // 595 → '09:55'
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  // 내 일정(calEvents) 한 줄: '15:30~16:30 교직원 회의 · 시청각실'. 그날 안에서는 시각 없는 것 먼저, 그다음 이른 순
  const evLine = (e) => `${e.time ? `${e.time}${e.end ? `~${e.end}` : ''} ` : ''}${e.text}${e.place ? ` · ${e.place}` : ''}`;
  const evOrder = (a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '');

  // 글만 든 요소: el('b', '클래스', '글')
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  // 속성과 자식이 있는 요소: h('button', { class: 'small', onclick: fn }, '글', 요소, 조건 && 요소)
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k in e && k !== 'list') e[k] = v; // list 는 읽기 전용
      else e.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
    return e;
  }

  const api = { pad, iso, compact, toMin, hhmm, debounce, evLine, evOrder, el, h };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TW = api;
})(typeof window !== 'undefined' ? window : globalThis);
