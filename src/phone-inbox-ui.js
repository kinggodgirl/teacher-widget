// 폰에서 적은 것 반영하기 (phone-inbox.js 가 OneDrive에서 읽어 넘겨 줌)
// - 추가: 할 일 수집함으로 (gtd:'in'), 번호는 폰이 정한 것 그대로 (두 PC에서 함께 받아도 하나로 합쳐짐)
// - 체크: 그 번호의 할 일을 완료로
// - 수업 뒤 ○△✕·수업 메모: 진도 탭의 그 반 자료에 (progress.js), 수집함 분류·담임 표시: 할 일에
// - 마감·다음 할 일·품의 결제 방법: PC에서 고친 것과 같게 (flow/flow-ui.js, flow/pumui.js)
// renderer.js 의 state, save, renderList 를 씁니다.
(() => {
  const api = window.api.phoneInbox;
  if (!api) return;
  // 남은 일이면 미리 적어 두고(끝내면 할 일로 나옴), 끝낸 일이면 바로 이어진 할 일로
  function setNext(it, text, at) {
    const when = at ? new Date(at) : new Date();
    const due = window.DueDate?.parseDue(text, when) || null;
    if (it.done) {
      if (!text) return false;
      const c = Flow.make(state.checklist, it, text, due || TW.iso(when)); // 앞머리([품의] 등)가 붙을 수 있음
      if (Flow.childrenOf(state.checklist, it.id).some((x) => x.text === c.text)) return false; // 이미 받음
      state.checklist.push(c);
      return true;
    }
    if ((it.next || '') === text) return false;
    // 앞서 적은 것에 딸린 추천 기록과 남은 순서도 함께 비움 (flow-ui.js 와 같게)
    for (const k of ['next', 'nextDue', 'nextSug', 'nextPlan']) delete it[k];
    if (text) { it.next = text; if (due) it.nextDue = due; }
    return true;
  }
  api.onOps((files) => {
    let changed = false;
    let progressed = false;
    for (const { op } of files) {
      if (op.op === 'add') {
        if (state.checklist.some((x) => x.id === op.id)) continue; // 이미 받음
        // PC에서 적을 때처럼 글 속 날짜('금요일까지')가 먼저. 마감 단추를 직접 눌렀으면 그대로 (todo-due.js)
        const wrote = op.at ? new Date(op.at) : new Date();
        const found = op.auto ? window.DueDate?.parseDue(op.text, wrote) : null;
        if (found) op.due = found;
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
      } else if (op.op === 'due') {
        const it = state.checklist.find((x) => x.id === op.id);
        if (it && (it.due || '') !== op.due) { if (op.due) it.due = op.due; else delete it.due; changed = true; }
      } else if (op.op === 'next') {
        const it = state.checklist.find((x) => x.id === op.id);
        if (it && setNext(it, op.text, op.at)) changed = true;
      } else if (op.op === 'pay') {
        const it = state.checklist.find((x) => x.id === op.id);
        if (it && !it.done && Pumui.canPick(it) && Pumui.wayOf(it) !== op.way) { Pumui.setWay(it, op.way); changed = true; }
      } else if (op.op === 'hr') {
        const it = state.checklist.find((x) => x.id === op.id);
        if (it && !!it.hr !== op.hr) { if (op.hr) it.hr = true; else delete it.hr; changed = true; }
      }
    }
    if (changed) { save('checklist'); renderList(); window.Today?.render(); window.Calendar?.refresh(); }
    if (progressed) { window.TTProgress?.decorate(); window.Today?.render(); }
    api.applied(files.map((f) => f.name));
  });
})();
