// '오늘' 화면: 다음 수업, 오늘 수업(차시 예정·○△✕), 마감 가까운 할 일, 오늘 급식·일정을 한 화면에.
// 다른 파일의 자료를 읽기만 하고(진도 window.Progress, 할 일 state.checklist, 내 일정 state.calEvents,
// 나이스 window.api.neis), 할 일 체크·추가는 할 일 탭과 같은 길(save, renderList, #addForm)로 합니다.
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const ymd = (d) => iso(d).replace(/-/g, '');
  const toMin = (hhmm) => { const [a, b] = String(hhmm).split(':').map(Number); return a * 60 + b; };
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k in el) el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
    return el;
  }

  // ---------- 탭과 화면 ----------
  const tabBtn = h('button', null, '오늘');
  tabBtn.dataset.tab = 'today';
  $('#tabs').prepend(tabBtn);
  tabBtn.addEventListener('click', () => { showTab('today'); render(); });
  const pane = h('section', { class: 'pane', id: 'today' });
  $('main').prepend(pane);

  const goTab = (name) => $(`#tabs button[data-tab="${name}"]`)?.click();

  // ---------- 오늘 수업 ----------
  const schoolDay = (d) => d >= 1 && d <= (state.settings.showSat ? 6 : 5);
  function lessonsToday(now) {
    const PG = window.Progress;
    if (PG && PG.todayRows) {
      const r = PG.todayRows();
      if (!r.weekend) return r.rows;
    }
    const d = now.getDay();
    if (!schoolDay(d)) return [];
    const m = now.getHours() * 60 + now.getMinutes();
    const out = [];
    (state.settings.times || []).forEach((t, p) => {
      const text = state.timetable[`${d}-${p}`];
      if (!text) return;
      out.push({ p, t, seg: text, cls: null, state: m >= toMin(t[1]) ? 'past' : m >= toMin(t[0]) ? 'now' : 'later' });
    });
    return out;
  }
  const clsName = (r) => (r.cls ? `${r.cls.name}${r.cls.subject ? ' ' + r.cls.subject : ''}` : r.seg);
  function planText(f) {
    if (!f) return '';
    if (f.kind === 'plan') return `${f.idx + 1}차시 ${f.lesson?.t || ''}`.trim();
    if (f.kind === 'done') return `○ ${f.idx + 1}차시`;
    if (f.kind === 'part') return `△ ${f.idx + 1}차시 이어서`;
    if (f.kind === 'skip') return '✕ 못 나감';
    if (f.kind === 'end') return '모든 차시 끝';
    if (f.kind === 'miss') return '진도 안 적음';
    return '';
  }

  // 큰 숫자 하나로 '지금'을 보여 주는 판. 화면에서 유일하게 떠 있는 판입니다.
  const unmarkedOf = (rows) => rows.filter((r) => r.cls && r.cls.lessons?.length && r.fc && (r.fc.kind === 'miss' || r.fc.kind === 'past' || r.fc.kind === 'plan')).length;
  // 지난 시간에 적어 둔 수업 메모 (진도 탭·시간표 칸에서 적은 것)
  function prevNote(r) {
    const PG = window.Progress;
    if (!r.cls || !r.slot || !PG?.lastNote || PG.markOf(r.cls, r.slot)) return null;
    const n = PG.lastNote(r.cls, r.slot);
    return n ? h('span', { class: 'td-hero-note', title: n.text }, h('i', null, `지난 시간 ${PG.slotLabel(n.slot)}`), n.text) : null;
  }
  function heroCard(rows, now, closing) {
    const m = now.getHours() * 60 + now.getMinutes();
    const plan = (r) => (r.fc && r.fc.kind === 'plan' ? h('span', { class: 'td-hero-plan' }, planText(r.fc)) : null);
    const big = (num, unit) => h('div', { class: 'td-hero-num' }, h('b', null, String(num)), h('small', null, unit));
    if (!schoolDay(now.getDay())) return h('div', { class: 'td-hero calm' }, h('div', { class: 'td-hero-main' }, h('small', null, '오늘은'), h('b', null, '쉬는 날이에요')));
    const cur = rows.find((r) => r.state === 'now');
    const next = rows.find((r) => r.state === 'later');
    if (cur) {
      const [s, e] = [toMin(cur.t[0]), toMin(cur.t[1])];
      const left = e - m;
      const done = Math.max(0, Math.min(1, (m - s) / Math.max(1, e - s)));
      const bar = h('div', { class: 'td-hero-bar' }); bar.style.setProperty('--done', `${Math.round(done * 100)}%`);
      return h('div', { class: 'td-hero now' },
        h('div', { class: 'td-hero-main' }, h('small', null, `지금 ${cur.p + 1}교시`, h('em', null, `${cur.t[1]}까지`)),
          h('b', null, clsName(cur)), plan(cur), prevNote(cur)),
        big(left, '분 남음'), bar);
    }
    if (next) {
      const left = toMin(next.t[0]) - m;
      return h('div', { class: 'td-hero' },
        h('div', { class: 'td-hero-main' }, h('small', null, `다음 ${next.p + 1}교시`, h('em', null, `${next.t[0]} 시작`)),
          h('b', null, clsName(next)), plan(next), prevNote(next)),
        left < 100 ? big(left, '분 뒤') : big(next.t[0], '시작'));
    }
    const unmarked = closing ? 0 : unmarkedOf(rows); // 마무리 칸이 있으면 거기서 알려 줌
    return h('div', { class: 'td-hero calm' },
      h('div', { class: 'td-hero-main' }, h('small', null, rows.length ? `오늘 수업 ${rows.length}시간` : '오늘'),
        h('b', null, rows.length ? '오늘 수업 끝' : '오늘은 수업이 없어요'),
        unmarked ? h('span', { class: 'td-hero-plan warn' }, `○△✕를 안 적은 수업이 ${unmarked}개 있어요`) : null));
  }

  function classCard(rows) {
    const card = h('div', { class: 'td-card' },
      h('h4', null, '오늘 수업', h('button', { class: 'td-more', onclick: () => goTab('timetable') }, '시간표')));
    if (!rows.length) { card.append(h('p', { class: 'td-empty' }, schoolDay(new Date().getDay()) ? '시간표에 오늘 수업이 없어요.' : '수업이 없는 날이에요.')); return card; }
    const PG = window.Progress;
    for (const r of rows) {
      const right = [];
      if (r.cls && PG && r.slot && (r.state === 'past' || r.state === 'now') && r.cls.lessons?.length) {
        right.push(PG.markBar(r.cls, r.slot, r.slot.split('#')[0], render));
      } else right.push(h('span', { class: 'td-plan', title: r.fc?.lesson?.t || '' }, planText(r.fc)));
      card.append(h('div', { class: `td-row ${r.state}` },
        h('span', { class: 'td-p' }, `${r.p + 1}교시`),
        h('span', { class: 'td-cls', title: r.cls ? '진도 보기' : '', onclick: r.cls && PG ? () => { goTab('progress'); PG.openClass(r.cls); } : null }, clsName(r)),
        ...right));
    }
    return card;
  }

  // ---------- 할 일 ----------
  function ddText(due, today) {
    const d = Math.round((new Date(due + 'T00:00') - today) / 86400000);
    return { d, text: d < 0 ? `${-d}일 지남` : d === 0 ? '오늘' : d === 1 ? '내일' : `D-${d}` };
  }
  function todoRow(it, today) {
    const G = window.Gtd;
    const dd = it.due ? ddText(it.due, today) : null;
    return h('label', { class: 'td-todo' },
      h('input', { type: 'checkbox', onchange: () => { it.done = true; save('checklist'); renderList(); render(); window.DoneReply?.offer(it); } }),
      h('span', { class: 'td-todo-t' }, it.fav ? '★ ' : '', G && G.kind(it) === 'wait' ? h('span', { class: 'td-wait' }, `${it.who || ''} 기다림 `.trimStart()) : null, it.text),
      dd ? h('span', { class: `td-dd${dd.d <= 0 ? ' hot' : dd.d <= 2 ? ' warm' : ''}` }, dd.text) : null);
  }

  // ---------- 조종례 (담임 표시한 일) ----------
  // 마감이 앞날이면 그날 보이고, 마감이 없으면 늘 보임. 조회 전과 종례 무렵에는 맨 위로.
  const hrItems = (now) => (state.checklist || []).filter((x) => x.hr && !x.done && (!x.due || x.due <= iso(now)) && (!window.Gtd || Gtd.actionable(x, iso(now))))
    .sort(TodoOrder.compare);
  // 종례 무렵: 마지막에서 두 번째 교시가 끝난 뒤 (6교시만 하는 날도 있어서)
  function dayPart(now) {
    const T = state.settings.times || [];
    if (!T.length || !schoolDay(now.getDay())) return '';
    const m = now.getHours() * 60 + now.getMinutes();
    if (m < toMin(T[0][0])) return 'morning';
    return m >= toMin(T[Math.max(0, T.length - 2)][1]) ? 'end' : 'day';
  }
  function hrCard(now, items) {
    if (!items.length) return null;
    const today = startOfDay(now);
    return h('div', { class: 'td-card' },
      h('h4', null, '조종례 때 전할 일', h('button', { class: 'td-more', onclick: () => { goTab('checklist'); window.Gtd?.setView('hr'); } }, '담임')),
      items.map((it) => todoRow(it, today)));
  }

  // ---------- 퇴근 전 마무리 ----------
  // 종례 무렵부터, 남은 수업이 없을 때. 남은 것만 한 줄씩 보여 줌
  let moved = null; // 방금 다음 날로 옮긴 것 [{ id, due, to }]
  let movedTimer = null;
  function nextSchoolDay(now) {
    const d = startOfDay(now);
    do d.setDate(d.getDate() + 1); while (!schoolDay(d.getDay()));
    return d;
  }
  function closingCard(rows, now) {
    const G = window.Gtd;
    const today = iso(now);
    const left = (state.checklist || []).filter((x) => !x.done && !x.fav && x.due && x.due <= today && (!G || G.actionable(x, today)));
    const nMark = unmarkedOf(rows);
    const nMsg = window.CoolMsg?.inboxCount?.() || 0;
    const nIn = G ? G.count('in') : 0;
    const nd = nextSchoolDay(now);
    const ndName = Math.round((nd - startOfDay(now)) / 86400000) === 1 ? '내일' : `${DAYS[nd.getDay()]}요일`;
    const line = (text, btn, tip, fn) => h('div', { class: 'td-row' }, h('span', { class: 'td-cls' }, text), h('button', { class: 'gtd-b', type: 'button', title: tip, onclick: fn }, btn));
    const redraw = () => { save('checklist'); renderList(); render(); };
    const out = [];
    if (nMark) out.push(line(`진도를 안 적은 수업 ${nMark}개`, '적기', '진도 탭에서 ○ △ ✕ 적기', () => goTab('progress')));
    if (left.length) out.push(line(`오늘까지인 할 일 ${left.length}개`, `모두 ${ndName}로`, `남은 일의 마감을 ${ndName}로 옮깁니다`, () => {
      const to = iso(nd);
      moved = left.map((x) => ({ id: x.id, due: x.due, to }));
      left.forEach((x) => { x.due = to; });
      clearTimeout(movedTimer); movedTimer = setTimeout(() => { moved = null; render(); }, 10000);
      redraw();
    }));
    if (moved) out.push(line(`${moved.length}개를 ${ndName}로 옮겼어요`, '되돌리기', '원래 날짜로', () => {
      for (const u of moved) { const x = state.checklist.find((t) => t.id === u.id); if (x && x.due === u.to) x.due = u.due; }
      moved = null; clearTimeout(movedTimer); redraw();
    }));
    if (nMsg) out.push(line(`분류 안 한 쪽지 ${nMsg}개`, '분류하기', '받은 쪽지 열기', () => { goTab('checklist'); if ($('#coolPanel')?.hidden) $('#coolOpen')?.click(); }));
    if (nIn) out.push(line(`수집함 ${nIn}개`, '분류하기', '수집함 열기', () => { goTab('checklist'); G.setView('in'); }));
    return h('div', { class: 'td-card' }, h('h4', null, '퇴근 전 마무리'), out.length ? out : h('p', { class: 'td-empty' }, '남은 일이 없어요. 오늘 할 일을 다 했어요.'));
  }

  function todoCard(now, hrs, closing) {
    const today = startOfDay(now);
    const G = window.Gtd;
    const todayIso = iso(now);
    // 언젠가는 빼고, 기다림은 확인할 날이 됐을 때만 (gtd/gtd.js)
    const open = (state.checklist || []).filter((x) => !x.done && !hrs.includes(x) && (!G || G.actionable(x, todayIso)));
    const soon = open.filter((x) => x.fav || (x.due && ddText(x.due, today).d <= 7))
      .sort(TodoOrder.compare); // 할 일 탭과 같은 순서
    const list = (soon.length ? soon : open.sort(TodoOrder.compare)).slice(0, 5);
    const card = h('div', { class: 'td-card' },
      h('h4', null, soon.length ? '마감 가까운 할 일' : '할 일', h('button', { class: 'td-more', onclick: () => goTab('checklist') }, `전체 ${open.length}개`)));
    if (!list.length) card.append(h('p', { class: 'td-empty' }, '남은 할 일이 없어요.'));
    for (const it of list) card.append(todoRow(it, today));
    // 빠른 추가: 할 일 탭의 입력 칸을 그대로 써서 마감일 인식도 같게
    const inp = h('input', { class: 'field td-add', placeholder: '할 일 추가 (예: 금요일까지 출결 마감)', autocomplete: 'off' });
    card.append(h('form', { onsubmit: (e) => {
      e.preventDefault();
      const v = inp.value.trim();
      if (!v) return;
      $('#newItem').value = v;
      $('#addForm').requestSubmit();
      render();
      setTimeout(() => $('#today .td-add')?.focus(), 0);
    } }, inp));
    // 수집함에 쌓인 것
    const nIn = G && !closing ? G.count('in') : 0;
    if (nIn) card.append(h('button', { class: 'td-cool', onclick: () => { goTab('checklist'); G.setView('in'); } }, `수집함 ${nIn}개 분류하기`));
    // 쿨메신저 새 쪽지
    const badge = $('#coolBadge');
    if (badge && !badge.hidden && badge.textContent.trim()) {
      card.append(h('button', { class: 'td-cool', onclick: () => { goTab('checklist'); if ($('#coolPanel')?.hidden) $('#coolOpen')?.click(); } },
        `새 쿨메신저 쪽지 ${badge.textContent.trim()}개 보기`));
    }
    return card;
  }

  // ---------- 급식 · 일정 ----------
  const neisCache = new Map(); // key -> { at, res }
  async function neis(kind, from, to) {
    const s = state.settings.neisSchool;
    if (!s || !window.api.neis) return null;
    const k = `${kind}:${s.code}:${from}:${to}`;
    const c = neisCache.get(k);
    if (c && Date.now() - c.at < 30 * 60 * 1000) return c.res;
    const fn = kind === 'meal' ? window.api.neis.meals : window.api.neis.schedule;
    try {
      const res = await fn(s, from, to, state.settings.neisKey || '');
      if (res) neisCache.set(k, { at: Date.now(), res });
      return res;
    } catch { return null; }
  }
  const tag = (t) => h('i', { class: 'td-tag' }, t);
  function schoolCard(now) {
    const card = h('div', { class: 'td-card' },
      h('h4', null, '급식과 일정', h('button', { class: 'td-more', onclick: () => goTab('calendar') }, '일정')));
    const body = h('div', { class: 'td-school' });
    card.append(body);
    const mine = (state.calEvents || []).filter((e) => e.date === iso(now)).map((e) => e.text);
    if (!state.settings.neisSchool) {
      mine.forEach((t) => body.append(h('div', { class: 'td-line' }, tag('내 일정'), t)));
      body.append(h('p', { class: 'td-empty' }, '설정의 학교 정보에서 학교를 고르면 급식과 학사일정이 여기 나와요.'));
      return card;
    }
    body.append(h('p', { class: 'td-empty' }, '불러오는 중…'));
    (async () => {
      const lunchDay = now.getHours() >= 14 ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) : now;
      const [meal, sch] = await Promise.all([
        neis('meal', ymd(lunchDay), ymd(lunchDay)),
        neis('sch', ymd(now), ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14))),
      ]);
      body.innerHTML = '';
      const ms = (meal?.data || []).filter((r) => r.date === ymd(lunchDay));
      const lunch = ms.find((r) => /중식/.test(r.kind)) || ms[0];
      const label = lunchDay === now ? '' : '내일 ';
      if (lunch) body.append(h('div', { class: 'td-line' }, tag(`${label}급식`), lunch.dishes.map((d) => d.name).join(', ')));
      else if (lunchDay.getDay() >= 1 && lunchDay.getDay() <= 5) body.append(h('div', { class: 'td-line muted' }, tag(`${label}급식`), '정보가 없어요'));
      mine.forEach((t) => body.append(h('div', { class: 'td-line' }, tag('내 일정'), t)));
      const evs = (sch?.data || []).filter((r) => r.name && !/토요휴업일/.test(r.name) && !(r.kind === '휴업일' && [0, 6].includes(new Date(+r.date.slice(0, 4), +r.date.slice(4, 6) - 1, +r.date.slice(6)).getDay())));
      const seen = new Set();
      const todayEv = evs.filter((r) => r.date === ymd(now));
      const nextEv = evs.filter((r) => r.date > ymd(now)).filter((r) => (seen.has(r.name) ? false : seen.add(r.name))).slice(0, 2);
      todayEv.forEach((r) => body.append(h('div', { class: 'td-line' }, tag('오늘'), r.name)));
      nextEv.forEach((r) => {
        const d = new Date(+r.date.slice(0, 4), +r.date.slice(4, 6) - 1, +r.date.slice(6));
        const diff = Math.round((d - startOfDay(now)) / 86400000);
        body.append(h('div', { class: 'td-line muted' }, tag(`D-${diff}`), `${r.name} `, h('small', null, `${d.getMonth() + 1}/${d.getDate()}(${DAYS[d.getDay()]})`)));
      });
      if (!body.childNodes.length) body.append(h('p', { class: 'td-empty' }, meal && meal.error ? meal.error : '오늘은 일정이 없어요.'));
    })();
    return card;
  }

  // ---------- 주간 검토 ----------
  function reviewCard() {
    const G = window.Gtd;
    if (!G || !G.reviewDue()) return null;
    return h('div', { class: 'td-card td-gtd' },
      h('div', { class: 'td-hero-main' }, h('h4', null, '주간 검토할 때예요'), h('p', { class: 'td-empty' }, `수집함 ${G.count('in')}개, 기다림 ${G.count('wait')}개, 언젠가 ${G.count('some')}개. ${G.lastText()}`)),
      h('button', { class: 'gtd-b main', onclick: () => G.startReview() }, '시작'));
  }

  // ---------- 그리기 ----------
  function render() {
    if (!pane.classList.contains('on')) return;
    const a = document.activeElement;
    if (a && pane.contains(a) && a.tagName === 'INPUT' && a.type !== 'checkbox' && a.value) return; // 입력 중이면 건드리지 않음
    const now = new Date();
    const rows = lessonsToday(now);
    const part = dayPart(now);
    const hrs = hrItems(now);
    const hr = hrCard(now, hrs);
    const closing = part === 'end' && !rows.some((r) => r.state !== 'past');
    const top = part === 'morning' || part === 'end'; // 조회 전, 종례 무렵
    pane.replaceChildren(...[heroCard(rows, now, closing), top && hr, closing && closingCard(rows, now), reviewCard(), classCard(rows), !top && hr, todoCard(now, hrs, closing), schoolCard(now)].filter(Boolean));
  }
  window.Today = { render };

  // 위 막대 '쉬는 시간' 글 뒤에 다음 수업 반 이름 붙이기
  const nowEl = $('#now');
  if (nowEl) {
    new MutationObserver(() => {
      const t = nowEl.textContent;
      if (nowEl.querySelector('.now-cls') || !/쉬는 시간|점심시간|수업 전|수업 중/.test(t)) return;
      const rows = lessonsToday(new Date());
      const cur = rows.find((r) => r.state === 'now');
      const nx = rows.find((r) => r.state === 'later');
      const add = cur && /수업 중/.test(t) ? clsName(cur) : nx && !/수업 중/.test(t) ? `다음 ${clsName(nx)}` : '';
      if (add) nowEl.append(h('span', { class: 'now-cls' }, add));
    }).observe(nowEl, { childList: true, characterData: true, subtree: true });
  }

  setInterval(render, 60000);
  window.addEventListener('focus', render);
  // 시작할 때 자료를 다 읽은 뒤 한 번 그리기
  (async () => { await window.api.load(); setTimeout(render, 50); })();
})();
