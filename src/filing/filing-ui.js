// 쪽지 첨부를 업무 폴더에 넣는 화면 (coolmsg/rich.js 가 부름)
// - 하나면 row: 📎 파일 + 업무 폴더 단추
// - 둘 이상이면 group: 파일 목록 + 단추 한 묶음. 쪽지 이름의 폴더 하나에 모두 넣음
// 폴더 단추를 누르면 바로 들어갑니다. 이름은 저절로 정리하고, 고치고 싶을 때만 '이름 고치기'를 폅니다.
(function () {
  const { h } = window.TW;
  const FileName = window.FileName;
  const dateOf = (d) => (d.date ? new Date(d.date) : new Date());

  // 단추 줄 + 이름 고치는 칸. nameOf(): 지금 넣을 이름, press(role): 넣기
  // folder: 묶음 폴더(종류 칸 없음). sent: 보낸 파일(받는 곳, 옮기기 없음). more: 이름 고치는 칸 아래에 더 보일 것
  function tools({ d, roles = d.roles, parts, moved, done, nameOf, label, tip, folder, sent, more, press }) {
    if (!roles.length) {
      return { nodes: d.year ? [h('div', { class: 'fl-none' }, `${d.year}에 업무 폴더(1_수학처럼 번호로 시작하는 폴더)가 없어요.`)] : [], state: {}, show() {} };
    }
    const state = { move: moved, deptTyped: false };
    const preview = h('div', { class: 'fl-name' });
    const btns = roles.map((role) => h('button', { class: `fl-role${done(role) ? ' done' : ''}`, onclick: () => press(role) }, role.label));
    const show = () => {
      const { what, name } = nameOf();
      preview.textContent = `${what}: ${name}`;
      btns.forEach((b, k) => { b.title = tip ? tip(roles[k], name) : `${roles[k].dir}에 ${state.move ? '옮기기 (원본은 월 폴더에서 빠져요)' : '복사'}\n${name}`; });
    };
    const mark = () => btns.forEach((b, k) => b.classList.toggle('done', done(roles[k])));

    const input = (key, text, props, typed) => h('label', null, text,
      h('input', { type: 'text', value: parts[key] || '', ...props, oninput: (e) => { parts[key] = e.target.value; parts.asIs = ''; typed?.(); show(); } }));
    const type = h('select', { onchange: (e) => { parts.type = e.target.value; parts.asIs = ''; show(); } },
      h('option', { value: '' }, '없음'), FileName.TYPES.map((t) => h('option', { value: t }, t)));
    type.value = parts.type;
    const form = h('div', { class: 'fl-form', hidden: true },
      folder ? null : h('label', null, '종류', type),
      input('target', '대상', { placeholder: '1학년 수학' }),
      input('content', '내용'),
      input('dept', sent ? '받는 곳' : '보낸 부서', { placeholder: '교무부', list: 'fl-depts' }, () => { state.deptTyped = true; }),
      h('datalist', { id: 'fl-depts' }, d.depts.map((x) => h('option', { value: x }))),
      more);
    const edit = h('button', { class: 'link fl-edit', 'aria-expanded': 'false', title: '넣기 전에 이름 고치기' }, label);
    edit.addEventListener('click', () => { form.hidden = !form.hidden; edit.setAttribute('aria-expanded', String(!form.hidden)); });
    const priv = h('label', { class: 'fl-move', title: '복사하지 않고 옮겨요. 월 폴더에는 남지 않아요.' },
      h('input', { type: 'checkbox', checked: moved, onchange: (e) => { state.move = e.target.checked; show(); } }), '학생 개인정보');
    show();
    return { nodes: [h('div', { class: 'fl-roles' }, btns, edit, sent ? null : priv), preview, form], state, btns, show, mark };
  }

  // 첨부 하나를 넣고 화면의 기록을 고침
  async function send(d, it, role, opts) {
    const r = await window.api.coolFileTo(d.key, it.i, role.dir, opts);
    if (!r || !r.ok) return r || { ok: false };
    it.f.work = role.dir;
    it.got();
    it.f.filed = [...(r.moved ? [] : it.f.filed.filter((x) => x !== role.dir)), role.dir];
    return r;
  }
  // 넣은 폴더 바로 열기
  function placesRow(d, note) {
    const box = h('div', { class: 'fl-places' });
    const draw = (list) => {
      box.replaceChildren(...(list || []).map((p) => h('button', { class: 'fl-open', title: `${p.dir === p.label ? '' : `${p.dir} › `}${p.label} 폴더 열기`,
        async onclick() { const r = await window.api.coolOpenPlace(d.key, p.dir); if (r && !r.ok) note.textContent = r.error; } }, `✓ ${p.label}`)));
      box.hidden = !box.childElementCount;
    };
    draw(d.places);
    return { box, refresh: async () => draw(await window.api.coolPlaces(d.key)) };
  }
  // 폴더 아이콘을 누르면 업무 폴더 단추가 펴지는 줄. 다 넣으면 shut()
  function folded(line, nodes, places) {
    if (!nodes.length) return { box: h('div', { class: 'fl-row' }, h('div', { class: 'fl-line' }, line, places.box)), shut() {} };
    const fold = h('div', { class: 'fl-fold', hidden: true }, nodes);
    const btn = Ico.button('folder', '업무 폴더에 넣기', { onclick: () => set(fold.hidden) });
    const box = h('div', { class: 'fl-row' }, h('div', { class: 'fl-line' }, line, places.box, btn), fold);
    function set(on) { fold.hidden = !on; box.classList.toggle('open', on); btn.setAttribute('aria-expanded', String(on)); }
    set(false);
    return { box, shut: () => set(false) };
  }
  const verb = (r) => (r.moved ? '옮겼어요' : r.already ? '이미 있어요' : '넣었어요');
  const lock = (list, on) => list.forEach((x) => { x.disabled = on; });

  function row({ d, f, i, chip, note, got, fail }) {
    const parts = { ...f.parts };
    const places = placesRow(d, note);
    const [, ext] = FileName.splitExt(f.name);
    const t = tools({
      d, parts, moved: !!f.moved, label: '이름 고치기',
      done: (role) => f.filed.includes(role.dir),
      nameOf: () => ({ what: '넣을 이름', name: FileName.build(parts, { date: dateOf(d), ext }) }),
      async press(role) {
        note.textContent = chip.classList.contains('miss') ? '쿨메신저로 받는 중…' : '넣는 중…';
        const all = [chip, ...t.btns]; lock(all, true);
        try {
          const r = await send(d, { f, i, got }, role, { parts: { ...parts }, ...t.state });
          if (!r.ok) return fail(r);
          t.mark(); places.refresh(); view.shut();
          note.textContent = `${r.where}에 ${verb(r)}: ${r.name}${r.warn ? ` · ${r.warn}` : ''}`;
        } finally { lock(all, false); }
      },
    });
    const view = folded(chip, t.nodes, places);
    return view.box;
  }

  // 체크한 파일이 하나뿐이면 폴더 없이 파일로 넣음
  function group({ d, items, note, fail }) {
    const parts = { ...d.folder };
    const places = placesRow(d, note);
    items.forEach((it) => {
      it.box = h('input', { type: 'checkbox', checked: true, title: '넣을 파일로 고르기', 'aria-label': `${it.f.name} 넣기`, onchange: () => { t.show(); t.mark?.(); } });
      it.names = innerName(it);
    });
    const picked = () => items.filter((it) => it.box.checked);
    const alone = (it) => ({ ...it.f.parts, dept: parts.dept });
    // 폴더 안 파일 하나의 새 이름과 고치는 칸
    function innerName(it) {
      const line = h('div', { class: 'fl-name' });
      it.show = () => { line.textContent = `📎 ${FileName.build(alone(it), { date: dateOf(d), ext: FileName.splitExt(it.f.name)[1] })}`; };
      const set = (key) => (e) => { it.f.parts[key] = e.target.value; it.f.parts.asIs = ''; t.show(); };
      const type = h('select', { onchange: set('type'), 'aria-label': `${it.f.name} 종류` }, h('option', { value: '' }, '종류 없음'), FileName.TYPES.map((x) => h('option', { value: x }, x)));
      type.value = it.f.parts.type;
      const text = (key, name) => h('input', { type: 'text', value: it.f.parts[key], placeholder: name, 'aria-label': `${it.f.name} ${name}`, oninput: set(key) });
      return h('div', { class: 'fl-one' }, line, h('div', { class: 'fl-three' }, type, text('target', '대상'), text('content', '내용')));
    }
    const t = tools({
      d, parts, moved: items.every((it) => it.f.moved), label: '이름 고치기', folder: true,
      more: h('div', { class: 'fl-inner' }, items.map((it) => it.names)),
      done: (role) => picked().length > 0 && picked().every((it) => it.f.filed.includes(role.dir)),
      nameOf: () => {
        const p = picked();
        items.forEach((it) => { it.show(); it.names.hidden = !it.box.checked; });
        if (!p.length) return { what: '넣을 파일', name: '없음 (파일 앞 칸을 체크해 주세요)' };
        if (p.length === 1) return { what: '파일 하나만 넣기', name: FileName.build(alone(p[0]), { date: dateOf(d), ext: FileName.splitExt(p[0].f.name)[1] }) };
        return { what: `${p.length}개를 담을 폴더`, name: FileName.build(parts, { date: dateOf(d) }) };
      },
      async press(role) {
        const p = picked();
        if (!p.length) { note.textContent = '넣을 파일을 체크해 주세요.'; return; }
        const all = [...items.flatMap((it) => [it.chip, it.box]), ...t.btns]; lock(all, true);
        const warns = []; let n = 0; let last;
        try {
          for (const it of p) {
            note.textContent = `${it.chip.classList.contains('miss') ? '쿨메신저로 받는 중' : '넣는 중'}… (${n + 1}/${p.length})`;
            const r = await send(d, it, role, { parts: alone(it), ...(p.length > 1 ? { folder: { ...parts } } : {}), ...t.state });
            if (!r.ok) { // 다시 누르면 이어서 넣음
              fail({ ...r, error: `${n ? `${p.length}개 중 ${n}개를 넣고 멈췄어요. ` : ''}${it.f.name}: ${r.error || '넣지 못했어요.'}` });
              return;
            }
            n++; last = r;
            if (r.warn) warns.push(`${it.f.name}: ${r.warn}`);
          }
          note.textContent = p.length === 1 ? `${last.where}에 ${verb(last)}: ${last.name}` : `${last.where} 폴더에 ${n}개를 ${last.moved ? '옮겼어요' : '넣었어요'}.`;
          view.shut();
          if (warns.length) note.textContent += ` · ${warns.join(' · ')}`;
        } finally { lock(all, false); t.mark(); if (n) places.refresh(); }
      },
    });
    const view = folded(h('div', { class: 'fl-files' }, items.map((it) => h('div', { class: 'fl-file' }, d.roles.length ? it.box : null, it.chip))), t.nodes, places);
    return view.box;
  }

  // 보낸 파일 정리 (coolmsg/sent.js 의 '보낸 파일 정리'). 업무 폴더에 있으면 이름만 바꾸고, 아니면 고른 폴더에 복사
  async function sent(box, key) {
    box.replaceChildren(h('div', { class: 'fl-none' }, '파일을 찾는 중…'));
    const d = await window.api.coolSentFiles(key);
    if (!d || !d.ok) { box.replaceChildren(h('div', { class: 'fl-none' }, d?.error || '파일을 찾지 못했어요.')); return; }
    box.replaceChildren(...d.files.map((f, i) => {
      const note = h('div', { class: 'cd-file-note', role: 'status' });
      const file = h('button', { class: `cd-file${f.found ? '' : ' miss'}`, disabled: !f.found, title: '폴더에서 보기', onclick: () => window.api.coolSentReveal(key, i) }, `📎 ${f.now || f.name}`);
      if (!f.found) { note.textContent = '내 PC에서 이 파일을 찾지 못했어요. 이름이나 자리가 바뀌었을 수 있어요.'; return h('div', { class: 'fl-row' }, file, note); }
      if (f.parts.asIs) { note.textContent = `${f.role ? `${f.role}에 ` : ''}정리돼 있어요.`; if (f.role) return h('div', { class: 'fl-row' }, file, note); }
      const parts = { ...f.parts };
      const [, ext] = FileName.splitExt(f.now);
      const t = tools({
        d, parts, sent: true, label: '이름 고치기', done: () => false,
        roles: f.role ? [{ dir: f.role, label: '이 이름으로 바꾸기' }] : d.roles,
        tip: (role, name) => `${f.role ? `${f.role} 안에서 이름만 바꾸기` : `${role.dir}에 복사`}\n${name}`,
        nameOf: () => ({ what: f.role ? `새 이름 (${f.role})` : '남길 이름', name: FileName.build(parts, { date: dateOf(d), ext, mark: '보냄' }) }),
        async press(role) {
          lock(t.btns, true);
          const r = await window.api.coolSentTidy(key, i, role.dir, { ...parts });
          if (!r || !r.ok) { lock(t.btns, false); note.textContent = r?.error || '정리하지 못했어요.'; return; }
          file.textContent = `📎 ${r.now}`;
          t.nodes.forEach((n) => n.remove());
          note.textContent = `${r.where}에 정리했어요.`;
        },
      });
      return h('div', { class: 'fl-row' }, file, t.nodes, note);
    }));
  }

  window.Filing = { row, group, sent };
})();
