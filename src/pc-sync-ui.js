// 두 PC 자료 합치기 설정 (⚙ 설정 안, '폰으로 보기' 아래에 스스로 붙음)
// 실제 합치기는 메인 프로세스의 pc-sync.js 가 합니다. renderer.js 의 state, save 를 씁니다.
(() => {
  const $ = (s) => document.querySelector(s);
  const cs = () => (state.settings.pcSync = state.settings.pcSync || { on: false, dir: '', main: false });

  const box = document.createElement('div');
  box.className = 'ph-settings pc-settings';
  box.innerHTML = `
    <h3>두 PC 자료 합치기 (OneDrive)</h3>
    <label class="row"><input type="checkbox" id="pcOn"> 다른 PC와 할 일·메모·진도·시간표 합치기</label>
    <div class="ph-body">
      <label class="row"><input type="checkbox" id="pcMain"> 이 컴퓨터가 주 컴퓨터예요 (예: 학교 PC)</label>
      <div class="row ph-dir"><span>폴더</span><code id="pcDir">아직 안 골랐어요</code></div>
      <div class="row">
        <button id="pcAuto" class="small">OneDrive 폴더로 정하기</button>
        <button id="pcPick" class="small">다른 폴더…</button>
        <button id="pcOpen" class="small">폴더 열기</button>
      </div>
      <div class="row">
        <button id="pcNow" class="small">지금 맞추기</button>
        <span id="pcStatus" class="ph-status"></span>
      </div>
      <div id="pcPeers" class="pc-peers"></div>
      <div class="row" id="pcReplaceRow"><button id="pcReplace" class="small">이 PC 자료를 주 컴퓨터 자료로 바꾸기</button></div>
      <p class="ph-note">두 PC 모두 <b>같은 OneDrive 계정</b>으로 로그인하고, 둘 다 이 칸을 켜세요(폴더도 같은 곳으로).
        1분마다 서로 확인해서, 항목마다 나중에 고친 쪽이 남아요. 한쪽에서 지운 것은 다른 쪽에서도 지워져요.
        위젯에 입력하고 있을 때는 잠깐 기다렸다가 합쳐요.<br>
        쿨메신저 쪽지 목록은 PC마다 따로지만, 할 일로 고른 쪽지는 할 일의 📨 를 누르면 다른 PC에서도 원문을 볼 수 있어요. 스킨·창 위치는 PC마다 따로예요.</p>
    </div>`;
  const ph = $('#settings .ph-settings');
  const anchor = [...document.querySelectorAll('#settings h3')].find((h) => h.textContent.trim() === '위젯');
  if (ph && ph.nextSibling) $('#settings').insertBefore(box, ph.nextSibling);
  else $('#settings').insertBefore(box, anchor || $('#settings .row-end'));

  const fmt = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  function showStatus(st) {
    const el = $('#pcStatus');
    el.classList.toggle('err', !!(st && st.error));
    const peers = $('#pcPeers');
    peers.textContent = '';
    if (!st || !st.on) { el.textContent = ''; return; }
    if (st.error) el.textContent = `저장 못 함: ${st.error}`;
    else {
      const bits = [];
      if (st.lastAt) bits.push(`${fmt(st.lastAt)} 저장됨`);
      if (st.mergedAt) bits.push(`${fmt(st.mergedAt)} ${st.merged}개 합침`);
      if (st.waiting) bits.push('입력 끝나면 합쳐요');
      el.textContent = bits.join(' · ');
    }
    if (!st.peers || !st.peers.length) { peers.textContent = '아직 다른 PC가 안 보여요. 그 PC에서도 켜 주세요.'; return; }
    peers.textContent = '함께 쓰는 PC: ' + st.peers.map((p) => `${p.name || '이름 없음'}${p.main ? '(주)' : ''} ${p.at ? fmt(p.at) : ''}`).join(', ');
  }
  async function render() {
    const c = cs();
    $('#pcOn').checked = !!c.on;
    $('#pcMain').checked = !!c.main;
    box.classList.toggle('off', !c.on);
    $('#pcReplaceRow').hidden = !!c.main; // 주 컴퓨터에선 필요 없음
    $('#pcDir').textContent = c.dir || '아직 안 골랐어요';
    showStatus(await window.api.pcSync.status());
  }
  const commit = async (now) => { save('settings'); await render(); if (now && cs().on && cs().dir) showStatus(await window.api.pcSync.now()); };

  async function useSuggested() {
    const p = state.settings.phoneSync;
    const dir = (p && p.dir) || await window.api.phone.suggest();
    if (!dir) { $('#pcStatus').textContent = '이 컴퓨터에서 OneDrive 폴더를 못 찾았어요. "다른 폴더…"로 골라 주세요.'; return false; }
    cs().dir = dir; return true;
  }
  $('#pcOn').addEventListener('change', async (e) => {
    cs().on = e.target.checked;
    if (cs().on && !cs().dir) await useSuggested();
    commit(true);
  });
  $('#pcMain').addEventListener('change', (e) => { cs().main = e.target.checked; commit(true); });
  $('#pcAuto').addEventListener('click', async () => { if (await useSuggested()) commit(true); });
  $('#pcPick').addEventListener('click', async () => { const d = await window.api.pcSync.pickFolder(); if (d) { cs().dir = d; commit(true); } });
  $('#pcOpen').addEventListener('click', () => window.api.pcSync.open());
  $('#pcNow').addEventListener('click', async () => {
    if (!cs().dir) { $('#pcStatus').textContent = '먼저 폴더를 정해 주세요.'; return; }
    $('#pcStatus').textContent = '맞추는 중…';
    showStatus(await window.api.pcSync.now());
  });
  $('#pcReplace').addEventListener('click', async () => {
    if (!confirm('이 PC의 할 일·메모·진도·시간표를 지우고 주 컴퓨터 자료로 바꿀까요?\n(쿨메신저 쪽지·스킨은 그대로예요)')) return;
    const r = await window.api.pcSync.replace();
    if (!r.ok) $('#pcStatus').textContent = r.error;
  });
  window.api.pcSync.onStatus(showStatus);
  $('#btnSettings').addEventListener('click', () => { if (document.body.classList.contains('settings-open')) render(); });
})();
