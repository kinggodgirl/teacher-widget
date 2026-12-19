// 화면 정돈 (1.18.0): 그림 탭, '일정' 합치기, 시간표 도구 접기, 묶음별 설정, '오늘' 첫 화면.
// 다른 파일이 만든 DOM을 옮기고 꾸미기만 합니다. 모든 스크립트 맨 뒤에 불러옵니다.
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // ---------- 선 그림 아이콘 (24px, 선 굵기 1.8, currentColor로 칠함) ----------
  const P = (d) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICONS = {
    today: P('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M10 20v-5h4v5"/>'),
    timetable: P('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18M9 9v11M15 9v11M3 14.5h18"/>'),
    checklist: P('<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m8 12 3 3 5-6"/>'),
    memo: P('<path d="M5 3.5h14a1.5 1.5 0 0 1 1.5 1.5v10L15 20.5H5A1.5 1.5 0 0 1 3.5 19V5A1.5 1.5 0 0 1 5 3.5Z"/><path d="M20.5 15H16a1 1 0 0 0-1 1v4.5M8 8.5h8M8 12h5"/>'),
    progress: P('<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H10a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4Z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H14a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6Z"/>'),
    calendar: P('<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/><circle cx="8" cy="14.5" r=".6" fill="black"/><circle cx="12" cy="14.5" r=".6" fill="black"/><circle cx="16" cy="14.5" r=".6" fill="black"/>'),
    look: P('<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.7-1-2.8 0-1 .8-1.6 1.8-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3Z"/><circle cx="7.5" cy="11" r="1.1"/><circle cx="10" cy="7" r="1.1"/><circle cx="15" cy="7.5" r="1.1"/>'),
    school: P('<path d="m2.5 9 9.5-5 9.5 5-9.5 5Z"/><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5M21.5 9v5"/>'),
    message: P('<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/><path d="M7.5 9.5h9M7.5 12.5h6"/>'),
    sync: P('<path d="M20 11a8 8 0 0 0-14.5-4.5L4 8"/><path d="M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16"/><path d="M20 20v-4h-4"/>'),
    widget: P('<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>'),
    more: P('<circle cx="5" cy="12" r="1.2" fill="black"/><circle cx="12" cy="12" r="1.2" fill="black"/><circle cx="19" cy="12" r="1.2" fill="black"/>'),
    gear: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'),
    lock: P('<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>'),
    unlock: P('<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 7.7-1.5"/>'),
    minus: P('<path d="M6 12h12"/>'),
    back: P('<path d="m15 5-7 7 7 7"/>'),
    chevron: P('<path d="m9 5 7 7-7 7"/>'),
  };
  const icoUrl = (name) => `url("data:image/svg+xml;utf8,${encodeURIComponent(ICONS[name] || '')}")`;
  const icon = (name, cls = 'ui-ico') => {
    const i = el('i', cls);
    i.style.setProperty('--ico', `url("data:image/svg+xml;utf8,${encodeURIComponent(ICONS[name] || '')}")`);
    i.setAttribute('aria-hidden', 'true');
    return i;
  };

  // 다른 파일이 그린 그림 글자(📨·📝)도 같은 선 아이콘으로 (CSS가 --ico-* 를 씀)
  document.documentElement.style.setProperty('--ico-message', icoUrl('message'));
  document.documentElement.style.setProperty('--ico-note', icoUrl('memo'));
  const coolOpen = $('#coolOpen');
  if (coolOpen) {
    const tn = [...coolOpen.childNodes].find((n) => n.nodeType === 3 && n.textContent.includes('📨'));
    if (tn) tn.textContent = tn.textContent.replace('📨', '').trimStart();
    coolOpen.prepend(icon('message'));
  }

  // ---------- 위 막대 단추: 그림 글자 대신 선 아이콘 (글자는 그대로 두고 CSS로 감춤) ----------
  $('#btnSettings')?.style.setProperty('--ico', icoUrl('gear'));
  $('#btnHide')?.style.setProperty('--ico', icoUrl('minus'));
  $('#btnLock')?.style.setProperty('--ico', icoUrl('unlock'));
  $('#btnLock')?.style.setProperty('--ico-on', icoUrl('lock'));
  $('.tools')?.classList.add('ui-tools');

  // ---------- 탭 ----------
  const LABEL = { today: '오늘', timetable: '시간표', checklist: '할 일', memo: '메모', progress: '진도', calendar: '일정' };
  const ORDER = ['today', 'timetable', 'checklist', 'memo', 'progress', 'calendar', 'school'];
  const tabs = $('#tabs');
  const btnOf = (t) => $(`#tabs button[data-tab="${t}"]`);
  for (const t of ORDER) { const b = btnOf(t); if (b) tabs.appendChild(b); }
  for (const b of $$('#tabs button')) {
    const t = b.dataset.tab;
    const name = LABEL[t] || b.textContent.trim();
    b.textContent = '';
    b.append(icon(ICONS[t] ? t : 'more'), el('span', 'ui-tab-l', name));
    b.title = name;
  }
  const schoolBtn = btnOf('school');
  const calBtn = btnOf('calendar');
  if (schoolBtn) schoolBtn.hidden = true;

  // ---------- '일정' = 달력 + 급식·학사일정 ----------
  if (schoolBtn && calBtn) {
    const mkSeg = (on) => {
      const seg = el('div', 'ui-seg');
      const a = el('button', on === 'calendar' ? 'on' : '', '달력');
      const b = el('button', on === 'school' ? 'on' : '', '급식과 학사일정');
      a.addEventListener('click', () => { if (on !== 'calendar') { localStorage.setItem('ui.sched', 'calendar'); calBtn.click(); } });
      b.addEventListener('click', () => { if (on !== 'school') { localStorage.setItem('ui.sched', 'school'); schoolBtn.click(); } });
      seg.append(a, b);
      return seg;
    };
    $('#calendar')?.prepend(mkSeg('calendar'));
    $('#school')?.prepend(mkSeg('school'));
    // '일정' 탭을 누르면 마지막에 보던 쪽으로
    calBtn.addEventListener('click', (e) => {
      if (e.isTrusted && localStorage.getItem('ui.sched') === 'school') { e.stopImmediatePropagation(); schoolBtn.click(); }
    }, true);
  }

  // showTab 감싸기: 급식 화면일 때도 '일정' 탭에 불 켜기, 설정을 열 때는 묶음 목록부터
  const baseShowTab = window.showTab;
  window.showTab = function (name) {
    baseShowTab(name);
    if (name === 'school' && calBtn) calBtn.classList.add('on');
    if (name === 'settings') openGroup('');
  };

  // ---------- 시간표 도구 접기 ----------
  const ttRow = $('#timetable > .row');
  if (ttRow) {
    const foot = el('div', 'ui-ttfoot');
    const hint = $('#ttHint');
    const moreBtn = el('button', 'ui-iconbtn'); moreBtn.title = '가져오기와 저장'; moreBtn.append(icon('more'));
    const menu = el('div', 'ui-menu'); menu.hidden = true;
    for (const b of $$('button', ttRow)) { b.classList.remove('small'); b.classList.add('ui-menu-item'); menu.appendChild(b); }
    ttRow.remove();
    hint.before(foot);
    foot.append(hint, moreBtn, menu);
    moreBtn.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; });
    menu.addEventListener('click', () => { menu.hidden = true; });
    document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; });
  }

  // ---------- 설정: 묶음별 ----------
  const GROUPS = [
    { key: 'look', icon: 'look', title: '모양', desc: '스킨, 배경, 캐릭터, 글꼴', match: ['스킨'] },
    { key: 'timetable', icon: 'timetable', title: '시간표', desc: '컴시간알리미, 교시 시간, 토요일', match: ['컴시간', '교시 시간'] },
    { key: 'school', icon: 'school', title: '학교 정보', desc: '나이스 급식, 학사일정, 알레르기', match: ['학교', '급식'] },
    { key: 'cool', icon: 'message', title: '쿨메신저와 할 일', desc: '단축키, 새 쪽지 알림, 마감일 배우기', match: ['쿨메신저'] },
    { key: 'sync', icon: 'sync', title: '연결', desc: '두 PC 자료 합치기, 폰에서 보기', match: ['폰', 'PC'] },
    { key: 'widget', icon: 'widget', title: '위젯', desc: '투명도, 바탕화면 고정, 업데이트', match: ['위젯', '업데이트'] },
  ];
  const settings = $('#settings');
  const groupBoxes = new Map();
  const titleOf = (n) => (n.tagName === 'H3' ? n.textContent : n.querySelector?.(':scope > h3')?.textContent) || '';
  const groupFor = (t) => (GROUPS.find((g) => g.match.some((m) => t.includes(m))) || GROUPS[GROUPS.length - 1]).key;
  {
    // 제목(h3, 또는 h3가 든 상자)마다 한 덩어리로 나눠 묶음에 넣기
    let cur = 'look';
    const nodes = [...settings.children];
    for (const g of GROUPS) { const box = el('div', 'ui-sgroup'); box.dataset.g = g.key; groupBoxes.set(g.key, box); }
    for (const n of nodes) {
      if (n.id === 'closeSettings' || n.querySelector?.('#closeSettings')) { n.remove(); continue; }
      const t = titleOf(n);
      if (t) cur = groupFor(t);
      groupBoxes.get(cur).appendChild(n);
    }
    const head = el('div', 'ui-shead');
    const back = el('button', 'ui-iconbtn ui-back'); back.append(icon('back')); back.title = '뒤로';
    const title = el('b', 'ui-stitle', '설정');
    head.append(back, title);
    back.addEventListener('click', () => {
      if (settings.dataset.g) openGroup('');
      else showTab(localStorage.getItem('tab') || 'today');
    });
    const menu = el('div', 'ui-smenu');
    for (const g of GROUPS) {
      if (!groupBoxes.get(g.key).childElementCount) continue;
      const b = el('button', 'ui-scard');
      const txt = el('span', 'ui-scard-t');
      txt.append(el('b', null, g.title), el('small', null, g.desc));
      b.append(icon(g.icon, 'ui-ico ui-scard-i'), txt, icon('chevron', 'ui-ico ui-chev'));
      b.addEventListener('click', () => openGroup(g.key));
      menu.appendChild(b);
    }
    settings.append(head, menu, ...groupBoxes.values());
    // 묶음 안의 큰 제목은 위 머리말이 대신하므로, 묶음에 덩어리가 하나뿐이면 감춤
    for (const box of groupBoxes.values()) box.classList.toggle('single', box.querySelectorAll('h3').length <= 1);
  }
  function openGroup(key) {
    settings.dataset.g = key;
    const g = GROUPS.find((x) => x.key === key);
    $('.ui-stitle', settings).textContent = g ? g.title : '설정';
    for (const [k, box] of groupBoxes) box.classList.toggle('on', k === key);
    $('main').scrollTop = 0;
  }
  openGroup('');

  // ---------- 첫 화면은 '오늘' ----------
  if (btnOf('today')) { localStorage.setItem('tab', 'today'); showTab('today'); window.Today?.render(); }
})();
