// AI 단추 (위젯 화면 쪽): 쪽지 자세히 창의 '정리', 답장 칸의 '답 추천'과 '다듬기', ⚙ 설정의 AI 묶음(클로드·안티그래비티 고르기)
// 누를 때만 보냅니다. 묻기와 이름 가리기는 ai/main.js, 부르는 곳은 coolmsg/panel.js showDetail 과 coolmsg/reply.js
(function () {
  const { el, h } = window.TW;
  const api = window.api;
  const tidied = new Map(); // 쪽지 번호 → 정리한 것 (다시 열면 바로 보이게, 위젯을 끌 때까지)
  const pick = (m) => ({ key: m.key, title: m.title || '', text: m.text || '', full: m.full || '', sender: m.sender || '', date: m.date || '' });

  // 단추를 누르는 동안 글자를 바꾸고, 안 되면 까닭을 say 칸에
  async function during(btn, doing, say, call) {
    if (btn.disabled) return null;
    const ico = !!btn.querySelector('.ui-ico'); // 아이콘 단추는 글자를 바꾸지 않고 say 칸에 알림
    const name = btn.textContent;
    btn.disabled = true; say.textContent = ico ? doing : '';
    if (!ico) btn.textContent = doing;
    let r = null;
    try { r = await call(); } catch { r = { ok: false, error: `${window.AiWho.name()}에게 묻지 못했어요. 다시 눌러 주세요.` }; }
    btn.disabled = false;
    if (ico) say.textContent = ''; else btn.textContent = name;
    if (!r.ok) { say.textContent = r.error; return null; }
    return r;
  }

  // ---------- 쪽지 정리 ----------
  // add(kind, 정리한 것): 추가 창을 채워서 열기. 없으면(할 일에서 연 쪽지) 요약만
  function detail(box, m, add) {
    const row = box.querySelector('.cd-btns');
    if (!row || !(m.full || m.text)) return;
    const out = el('div', 'ai-tidy');
    const say = el('div', 'ai-say'); say.setAttribute('role', 'status');
    const btn = Ico.button('tidy', '정리', { tip: `${window.AiWho.name()}가 요약하고 할 일과 일정을 찾아요. 이 쪽지의 글을 이름을 가려서 보내요.` });
    const show = (r) => {
      const when = (d) => window.DueQuick.label(d);
      const line = (name, text, kind) => h('div', { class: 'ai-line' }, h('b', null, name), h('span', null, text),
        add ? h('button', { class: 'small', type: 'button', onclick: () => add(kind, r) }, '추가') : null);
      const e = r.event;
      out.replaceChildren(h('ul', null, r.summary.map((s) => h('li', null, s))),
        ...(r.title ? [line('할 일', `${r.tag ? `[${r.tag}] ` : ''}${r.title}${r.due ? `, ${when(r.due)}까지` : ''}`, 'todo')] : []),
        ...(e ? [line('일정', `${when(e.date)}${e.time ? ` ${e.time}${e.end ? `~${e.end}` : ''}` : ''} ${e.text}${e.place ? `, ${e.place}` : ''}`, 'event')] : []));
      out.hidden = false;
    };
    btn.addEventListener('click', async () => {
      const r = await during(btn, '정리하는 중…', say, () => api.ai.tidy(pick(m)));
      if (!r) return;
      if (m.key) tidied.set(m.key, r);
      show(r);
    });
    out.hidden = true;
    row.prepend(btn);
    box.querySelector('.cd-foot').prepend(out, say);
    if (tidied.has(m.key)) show(tidied.get(m.key));
  }

  // ---------- 답 추천과 다듬기 ----------
  // tools: 답장 칸 안의 아이콘 단추, more: 답장 칸 아래에 펴지는 것 (coolmsg/reply.js 가 놓음)
  function reply(ta, m) {
    const say = el('div', 'ai-say'); say.setAttribute('role', 'status');
    const out = el('div', 'ai-out'); out.hidden = true;
    const put = (text) => {
      const before = ta.value;
      ta.value = text; ta.dispatchEvent(new Event('input')); // 쓰던 글로도 남게 (send.js keepDraft)
      out.hidden = true; ta.focus();
      say.replaceChildren();
      if (before.trim()) say.append(h('button', { class: 'link', type: 'button', onclick: () => { ta.value = before; ta.dispatchEvent(new Event('input')); say.replaceChildren(); ta.focus(); } }, '쓰던 글로 되돌리기'));
    };
    const idea = Ico.button('idea', '답 추천', { tip: `${window.AiWho.name()}가 짧은 답을 두세 개 만들어요. 이 쪽지와 전에 보낸 짧은 답장 몇 개를 이름을 가려서 보내요.`, onclick: async () => {
      const r = await during(idea, '생각하는 중…', say, () => api.ai.reply(pick(m)));
      if (!r) return;
      out.replaceChildren(...r.replies.map((t) => h('button', { class: 'ai-pick', type: 'button', onclick: () => put(t) }, t)));
      out.hidden = false;
    } });
    const fix = Ico.button('fix', '다듬기', { tip: `${window.AiWho.name()}가 쓴 글의 맞춤법과 말투를 다듬어요. 쓴 글을 이름을 가려서 보내요.`, onclick: async () => {
      const text = ta.value.trim();
      if (!text) { say.textContent = '답장 칸에 글을 먼저 써 주세요.'; ta.focus(); return; }
      const r = await during(fix, '다듬는 중…', say, () => api.ai.polish(text));
      if (!r) return;
      if (r.text === text) { out.hidden = true; say.textContent = '고칠 곳이 없어요.'; return; }
      const odd = [r.gone.length ? `없어진 것: ${r.gone.join(', ')}` : '', r.added.length ? `새로 생긴 것: ${r.added.join(', ')}` : ''].filter(Boolean);
      out.replaceChildren(h('div', { class: 'ai-text' }, r.text), odd.length ? h('div', { class: 'ai-warn' }, `숫자나 이름이 달라졌어요. ${odd.join('. ')}`) : '',
        h('div', { class: 'ai-row' }, h('button', { class: 'small', type: 'button', onclick: () => { out.hidden = true; ta.focus(); } }, '그대로 두기'), h('button', { class: 'small', type: 'button', onclick: () => put(r.text) }, '바꾸기')));
      out.hidden = false;
    } });
    return { tools: [idea, fix], more: h('div', { class: 'ai-tools' }, out, say) };
  }

  // ---------- 설정 ----------
  function buildSettings() {
    const cool = document.getElementById('coolSettings');
    if (!cool) return;
    const Who = window.AiWho;
    const HELP = {
      claude: 'PowerShell을 열어 irm https://claude.ai/install.ps1 | iex 를 붙여 넣어 설치하고, claude 를 입력해 구독 계정으로 로그인해 주세요. 끝나면 다시 확인을 눌러 주세요.',
      agy: 'PowerShell을 열어 irm https://antigravity.google/cli/install.ps1 | iex 를 붙여 넣어 설치하고, agy login 을 입력해 구글 계정으로 로그인해 주세요. 끝나면 다시 확인을 눌러 주세요.',
    };
    const say = h('span', { class: 'cool-help', role: 'status' });
    const help = h('p', { class: 'cool-help', hidden: true });
    const appName = h('span');
    const check = h('button', { class: 'small', type: 'button', onclick: async () => {
      const w = Who.of(state.settings);
      check.disabled = true; say.textContent = '확인하는 중…';
      const r = await api.ai.status().catch(() => ({ ok: false, error: '확인하지 못했어요.' }));
      check.disabled = false;
      if (Who.of(state.settings) !== w) return; // 그사이 다른 쪽을 고름
      say.textContent = r.ok ? (Who.ready(state.settings) ? '쓸 수 있어요.' : '연결됐어요. 위에 표시하면 쓸 수 있어요.') : r.need === 'install' ? `이 PC에 ${w.app}가 없어요.` : r.need === 'login' ? '로그인이 필요해요.' : r.error;
      help.hidden = !(r.need in { install: 1, login: 1 });
    } }, '연결 확인');
    const radios = Who.LIST.map((w) => h('input', { type: 'radio', name: 'aiWho', value: w.key, onchange: () => { state.settings.aiWho = w.key; save('settings'); say.textContent = ''; help.hidden = true; fill(); } }));
    const agreed = h('input', { type: 'checkbox', onchange: () => { state.settings.aiAgyOk = agreed.checked; save('settings'); } });
    const consent = h('div', { class: 'ai-consent' },
      h('p', { class: 'cool-help' }, '구글은 사용 데이터 보내기가 켜져 있으면 주고받은 글을 제품 개선에 쓰고 직원이 볼 수도 있어요. agy를 열어 /config 에서 Enable Telemetry를 끈 뒤 아래에 표시해 주세요. 표시하기 전에는 보내지 않아요.'),
      h('label', null, agreed, ' Enable Telemetry를 껐어요'));
    const rec = h('input', { type: 'checkbox', onchange: () => { state.settings.workRecord = rec.checked; save('settings'); } });
    const where = h('button', { class: 'link', type: 'button', onclick: async () => { where.textContent = (await api.ai.showRecord()) ? '파일 보기' : '아직 파일이 없어요'; } }, '파일 보기');
    const sec = h('div', { id: 'aiSettings' }, h('h3', null, 'AI 고르기'),
      h('div', { class: 'row', role: 'radiogroup', 'aria-label': 'AI 고르기' }, Who.LIST.flatMap((w, i) => [h('label', null, radios[i], ` ${w.name}`), ' '])),
      consent, h('div', { class: 'row' }, appName, ' ', check, ' ', say), help,
      h('p', { class: 'cool-help' }, '쪽지의 정리, 밀린 쪽지 정리, 답 추천, 다듬기, 다음 할 일 제안에 써요. 단추를 누를 때만 글을 보내고 고른 AI의 내 계정 사용량에서 빠져요. 이름과 전화번호는 가려서 보내지만 빠뜨릴 수 있으니, 학생 상담처럼 민감한 쪽지에는 쓰지 마세요.'),
      h('div', { class: 'row' }, h('label', null, rec, ' 주간 업무 기록 남기기'), ' ', where),
      h('p', { class: 'cool-help' }, '할 일과 일정이 어떻게 흘렀는지 한 주에 파일 하나로 OneDrive에 적어 둬요. 쪽지 본문과 보낸 사람, 담임 일은 넣지 않아요.'));
    cool.after(sec);
    function fill() {
      const w = Who.of(state.settings);
      for (const r of radios) r.checked = r.value === w.key;
      appName.textContent = w.app; help.textContent = HELP[w.key];
      consent.hidden = w.key !== 'agy'; agreed.checked = state.settings.aiAgyOk === true;
      rec.checked = state.settings.workRecord !== false;
    }
    fill();
    document.getElementById('btnSettings')?.addEventListener('click', fill);
  }
  buildSettings();
  window.CoolAi = { detail, reply, during, pick };
})();
