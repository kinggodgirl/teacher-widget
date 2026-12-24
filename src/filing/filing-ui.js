// 쪽지 첨부 한 개의 줄: 📎 파일 + 업무 폴더 단추 + 이름 고치기 (coolmsg/rich.js 가 부름)
// 폴더 단추를 누르면 바로 들어갑니다. 이름은 저절로 정리하고, 고치고 싶을 때만 '이름'을 폅니다.
(function () {
  const { h } = window.TW;
  const FileName = window.FileName;

  function row({ d, f, i, chip, note, got, fail }) {
    const parts = { ...f.parts };
    let move = !!f.moved;
    let deptTyped = false;
    const [, ext] = FileName.splitExt(f.name);
    const date = d.date ? new Date(d.date) : new Date();
    const btns = [];
    const preview = h('div', { class: 'fl-name' });
    const show = () => {
      const name = FileName.build(parts, { date, ext });
      preview.textContent = `넣을 이름: ${name}`;
      btns.forEach((b, k) => { b.title = `${d.roles[k].dir}에 ${move ? '옮기기 (원본은 월 폴더에서 빠져요)' : '복사'}\n${name}`; });
    };

    for (const role of d.roles) {
      const b = h('button', { class: `fl-role${f.filed.includes(role.dir) ? ' done' : ''}` }, role.label);
      b.addEventListener('click', async () => {
        note.textContent = chip.classList.contains('miss') ? '쿨메신저로 받는 중…' : '넣는 중…';
        const all = [chip, ...btns]; all.forEach((x) => { x.disabled = true; });
        try {
          const r = await window.api.coolFileTo(d.key, i, role.dir, { parts: { ...parts }, move, deptTyped });
          if (!r || !r.ok) return fail(r || {});
          got();
          if (r.moved) btns.forEach((x) => x.classList.remove('done'));
          b.classList.add('done');
          note.textContent = `${r.where}에 ${r.moved ? '옮겼어요' : r.already ? '이미 있어요' : '넣었어요'}: ${r.name}${r.warn ? ` · ${r.warn}` : ''}`;
        } finally { all.forEach((x) => { x.disabled = false; }); }
      });
      btns.push(b);
    }

    // 이름 고치기 (접혀 있음)
    const input = (key, label, props) => h('label', null, label,
      h('input', { type: 'text', value: parts[key] || '', ...props, oninput: (e) => { parts[key] = e.target.value; show(); } }));
    const listId = `fl-depts-${i}`;
    const type = h('select', { onchange: (e) => { parts.type = e.target.value; show(); } },
      h('option', { value: '' }, '없음'), FileName.TYPES.map((t) => h('option', { value: t }, t)));
    type.value = parts.type;
    // 부서는 보낸 사람 것이라, 한 첨부에 적으면 같은 쪽지의 다른 첨부에도 채움
    const dept = input('dept', '보낸 부서', { placeholder: '교무부', list: listId });
    dept.querySelector('input').addEventListener('input', () => { deptTyped = true; (d.deptRows || []).forEach((fill) => fill(parts.dept)); });
    (d.deptRows ||= []).push((v) => { if (deptTyped) return; parts.dept = v; dept.querySelector('input').value = v; show(); });
    const form = h('div', { class: 'fl-form', hidden: true },
      h('label', null, '종류', type),
      input('target', '대상', { placeholder: '1학년 수학' }),
      input('content', '내용'),
      dept,
      h('datalist', { id: listId }, d.depts.map((x) => h('option', { value: x }))),
      preview);
    const edit = h('button', { class: 'link fl-edit', 'aria-expanded': 'false', title: '넣기 전에 이름 고치기' }, '이름 고치기');
    edit.addEventListener('click', () => { form.hidden = !form.hidden; edit.setAttribute('aria-expanded', String(!form.hidden)); });
    const priv = h('label', { class: 'fl-move', title: '복사하지 않고 옮겨요. 월 폴더에는 남지 않아요.' },
      h('input', { type: 'checkbox', checked: move, onchange: (e) => { move = e.target.checked; show(); } }), '학생 개인정보');

    show();
    const tools = d.roles.length
      ? h('div', { class: 'fl-roles' }, btns, edit, priv)
      : d.year ? h('div', { class: 'fl-none' }, `${d.year}에 업무 폴더(1_수학처럼 번호로 시작하는 폴더)가 없어요.`) : null;
    return h('div', { class: 'fl-row' }, chip, tools, d.roles.length ? form : null);
  }

  window.Filing = { row };
})();
