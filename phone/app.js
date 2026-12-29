// 교사 위젯 폰 화면
// PC 위젯이 OneDrive에 써 둔 teacher-widget-phone.json 을 Microsoft Graph로 읽어 보여 줍니다.
// 할 일 추가·체크는 같은 폴더의 phone-inbox/ 에 작은 파일로 올리고, PC 위젯이 10분마다 받아 수집함에 넣습니다(src/phone-inbox.js).
// 이 페이지는 GitHub Pages에 올라가 있지만, 선생님 자료는 GitHub로 가지 않고 폰 ↔ OneDrive 사이에서만 오갑니다.
(() => {
  const CFG = window.TW_CONFIG || {};
  const R = window.TWRules; // 날짜 묶음·차시 예정 (rules.js)
  const LS = {
    get: (k) => { try { return localStorage.getItem('tw.' + k); } catch { return null; } },
    set: (k, v) => { try { v == null ? localStorage.removeItem('tw.' + k) : localStorage.setItem('tw.' + k, v); } catch {} },
  };
  const SCOPES = ['Files.ReadWrite']; // 할 일 적기·체크 때문에 쓰기 권한도 씀
  const GRAPH = 'https://graph.microsoft.com/v1.0';
  const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  const MEMO_BG = { yellow: '#fff7b1', pink: '#ffd9e6', green: '#d8f5c9', blue: '#d4ecff', purple: '#e9dcff', gray: '#ececec' };

  const $ = (s) => document.querySelector(s);
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const ymd8 = (d) => ymd(d).replace(/-/g, '');
  const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
    return el;
  }

  // ---------- 설정값 ----------
  const params = new URLSearchParams(location.search);
  if (params.get('client')) { LS.set('clientId', params.get('client').trim()); history.replaceState(null, '', location.pathname); }
  const clientId = () => (CFG.clientId || LS.get('clientId') || '').trim();
  const filePath = () => LS.get('filePath') || CFG.filePath || '교사위젯/teacher-widget-phone.json';
  const redirectUri = location.origin + location.pathname.replace(/index\.html$/, '');

  // ---------- 로그인 (MSAL) ----------
  let msal = null, account = null;
  async function initAuth() {
    msal = new window.msal.PublicClientApplication({
      auth: {
        clientId: clientId(),
        authority: `https://login.microsoftonline.com/${CFG.tenant || 'common'}`,
        redirectUri,
        navigateToLoginRequestUrl: false,
      },
      cache: { cacheLocation: 'localStorage' },
    });
    await msal.initialize();
    const res = await msal.handleRedirectPromise();
    if (res && res.account) msal.setActiveAccount(res.account);
    account = msal.getActiveAccount() || msal.getAllAccounts()[0] || null;
    if (account) { msal.setActiveAccount(account); LS.set('hint', account.username); }
  }
  async function token(quiet) { // quiet: 저절로 새로 받을 때는 보던 화면을 로그인 화면으로 바꾸지 않음
    try {
      return (await msal.acquireTokenSilent({ scopes: SCOPES, account })).accessToken;
    } catch (e) {
      if (!quiet && (e instanceof window.msal.InteractionRequiredAuthError || /interaction_required|login_required|consent_required/.test(e.errorCode || ''))) {
        await msal.acquireTokenRedirect({ scopes: SCOPES, account });
        return new Promise(() => {}); // 로그인 화면으로 넘어감
      }
      throw e;
    }
  }
  const login = () => msal.loginRedirect({ scopes: SCOPES, prompt: 'select_account' });
  // 브라우저를 닫으면 로그인 도구(MSAL 4)가 로그인 기록을 지웁니다. 로그인할 때 '로그인 상태 유지'에서 '예'를 골랐으면 남습니다.
  // 지워졌더라도 지난번 계정으로 한 번은 저절로 로그인해 봅니다. Microsoft 쪽 로그인이 살아 있으면 아무것도 묻지 않고 돌아옵니다.
  // 열 때마다 되풀이하지 않게 표시(auto)를 남기고, 로그인하지 못하고 돌아왔으면 로그인 화면을 보여 줍니다.
  const AUTO = 'tw.auto';
  async function autoLogin() {
    const loginHint = LS.get('hint');
    let tried = true;
    try { tried = !!sessionStorage.getItem(AUTO); sessionStorage.removeItem(AUTO); if (loginHint && !tried) sessionStorage.setItem(AUTO, '1'); } catch { return false; }
    if (!loginHint || tried) return false;
    try { await msal.loginRedirect({ scopes: SCOPES, loginHint }); return true; } catch { return false; }
  }
  const logout = () => { LS.set('hint', null); LS.set('snap', null); LS.set('itemId', null); LS.set('parentId', null); msal.logoutRedirect({ account, postLogoutRedirectUri: redirectUri }); };

  // ---------- OneDrive에서 파일 읽기 ----------
  async function graph(url, tk) {
    const r = await fetch(url.startsWith('http') ? url : GRAPH + url, { headers: { Authorization: `Bearer ${tk}` } });
    if (!r.ok) {
      let msg = ''; try { msg = (await r.json()).error.message; } catch {}
      const err = new Error(msg || `HTTP ${r.status}`); err.status = r.status; throw err;
    }
    return r.json();
  }
  async function findItem(tk) {
    // 1) 기억해 둔 파일  2) 정해 둔 경로  3) OneDrive 전체에서 이름으로 찾기
    // OneDrive가 충돌을 만나면 기억해 둔 파일을 'teacher-widget-phone-컴퓨터이름.json'으로 바꿔 두고
    // 새 파일을 따로 만듭니다. 그러면 옛 파일만 계속 읽게 되니, 이름이 바뀐 파일은 버리고 다시 찾습니다.
    const id = LS.get('itemId');
    const fileName = filePath().split('/').pop() || 'teacher-widget-phone.json';
    if (id) {
      try {
        const item = await graph(`/me/drive/items/${encodeURIComponent(id)}`, tk);
        if (item.name === fileName && item.file && !item.deleted) return item;
      } catch (e) { if (e.status !== 404) throw e; }
      LS.set('itemId', null); LS.set('parentId', null);
    }
    const p = filePath().split('/').map(encodeURIComponent).join('/');
    try { return await graph(`/me/drive/root:/${p}`, tk); } catch (e) { if (e.status !== 404) throw e; }
    const found = await graph(`/me/drive/root/search(q='teacher-widget-phone.json')?$select=id,name,lastModifiedDateTime,file`, tk);
    const files = (found.value || []).filter((f) => f.name === 'teacher-widget-phone.json' && f.file)
      .sort((a, b) => String(b.lastModifiedDateTime).localeCompare(String(a.lastModifiedDateTime)));
    if (!files[0]) { const err = new Error('nofile'); err.code = 'nofile'; throw err; }
    return graph(`/me/drive/items/${encodeURIComponent(files[0].id)}`, tk);
  }
  let tagSeen = ''; // 마지막으로 받은 파일의 판. 같으면 다시 받지 않음
  async function loadSnapshot(onlyNew) {
    const tk = await token(onlyNew);
    const item = await findItem(tk);
    LS.set('itemId', item.id);
    if (item.parentReference && item.parentReference.id) LS.set('parentId', item.parentReference.id);
    const tag = item.cTag || item.eTag || '';
    if (onlyNew && tag && tag === tagSeen) return null;
    const url = item['@microsoft.graph.downloadUrl'];
    const r = url ? await fetch(url) : await fetch(`${GRAPH}/me/drive/items/${encodeURIComponent(item.id)}/content`, { headers: { Authorization: `Bearer ${tk}` } });
    if (!r.ok) throw new Error(`파일을 받지 못했어요 (HTTP ${r.status})`);
    const snap = JSON.parse(await r.text());
    if (!snap || snap.type !== 'teacher-widget-phone') throw new Error('교사 위젯 파일이 아니에요.');
    tagSeen = tag;
    LS.set('snap', JSON.stringify(snap));
    return snap;
  }

  // ---------- 폰에서 적기: phone-inbox/ 에 파일 하나씩 올리기 ----------
  // 보낼 것·보낸 것은 PC가 반영해서 새 파일이 올 때까지 이 폰에 기억해 두고 화면에 먼저 보여 줍니다.
  // pending: [{ op:'add'|'done'|'mark'|'note'|'sort'|'hr'|'due'|'next'|'pay', id, …, at, sent }] (모양은 src/phone-inbox.js parseOp)
  const OP_FIELDS = { add: ['text', 'due', 'auto'], done: ['done'], mark: ['slot', 'mark'], note: ['slot', 'text'], sort: ['to', 'who', 'due'], hr: ['hr'], due: ['due'], next: ['text'], pay: ['way'] };
  const sameOp = (a, b) => a.op === b.op && a.id === b.id && (a.slot || '') === (b.slot || '');
  const pending = () => { try { return JSON.parse(LS.get('pending') || '[]'); } catch { return []; } };
  const setPending = (v) => LS.set('pending', v.length ? JSON.stringify(v) : null);
  const newId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000); // PC 할 일 번호로 그대로 씀
  async function upload(op) {
    const tk = await token();
    let parent = LS.get('parentId');
    if (!parent) { const item = await findItem(tk); parent = item.parentReference && item.parentReference.id; if (parent) LS.set('parentId', parent); }
    if (!parent) throw new Error('nofolder');
    const name = `${op.at.replace(/[^0-9]/g, '').slice(0, 14)}-${op.op}-${op.id}${op.slot ? '-' + op.slot.replace(/[^0-9]/g, '') : ''}.json`;
    const body = JSON.stringify({ type: 'teacher-widget-op', op: op.op, id: op.id, ...Object.fromEntries(OP_FIELDS[op.op].filter((k) => op[k] !== undefined).map((k) => [k, op[k]])), at: op.at });
    const r = await fetch(`${GRAPH}/me/drive/items/${encodeURIComponent(parent)}:/phone-inbox/${name}:/content?@microsoft.graph.conflictBehavior=replace`, {
      method: 'PUT', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body,
    });
    if (!r.ok) {
      let msg = ''; try { msg = (await r.json()).error.message; } catch {}
      const err = new Error(msg || `HTTP ${r.status}`); err.status = r.status; throw err;
    }
  }
  let sending = false;
  async function flush() {
    if (sending) return;
    sending = true;
    try {
      for (const op of pending().filter((x) => !x.sent)) {
        await upload(op);
        setPending(pending().map((x) => (sameOp(x, op) && x.at === op.at ? { ...x, sent: true } : x)));
      }
      setSendErr('');
    } catch (e) {
      setSendErr(e.status === 403 || e.status === 401 ? '쓰기 권한이 없어요. ⋮ → 로그아웃 후 다시 로그인해 권한에 동의해 주세요.' : e.name === 'TypeError' ? '인터넷이 연결되면 보낼게요.' : `보내지 못했어요: ${e.message}`);
    } finally { sending = false; render(); }
  }
  let sendErr = '';
  const setSendErr = (m) => { sendErr = m; };
  function queue(op) {
    const at = new Date().toISOString();
    setPending([...pending().filter((x) => !sameOp(x, op)), { ...op, at, sent: false }]);
    render(true);
    flush();
  }
  // PC가 새 파일에 반영했으면 기억을 지움
  function prune() {
    if (!snap || !snap.todos) return;
    const byId = new Map(snap.todos.filter((x) => x.id).map((x) => [x.id, fresh(x)]));
    const at = new Date(snap.generatedAt || 0).getTime();
    setPending(pending().filter((p) => {
      const t = byId.get(p.id);
      if (p.op === 'add') return !t;
      // PC가 받아 갔으면 지움. 그 뒤 PC에서 다르게 고쳤을 수도 있으니, 보내고 20분 넘게 지난 파일이면(PC는 10분마다 받음) PC 것을 믿음
      const late = p.sent && at > new Date(p.at).getTime() + 20 * 60000;
      if (p.op === 'mark' || p.op === 'note') {
        const c = (snap.progress || []).find((x) => x.id === p.id);
        if (!c || late) return !late;
        return p.op === 'mark' ? ((c.marks || {})[p.slot]?.k || '') !== p.mark : ((c.notes || {})[p.slot] || '') !== p.text;
      }
      if (p.op === 'sort') return !late && !!t && !(p.to === 'done' ? t.done : (t.gtd || 'next') === p.to);
      if (p.op === 'hr') return !late && !!t && !!t.hr !== p.hr;
      if (p.op === 'due') return !late && !!t && (t.due || '') !== p.due;
      if (p.op === 'next') return !late && !!t && (t.next || '') !== p.text && !(t.after || []).some((a) => a.endsWith(p.text)); // PC가 앞머리([공문] 등)를 붙였을 수 있음
      if (p.op === 'pay') return !late && !!t && !t.done && t.pay !== undefined && t.pay !== p.way;
      if (p.op === 'done') return !(t ? t.done === p.done : p.sent && at > new Date(p.at).getTime());
      return false;
    }));
  }
  // ★ 자주 하는 일은 다음 날 체크가 풀림 (PC gtd.js stamp). PC가 아직 안 켜졌어도 폰에서 먼저 풀어 보여 줌
  const fresh = (x) => (x.fav && x.done && x.doneAt && ymd(new Date(x.doneAt)) < todayStr() ? { ...x, done: false, doneAt: undefined } : x);
  // 다음 할 일·결제 방법·마감 바꾸기는 PC 위젯 1.57.0부터 (예전 PC는 모르는 파일을 버림)
  const canFlow = () => !!snap && (snap.version || 0) >= 4;
  // 화면에 보일 할 일 = PC가 보낸 것 + 아직 반영 안 된 폰 기록
  function todos() {
    if (!snap || !snap.todos) return null;
    const pend = pending();
    const done = new Map(pend.filter((p) => p.op === 'done').map((p) => [p.id, p.done]));
    const doneAt = new Map(pend.filter((p) => p.op === 'done' && p.done).map((p) => [p.id, new Date(p.at).getTime()]));
    const list = snap.todos.map(fresh).map((x) => (x.id && done.has(x.id) ? { ...x, done: done.get(x.id), doneAt: doneAt.get(x.id), wait: true } : x));
    for (const p of pend) if (p.op === 'add') list.push({ id: p.id, text: p.text, due: p.due, done: done.get(p.id) || false, doneAt: doneAt.get(p.id), gtd: 'in', wait: true });
    // 폰에서 한 분류·담임 표시를 먼저 보여 줌
    for (const p of pend) {
      if (!['sort', 'hr', 'due', 'next', 'pay'].includes(p.op)) continue;
      const i = list.findIndex((x) => x.id === p.id);
      if (i < 0) continue;
      if (p.op === 'hr') list[i] = { ...list[i], hr: p.hr, wait: true };
      else if (p.op === 'due') list[i] = { ...list[i], due: p.due || undefined, wait: true };
      else if (p.op === 'pay') list[i] = { ...list[i], pay: p.way, wait: true };
      else if (p.op === 'next') list[i] = { ...list[i], ...(list[i].done ? { after: [...(list[i].after || []), p.text] } : { next: p.text || undefined, nextDue: undefined, step: undefined }), wait: true };
      else if (p.to === 'drop') list.splice(i, 1);
      else {
        const x = { ...list[i], wait: true };
        delete x.gtd; delete x.who;
        if (p.to === 'wait') { x.gtd = 'wait'; x.who = p.who; x.due = p.due; }
        if (p.to === 'some') x.gtd = 'some';
        if (p.to === 'done') { x.done = true; x.doneAt = new Date(p.at).getTime(); }
        list[i] = x;
      }
    }
    return list;
  }
  // 할 일 순서: ★ → 마감 빠른 순 → 품의끼리 먼저 → 적은 순서(PC에서 끌어 옮겼으면 ord). PC src/todo-order.js 의 compare 와 같은 규칙
  const rank = (x) => (Number.isFinite(x.ord) ? x.ord : typeof x.id !== 'number' ? 0 : x.id > 1e14 ? x.id / 1000 : x.id);
  const pum = (x) => String(x.text || '').includes('품의');
  const byOrder = (a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0)
    || (a.fav ? 0 : (a.due || '9999').localeCompare(b.due || '9999') || (pum(b) ? 1 : 0) - (pum(a) ? 1 : 0)) || rank(a) - rank(b);
  const visible = (x) => x.gtd !== 'some' && !(x.gtd === 'wait' && x.due && x.due > todayStr());
  // compact: 오늘 화면의 할 일 카드 안에 넣는 작은 칸(적을 때만 마감 단추가 보임)
  function addBox(compact) {
    const today = todayStr();
    let due = LS.get('addDue') === 'none' ? '' : today; // PC처럼 기본은 오늘
    let picked = false; // 마감 단추를 직접 눌렀는지. 안 눌렀으면 PC가 글 속 날짜('금요일까지')를 먼저 봄
    const input = h('input', { type: 'text', class: 'add-in', placeholder: compact ? '+ 할 일 적기' : '+ 할 일 적기 (PC 수집함으로)', enterkeyhint: 'send', autocomplete: 'off', 'aria-label': '할 일 적기' });
    const chips = h('div', { class: 'add-due' });
    const opts = [['오늘', () => today], ['내일', () => addDaysStr(today, 1)], ['없음', () => '']];
    // 단추를 눌러도 입력 칸 글자판이 내려가지 않게 pointerdown에서 막음
    const draw = () => chips.replaceChildren(h('span', null, '마감'), ...opts.map(([t, f]) => h('button', { type: 'button', class: f() === due ? 'on' : '',
      onpointerdown: (e) => e.preventDefault(),
      onclick: () => { due = f(); picked = true; LS.set('addDue', due ? null : 'none'); draw(); input.focus(); } }, t)));
    draw();
    const form = h('form', { class: 'add' + (compact ? ' compact' : ' card'), onsubmit: (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      input.value = '';
      queue({ op: 'add', id: newId(), text: v.slice(0, 300), ...(due ? { due } : {}), ...(picked ? {} : { auto: true }) });
      toast('PC 수집함으로 보냈어요');
      setTimeout(() => { const i = document.querySelector('.add-in'); if (i) i.focus(); }, 0);
    } }, h('div', { class: 'add-row' }, input, h('button', { class: 'add-go', type: 'submit', onpointerdown: (e) => e.preventDefault() }, '적기')), chips,
    sendErr ? h('p', { class: 'send-err' }, sendErr) : null);
    return form;
  }
  let toastTimer = 0;
  function toast(msg) {
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    const t = h('div', { class: 'toast', role: 'status' }, msg);
    document.body.append(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), 1800);
  }
  function toggle(x) {
    if (!x.id) return;
    queue({ op: 'done', id: x.id, done: !x.done });
    if (x.done) document.querySelector('.after')?.remove(); else afterDone(x);
  }
  // 체크한 뒤 (PC coolmsg/after-done.js): 이어질 일이 정해져 있으면 알려 주고, 없으면 바로 적을 수 있게 잠깐 물어봄
  function afterDone(x) {
    document.querySelector('.after')?.remove();
    if (!canFlow() || (x.after && x.after.length)) return;
    if (x.next || x.step) { toast(`다음 할 일이 나와요: ${x.next || x.step}`); return; }
    const inp = h('input', { type: 'text', class: 'sheet-in', maxlength: '300', placeholder: '다음 할 일이 있나요?', 'aria-label': '다음 할 일', enterkeyhint: 'send', autocomplete: 'off' });
    const bar = h('form', { class: 'after', onsubmit: (e) => {
      e.preventDefault();
      const v = inp.value.replace(/\s+/g, ' ').trim();
      if (!v) return;
      bar.remove(); queue({ op: 'next', id: x.id, text: v }); toast('다음 할 일로 보냈어요');
    } }, inp, h('button', { type: 'submit' }, '추가'), h('button', { type: 'button', class: 'x', 'aria-label': '닫기', onclick: () => bar.remove() }, '✕'));
    document.querySelectorAll('.toast').forEach((t) => t.remove()); // 앞의 알림이 이 칸을 가리지 않게
    document.body.append(bar);
    const later = () => setTimeout(() => { if (document.activeElement !== inp && !inp.value.trim()) bar.remove(); }, 12000);
    inp.addEventListener('blur', later);
    later();
  }

  // ---------- 수업 뒤 ○△✕ 와 수업 메모 ----------
  // PC가 반 번호(id)를 보내 줄 때만 (위젯 1.27.0부터)
  const MARKS = [['O', '○', '끝냈어요'], ['T', '△', '하다 말았어요'], ['X', '✕', '못 나갔어요']];
  const pend1 = (op, c, slot) => pending().find((p) => p.op === op && p.id === c.id && p.slot === slot);
  function markAt(c, slot) { const p = pend1('mark', c, slot); return p ? { k: p.mark, wait: true } : (c.marks || {})[slot] || { k: '' }; }
  function noteAt(c, slot) { const p = pend1('note', c, slot); return p ? p.text : (c.notes || {})[slot] || ''; }
  function lastNote(c, slot) {
    const slots = new Set([...Object.keys(c.notes || {}), ...pending().filter((p) => p.op === 'note' && p.id === c.id).map((p) => p.slot)]);
    const s = [...slots].filter((x) => x < slot && noteAt(c, x)).sort().pop();
    return s ? { slot: s, text: noteAt(c, s) } : null;
  }
  const slotName = (s) => { const [d, p] = s.split('#'); return `${Number(d.slice(5, 7))}/${Number(d.slice(8))} ${Number(p) + 1}교시`; };
  function lessonTools(c, slot) {
    if (!c.id) return null;
    const cur = markAt(c, slot).k;
    const note = noteAt(c, slot);
    return h('div', { class: 'marks' },
      c.lessons.length ? MARKS.map(([k, ch, tip]) => h('button', { class: cur === k ? 'on' : '', 'aria-pressed': cur === k ? 'true' : 'false', 'aria-label': `${c.name} ${tip}`,
        onclick: () => queue({ op: 'mark', id: c.id, slot, mark: cur === k ? '' : k }) }, ch)) : null,
      h('button', { class: 'note' + (note ? ' has' : ''), onclick: () => noteSheet(c, slot) }, note || '메모'));
  }
  function sheetOf(label, ...kids) {
    const close = () => { sheet.remove(); document.removeEventListener('keydown', esc); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    const sheet = h('div', { class: 'sheet', onclick: (e) => { if (e.target === sheet) close(); } },
      h('div', { class: 'sheet-box', role: 'dialog', 'aria-label': label }, ...kids));
    document.addEventListener('keydown', esc);
    document.body.append(sheet);
    return close;
  }
  function noteSheet(c, slot) {
    const ta = h('textarea', { class: 'sheet-in', rows: '4', maxlength: '1000', placeholder: '예: 활동지 3번까지, 숙제 냄' });
    ta.value = noteAt(c, slot);
    const close = sheetOf('수업 메모',
      h('div', { class: 'sheet-t' }, `${c.name} 수업 메모`, h('small', null, slotName(slot))), ta,
      h('button', { class: 'go', onclick: () => { const v = ta.value.trim(); close(); if (v !== noteAt(c, slot)) queue({ op: 'note', id: c.id, slot, text: v }); } }, '저장'),
      h('button', { class: 'cancel', onclick: () => close() }, '닫기'));
    ta.focus();
  }

  // ---------- 수집함 분류 ----------
  function sortSheet(x) {
    let close = () => {};
    const send = (op, msg) => { close(); queue({ id: x.id, ...op }); toast(msg); };
    const row = (t, sub, fn) => h('button', { onclick: fn }, t, h('small', null, sub));
    let sure = false;
    const drop = row('버림', '목록에서 지워요', () => { if (sure) return send({ op: 'sort', to: 'drop' }, '버렸어요'); sure = true; drop.firstChild.textContent = '한 번 더 누르면 지워요'; });
    drop.classList.add('drop');
    const flow = canFlow();
    close = sheetOf('할 일 고치기', h('div', { class: 'sheet-t' }, x.text, x.prev ? h('small', { class: 'sheet-prev' }, `앞 ${x.prev}`) : null),
      x.gtd ? row('다음 행동', '할 일 목록에 둬요', () => send({ op: 'sort', to: 'next' }, '할 일로 정했어요')) : null,
      x.gtd === 'in' ? row('바로 완료', '지금 끝냈어요', () => send({ op: 'sort', to: 'done' }, '완료했어요')) : null,
      x.gtd === 'wait' ? row('기다림 고치기', '누구에게, 확인할 날을 바꿔요', () => { close(); waitSheet(x); }) : row('기다림', '남에게 넘기고 답을 기다려요', () => { close(); waitSheet(x); }),
      flow && x.gtd !== 'wait' ? row('마감 바꾸기', x.due ? `지금은 ${md(x.due.replace(/-/g, ''))}` : '지금은 날짜 없음', () => { close(); dueSheet(x); }) : null,
      flow ? row(x.next ? '다음 할 일 고치기' : '다음 할 일', x.next || (x.step ? `끝내면 저절로 나와요: ${x.step}` : '이 일을 끝내면 할 일을 미리 적어 둬요'), () => { close(); nextSheet(x); }) : null,
      flow && x.pay ? row('결제 방법 바꾸기', `지금은 ${x.pay === 'visit' ? '직접 결제' : '온라인 주문'}`, () => send({ op: 'pay', way: x.pay === 'visit' ? 'online' : 'visit' }, x.pay === 'visit' ? '온라인 주문으로 바꿨어요' : '직접 결제로 바꿨어요')) : null,
      x.gtd !== 'some' ? row('언젠가', '지금은 안 하지만 남겨 둬요', () => send({ op: 'sort', to: 'some' }, '언젠가로 옮겼어요')) : null,
      row(x.hr ? '담임 빼기' : '담임', x.hr ? '조종례 목록에서 빼요' : '조종례 때 전할 일로 표시해요', () => send({ op: 'hr', hr: !x.hr }, x.hr ? '담임 표시를 뺐어요' : '담임으로 표시했어요')),
      x.gtd === 'in' || x.gtd === 'some' ? drop : null, h('button', { class: 'cancel', onclick: () => close() }, '닫기'));
  }
  function dueSheet(x) {
    const today = todayStr();
    const now = new Date();
    const monday = ymd(addDays(now, ((8 - now.getDay()) % 7) || 7));
    let close = () => {};
    const put = (due) => { close(); if (due !== (x.due || '')) { queue({ op: 'due', id: x.id, due }); toast(due ? `마감을 ${md(due.replace(/-/g, ''))}로 바꿨어요` : '마감을 뺐어요'); } };
    const day = h('input', { class: 'sheet-in', type: 'date', 'aria-label': '마감일' });
    day.value = x.due || today;
    const pick = (t, d) => h('button', { onclick: () => put(d) }, t, d ? h('small', null, md(d.replace(/-/g, ''))) : null);
    close = sheetOf('마감 바꾸기', h('div', { class: 'sheet-t' }, x.text),
      pick('오늘', today), pick('내일', addDaysStr(today, 1)), pick('다음 주 월요일', monday), pick('날짜 없음', ''),
      h('label', { class: 'sheet-l' }, '다른 날', day),
      h('button', { class: 'go', onclick: () => { if (day.value) put(day.value); } }, '이 날로'),
      h('button', { class: 'cancel', onclick: () => close() }, '닫기'));
  }
  function nextSheet(x) {
    const inp = h('input', { class: 'sheet-in', type: 'text', maxlength: '300', placeholder: '이 일을 끝내면 할 일 (예: 결재 올리기)', autocomplete: 'off' });
    inp.value = x.next || '';
    const close = sheetOf('다음 할 일', h('div', { class: 'sheet-t' }, x.text), inp,
      h('button', { class: 'go', onclick: () => { const v = inp.value.replace(/\s+/g, ' ').trim(); close(); if (v !== (x.next || '')) { queue({ op: 'next', id: x.id, text: v }); toast(v ? '적어 뒀어요. 이 일을 끝내면 나와요' : '다음 할 일을 지웠어요'); } } }, '적어 두기'),
      h('button', { class: 'cancel', onclick: () => close() }, '닫기'));
    inp.focus();
  }
  // 확인할 날 기본은 사흘 뒤, 주말이면 월요일 (PC gtd.js checkDay 와 같게)
  function waitSheet(x) {
    const d = addDays(new Date(), 3);
    if (d.getDay() === 6) d.setDate(d.getDate() + 2);
    if (d.getDay() === 0) d.setDate(d.getDate() + 1);
    const who = h('input', { class: 'sheet-in', type: 'text', maxlength: '40', placeholder: '누구에게 넘겼나요? (예: 교무부장)', autocomplete: 'off' });
    who.value = x.who || (x.msg && x.msg.from) || '';
    const day = h('input', { class: 'sheet-in', type: 'date', 'aria-label': '확인할 날' });
    day.value = x.gtd === 'wait' && x.due ? x.due : ymd(d);
    const close = sheetOf('기다림', h('div', { class: 'sheet-t' }, x.text), who,
      h('label', { class: 'sheet-l' }, '확인할 날', day),
      h('button', { class: 'go', onclick: () => { close(); queue({ op: 'sort', id: x.id, to: 'wait', ...(who.value.trim() ? { who: who.value.trim() } : {}), ...(day.value ? { due: day.value } : {}) }); toast('기다림으로 옮겼어요'); } }, '기다림으로'),
      h('button', { class: 'cancel', onclick: () => close() }, '닫기'));
    who.focus();
  }

  // ---------- 화면 ----------
  let snap = null, tab = LS.get('tab') || 'today';
  const view = $('#view');

  function setTop() {
    const now = new Date();
    $('#date').textContent = `${now.getMonth() + 1}월 ${now.getDate()}일 (${DAYS[now.getDay()]})`;
    $('#now').textContent = snap ? currentLabel(now) : '';
  }
  function currentPeriod(now) {
    const times = (snap.timetable && snap.timetable.times) || [];
    const day = now.getDay();
    const lastDay = snap.timetable && snap.timetable.showSat ? 6 : 5;
    if (day < 1 || day > lastDay || !times.length) return { idx: -1, label: '오늘은 수업이 없어요', off: true };
    const m = now.getHours() * 60 + now.getMinutes();
    for (let i = 0; i < times.length; i++) {
      const [s, e] = times[i].map(toMin);
      if (m >= s && m < e) return { idx: i, label: `${i + 1}교시 수업 중, ${times[i][1]}까지` };
      if (m < s) {
        if (i === 0) return { idx: -1, next: 0, label: `수업 전, 1교시는 ${times[0][0]}` };
        const gap = s - toMin(times[i - 1][1]);
        return { idx: -1, next: i, label: `${gap >= 30 ? '점심시간' : '쉬는 시간'}, ${i + 1}교시는 ${times[i][0]}` };
      }
    }
    return { idx: -1, label: '오늘 수업 끝' };
  }
  const currentLabel = (now) => (snap.timetable ? currentPeriod(now).label : '');

  function showStale() {
    const el = $('#stale');
    if (!snap) { el.hidden = true; return; }
    const at = new Date(snap.generatedAt);
    const mins = Math.round((Date.now() - at) / 60000);
    const ago = mins < 1 ? '방금' : mins < 60 ? `${mins}분 전` : mins < 1440 ? `${Math.round(mins / 60)}시간 전` : `${at.getMonth() + 1}/${at.getDate()}`;
    el.textContent = `PC에서 ${ago} 저장` + (mins > 180 ? '. PC 위젯이 켜져야 새 내용이 와요' : '');
    el.classList.toggle('old', mins > 180);
    el.hidden = false;
  }

  // 진도: 폰에서 누른 ○△✕까지 넣은 반 목록과, 시간표 칸마다의 차시 예정 (PC 진도 탭과 같은 규칙, rules.js)
  const classes = () => (snap.progress || []).map((c) => R.withMarks(c, pending().filter((p) => p.op === 'mark' && p.id === c.id)));
  const plans = (from, days) => (snap.timetable ? R.forecast(snap.timetable, classes(), from, days, new Date()) : []);
  const lessonText = (c, i) => (i >= 0 && c.lessons[i] ? `${i + 1}차시 ${c.lessons[i].t}` : c.lessons.length ? '모두 끝' : '차시 목록 없음');
  const nextLesson = (c) => lessonText(c, c.next);
  // 그 시간에 한(할) 차시. 안 적은 지난 수업은 지금 ○를 누르면 들어갈 차시를 보여 줌
  const planText = (r) => (r.kind === 'skip' ? '✕ 못 나감' : r.kind === 'miss' || r.kind === 'past' ? nextLesson(r.cls)
    : r.kind === 'end' ? lessonText(r.cls, -1) : `${r.kind === 'done' ? '○ ' : r.kind === 'part' ? '△ ' : ''}${lessonText(r.cls, r.idx)}`);

  const todayStr = () => ymd(new Date());
  const daysTo = (due) => Math.round((new Date(due + 'T00:00') - new Date(todayStr() + 'T00:00')) / 86400000);
  // 마감 배지: PC 위젯과 같은 말(오늘·내일·D-n), 멀면 날짜, 지나면 'n일 지남'
  function dueBadge(due) {
    const d = daysTo(due);
    const date = `${Number(due.slice(5, 7))}/${Number(due.slice(8, 10))}`;
    const [cls, t] = d < 0 ? ['over', `${-d}일 지남`] : d === 0 ? ['today', '오늘'] : d === 1 ? ['soon', '내일'] : d <= 7 ? ['', `D-${d}`] : ['', date];
    return h('span', { class: 'due ' + cls, title: date }, t);
  }
  // 카드: 제목 · 작은 숫자 · 오른쪽 링크(예: '시간표 ›')
  function card(title, ...kids) {
    let sub = null, more = null;
    if (Array.isArray(title)) [title, sub, more] = title;
    return h('section', { class: 'card' },
      title ? h('div', { class: 'card-h' }, h('h2', null, title, sub != null ? h('small', null, sub) : null),
        more ? h('button', { class: 'link', onclick: more[1] }, more[0]) : null) : null, ...kids);
  }
  const empty = (t) => h('p', { class: 'empty' }, t);

  function mealsOn(date8) { return (snap.meals || []).filter((m) => m.date === date8); }
  function mealCard(date, title) {
    const ms = mealsOn(ymd8(date));
    if (!snap.meals) return null;
    return card([title, null, ['급식', () => go('school', 'meal')]], ms.length ? ms.map((m) => mealBlock(m, ms.length > 1)) : empty('급식 정보가 없어요'));
  }
  const mealBlock = (m, kind) => h('div', { class: 'meal' },
    kind ? h('span', { class: 'kind' }, m.kind) : null,
    h('ul', { class: 'dishes' }, m.dishes.map((d) => h('li', null, d))),
    m.cal ? h('small', null, m.cal) : null);
  const eventsOn = (date) => {
    const d8 = ymd8(date), d10 = ymd(date);
    return [
      ...(snap.schedule || []).filter((e) => e.date === d8).map((e) => ({ text: e.name, school: true, holiday: e.holiday })),
      ...(snap.events || []).filter((e) => e.date === d10).map((e) => ({ text: e.text })),
    ];
  };

  function heroCard(now) {
    const tt = snap.timetable;
    if (!tt) return null;
    const cur = currentPeriod(now);
    if (cur.off) return h('div', { class: 'hero' }, h('div', { class: 'hero-main' }, h('small', null, '오늘은'), h('b', null, '수업이 없는 날이에요')));
    const day = now.getDay();
    const m = now.getHours() * 60 + now.getMinutes();
    const today = plans(now, 1);
    const what = (p) => {
      const text = tt.cells[`${day}-${p}`] || '';
      const r = today.find((x) => x.p === p);
      return h('b', null, text, r ? h('span', null, planText(r)) : null);
    };
    if (cur.idx >= 0 && tt.cells[`${day}-${cur.idx}`]) {
      const t = tt.times[cur.idx];
      return h('div', { class: 'hero now' }, h('div', { class: 'hero-main' }, h('small', null, `지금 ${cur.idx + 1}교시`, h('em', null, `${t[1]}까지`)), what(cur.idx)),
        h('span', { class: 'pill' }, h('span', { class: 'num' }, String(toMin(t[1]) - m)), '분 남음'),
        h('div', { class: 'hero-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(((m - toMin(t[0])) / Math.max(1, toMin(t[1]) - toMin(t[0]))) * 100)}%` })));
    }
    const next = tt.times.findIndex((t, p) => toMin(t[0]) > m && tt.cells[`${day}-${p}`]);
    if (next >= 0) {
      const t = tt.times[next];
      const left = toMin(t[0]) - m;
      const when = left >= 60 ? [h('span', { class: 'num' }, `${Math.floor(left / 60)}:${pad(left % 60)}`), ' 뒤'] : [h('span', { class: 'num' }, String(left)), '분 뒤'];
      return h('div', { class: 'hero' }, h('div', { class: 'hero-main' }, h('small', null, `다음 ${next + 1}교시`, h('em', null, `${t[0]} 시작`)), what(next)),
        h('span', { class: 'pill' }, when));
    }
    const n = tt.times.filter((_, p) => tt.cells[`${day}-${p}`]).length;
    return h('div', { class: 'hero' }, h('div', { class: 'hero-main' }, h('small', null, n ? `오늘 수업 ${n}시간` : '오늘'), h('b', null, n ? '오늘 수업 끝' : '오늘은 수업이 없어요')));
  }

  function renderToday() {
    const now = new Date();
    const day = now.getDay();
    const tt = snap.timetable;
    const out = [heroCard(now)];
    if (tt) {
      const cur = currentPeriod(now);
      const rows = [];
      const today = plans(now, 1);
      if (!cur.off) {
        tt.times.forEach((t, p) => {
          const text = tt.cells[`${day}-${p}`];
          if (!text) return;
          const slot = `${ymd(now)}#${p}`;
          const started = toMin(t[0]) <= now.getHours() * 60 + now.getMinutes();
          const line = (r) => {
            const c = r.cls;
            const prev = !markAt(c, slot).k && lastNote(c, slot);
            return [h('small', { class: 'prog' }, `${c.name}: ${planText(r)}`),
              prev ? h('small', { class: 'prev-note' }, h('i', null, `지난 시간 ${slotName(prev.slot)}`), prev.text) : null,
              started ? lessonTools(c, slot) : null];
          };
          rows.push(h('li', { class: p === cur.idx ? 'now' : toMin(t[1]) <= now.getHours() * 60 + now.getMinutes() ? 'past' : '' },
            h('span', { class: 'p' }, `${p + 1}교시`, h('small', null, t[0])),
            h('div', { class: 'what' },
              h('b', { class: tt.changed.includes(`${day}-${p}`) ? 'chg' : '' }, text),
              today.filter((r) => r.p === p).flatMap(line))));
        });
      }
      if (!cur.off) out.push(card(['오늘 수업', null, ['시간표', () => go('week')]], rows.length ? h('ul', { class: 'today-tt' }, rows) : empty('오늘 수업이 없어요')));
    }
    const all = todos();
    if (all) {
      const t = todayStr();
      // PC 오늘 화면과 같은 기준: ★와 7일 안 마감에서 다섯 개, 없으면 남은 일에서 다섯 개. 폰에서 방금 적은 것은 늘 보임
      const open = all.filter((x) => !x.done && visible(x) && !(x.hr && (!x.due || x.due <= t))).sort(byOrder);
      const soon = open.filter((x) => x.fav || (x.due && x.due <= addDaysStr(t, 7)));
      const top = new Set((soon.length ? soon : open).slice(0, 5));
      const due = open.filter((x) => top.has(x) || x.wait);
      const n = open.length;
      const hr = all.filter((x) => x.hr && !x.done && visible(x) && (!x.due || x.due <= t)).sort(byOrder);
      if (hr.length) out.push(card(['조종례 때 전할 일', hr.length], todoList(hr)));
      out.push(card([soon.length ? '마감 가까운 할 일' : '할 일', null, [`할 일 ${n}개`, () => go('todos')]], due.length ? todoList(due) : empty('남은 할 일이 없어요'), addBox(true)));
    }
    const ev = eventsOn(now);
    if ((snap.schedule || snap.events) && ev.length) out.push(card(['오늘 일정', null, ['일정', () => go('school', 'cal')]], eventList(ev.map((e) => ({ ...e, d: null })))));
    let mealDay = new Date(now);
    if (now.getHours() >= 14) mealDay = addDays(mealDay, 1);
    out.push(mealCard(mealDay, mealDay.getDate() === now.getDate() ? '오늘 급식' : `${DAYS[mealDay.getDay()]}요일 급식`));
    return out;
  }
  // 일정 목록: { d: 'M/D (요일)' | null, text, school, holiday }
  const eventList = (list) => h('ul', { class: 'plain' }, list.map((e) => h('li', { class: e.holiday ? 'holiday' : '' },
    e.d ? h('span', { class: 'd' }, e.d) : null,
    h('span', { class: 'k' }, e.school ? '학교' : '내 일정'),
    h('span', { class: 't' }, e.text))));
  const addDaysStr = (s, n) => ymd(addDays(new Date(s + 'T00:00'), n));

  function todoList(items) {
    return h('ul', { class: 'todos' }, items.map((x) => h('li', { class: (x.done ? 'done' : '') + (x.wait ? ' pend' : '') },
      h('button', { class: 'chk', disabled: x.id ? null : 'disabled', 'aria-label': x.done ? '완료 풀기' : '완료', onclick: () => toggle(x) }),
      h('span', { class: 'txt' }, x.fav ? h('span', { class: 'star' }, '★ ') : '', x.gtd === 'wait' ? h('span', { class: 'who' }, `${x.who ? x.who + ' ' : ''}기다림 `) : null, x.text,
        x.hr ? h('span', { class: 'tag hr' }, '담임') : null,
        x.wait ? h('span', { class: 'tag send' }, 'PC로 보내는 중') : x.gtd === 'in' && x.id && !x.done ? h('button', { class: 'tag sort', onclick: () => sortSheet(x) }, '분류') : null,
        flowLines(x)),
      x.msg ? h('button', { class: 'msg-btn', 'aria-label': '쪽지 원본 보기', onclick: () => showMsg(x) }, '✉') : null,
      x.due && !x.done ? dueBadge(x.due) : null,
      x.id && !x.done && !x.wait && x.gtd !== 'in' ? h('button', { class: 'more', 'aria-label': '할 일 고치기', onclick: () => sortSheet(x) }, '⋯') : null)));
  }
  // 이어진 할 일과, 아직 안 고른 품의 결제 방법 (PC flow/flow-ui.js decorate)
  function flowLines(x) {
    const line = (k, t) => h('small', { class: 'flow' }, h('i', null, k), t);
    const next = [...(x.next ? [`${x.next}${x.nextDue ? `, ${md(x.nextDue.replace(/-/g, ''))}` : ''}`] : []), ...(x.after || [])];
    return [x.done && x.prev ? line('앞', x.prev) : null, ...next.map((t) => line('다음', t)),
      canFlow() && !x.done && x.id && !x.wait && x.pay === '' ? h('span', { class: 'pay', role: 'group', 'aria-label': '결제 방법' }, [['online', '온라인 주문'], ['visit', '직접 결제']]
        .map(([way, t]) => h('button', { onclick: () => queue({ op: 'pay', id: x.id, way }) }, t))) : null];
  }
  // 할 일 탭: PC처럼 날짜 묶음으로 (todo-groups.js)
  function groupedList(items) {
    const now = new Date();
    return R.GROUPS.flatMap(([key, name]) => {
      const g = items.filter((x) => R.group(x, now) === key);
      return g.length ? [h('h3', { class: `tg tg-${key}` }, name, h('small', null, String(g.length))), todoList(g)] : [];
    });
  }
  // 끝낸 일: 끝낸 날짜별로 (PC 완료 보관함)
  function doneList(items) {
    const days = new Map();
    for (const x of [...items].sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0))) {
      const d = x.doneAt ? ymd(new Date(x.doneAt)) : '';
      if (!days.has(d)) days.set(d, []);
      days.get(d).push(x);
    }
    const name = (d) => (!d ? '예전에 끝낸 일' : d === todayStr() ? '오늘' : d === addDaysStr(todayStr(), -1) ? '어제' : md(d.replace(/-/g, '')));
    return [...days].flatMap(([d, g]) => [h('h3', { class: 'tg' }, name(d)), todoList(g)]);
  }

  // 쪽지에서 넣은 할 일 → 원래 쪽지 글 (PC가 할 일에 붙여 보낸 msg: from·title·at·body)
  function fmtAt(s) {
    const d = new Date(s);
    if (!s || isNaN(d)) return s || '';
    return `${d.getMonth() + 1}월 ${d.getDate()}일 (${DAYS[d.getDay()]}) ${d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`;
  }
  function showMsg(x) {
    const m = x.msg;
    const close = () => { sheet.remove(); document.removeEventListener('keydown', esc); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    const sheet = h('div', { class: 'sheet', onclick: (e) => { if (e.target === sheet) close(); } },
      h('div', { class: 'sheet-box msg-sheet', role: 'dialog', 'aria-label': '쪽지 원본' },
        h('div', { class: 'msg-head' },
          h('div', { class: 'msg-title' }, m.title || x.text),
          h('div', { class: 'msg-meta' }, [m.from, fmtAt(m.at)].filter(Boolean).join(' · '))),
        h('div', { class: 'msg-body' }, m.body || ''),
        h('p', { class: 'msg-note' }, '글자만 보여요. 표·그림·첨부 파일은 PC 위젯의 📨에서 볼 수 있어요.'),
        h('button', { class: 'cancel', onclick: close }, '닫기')));
    document.addEventListener('keydown', esc);
    document.body.append(sheet);
  }

  function renderWeek() {
    const tt = snap.timetable;
    if (!tt) return [empty('시간표를 보내지 않게 되어 있어요 (PC 설정)')];
    const lastDay = tt.showSat ? 6 : 5;
    const today = new Date().getDay();
    const cur = currentPeriod(new Date());
    const cell = new Map(); // 칸 → 이번 주 그 시간의 차시 (PC 시간표 칸의 작은 글자)
    for (const r of plans(R.weekStart(), 7)) if (r.cls.lessons.length && !cell.has(`${r.d}-${r.p}`)) cell.set(`${r.d}-${r.p}`, r);
    const head = h('thead', null, h('tr', null, h('th', { class: 'p' }), ...Array.from({ length: lastDay }, (_, i) => h('th', { class: i + 1 === today ? 'today' : '' }, DAYS[i + 1]))));
    const rows = tt.times.map((t, p) => h('tr', { class: p === cur.idx ? 'now' : '' },
      h('th', { class: 'p' }, `${p + 1}`, h('small', null, t[0])),
      ...Array.from({ length: lastDay }, (_, i) => {
        const k = `${i + 1}-${p}`;
        return h('td', { class: [i + 1 === today ? 'today' : '', tt.changed.includes(k) ? 'chg' : ''].join(' ') }, tt.cells[k] || '', cell.has(k) ? h('small', { class: 'nth ' + cell.get(k).kind }, R.cellText(cell.get(k))) : null);
      })));
    return [h('section', { class: 'card flush' }, h('table', { class: 'week' }, head, h('tbody', null, rows))), tt.changed.length ? h('p', { class: 'hint' }, `빨간 테두리: 컴시간에서 바뀐 칸 ${tt.changed.length}곳`) : null];
  }

  function renderTodos() {
    const all = todos();
    if (!all) return [empty('할 일을 보내지 않게 되어 있어요 (PC 설정)')];
    const open = all.filter((x) => !x.done && !x.gtd || (!x.done && x.gtd === 'in')).sort(byOrder);
    const wait = all.filter((x) => !x.done && x.gtd === 'wait').sort(byOrder);
    const some = all.filter((x) => !x.done && x.gtd === 'some');
    const done = all.filter((x) => x.done);
    const hr = all.filter((x) => !x.done && x.hr).sort(byOrder); // 조종례 때 전할 일 (PC에서 담임 표시)
    const ev = (snap.events || []).filter((e) => e.date >= todayStr()).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 15);
    const fold = (title, n, body) => h('details', { class: 'fold' }, h('summary', null, `${title} ${n}`), body);
    return [
      addBox(),
      hr.length ? card(['담임 (조종례)', hr.length], todoList(hr)) : null,
      card(['할 일', open.length], open.length ? groupedList(open) : empty('할 일이 없어요.')),
      wait.length ? card(['기다리는 중', wait.length], todoList(wait)) : null,
      some.length ? fold('언젠가', some.length, card(null, todoList(some))) : null,
      done.length ? fold('끝낸 일', done.length, card(null, doneList(done))) : null,
      ev.length ? card(['다가오는 내 일정'], eventList(ev.map((e) => ({ d: md(e.date.replace(/-/g, '')), text: e.text })))) : null,
    ];
  }
  const md = (d8) => { const d = new Date(+d8.slice(0, 4), +d8.slice(4, 6) - 1, +d8.slice(6)); return `${d.getMonth() + 1}/${d.getDate()} (${DAYS[d.getDay()]})`; };

  function renderProgress() {
    const list = snap.progress && classes();
    if (!list) return [empty('진도를 보내지 않게 되어 있어요 (PC 설정)')];
    if (!list.length) return [empty('PC 진도 탭에 반이 없어요')];
    return list.map((c) => {
      const done = c.lessons.filter((l) => l.done).length;
      const pct = c.lessons.length ? Math.round((done / c.lessons.length) * 100) : 0;
      return card([c.name, c.subject || null, null],
        h('div', { class: 'bar' }, h('i', { style: `width:${pct}%` })),
        h('p', { class: 'prog-line' }, h('b', null, '다음: '), nextLesson(c), h('small', null, ` (${done}/${c.lessons.length})`)),
        h('details', { class: 'lesson-list' }, h('summary', null, `차시 목록 ${c.lessons.length}개`), h('ol', { class: 'lessons' }, c.lessons.map((l, i) => h('li', { class: l.done ? 'done' : i === c.next ? 'next' : '' }, l.t, l.date ? h('small', null, ` ${l.date.slice(5).replace('-', '/')}`) : null)))));
    });
  }

  function renderMemos() {
    if (!snap.memos) return [empty('메모를 보내지 않게 되어 있어요 (PC 설정)')];
    if (!snap.memos.length) return [empty('메모가 없어요')];
    const list = [...snap.memos].sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0));
    return [h('div', { class: 'memos' }, list.map((m) => h('div', { class: 'memo', style: `background:${MEMO_BG[m.color] || MEMO_BG.yellow}` }, m.pin ? h('span', { class: 'pin' }, '📌') : null, m.text)))];
  }

  // 일정 탭: PC처럼 위의 단추로 '급식'과 '일정(학사일정 + 내 일정)'을 오감
  let schoolSub = LS.get('schoolSub') || 'cal';
  function renderSchool() {
    const t8 = ymd8(new Date());
    const seg = h('div', { class: 'seg', role: 'tablist' }, [['cal', '학사일정과 내 일정'], ['meal', '급식']].map(([k, t]) =>
      h('button', { class: schoolSub === k ? 'on' : '', role: 'tab', onclick: () => { schoolSub = k; LS.set('schoolSub', k); render(); } }, t)));
    if (schoolSub === 'meal') {
      if (!snap.meals) return [seg, empty('PC 위젯에서 학교(급식)를 정하면 여기에 나와요')];
      const days = [...new Set(snap.meals.map((m) => m.date))].filter((d) => d >= t8).sort().slice(0, 7);
      return [seg, card(null, days.length ? days.map((d8) => h('div', { class: 'meal-day' + (d8 === t8 ? ' is-today' : '') },
        h('h3', null, d8 === t8 ? `오늘 ${md(d8)}` : md(d8)),
        mealsOn(d8).map((m) => mealBlock(m, mealsOn(d8).length > 1)))) : empty('앞으로의 급식 정보가 없어요'))];
    }
    const list = [
      ...(snap.schedule || []).filter((e) => e.date >= t8).map((e) => ({ date: e.date, text: e.name, school: true, holiday: e.holiday })),
      ...(snap.events || []).map((e) => ({ date: e.date.replace(/-/g, ''), text: e.text })).filter((e) => e.date >= t8),
    ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 40);
    if (!snap.schedule && !snap.events) return [seg, empty('PC 위젯에서 학교(학사일정)를 정하면 여기에 나와요')];
    // 달마다 묶어서
    const months = new Map();
    for (const e of list) { const k = `${Number(e.date.slice(4, 6))}월`; if (!months.has(k)) months.set(k, []); months.get(k).push({ ...e, d: md(e.date) }); }
    return [seg, ...(list.length ? [...months].map(([m, es]) => card([m], eventList(es))) : [card(null, empty('남은 일정이 없어요'))])];
  }

  const RENDER = { today: renderToday, week: renderWeek, todos: renderTodos, progress: renderProgress, memos: renderMemos, school: renderSchool };
  let drawn = '';
  function render(force) {
    setTop(); showStale();
    if (!snap) return;
    const a = document.activeElement;
    if (!force && a && a.classList.contains('add-in')) return; // 적는 중이면 다시 그리지 않음
    if (!RENDER[tab]) tab = 'today';
    // 저절로 새로 받아 다시 그려도 펼쳐 둔 칸(끝낸 일·차시 목록)이 접히지 않게
    const opened = drawn === tab ? [...view.querySelectorAll('details')].map((d) => d.open) : [];
    drawn = tab;
    view.replaceChildren(...RENDER[tab]().filter(Boolean));
    view.querySelectorAll('details').forEach((d, i) => { if (opened[i]) d.open = true; });
    document.querySelectorAll('#tabs button').forEach((b) => { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'); });
    // 할 일 탭 배지: 오늘까지 마감인 일
    const all = todos();
    const n = all ? all.filter((x) => !x.done && visible(x) && x.due && x.due <= todayStr()).length : 0;
    const badge = $('#todoBadge');
    badge.hidden = !n; badge.textContent = n > 9 ? '9+' : String(n);
  }
  function go(t, sub) { tab = t; LS.set('tab', t); if (sub) { schoolSub = sub; LS.set('schoolSub', sub); } view.classList.remove('anim'); void view.offsetWidth; view.classList.add('anim'); render(true); window.scrollTo(0, 0); }
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => (b.dataset.tab === tab ? window.scrollTo({ top: 0, behavior: 'smooth' }) : go(b.dataset.tab))));

  function screen(...kids) {
    $('#tabs').hidden = true; $('#stale').hidden = true;
    view.replaceChildren(h('div', { class: 'screen' }, ...kids));
  }

  // ---------- 처음 설정 / 로그인 / 오류 화면 ----------
  function setupScreen() {
    const input = h('input', { type: 'text', placeholder: '예: 1a2b3c4d-....', autocomplete: 'off', spellcheck: 'false' });
    screen(
      h('h1', null, '교사 위젯 폰 화면'),
      h('p', null, 'Microsoft 앱 등록의 "애플리케이션(클라이언트) ID"를 넣어 주세요. 처음 한 번만 하면 돼요.'),
      input,
      h('button', { class: 'primary', onclick: () => { const v = input.value.trim(); if (/^[0-9a-f-]{36}$/i.test(v)) { LS.set('clientId', v); location.reload(); } else alert('ID 모양이 아니에요. 8-4-4-4-12 글자 모양이에요.'); } }, '저장'),
      h('p', { class: 'small' }, '앱 등록 방법은 PC 위젯 저장소의 phone/README.md 에 있어요. 등록할 때 "리디렉션 URI(SPA)"에는 이 주소를 넣어요: ', h('code', null, redirectUri)));
  }
  function loginScreen(msg) {
    screen(
      h('img', { src: 'icon-192.png', class: 'logo', alt: '' }),
      h('h1', null, '교사 위젯'),
      h('p', null, 'PC 위젯이 OneDrive에 저장한 시간표·할 일·진도·메모·급식을 봐요.'),
      msg ? h('p', { class: 'err' }, msg) : null,
      h('button', { class: 'primary', onclick: login }, 'Microsoft 계정으로 로그인'),
      h('p', { class: 'small' }, '로그인 뒤 "로그인 상태를 유지하시겠습니까?"가 나오면 "예"를 골라 주세요. 그래야 다음에 다시 묻지 않아요.'),
      h('p', { class: 'small' }, 'PC 위젯이 저장하는 OneDrive와 같은 계정(학교 계정 또는 개인 계정)으로 로그인하세요. 폰에서 적은 할 일은 그 OneDrive의 교사위젯 폴더에만 올라가요.'));
  }
  function explain(e) {
    const s = `${e.errorCode || ''} ${e.message || ''}`;
    if (/AADSTS65001|AADSTS90094|admin|관리자|consent/i.test(s)) {
      return '학교 계정은 관리자 승인이 필요하다고 나왔어요. 학교 정보부(관리자)에 승인을 부탁하거나, 개인 Microsoft 계정의 OneDrive를 쓰는 방법으로 바꿔 주세요(phone/README.md 참고).';
    }
    if (/AADSTS50011|redirect/i.test(s)) return `앱 등록의 리디렉션 URI가 이 주소와 달라요: ${redirectUri}`;
    if (/AADSTS700016|unauthorized_client|application.*not found/i.test(s)) return '클라이언트 ID를 찾지 못했어요. ⋮ → "클라이언트 ID 다시 넣기"로 고쳐 주세요.';
    return `로그인 문제: ${e.message || e}`;
  }

  async function refresh(silent) {
    $('#btnRefresh').classList.add('spin');
    try {
      snap = await loadSnapshot();
      prune();
      flush();
      $('#tabs').hidden = false;
      render();
    } catch (e) {
      if (e.code === 'nofile') {
        if (!snap) screen(h('h1', null, '파일이 아직 없어요'),
          h('p', null, `${account ? account.username : ''} OneDrive에서 teacher-widget-phone.json 을 찾지 못했어요.`),
          h('p', null, 'PC 위젯 ⚙ 설정 → "폰으로 보기 (OneDrive)"를 켜고 "지금 보내기"를 누른 뒤, OneDrive 동기화가 끝나면 새로고침하세요.'),
          h('button', { class: 'primary', onclick: () => refresh() }, '새로고침'),
          h('button', { onclick: logout }, '다른 계정으로 로그인'));
      } else if (!silent || !snap) {
        const msg = e.status === 401 || e.status === 403 ? explain(e) : e.name === 'TypeError' ? '인터넷 연결을 확인해 주세요.' : explain(e);
        if (snap) { $('#stale').textContent = `새로 받지 못했어요: ${msg}`; $('#stale').hidden = false; $('#stale').classList.add('old'); }
        else screen(h('p', { class: 'err' }, msg), h('button', { class: 'primary', onclick: () => refresh() }, '다시 해 보기'), h('button', { onclick: logout }, '로그아웃'));
      }
    } finally {
      $('#btnRefresh').classList.remove('spin');
    }
  }

  // 화면을 보고 있는 동안 PC가 새로 쓴 것을 저절로 받기. 열 때는 바로, 그 뒤로는 10분마다
  let polled = Date.now(), polling = false;
  async function poll() {
    if (polling || !snap || document.visibilityState !== 'visible') return;
    if (Date.now() - polled < 10 * 60000) return;
    polling = true;
    try {
      const s = await loadSnapshot(true);
      if (s) { snap = s; prune(); render(); } else showStale();
      if (pending().some((x) => !x.sent)) flush();
    } catch { /* 다음에 다시. 오류 안내는 직접 새로고침할 때 */ } finally { polled = Date.now(); polling = false; }
  }

  function menu() {
    const items = [
      ['새로고침', () => refresh()],
      ['파일 다시 찾기', () => { LS.set('itemId', null); refresh(); }],
      ['클라이언트 ID 다시 넣기', () => { LS.set('clientId', null); location.reload(); }],
      ['로그아웃', logout],
    ];
    const close = () => sheet.remove();
    const sheet = h('div', { class: 'sheet', onclick: (e) => { if (e.target === sheet) close(); } },
      h('div', { class: 'sheet-box' }, account ? h('div', { class: 'who' }, account.username) : null, items.map(([t, fn]) => h('button', { onclick: () => { close(); fn(); } }, t)), h('button', { class: 'cancel', onclick: close }, '닫기')));
    document.body.append(sheet);
  }
  $('#btnRefresh').addEventListener('click', () => refresh());
  $('#btnMenu').addEventListener('click', menu);

  // ---------- 시작 ----------
  (async () => {
    setTop();
    setInterval(() => { setTop(); if (snap && tab === 'today') render(); }, 30000);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    try { snap = JSON.parse(LS.get('snap') || 'null'); } catch { snap = null; }
    if (!clientId()) { setupScreen(); return; }
    if (!window.msal) { screen(h('p', { class: 'err' }, '로그인 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.')); return; }
    try { await initAuth(); } catch (e) { loginScreen(explain(e)); return; }
    if (!account && LS.get('hint') && navigator.onLine === false && snap) { // 인터넷이 없으면 지난번에 받은 것이라도
      $('#tabs').hidden = false; render();
      window.addEventListener('online', () => location.reload(), { once: true });
      return;
    }
    if (!account) { if (!(await autoLogin())) loginScreen(); return; }
    try { sessionStorage.removeItem(AUTO); } catch {}
    $('#btnRefresh').hidden = false; $('#btnMenu').hidden = false;
    if (snap) { $('#tabs').hidden = false; render(); }
    else screen(h('p', null, '불러오는 중…'));
    refresh(!!snap);
    setInterval(poll, 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(true); });
  })();
})();
