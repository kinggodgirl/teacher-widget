// 업무 폴더 맞춤 검색: 화면 쪽. 위 막대의 돋보기(또는 Ctrl+F, 어디서든 Ctrl+Alt+F)로 엽니다.
// 범위 단추(올해 업무·수업·담임·학습지 …)는 scopes.json 에서 오고, 검색은 Everything(es.exe)이 합니다.
// 다른 파일은 건드리지 않고, 자기 화면(#search)과 설정 칸을 스스로 붙입니다. ui/ui.js 보다 먼저 불러옵니다.
(() => {
  const api = window.api.search;
  const $ = (s, root = document) => root.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const P = (d) => `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`)}")`;
  const ICO = {
    search: P('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
    folder: P('<path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2.5h8A1.5 1.5 0 0 1 20.5 9.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5Z"/>'),
    close: P('<path d="m6 6 12 12M18 6 6 18"/>'),
  };
  const ico = (name) => { const i = el('i', 'ui-ico'); i.style.setProperty('--ico', ICO[name]); i.setAttribute('aria-hidden', 'true'); return i; };

  // ---------- 상태 (범위·스위치는 다음에 열 때도 그대로) ----------
  const saved = (() => { try { return JSON.parse(localStorage.getItem('search.state')) || {}; } catch { return {}; } })();
  const st = {
    scope: saved.scope || 'thisYear', sub: [], inbox: !!saved.inbox, archive: !!saved.archive, final: !!saved.final, docs: !!saved.docs,
  };
  const keep = () => localStorage.setItem('search.state', JSON.stringify({ scope: st.scope, inbox: st.inbox, archive: st.archive, final: st.final, docs: st.docs }));
  let cfg = null;
  let groups = [];
  let sel = 0;
  let seq = 0;
  let prevTab = 'today';

  // ---------- 위 막대 단추 ----------
  const btn = el('button', null, '🔍');
  btn.id = 'btnSearch';
  btn.title = '파일 검색 (Ctrl+F)';
  btn.style.setProperty('--ico', ICO.search);
  $('#btnSettings').before(btn);
  btn.addEventListener('click', () => (document.body.classList.contains('search-open') ? close() : open()));

  // ---------- 화면 ----------
  const pane = el('section', 'pane'); pane.id = 'search';
  const top = el('div', 'sr-top');
  const q = el('input', 'field sr-q');
  q.type = 'search'; q.placeholder = '파일 이름으로 찾기'; q.autocomplete = 'off'; q.spellcheck = false;
  const closeBtn = el('button', 'ui-iconbtn'); closeBtn.title = '닫기 (Esc)'; closeBtn.append(ico('close'));
  closeBtn.addEventListener('click', () => close());
  top.append(ico('search'), q, closeBtn);
  const scopesBox = el('div', 'sr-scopes');
  const subBox = el('div', 'sr-subs');
  const opts = el('div', 'sr-opts');
  const banner = el('div', 'sr-banner'); banner.hidden = true;
  const meta = el('div', 'sr-meta');
  const list = el('ul', 'sr-list');
  const empty = el('p', 'sr-empty');
  pane.append(top, scopesBox, subBox, opts, banner, meta, list, empty);
  $('main').appendChild(pane);

  const OPTS = [
    ['final', '최종만', '이름에 _최종 이 있는 파일만'],
    ['docs', '문서만', '한글·PDF·엑셀·PPT·워드 파일만'],
    ['inbox', '임시보관함', '00_임시보관함도 같이 찾기'],
    ['archive', '지난 자료', '90_보관의 지난 학년도 같은 자리도 같이 찾기'],
  ];
  function drawOpts() {
    opts.replaceChildren(...OPTS.map(([k, name, tip]) => {
      const b = el('button', 'sr-pill' + (st[k] ? ' on' : ''), name);
      b.type = 'button'; b.title = tip; b.setAttribute('aria-pressed', String(st[k]));
      b.addEventListener('click', () => { st[k] = !st[k]; keep(); drawOpts(); if (k === 'final') draw(); else run(); });
      return b;
    }));
  }

  const scopeOf = () => cfg?.scopes.find((s) => s.id === st.scope) || cfg?.scopes[0];
  function drawScopes() {
    scopesBox.replaceChildren(...(cfg?.scopes || []).map((s) => {
      const b = el('button', 'sr-chip' + (s.id === scopeOf()?.id ? ' on' : '') + (s.exists ? '' : ' missing'), s.label);
      b.type = 'button';
      b.title = s.exists ? s.path : `폴더가 없어요: ${s.path}`;
      b.addEventListener('click', () => { st.scope = s.id; st.sub = []; keep(); drawScopes(); drawSubs(); run(); });
      return b;
    }));
  }
  // 학습지: 학년 → 단원 폴더를 단추로 좁히기
  const short = (n) => n.replace(/^\d+[_.\s-]+/, '') || n;
  async function drawSubs() {
    const s = scopeOf();
    subBox.replaceChildren();
    if (!s || !s.subLevels.length || !s.exists) return;
    for (let lv = 0; lv < s.subLevels.length && lv <= st.sub.length; lv++) {
      const names = await api.subdirs(s.id, st.sub.slice(0, lv));
      if (!names.length) break;
      const row = el('div', 'sr-subrow');
      row.append(el('span', 'sr-sublabel', s.subLevels[lv]));
      for (const n of names) {
        const b = el('button', 'sr-chip sm' + (st.sub[lv] === n ? ' on' : ''), short(n));
        b.type = 'button'; b.title = n;
        b.addEventListener('click', () => { st.sub = st.sub[lv] === n ? st.sub.slice(0, lv) : [...st.sub.slice(0, lv), n]; drawSubs(); run(); });
        row.appendChild(b);
      }
      subBox.appendChild(row);
    }
  }

  function showBanner(err) {
    banner.replaceChildren();
    banner.hidden = !err;
    if (!err) return;
    banner.append(el('span', null, err.message));
    const acts = el('span', 'sr-bacts');
    if (err.kind === 'no-es') acts.append(mk('ES 내려받기', () => api.esHelp()));
    if (err.kind === 'missing' || err.kind === 'config') acts.append(mk('범위 설정 열기', () => api.openConfig()));
    acts.append(mk('다시 확인', () => { load().then(run); }));
    banner.append(acts);
  }
  const mk = (t, fn) => { const b = el('button', 'small', t); b.type = 'button'; b.addEventListener('click', fn); return b; };

  // ---------- 검색 ----------
  let timer = 0;
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 150); });
  async function run() {
    const s = scopeOf();
    if (!s) return;
    const my = ++seq;
    pane.classList.add('busy');
    const r = await api.run({ seq: my, text: q.value, scope: s.id, subPath: st.sub, includeInbox: st.inbox, includeArchive: st.archive, docsOnly: st.docs });
    if (my !== seq || r.stale) return;
    pane.classList.remove('busy');
    if (r.error) { groups = []; showBanner(r.error); draw(); return; }
    if (r.missing) { groups = []; showBanner({ kind: 'missing', message: `범위 폴더가 없어요: ${r.missing}` }); draw(); return; }
    showBanner(r.warn ? { kind: 'config', message: r.warn } : null);
    groups = r.groups || [];
    sel = 0;
    meta.dataset.limited = r.limited ? '1' : '';
    draw();
  }

  const visible = () => (st.final ? groups.map((g) => g.filter((x) => x.final)).filter((g) => g.length) : groups);
  const pad = (n) => String(n).padStart(2, '0');
  function dateText(r) {
    const d = r.date ? new Date(r.date + 'T12:00:00') : new Date(r.mtime);
    const now = new Date();
    return d.getFullYear() === now.getFullYear() ? `${d.getMonth() + 1}/${d.getDate()}` : `${String(d.getFullYear()).slice(2)}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
  }
  const EXT_KIND = { hwp: 'hwp', hwpx: 'hwp', pdf: 'pdf', xlsx: 'xls', xls: 'xls', xlsm: 'xls', cell: 'xls', csv: 'xls', pptx: 'ppt', ppt: 'ppt', show: 'ppt', docx: 'doc', doc: 'doc', png: 'img', jpg: 'img', jpeg: 'img', gif: 'img', zip: 'zip' };
  function badge(r) {
    if (r.dir) { const b = el('span', 'sr-ext dir'); b.append(ico('folder')); return b; }
    const ext = (/\.([^.]+)$/.exec(r.name)?.[1] || '').toLowerCase();
    return el('span', 'sr-ext ' + (EXT_KIND[ext] || 'etc'), ext.slice(0, 4).toUpperCase() || '·');
  }
  // 검색어 낱말을 굵게
  function nameNode(name) {
    const b = el('b', 'sr-name');
    const words = q.value.split(/\s+/).filter((w) => w && !/[:\\!<>|*?]/.test(w)).map((w) => w.toLowerCase());
    if (!words.length) { b.textContent = name; return b; }
    const low = name.toLowerCase();
    let i = 0;
    while (i < name.length) {
      let hit = null;
      for (const w of words) { const j = low.indexOf(w, i); if (j >= 0 && (!hit || j < hit[0])) hit = [j, w.length]; }
      if (!hit) { b.append(name.slice(i)); break; }
      if (hit[0] > i) b.append(name.slice(i, hit[0]));
      b.append(el('mark', null, name.slice(hit[0], hit[0] + hit[1])));
      i = hit[0] + hit[1];
    }
    return b;
  }

  function draw() {
    const gs = visible();
    if (sel >= gs.length) sel = Math.max(0, gs.length - 1);
    const n = gs.reduce((a, g) => a + g.length, 0);
    meta.textContent = !groups.length ? '' : `${n}개${meta.dataset.limited ? '+' : ''}, 최근 것부터${gs.length !== n ? '. 연도 버전은 한 줄로 묶음' : ''}`;
    list.replaceChildren(...gs.map((g, gi) => row(g, gi)));
    empty.textContent = banner.hidden && !gs.length
      ? (st.final && groups.length ? '"_최종" 파일이 없어요.' : q.value.trim() ? '찾는 파일이 없어요.' : '이 범위에 파일이 없어요.')
      : '';
  }
  function row(g, gi) {
    let cur = g[0];
    const li = el('li', 'sr-row' + (gi === sel ? ' sel' : '') + (cur.archive ? ' old' : ''));
    li.title = cur.path;
    const main = el('div', 'sr-main');
    const sub = el('small', 'sr-where');
    const where = [cur.archive ? '지난 자료' : '', cur.rel, dateText(cur)].filter(Boolean).join(', ');
    sub.textContent = where;
    main.append(nameNode(g.length > 1 && cur.yy ? cur.name.replace(/_\d{2}(\.[^.]+)$/, '$1') : cur.name), sub);
    li.append(badge(cur), main);
    if (g.length > 1) {
      const ys = el('span', 'sr-years');
      for (const v of g) {
        const c = el('button', 'sr-yy' + (v === cur ? ' on' : ''), v.yy || '·');
        c.type = 'button'; c.title = `${v.name} 열기`;
        c.addEventListener('click', (e) => { e.stopPropagation(); openPath(v.path); });
        ys.appendChild(c);
      }
      li.appendChild(ys);
    }
    const fb = el('button', 'ui-iconbtn sr-reveal'); fb.type = 'button'; fb.title = '들어 있는 폴더 열기 (Ctrl+Enter)'; fb.append(ico('folder'));
    fb.addEventListener('click', (e) => { e.stopPropagation(); window.api.links.reveal(cur.path); });
    li.appendChild(fb);
    li.addEventListener('click', () => openPath(cur.path));
    li.addEventListener('contextmenu', (e) => { e.preventDefault(); window.api.links.reveal(cur.path); });
    li.addEventListener('mousemove', () => { if (sel !== gi) { sel = gi; markSel(); } });
    return li;
  }
  function markSel() { [...list.children].forEach((li, i) => li.classList.toggle('sel', i === sel)); list.children[sel]?.scrollIntoView({ block: 'nearest' }); }
  async function openPath(p) {
    const r = await window.api.links.open(p);
    if (r && !r.ok) showBanner({ kind: 'error', message: r.error });
  }

  // ---------- 키보드: ↑↓ 고르기, Enter 열기, Ctrl+Enter 폴더, Esc 닫기 ----------
  pane.addEventListener('keydown', (e) => {
    const gs = visible();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!gs.length) return;
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + gs.length) % gs.length; markSel();
    } else if (e.key === 'Enter' && gs[sel]) {
      e.preventDefault();
      if (e.ctrlKey) window.api.links.reveal(gs[sel][0].path); else openPath(gs[sel][0].path);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (q.value) { q.value = ''; run(); } else close();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.altKey && (e.key === 'f' || e.key === 'F')) { e.preventDefault(); open(); }
  });
  window.api.search.onOpen(() => open());

  // ---------- 열고 닫기 ----------
  async function load() {
    cfg = await api.config();
    if (!cfg.scopes.some((s) => s.id === st.scope)) st.scope = cfg.scopes[0]?.id;
    drawScopes(); drawOpts(); drawSubs();
    if (!cfg.rootExists) showBanner({ kind: 'missing', message: `업무 폴더를 찾지 못했어요: ${cfg.root}` });
    btn.title = `파일 검색 (Ctrl+F${cfg.hotkey ? `, 어디서든 ${cfg.hotkey.replace('Control', 'Ctrl')}` : ''})`;
  }
  async function open() {
    if (!document.body.classList.contains('search-open')) prevTab = localStorage.getItem('tab') || 'today';
    window.showTab('search');
    localStorage.setItem('tab', prevTab); // 다음에 켤 때·설정에서 돌아갈 때는 원래 탭으로
    document.body.classList.add('search-open');
    q.focus(); q.select();
    await load();
    run();
  }
  function close() {
    document.body.classList.remove('search-open');
    window.showTab(prevTab);
  }
  // 다른 탭·설정을 누르면 검색 표시 끄기
  document.addEventListener('click', (e) => {
    if (e.target.closest('#tabs button, #btnSettings')) document.body.classList.remove('search-open');
  }, true);

  // ---------- 설정 칸 (위젯 묶음에 들어감) ----------
  const box = el('div', 'sr-settings');
  const status = el('p', 'hint sr-status', 'Everything 상태를 확인하려면 아래 단추를 누르세요.');
  const btns = el('div', 'row');
  btns.append(
    mk('Everything 확인', async () => {
      status.textContent = '확인하는 중…';
      const r = await api.check();
      status.textContent = r.ok ? `정상이에요. (${r.es})` : r.message;
    }),
    mk('범위 설정 파일 열기', async () => { await api.openConfig(); }),
    mk('ES 내려받기', () => api.esHelp()),
  );
  box.append(el('h3', null, '파일 검색'),
    el('p', 'hint', '범위 단추(올해 업무·수업·학습지 …)는 scopes.json 에서 고쳐요. 저장하면 다음 검색부터 바로 바뀌어요.'),
    status, btns);
  const end = $('#closeSettings')?.closest('.row-end');
  if (end) end.before(box); else $('#settings').appendChild(box);
})();
