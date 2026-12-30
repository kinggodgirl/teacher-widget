// 쪽지 탭의 '사람': 쿨메신저 마이리스트와 사람 목록, 지금 수업 중인지 (읽기: people.js, 수업 여부: ../who-now.js)
// 확인란을 켜고 '새 쪽지'를 누르면 그분들에게 씁니다(compose.js). 이름을 누르면 관련된 받은 쪽지를 찾아 줍니다. 위쪽 검색 칸은 이름과 부서를 찾습니다.
(function () {
  const $ = (s) => document.querySelector(s);
  const { el, h } = window.TW;
  const panel = $('#coolPanel'); const bar = panel?.querySelector('.cs-views');
  if (!bar || !window.api.coolPeople) return;
  const btn = el('button', 'small cs-people', '사람');
  btn.title = '쿨메신저 마이리스트와 사람 목록, 지금 수업 중인지';
  $('#coolRefresh').before(btn);
  const box = el('div'); box.id = 'coolPeople';
  panel.insertBefore(box, panel.querySelector('.cs-foot')); // '보낸 쪽지 보기' 줄은 늘 맨 아래
  let last = null, look = () => null, free = false; const chosen = new Map(); // 사람 번호 → 사람
  const on = () => panel.classList.contains('people-on');

  async function open() {
    panel.classList.remove('sent-on'); panel.classList.add('people-on');
    $('#csToast')?.remove();
    if (!last) box.replaceChildren(el('p', 'cool-empty', '사람 목록을 읽는 중…'));
    [last, look] = await Promise.all([window.api.coolPeople(), window.WhoNow.look()]);
    draw();
  }
  btn.addEventListener('click', () => { if (on()) panel.classList.remove('people-on'); else open(); });
  bar.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b !== btn) panel.classList.remove('people-on'); }, true);
  $('#coolRefresh').addEventListener('click', () => { if (on()) open(); });
  $('#coolSearch').addEventListener('input', () => { if (on()) draw(); });
  setInterval(async () => { if (on() && box.offsetParent) { look = await window.WhoNow.look(); draw(); } }, 60 * 1000); // 교시가 바뀌면

  function pick(p) {
    panel.classList.remove('people-on');
    const q = $('#coolSearch'); q.value = p.name; q.dispatchEvent(new Event('input'));
  }
  // 확인란 하나로 여러 명(묶음)도 고름
  function tick(list, label) {
    return h('input', { type: 'checkbox', 'aria-label': label, checked: list.every((p) => chosen.has(p.id)), onchange: (e) => { for (const p of list) if (e.target.checked) chosen.set(p.id, p); else chosen.delete(p.id); draw(); } });
  }
  function row(p) {
    const now = look(p.name);
    return h('div', { class: 'pp-line' }, tick([p], `${p.name} 고르기`),
      h('button', { class: 'pp-row', type: 'button', title: `${p.name}의 쪽지 찾기`, onclick: () => pick(p) },
        h('b', null, p.name), h('span', null, p.dept), now ? h('small', { class: now.now ? 'on' : '' }, now.text) : null));
  }
  function draw() {
    if (!last) return;
    if (!last.ok) { box.replaceChildren(el('p', 'cool-empty', last.error)); return; }
    const q = $('#coolSearch').value.trim().toLowerCase();
    const ok = (p) => (!q || `${p.name} ${p.dept} ${p.no}`.toLowerCase().includes(q)) && (!free || look(p.name)?.now === false);
    const part = (name, list, all) => (list.length ? [h('div', { class: 'pp-head' }, all ? null : tick(list, `${name} 모두 고르기`), name), ...list.map(row)] : []);
    const rows = [...last.groups.flatMap((g) => part(g.name, g.people.filter(ok))), ...part('전체', last.people.filter(ok), true)];
    const only = h('label', { class: 'pp-free' }, h('input', { type: 'checkbox', checked: free, onchange: (e) => { free = e.target.checked; draw(); } }), ' 지금 수업 없는 분만');
    const write = h('button', { class: 'small', type: 'button', disabled: !chosen.size, onclick: () => window.CoolCompose?.open(window.CoolPeople.take()) }, chosen.size ? `${chosen.size}명에게 새 쪽지` : '새 쪽지');
    box.replaceChildren(h('div', { class: 'pp-top' }, only, write), ...(rows.length ? rows : [el('p', 'cool-empty', free ? '지금 수업이 없는 것으로 확인되는 분이 없어요.' : '찾는 사람이 없어요.')]));
  }
  // 고른 사람들을 새 쪽지로 넘기고 확인란을 비움
  window.CoolPeople = { take: () => { const v = on() ? [...chosen.values()] : []; if (v.length) { chosen.clear(); draw(); } return v; } };
})();
