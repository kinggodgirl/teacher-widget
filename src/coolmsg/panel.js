// 쿨메신저 → 할 일: 위젯 화면 쪽
// - '쪽지' 탭: 받은 쪽지 목록, 탭에 분류 안 한 쪽지 수
// - 할 일 옆 마감 표시(D-3), 마감일 고치기
// - 글을 위젯에 끌어다 놓으면 할 일로 추가
// - 설정의 "쿨메신저" 항목 (단축키, 새 쪽지 확인)
// renderer.js 의 state / save / renderList 를 씁니다.
(function () {
  const $ = (s) => document.querySelector(s);
  const { el } = window.TW;
  const api = window.api;

  // ---------- 마감일 배우기 (가중치는 data.json 의 dueModel) ----------
  DueDate.useModel(() => state.dueModel);
  // text: 날짜를 찾은 원래 글, base: 그 글을 받은 때, chosen: 선생님이 정한 마감일
  function teach(src, chosen) {
    if (!src || !src.t || !chosen) return false;
    const r = DueDate.learn(state.dueModel, src.t, src.b, chosen);
    if (!r.learned) return false;
    state.dueModel = r.model;
    save('dueModel');
    return true;
  }

  // ---------- 제목 배우기 (title-suggest.js, data.json 의 titleModel) ----------
  // 처음 한 번은 이미 쪽지로 만든 할 일에서 미리 배움. 모두 이 PC 안에서만
  function bootTitles() { // 자료를 읽은 뒤에 부름 (renderer.js 시작)
    if (state.titleModel?.boot) return;
    state.titleModel = TitleSuggest.boot(state.checklist.map((x) => ({ ...x, text: TodoTag.strip(x.text) })));
    save('titleModel');
  }
  function teachTitle(item) {
    if (!item.msgKey || !item.src?.t) return;
    const t = item.src.t, nl = t.indexOf('\n');
    if (nl < 1) return;
    bootTitles();
    const r = TitleSuggest.learn(state.titleModel, t.slice(0, nl), t.slice(nl + 1), TodoTag.strip(item.text));
    if (r.learned) { state.titleModel = r.model; save('titleModel'); }
  }

  // ---------- 할 일 추가 (빠른 추가 창 / 끌어놓기에서 옴) ----------
  function addTodo(item) {
    if (item.kind === 'event') return addEvent(item);
    const todo = { id: Date.now(), text: String(item.text).trim().slice(0, 300), done: false };
    if (item.due && /^\d{4}-\d{2}-\d{2}$/.test(item.due)) todo.due = item.due;
    if (item.hr) todo.hr = true; // 조종례 때 전할 일 (gtd/gtd.js '담임')
    if (item.from) todo.from = String(item.from).slice(0, 40);
    if (item.note) todo.note = String(item.note).slice(0, 2000);
    if (item.msgKey) todo.msgKey = Number(item.msgKey); // 나중에 📨 로 원래 모양 다시 보기
    else todo.gtd = 'in'; // 쪽지 분류에서 온 게 아니면 수집함으로 (gtd/gtd.js)
    // 날짜를 찾은 원문을 기억해 두었다가, 나중에 📅로 고치면 그때도 배웁니다
    if (item.learn && item.learn.t) {
      todo.src = { t: String(item.learn.t).slice(0, 1500), b: item.learn.b || new Date().toISOString() };
      if (todo.due) teach(todo.src, todo.due); // 빠른 추가 창에서 날짜를 고쳤으면 여기서 배움
      teachTitle(todo);
    }
    todo.text = TodoTag.add(todo.text, { msg: !!item.msgKey, ai: item.ai || null }); // 제목을 배운 뒤에 붙여, 추천하는 제목에 앞머리가 섞이지 않게
    state.checklist.push(todo);
    save('checklist');
    if (item.msgKey) {
      state.coolmsgAdded = [...(state.coolmsgAdded || []), item.msgKey].slice(-3000);
      save('coolmsgAdded');
      window.CoolSort?.dropDone(item.msgKey); // 완료로 뒀던 쪽지를 다시 할 일로
    }
    renderList();
    if (!(item.msgKey && isOpen())) showTab('checklist'); // 쪽지 탭에서 보낸 것이면 그 자리에서 이어서 분류
    renderMessages(lastList);
    if (item.msgKey) window.CoolSort?.afterAdd(item.msgKey); // 분류하던 중이면 다음 쪽지로
  }
  // ---------- 내 일정 추가·고치기 (추가 창에서 '일정'을 고름) ----------
  // calEvents: { id, date, text, time?, end?, place?, from?, msgKey?, src? } (from·src 는 원래 쪽지 보기용)
  function teachEvent(src, chosen) {
    const r = EventParse.learn(state.eventModel, src, state.settings.times, chosen);
    if (!r.learned) return;
    state.eventModel = r.model;
    save('eventModel');
  }
  function addEvent(item) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date || '')) return;
    const hm = (v) => (/^\d{2}:\d{2}$/.test(v || '') ? v : undefined);
    const fields = { date: item.date, text: String(item.text).trim().slice(0, 200), time: hm(item.time), end: hm(item.end), place: item.place ? String(item.place).slice(0, 60) : undefined };
    const list = state.calEvents || [];
    const old = item.id && list.find((x) => x.id === item.id);
    // 추천을 고쳤으면 배움 (event-parse.js). 나중에 일정 탭에서 고칠 때는 바뀐 칸만
    const src = old ? old.src : item.src;
    if (src?.t) teachEvent(src, Object.fromEntries(['date', 'time', 'place'].filter((k) => fields[k] && fields[k] !== old?.[k]).map((k) => [k, fields[k]])));
    if (old) {
      state.calEvents = list.map((x) => (x === old ? { ...old, ...fields } : x));
    } else {
      const ev = { id: Date.now(), ...fields };
      if (item.from) ev.from = String(item.from).slice(0, 40);
      if (item.msgKey) ev.msgKey = Number(item.msgKey);
      if (item.from && item.src?.t) ev.src = { t: String(item.src.t).slice(0, 1500), b: item.src.b || new Date().toISOString() };
      state.calEvents = [...list, ev];
      if (item.msgKey) {
        state.coolmsgEvents = [...(state.coolmsgEvents || []), item.msgKey].slice(-3000);
        save('coolmsgEvents');
        window.CoolSort?.dropDone(item.msgKey);
      }
    }
    save('calEvents');
    window.Today?.render();
    if (!(item.msgKey && isOpen())) { window.Calendar?.show(item.date); return; } // 쪽지 탭에서 보낸 것이면 그 자리에서 이어서 분류
    renderMessages(lastList);
    window.CoolSort?.eventAdded(state.calEvents[state.calEvents.length - 1]);
    window.CoolSort?.afterAdd(item.msgKey);
  }
  api.onTodoAdd(addTodo);

  // ---------- 할 일 꾸미기: 마감 표시, 보낸 사람·원문 ----------
  function decorate(li, item) {
    const span = li.querySelector('span');
    const del = li.querySelector('.del');
    if (item.note || item.from) span.title = `${item.from ? `보낸 사람: ${item.from}\n\n` : ''}${item.note || ''}`.trim();
    if (item.from) {
      const f = el('small', 'from', item.from);
      li.insertBefore(f, del);
    }
    const dd = DueDate.dday(item.due);
    const badge = el('button', `due ${dd ? dd.cls : 'none'}`, dd ? dd.label : '📅');
    badge.title = item.due ? `마감 ${item.due.replace(/-/g, '.')} · 눌러서 바꾸기` : '마감일 정하기';
    badge.addEventListener('click', (e) => {
      e.stopPropagation();
      // 자주 쓰는 마감일 단추 (due-quick.js). 없으면 예전처럼 날짜 칸.
      if (window.DueQuick) return openDuePop(li, item);
      const inp = el('input'); inp.type = 'date'; inp.value = item.due || ''; inp.className = 'due-pick';
      badge.replaceWith(inp);
      inp.focus(); try { inp.showPicker(); } catch {}
      let finished = false;
      const done = () => {
        if (finished) return; finished = true;
        setDue(item, inp.value);
      };
      inp.addEventListener('change', done);
      inp.addEventListener('blur', done);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Escape') renderList(); });
    });
    li.insertBefore(badge, del);
    // 쿨메신저 쪽지에서 만든 할 일: 원래 쪽지 보기 (다른 PC로 옮겨 온 할 일도)
    const m = msgFromTodo(item);
    if (m) {
      const mb = el('button', 'todo-msg', '📨');
      mb.title = '원래 쪽지 보기';
      mb.addEventListener('click', () => showDetail(m, false, { fromTodo: true }));
      li.insertBefore(mb, badge);
    }
    if (item.due && !item.done && dd && dd.diff <= 0) li.classList.add('urgent');
  }

  function setDue(item, v) {
    const before = item.due;
    if (v) item.due = v; else delete item.due;
    if (item.due && item.due !== before) teach(item.src, item.due); // 고친 날짜에서 배우기
    save('checklist'); renderList();
  }
  let duePop = null;
  function closeDuePop() { if (duePop) { duePop.remove(); duePop = null; } }
  document.addEventListener('mousedown', (e) => { if (duePop && !duePop.contains(e.target) && !e.target.closest?.('.due')) closeDuePop(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDuePop(); });
  function openDuePop(li, item) {
    const again = duePop && duePop.parentNode === li;
    closeDuePop();
    if (again) return;
    duePop = el('div', 'dq-pop');
    duePop.append(DueQuick.build({ value: item.due || null, onPick: (v) => { closeDuePop(); setDue(item, v); } }));
    li.append(duePop);
  }

  // 할 일에 붙어 있는 쪽지 정보(보낸 사람 from, 원문 note, 날짜 찾은 원문 src {t:'제목\n본문', b:받은 때}) → 자세히 보기용
  function msgFromTodo(item) {
    if (!item || !(item.from || item.note || (item.src && item.from))) return null;
    const st = item.src && typeof item.src.t === 'string' ? item.src.t : '';
    const nl = st.indexOf('\n');
    const title = nl >= 0 ? st.slice(0, nl).trim() : '';
    const body = (nl >= 0 ? st.slice(nl + 1) : st).trim() || item.note || item.text || '';
    return { key: item.msgKey || 0, verify: true, sender: item.from || '', senderId: '', date: (item.src && item.src.b) || null, title, text: body, files: [] };
  }

  // ---------- 쪽지 목록 ----------
  let lastList = null;
  const fmtWhen = (iso) => {
    if (!iso) return '';
    const d = new Date(iso), now = new Date();
    const hm = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return `오늘 ${hm}`;
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return `어제 ${hm}`;
    return `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
  };
  const TODO_WORDS = /(까지|마감|제출|회신|협조|부탁|요청|확인\s*바랍|입력|신청|작성)/;

  // ---------- 쪽지 즐겨찾기 (★) ----------
  // 쪽지 목록은 최근 40개만 읽으므로, 별표한 쪽지는 내용을 통째로 data.json 의 coolmsgFav 에 남겨 둡니다.
  let favOnly = false;
  const favList = () => state.coolmsgFav || [];
  const isFav = (m) => favList().some((x) => x.key === m.key);
  function toggleFav(m) {
    if (isFav(m)) state.coolmsgFav = favList().filter((x) => x.key !== m.key);
    else {
      const { key, sender, senderId, title, text, full, date, files } = m;
      state.coolmsgFav = [{ key, sender, senderId, title, text, full, date, files: files || [], favAt: new Date().toISOString() }, ...favList()].slice(0, 200);
    }
    save('coolmsgFav');
    renderMessages(lastList);
  }
  function setFavOnly(v) {
    favOnly = v;
    const b = $('#coolFavOnly');
    b.classList.toggle('on', v);
    b.textContent = v ? '★ 즐겨찾기' : '☆';
    b.title = v ? '모든 쪽지 보기' : '별표한 쪽지만 보기';
    runSearch(); // 검색어가 있으면 지난 쪽지 검색, 없으면 그냥 다시 그림
  }

  // ---------- 지난 쪽지까지 검색 ----------
  // 검색칸에 글을 쓰면 최근 60개가 아니라 이 PC에 남은 받은 쪽지 전체에서 찾습니다(갈래와 상관없이).
  // 별표만 보기일 때는 별표한 쪽지 안에서만 찾습니다.
  let found = null; // { q, r: coolSearch 결과, more: 더 받는 중 }
  let searchSeq = 0;
  let searchTimer = 0;
  const searching = () => !favOnly && !!$('#coolSearch').value.trim();
  function runSearch() {
    clearTimeout(searchTimer);
    const q = $('#coolSearch').value.trim();
    if (!q || favOnly) { found = null; renderMessages(lastList); return; }
    if (found && found.q === q) { renderMessages(lastList); return; }
    found = { q, r: null };
    renderMessages(lastList);
    searchTimer = setTimeout(async () => {
      const my = ++searchSeq;
      const r = await api.coolSearch(q, 0);
      if (my !== searchSeq || !found || found.q !== q) return;
      found.r = r;
      renderMessages(lastList);
    }, 250);
  }
  async function searchMore() {
    if (!found || !found.r || found.more) return;
    const { q, r } = found;
    found.more = true;
    const my = searchSeq;
    const n = await api.coolSearch(q, r.messages.length);
    if (my !== searchSeq || !found || found.q !== q) return;
    found.more = false;
    if (n.ok) r.messages = r.messages.concat(n.messages);
    renderMessages(lastList);
  }
  const yearOf = (iso) => (iso ? new Date(iso).getFullYear() : 0);
  const fmtDay = (iso) => { const d = new Date(iso); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };

  const isOpen = () => $('#message').classList.contains('on');
  function renderMessages(r) {
    paintBadge(); // 분류할 때마다 탭의 수도 맞춤
    const box = $('#coolList');
    box.innerHTML = '';
    const q = $('#coolSearch').value.trim();
    const deep = searching();
    if (deep) {
      if (!found || found.q !== q || !found.r) { box.append(el('p', 'cool-empty', '지난 쪽지까지 찾는 중…')); return; }
      r = found.r;
    }
    if (favOnly) r = { ok: true, seenKey: Infinity, messages: [...favList()].sort((a, b) => b.key - a.key) };
    const kept = !deep && !favOnly && window.CoolSort?.stored(); // 완료 갈래 (검색 중이면 전체에서 찾은 결과를 보여 줌)
    if (kept) r = { ok: true, seenKey: Infinity, messages: kept };
    if (!r) return;
    if (!r.ok) { box.append(el('p', 'cool-empty', r.error)); return; }
    const added = new Set(state.coolmsgAdded || []);
    const hit = (m) => !q || `${m.sender} ${m.title} ${m.text}`.includes(q);
    let msgs = deep ? r.messages : r.messages.filter(hit);
    // 할 일·참고·넘김·완료 분류 (coolmsg/sort.js): 지금 고른 갈래만, 급한 순으로. 검색 결과는 갈래 없이 최근 순.
    if (window.CoolSort) msgs = CoolSort.arrange(msgs, { added, favOnly, search: deep, recent: (lastList?.messages || []).filter(hit) });
    if (deep) {
      const from = r.first ? ` (${fmtDay(r.first)}부터 받은 ${r.all.toLocaleString()}개 중)` : '';
      box.append(el('p', 'cool-found', r.total ? `${r.total.toLocaleString()}개 찾았어요${from}. 최근 것부터.` : `찾는 쪽지가 없어요${from}.`));
      if (!r.total) return;
    }
    if (!msgs.length) {
      box.append(el('p', 'cool-empty', q ? '찾는 쪽지가 없어요.' : window.CoolSort?.emptyText(favOnly) || (favOnly ? '별표한 쪽지가 없어요. 쪽지의 ☆ 를 누르면 여기에 모여요.' : '받은 쪽지가 없어요.')));
      return;
    }
    // 완료는 많이 쌓이므로 최근 것만 그리고, 나머지는 검색으로 찾음
    const older = kept ? msgs.length - 100 : 0;
    if (older > 0) msgs = msgs.slice(0, 100);
    const thisYear = new Date().getFullYear();
    for (const m of msgs) {
      m.files = m.files || [];
      const card = el('div', 'cool-msg');
      if (m.key > (r.seenKey || 0)) card.classList.add('new');
      const head = el('div', 'cm-head');
      const fav = isFav(m);
      const star = el('button', `cm-fav${fav ? ' on' : ''}`, fav ? '★' : '☆');
      star.title = fav ? '즐겨찾기 풀기' : '즐겨찾기 (지워지지 않게 보관)';
      star.addEventListener('click', () => toggleFav(m));
      if (fav) card.classList.add('faved');
      const when = yearOf(m.date) && yearOf(m.date) !== thisYear ? `${yearOf(m.date)}. ${fmtWhen(m.date)}` : fmtWhen(m.date);
      head.append(star, el('b', '', m.sender), el('span', '', ` · ${when}${m.files.length ? ' · 📎' : ''}`));
      const body = `${m.title}\n${m.text}`;
      const info = DueDate.parseDueInfo(body, m.date);
      let due = info && info.strong ? info.date : null;
      // 검색으로 꺼낸 지난 쪽지는 마감이 이미 지난 것투성이라 빨간 표시를 붙이지 않음
      if (deep && due && DueDate.dday(due).diff < 0) due = null;
      if (due) head.append(el('span', 'cm-due', `📅 ${Number(due.slice(5, 7))}/${Number(due.slice(8))}`));
      else if (TODO_WORDS.test(body)) head.append(el('span', 'cm-due', '할 일?'));
      const title = el('div', 'cm-title', DueDate.suggestTitle(m.title, m.text));
      const text = el('div', 'cm-text', m.text);
      text.title = m.text + (m.files.length ? `\n\n📎 ${m.files.join(', ')}` : '');
      const btn = el('button', 'small cm-add', added.has(m.key) ? '✓ 추가됨' : '+ 할 일');
      if (added.has(m.key)) btn.classList.add('added');
      btn.addEventListener('click', () => { window.CoolSort?.stopNext(); return api.coolQuick({ key: m.key, title: m.title, text: m.text, sender: m.sender, date: m.date, dueModel: state.dueModel }); });
      card.append(head, title, text, btn);
      card.title = '두 번 누르면 자세히 보기';
      card.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) showDetail(m, added.has(m.key)); });
      window.CoolSort?.decorate(card, m, { added: added.has(m.key), fav, due });
      window.CoolReply?.decorate(card, m); // 쿨메신저에서 안 읽은 쪽지 (reply.js)
      box.appendChild(card);
    }
    if (deep && r.messages.length < r.total) {
      const more = el('button', 'small cool-more', found.more ? '불러오는 중…' : `더 보기 (${(r.total - r.messages.length).toLocaleString()}개 남음)`);
      more.addEventListener('click', searchMore);
      box.appendChild(more);
    }
    if (older > 0) box.append(el('p', 'cool-empty', `이전에 끝낸 쪽지 ${older}개는 위 검색 칸에서 찾을 수 있어요.`));
  }

  // ---------- 쪽지 자세히 보기 (목록에서 두 번 누르기) ----------
  const fmtFull = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. (${'일월화수목금토'[d.getDay()]}) ${d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`;
  };
  function closeDetail() { document.getElementById('coolDetail')?.remove(); }
  function showDetail(m, isAdded, opts = {}) {
    closeDetail();
    const wrap = el('div'); wrap.id = 'coolDetail';
    const box = el('div', 'cd-box');
    const head = el('div', 'cd-head');
    head.append(el('b', '', m.sender), el('span', 'cd-id', m.senderId ? ` (${m.senderId})` : ''), el('span', 'cd-when', fmtFull(m.date)));
    const now = el('div', 'cd-now'); // 지금 수업 중인지 (../who-now.js)
    window.WhoNow?.show(now, m.sender);
    const title = el('div', 'cd-title', m.title || '(제목 없음)');
    const info = DueDate.parseDueInfo(`${m.title}\n${m.text}`, m.date);
    if (info && info.strong) title.append(el('span', 'cm-due', `📅 ${Number(info.date.slice(5, 7))}/${Number(info.date.slice(8))} 마감?`));
    const body = el('div', 'cd-body', m.full || m.text || '');
    box.append(head, now, title, body);
    if (m.files && m.files.length) box.append(el('div', 'cd-files', `📎 ${m.files.join(', ')}`));
    const row = el('div', 'cd-btns');
    const add = el('button', 'small', isAdded ? '✓ 추가됨 (한 번 더 추가)' : '+ 할 일');
    add.addEventListener('click', () => { closeDetail(); api.coolQuick({ key: m.key, title: m.title, text: m.text, sender: m.sender, date: m.date, dueModel: state.dueModel }); });
    const copy = el('button', 'small', '글 복사');
    copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(m.full || m.text || ''); copy.textContent = '복사했어요'; } catch {} });
    const star = el('button', 'small cd-fav');
    const showStar = () => { star.textContent = isFav(m) ? '★' : '☆'; star.title = isFav(m) ? '즐겨찾기 풀기' : '즐겨찾기'; star.classList.toggle('on', isFav(m)); };
    showStar();
    star.addEventListener('click', () => { toggleFav(m); showStar(); });
    const close = el('button', 'small', '닫기 (Esc)');
    close.addEventListener('click', closeDetail);
    if (opts.fromTodo) row.append(copy, close); // 할 일에서 연 쪽지: 보기와 답장
    else row.append(star, add, copy, close);
    box.append(row);
    if (!opts.fromTodo) window.CoolSort?.detail(box, m, closeDetail);
    wrap.append(box);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) closeDetail(); });
    document.body.append(wrap);
    close.focus();
    window.CoolAi?.detail(box, m, opts.fromTodo ? null : (kind, ai) => { // 클로드가 정리한 것으로 추가 창 채우기 (ai/ai-ui.js)
      closeDetail(); api.coolQuick({ key: m.key, title: m.title, text: m.text, full: m.full, sender: m.sender, date: m.date, dueModel: state.dueModel, kind, ai });
    });
    window.CoolRich?.enhance(box, m); // 쿨메신저 원래 모양·첨부 열기 (rich.js)
    window.CoolReply?.enhance(box, m, opts); // 쿨메신저 읽음·답장 (reply.js)
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.getElementById('coolDetail')) closeDetail(); });

  // 목록 받아 두기. 최근 60개 밖에서는 아직 분류 안 한 쪽지만 남김 (sort.js trim)
  let listAt = 0;
  async function fetchList() {
    lastList = await api.coolList();
    listAt = Date.now();
    if (lastList.ok) window.CoolSort?.trim(lastList);
  }
  // 분류 안 한 쪽지 수 (오늘 화면의 퇴근 전 마무리). 아직 모르면 null 을 주고, 읽은 뒤 오늘 화면을 다시 그림
  let counting = false;
  function inboxCount() {
    if (!counting && Date.now() - listAt > 5 * 60 * 1000 && !isOpen()) {
      counting = true;
      fetchList().catch(() => {}).finally(() => { listAt = Date.now(); counting = false; renderMessages(lastList); window.Today?.render(); });
    }
    return unsorted();
  }
  const unsorted = () => (lastList?.ok && window.CoolSort ? CoolSort.inboxCount(lastList.messages) : null);

  // 쪽지 탭 열기. 읽어 둔 목록이 있으면 먼저 보여 주고 새로 읽어 바꿈
  // inbox: '받은 쪽지' 갈래로, fresh: ↻ 새로고침
  async function openPanel({ inbox = false, fresh = false } = {}) {
    if (!isOpen()) { showTab('message'); $('main').scrollTop = 0; }
    if (inbox) window.CoolSort?.setView('inbox');
    if (fresh || !lastList?.ok) $('#coolList').innerHTML = '<p class="cool-empty">쪽지를 읽는 중…</p>';
    await fetchList();
    found = null; // 검색도 다시
    redraw();
    markSeen();
  }
  // 보던 자리 그대로 다시 그림
  function redraw() {
    const pane = $('main'), top = pane.scrollTop;
    if (searching()) runSearch(); else renderMessages(lastList);
    if (isOpen()) pane.scrollTop = top;
  }
  function markSeen() {
    if (!isOpen() || !lastList?.ok || !lastList.maxKey) return;
    api.coolSeen(lastList.maxKey); setFresh(0);
  }
  // 목록만 조용히 다시 읽음 (새 쪽지가 왔을 때, 미뤄 둔 읽음이 끝났을 때)
  async function refresh() {
    const r = await api.coolList();
    if (!r.ok) return;
    window.CoolSort?.trim(r);
    lastList = r; listAt = Date.now();
    redraw();
    if (document.hasFocus()) markSeen(); // 쪽지 탭을 보고 있었으면 본 것으로
    window.Today?.render();
  }
  window.addEventListener('focus', markSeen);
  // 새 쪽지 알림을 눌렀을 때: 목록을 열고 그 쪽지를 바로 보여 줌 (key 0: 여러 개라 목록만)
  async function openKey(key) {
    await openPanel({ inbox: true });
    const m = key && lastList.ok && lastList.messages.find((x) => x.key === key);
    if (m) showDetail(m, (state.coolmsgAdded || []).includes(m.key));
  }

  // ---------- 탭의 숫자 ----------
  // 분류 안 한 쪽지 수. 아직 안 본 새 쪽지가 있으면 빨갛게
  let freshCount = 0;
  function setFresh(n) { freshCount = n; paintBadge(); }
  function paintBadge() {
    const b = $('#coolBadge');
    const n = unsorted() || 0;
    b.textContent = n > 99 ? '99+' : String(n);
    b.hidden = !n;
    b.classList.toggle('fresh', freshCount > 0);
    b.title = `분류 안 한 쪽지 ${n}개`;
  }

  // ---------- 끌어다 놓기 ----------
  // (파일을 떨어뜨려 위젯 화면이 바뀌는 것도 막음)
  document.addEventListener('dragover', (e) => {
    e.preventDefault();
    const hasText = [...e.dataTransfer.types].includes('text/plain');
    e.dataTransfer.dropEffect = hasText ? 'copy' : 'none';
    document.body.classList.toggle('drop-hint', hasText);
  });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drop-hint'); });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    document.body.classList.remove('drop-hint');
    const t = e.dataTransfer.getData('text/plain');
    if (t && t.trim()) api.coolQuick({ text: t.trim().slice(0, 4000), date: new Date().toISOString(), dueModel: state.dueModel });
  });

  // ---------- 설정 ----------
  const KEYNAME = { Control: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Super: 'Win' };
  const pretty = (acc) => (acc ? acc.split('+').map((k) => KEYNAME[k] || k).join(' + ') : '꺼짐');
  // 단축키 칸: 눌러서 새 단축키 입력, 끄기
  function bindHotkey(hk, off, { get, set, name }) {
    const show = (acc) => { hk.textContent = pretty(acc); };
    get().then(show);
    let recording = false;
    hk.addEventListener('click', () => { recording = true; hk.textContent = '새 단축키를 누르세요…'; hk.classList.add('rec'); });
    hk.addEventListener('blur', () => { if (recording) { recording = false; hk.classList.remove('rec'); get().then(show); } });
    hk.addEventListener('keydown', async (e) => {
      if (!recording) return;
      e.preventDefault();
      if (e.key === 'Escape') { hk.blur(); return; }
      if (['Control', 'Alt', 'Shift', 'Meta', 'HangulMode', 'Process'].includes(e.key)) return;
      const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
      if (!mods.length || (mods.length === 1 && mods[0] === 'Shift')) { hk.textContent = 'Ctrl 이나 Alt 와 함께 눌러 주세요'; return; }
      const code = e.code.startsWith('Key') ? e.code.slice(3) : e.code.startsWith('Digit') ? e.code.slice(5) : /^F\d+$/.test(e.code) ? e.code : e.code === 'Space' ? 'Space' : null;
      if (!code) return;
      const acc = [...mods, code].join('+');
      recording = false; hk.classList.remove('rec');
      const r = await set(acc);
      if (r.ok) { state.settings[name] = acc; show(acc); }
      else { hk.textContent = '다른 프로그램이 쓰는 키예요'; setTimeout(() => show(r.current), 1800); }
      hk.blur();
    });
    off.addEventListener('click', async () => {
      const r = await set(''); state.settings[name] = 'off'; show(r.current);
    });
  }
  function buildSettings() {
    const anchor = [...document.querySelectorAll('#settings h3')].find((h) => h.textContent.includes('교시 시간'));
    const sec = el('div'); sec.id = 'coolSettings';
    sec.innerHTML = `
      <h3>쿨메신저 → 할 일</h3>
      <div class="row">할 일 적기 단축키 <button id="coolHotkey" class="small" title="눌러서 새 단축키 입력"></button>
        <button id="coolHotkeyOff" class="link">끄기</button></div>
      <p class="cool-help">어디서든 단축키를 누르면 할 일 적는 창이 떠요. 글을 드래그로 고르고 누르면 그 글이 채워져요. 글을 위젯 위로 끌어다 놓아도 됩니다.</p>
      <div class="row">오늘 날짜 넣기 단축키 <button id="dateHotkey" class="small" title="눌러서 새 단축키 입력"></button>
        <button id="dateHotkeyOff" class="link">끄기</button></div>
      <p class="cool-help">파일 이름을 적을 때처럼 커서가 있는 자리에 오늘 날짜(예: 261224)를 넣어요.</p>
      <label class="row"><input type="checkbox" id="coolWatch"> 새 쪽지가 오면 쪽지 탭에 표시</label>
      <label class="row"><input type="checkbox" id="coolNotify"> 새 쪽지가 오면 화면 오른쪽 아래에 팝업 띄우기 (수업 시간에는 개수만)</label>
      <label class="row"><input type="checkbox" id="coolAutoGet"> 새 쪽지의 첨부파일 미리 받기</label>
      <p class="cool-help">손을 멈춘 때 받고, 수업 시간에는 받지 않아요. 미리 받은 쪽지는 보낸 분께 읽음으로 보일 수 있어요. 위젯에서는 열어 볼 때까지 안 읽음으로 남아요.</p>
      <label class="row"><input type="checkbox" id="coolMonthDir"> 받은 파일을 달마다 새 폴더에 저장 (9_쿨메세지 아래 이번 달 폴더)</label>
      <label class="row">쪽지 폴더 <input id="coolDir" class="field" style="flex:1;width:auto;padding:4px 8px" placeholder="비워 두면 자동으로 찾아요"></label>
      <div class="row">마감일 배운 것 <span id="dueLearned" class="cool-help"></span>
        <button id="dueReset" class="link" title="배운 것을 지우고 처음 규칙으로">처음으로</button></div>
      <div class="row">일정 배운 것 <span id="eventLearned" class="cool-help"></span>
        <button id="eventReset" class="link" title="배운 것을 지우고 처음 규칙으로">처음으로</button></div>
      <div class="row">제목 배운 것 <span id="titleLearned" class="cool-help"></span>
        <button id="titleReset" class="link" title="배운 것을 지우고 처음 규칙으로">처음으로</button></div>
      <label class="row"><input type="checkbox" id="titleLogOn"> 쪽지와 정한 제목 기록하기</label>
      <div class="row">제목 기록 <span id="titleLogSay" class="cool-help"></span>
        <button id="titleLogShow" class="link" title="기록 파일이 있는 폴더 열기">파일 보기</button>
        <button id="titleLogClear" class="link">지우기</button></div>
      <p class="cool-help">쪽지로 할 일을 만들 때마다 쪽지 글과 정한 제목을 이 PC에만 모아 둬요. 할 일을 지워도 남고, 위젯이 보내지는 않아요. 많이 모이면 제목 추천을 실제 사례로 가르칠 수 있어요.</p>
      <div class="row">제목 규칙 다듬기 <button id="titleSample" class="small">가린 글 만들기</button></div>
      <p class="cool-help" id="titleSampleSay">지난 쪽지에서 이름과 숫자, 드문 말을 가린 글을 만들어 보여 줘요. 위젯이 보내지는 않아요.</p>`;
    if (anchor) anchor.before(sec); else $('#settings').prepend(sec);
    bindHotkey($('#coolHotkey'), $('#coolHotkeyOff'), { get: api.coolGetHotkey, set: api.coolSetHotkey, name: 'coolmsgHotkey' });
    bindHotkey($('#dateHotkey'), $('#dateHotkeyOff'), { get: api.dateGetHotkey, set: api.dateSetHotkey, name: 'dateHotkey' });
    $('#coolWatch').addEventListener('change', (e) => { state.settings.coolmsgWatch = e.target.checked; save('settings'); if (!e.target.checked) setFresh(0); });
    $('#coolNotify').addEventListener('change', (e) => { state.settings.coolmsgNotify = e.target.checked; save('settings'); });
    $('#coolAutoGet').addEventListener('change', (e) => { state.settings.coolmsgAutoGet = e.target.checked; save('settings'); });
    $('#coolMonthDir').addEventListener('change', (e) => { state.settings.coolmsgMonthDir = e.target.checked; save('settings'); });
    $('#dueReset').addEventListener('click', () => {
      if (!state.dueModel) return;
      delete state.dueModel; window.api.save({ dueModel: null }); fillSettings();
    });
    $('#eventReset').addEventListener('click', () => {
      if (!state.eventModel) return;
      delete state.eventModel; window.api.save({ eventModel: null }); fillSettings();
    });
    $('#titleReset').addEventListener('click', () => {
      state.titleModel = { n: 0, boot: 1 }; save('titleModel'); fillSettings(); // boot: 지운 뒤 다시 미리 배우지 않게
    });
    $('#titleLogOn').addEventListener('change', (e) => { state.settings.titleLog = e.target.checked; save('settings'); });
    $('#titleLogShow').addEventListener('click', () => api.coolTitleLogShow());
    $('#titleLogClear').addEventListener('click', async (e) => { // 잘못 누르지 않게 두 번 눌러야 지움
      const b = e.currentTarget;
      if (b.dataset.sure) { delete b.dataset.sure; b.textContent = '지우기'; await api.coolTitleLogClear(); fillSettings(); return; }
      b.dataset.sure = '1'; b.textContent = '정말 지우기';
      setTimeout(() => { delete b.dataset.sure; b.textContent = '지우기'; }, 4000);
    });
    $('#titleSample').addEventListener('click', async (e) => {
      const b = e.currentTarget, say = $('#titleSampleSay');
      b.disabled = true; say.textContent = '쪽지를 읽고 가리는 중…';
      const r = await api.coolTitleSample().catch((err) => ({ ok: false, error: err.message }));
      b.disabled = false;
      if (!r.ok || !r.n) { say.textContent = r.ok ? '보여 줄 만한 쪽지를 찾지 못했어요.' : r.error; return; }
      say.textContent = `쪽지 ${r.n}개로 만들었어요.`;
      window.Flow.preview({
        title: '가린 글 확인', text: r.text, name: '제목연습',
        tip: '이름, 숫자, 몇 사람만 쓴 말은 ○○로 가렸어요. 그래도 완벽하지는 않으니 남은 이름이나 민감한 말이 없는지 보고, 있으면 지운 뒤 복사하세요. 위젯이 보내지는 않아요.',
      });
    });
    $('#coolDir').addEventListener('change', (e) => { state.settings.coolmsgDir = e.target.value.trim(); save('settings'); });
  }
  function fillSettings() {
    $('#coolWatch').checked = state.settings.coolmsgWatch !== false;
    $('#coolAutoGet').checked = state.settings.coolmsgAutoGet !== false;
    $('#coolMonthDir').checked = state.settings.coolmsgMonthDir !== false;
    $('#coolNotify').checked = state.settings.coolmsgNotify !== false;
    $('#coolDir').value = state.settings.coolmsgDir || '';
    const n = state.dueModel?.n || 0;
    const top = DueDate.learnedWords(state.dueModel, 5).filter((x) => x.w > 0).map((x) => `'${x.word}'`);
    $('#dueLearned').textContent = n ? `${n}번 고쳐 주심${top.length ? ` · 중요하게 본 말: ${top.join(', ')}` : ''}` : '아직 없음 (📅로 날짜를 고치면 배워요)';
    const tm = state.titleModel;
    $('#titleLearned').textContent = tm?.n ? `${tm.n}번 고쳐 주심` : '아직 없음 (추천한 제목을 고치면 배워요)';
    $('#titleLogOn').checked = state.settings.titleLog !== false;
    api.coolTitleLog?.().then((s) => { $('#titleLogSay').textContent = s.n ? `${s.n}개 모음 · 직접 고치거나 적은 것 ${s.edited}개` : '아직 없음'; }).catch(() => {});
    const em = state.eventModel;
    $('#eventLearned').textContent = em?.n ? `${em.n}번 고쳐 주심${em.places.length ? ` · 기억한 장소: ${em.places.slice(0, 5).join(', ')}${em.places.length > 5 ? ` 외 ${em.places.length - 5}곳` : ''}` : ''}` : '아직 없음 (일정의 날짜·시간·장소를 고치면 배워요)';
  }

  // ---------- 화면 만들기 ----------
  function build() {
    const tab = el('button', '', '쪽지'); // 아이콘과 자리는 ui/ui.js
    tab.dataset.tab = 'message';
    const badge = el('i', 'cool-badge'); badge.id = 'coolBadge'; badge.hidden = true;
    tab.append(badge);
    $('#tabs').append(tab);
    tab.addEventListener('click', () => openPanel());
    const pane = el('section', 'pane'); pane.id = 'message';
    pane.innerHTML = `
      <div id="coolPanel">
        <div class="cool-top">
          <input id="coolSearch" class="field" type="search" placeholder="지난 쪽지까지 검색 (보낸 사람, 내용, 첨부)" title="띄어 쓰면 낱말이 모두 들어 있는 쪽지를 찾아요">
          <button id="coolFavOnly" class="small" title="별표한 쪽지만 보기">☆</button>
          <button id="coolRefresh" class="small" title="새로고침">↻</button>
        </div>
        <div id="coolList"></div>
      </div>`;
    $('#checklist').before(pane);
    $('#coolRefresh').addEventListener('click', () => openPanel({ fresh: true }));
    $('#coolSearch').addEventListener('input', runSearch);
    $('#coolFavOnly').addEventListener('click', () => setFavOnly(!favOnly));
    api.onCoolNew(({ count }) => {
      const changed = count !== freshCount;
      if (state.settings.coolmsgWatch !== false) setFresh(count);
      // 쪽지 파일은 커서, 안 보고 있을 때는 새 쪽지 수가 바뀌었을 때만 다시 읽음
      if (isOpen() || changed || !lastList) refresh();
    });
    api.onCoolOpen(openKey);
    api.onCoolRead(() => { if (isOpen()) refresh(); });
    buildSettings();
    $('#btnSettings').addEventListener('click', fillSettings);
    // 이미 그려진 목록에 마감 표시 붙이기
    renderList();
  }

  window.CoolMsg = {
    decorate, addTodo, teach, teachTitle, bootTitles, inboxCount, isOpen,
    open: openPanel, // 쪽지 탭 열기 (ui/today.js)
    freshCount: () => freshCount,
    // 할 일에 붙은 원래 쪽지 열기. reply: 답장 칸에 바로 쓰게 (after-done.js)
    openFromTodo: (item, opts = {}) => { const m = msgFromTodo(item); if (m) showDetail(m, false, { ...opts, fromTodo: true }); },
    // 쪽지 분류(sort.js)에서 씀
    rerender: () => renderMessages(lastList), setFavOnly, isFav, toggleFav,
    // hr: '담임'을 켠 채로, kind 'event': '일정'으로 추가 창 열기
    quick: (m, { hr = false, kind = 'todo', ai } = {}) => api.coolQuick({ key: m.key, title: m.title, text: m.text, full: m.full, sender: m.sender, date: m.date, dueModel: state.dueModel, hr, kind, ai }),
    showDetail: (m, opts) => showDetail(m, (state.coolmsgAdded || []).includes(m.key), opts),
    waiting: () => (lastList?.ok && window.CoolSort ? CoolSort.inbox(lastList.messages) : []), // 분류 안 한 쪽지 (ai/batch-ui.js)
  };
  build();
})();
