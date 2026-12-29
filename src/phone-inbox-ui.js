// 폰에서 적은 것 반영하기 (phone-inbox.js 가 OneDrive에서 읽어 넘겨 줌)
// - 추가: 할 일 수집함으로 (gtd:'in'), 번호는 폰이 정한 것 그대로 (두 PC에서 함께 받아도 하나로 합쳐짐)
// - 체크: 그 번호의 할 일을 완료로
// - 수업 뒤 ○△✕·수업 메모: 진도 탭의 그 반 자료에 (progress.js), 수집함 분류·담임 표시: 할 일에
// renderer.js 의 state, save, renderList 를 씁니다.
(() => {
  const api = window.api.phoneInbox;
  if (!api) return;
  api.onOps((files) => {
    let changed = false;
    let progressed = false;
    for (const { op } of files) {
      if (op.op === 'add') {
        if (state.checklist.some((x) => x.id === op.id)) continue; // 이미 받음
        state.checklist.push({ id: op.id, text: TodoTag.add(op.text), done: false, gtd: 'in', ...(op.due ? { due: op.due } : {}), via: 'phone' });
        changed = true;
      } else if (op.op === 'done') {
        const it = state.checklist.find((x) => x.id === op.id);
        if (it && it.done !== op.done) { it.done = op.done; changed = true; }
      } else if (op.op === 'mark' || op.op === 'note') {
        const c = window.Progress?.classes().find((x) => x.id === op.id);
        if (!c) continue;
        if (op.op === 'mark') Progress.setMark(c, op.slot, op.slot.split('#')[0], op.mark);
        else if (Progress.noteAt(c, op.slot) !== op.text) Progress.setNote(c, op.slot, op.text);
        progressed = true;
      } else if (op.op === 'sort') {
        const it = state.checklist.find((x) => x.id === op.id);
        if (!it) continue;
        if (op.to === 'drop') state.checklist = state.checklist.filter((x) => x !== it);
        else if (op.to === 'wait') { it.gtd = 'wait'; if (op.who) it.who = op.who; else delete it.who; if (op.due) it.due = op.due; else delete it.due; }
        else { delete it.gtd; delete it.who; if (op.to === 'some') it.gtd = 'some'; if (op.to === 'done') it.done = true; }
        changed = true;
      } else if (op.op === 'hr') {
        const it = state.checklist.find((x) => x.id === op.id);
        if (it && !!it.hr !== op.hr) { if (op.hr) it.hr = true; else delete it.hr; changed = true; }
      }
    }
    if (changed) { save('checklist'); renderList(); window.Today?.render(); }
    if (progressed) { window.TTProgress?.decorate(); window.Today?.render(); }
    api.applied(files.map((f) => f.name));
  });
})();
