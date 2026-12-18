// 폰으로 보내기 설정 (⚙ 설정 안, '위젯' 위에 스스로 붙음)
// 실제 파일 쓰기는 메인 프로세스의 phone-sync.js 가 합니다. renderer.js 의 state, save 를 씁니다.
(() => {
  const PHONE_URL = 'https://kinggodgirl.github.io/teacher-widget/';
  const PARTS = [['timetable', '시간표'], ['todos', '할 일·내 일정'], ['progress', '진도'], ['memos', '메모'], ['meals', '급식'], ['schedule', '학사일정']];
  const $ = (s) => document.querySelector(s);
  const ps = () => (state.settings.phoneSync = state.settings.phoneSync || { on: false, dir: '', parts: {} });

  const box = document.createElement('div');
  box.className = 'ph-settings';
  box.innerHTML = `
    <h3>폰으로 보기 (OneDrive)</h3>
    <label class="row"><input type="checkbox" id="phOn"> 폰에서 볼 수 있게 OneDrive에 저장하기</label>
    <div class="ph-body">
      <div class="row ph-dir"><span>폴더</span><code id="phDir">아직 안 골랐어요</code></div>
      <div class="row">
        <button id="phAuto" class="small">OneDrive 폴더로 정하기</button>
        <button id="phPick" class="small">다른 폴더…</button>
        <button id="phOpen" class="small">폴더 열기</button>
      </div>
      <div class="row ph-parts" id="phParts"></div>
      <div class="row">
        <button id="phNow" class="small">지금 보내기</button>
        <span id="phStatus" class="ph-status"></span>
      </div>
      <p class="ph-note">폰에서 <b>${PHONE_URL}</b> 을 열고, 이 OneDrive 계정으로 로그인하세요.
        크롬 메뉴 ⋮ → <b>홈 화면에 추가</b>를 누르면 앱처럼 쓸 수 있어요.<br>
        쿨메신저 쪽지는 학생 정보가 있을 수 있어 보내지 않아요. 폰에서 적은 할 일과 체크는 1분 안에 이 PC의 수집함으로 들어와요.</p>
    </div>`;
  const anchor = [...document.querySelectorAll('#settings h3')].find((h) => h.textContent.trim() === '위젯');
  $('#settings').insertBefore(box, anchor || $('#settings .row-end'));

  const partsBox = $('#phParts');
  for (const [k, name] of PARTS) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="checkbox" data-part="${k}"> ${name}`;
    partsBox.appendChild(l);
  }

  const fmtTime = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function showStatus(st) {
    const el = $('#phStatus');
    el.classList.toggle('err', !!(st && st.error));
    if (!st || !st.on) { el.textContent = ''; return; }
    if (st.error) el.textContent = `저장 못 함: ${st.error}`;
    else if (st.lastAt) el.textContent = `${fmtTime(st.lastAt)} 저장됨` + (st.inOneDrive ? '' : ' · ⚠ OneDrive 폴더가 아니에요');
    else el.textContent = st.dir && !st.inOneDrive ? '⚠ OneDrive 폴더가 아니면 폰에서 못 읽어요' : '';
  }
  async function render() {
    const p = ps();
    $('#phOn').checked = !!p.on;
    box.classList.toggle('off', !p.on);
    $('#phDir').textContent = p.dir || '아직 안 골랐어요';
    partsBox.querySelectorAll('input').forEach((i) => { i.checked = !p.parts || p.parts[i.dataset.part] !== false; });
    showStatus(await window.api.phone.status());
  }
  const commit = async (now) => { save('settings'); await render(); if (now && ps().on && ps().dir) showStatus(await window.api.phone.exportNow()); };

  async function useSuggested() {
    const dir = await window.api.phone.suggest();
    if (!dir) { $('#phStatus').textContent = '이 컴퓨터에서 OneDrive 폴더를 못 찾았어요. "다른 폴더…"로 골라 주세요.'; return false; }
    ps().dir = dir; return true;
  }
  $('#phOn').addEventListener('change', async (e) => {
    ps().on = e.target.checked;
    if (ps().on && !ps().dir) await useSuggested();
    commit(true);
  });
  $('#phAuto').addEventListener('click', async () => { if (await useSuggested()) commit(true); });
  $('#phPick').addEventListener('click', async () => { const d = await window.api.phone.pickFolder(); if (d) { ps().dir = d; commit(true); } });
  $('#phOpen').addEventListener('click', () => window.api.phone.open());
  $('#phNow').addEventListener('click', async () => {
    if (!ps().dir) { $('#phStatus').textContent = '먼저 폴더를 정해 주세요.'; return; }
    $('#phStatus').textContent = '보내는 중…';
    showStatus(await window.api.phone.exportNow());
  });
  partsBox.addEventListener('change', (e) => {
    const k = e.target.dataset.part; if (!k) return;
    ps().parts = { ...(ps().parts || {}), [k]: e.target.checked };
    commit(true);
  });
  window.api.phone.onStatus(showStatus);
  $('#btnSettings').addEventListener('click', () => { if (document.body.classList.contains('settings-open')) render(); });
})();
