// 폰에서 적은 것 반영하기 (phone-inbox.js 가 OneDrive에서 읽어 넘겨 줌)
// - 추가: 할 일 수집함으로 (gtd:'in'), 번호는 폰이 정한 것 그대로 (두 PC에서 함께 받아도 하나로 합쳐짐)
// - 체크: 그 번호의 할 일을 완료로
// renderer.js 의 state, save, renderList 를 씁니다.
(() => {
  const api = window.api.phoneInbox;
  if (!api) return;
  api.onOps((files) => {
    let changed = false;
    for (const { op } of files) {
      if (op.op === 'add') {
        if (state.checklist.some((x) => x.id === op.id)) continue; // 이미 받음
        state.checklist.push({ id: op.id, text: op.text, done: false, gtd: 'in', ...(op.due ? { due: op.due } : {}), via: 'phone' });
        changed = true;
      } else if (op.op === 'done') {
        const it = state.checklist.find((x) => x.id === op.id);
        if (it && it.done !== op.done) { it.done = op.done; changed = true; }
      }
    }
    if (changed) { save('checklist'); renderList(); window.Today?.render(); }
    api.applied(files.map((f) => f.name));
  });
})();
