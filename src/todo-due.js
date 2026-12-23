// 할 일 추가 칸 아래 마감일 단추 (due-quick.js). 기본은 오늘.
// 글에 '금요일까지'처럼 날짜가 있으면 그 날짜를 미리 골라 두고, 단추를 직접 누르면 그게 우선입니다.
(function () {
  const form = document.getElementById('addForm');
  const input = document.getElementById('newItem');
  if (!form || !input || !window.DueQuick) return;
  let picked = false; // 단추를 직접 눌렀는지
  const row = DueQuick.build({ value: DueQuick.today(), onPick: () => { picked = true; input.focus(); } });
  row.classList.add('dq-add');
  form.append(row);
  const auto = () => { if (!picked) row.set(window.DueDate?.parseDue(input.value) || DueQuick.today()); };
  input.addEventListener('input', auto);
  input.addEventListener('focus', auto); // 밤을 넘겨도 '오늘'이 맞게
  // 적은 직후 목록을 누르면 이 줄이 접히면서 목록이 움직여 첫 클릭이 빗나감 → 마우스를 뗄 때까지 접지 않음 (ui.css)
  document.addEventListener('pointerdown', (e) => {
    if (form.contains(document.activeElement) && !form.contains(e.target)) form.classList.add('dq-hold');
  }, true);
  const release = () => setTimeout(() => form.classList.remove('dq-hold'), 0); // click 이 간 뒤에
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  window.TodoDue = {
    // 추가할 때 쓸 마감일 (null = 없음). 쓰고 나면 다시 오늘로.
    take() {
      const v = row.get();
      picked = false; row.set(DueQuick.today());
      return v;
    },
  };
})();
