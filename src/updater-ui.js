// ⚙ 설정 맨 아래의 '업데이트' 칸. 실제 확인·내려받기는 메인 프로세스의 updater.js 가 합니다.
(() => {
  if (!window.api || !window.api.update) return;
  const box = document.createElement('div');
  box.className = 'up-settings';
  box.innerHTML = `
    <h3>업데이트</h3>
    <div class="row">
      <span id="upVer"></span>
      <button id="upBtn" class="small">업데이트 확인</button>
    </div>
    <div id="upMsg" class="up-msg"></div>`;
  const end = document.querySelector('#settings .row-end');
  if (end) end.before(box); else document.getElementById('settings')?.append(box);
  const $ = (id) => box.querySelector(id);
  let asked = false; // 단추를 누른 뒤에만 '최신이에요'를 보여 줌

  function show(s) {
    if (!s) return;
    $('#upVer').textContent = `지금 버전 ${s.version}`;
    const btn = $('#upBtn'), msg = $('#upMsg');
    btn.disabled = false; btn.textContent = '업데이트 확인'; msg.textContent = '';
    if (!s.supported) {
      btn.textContent = '새 버전 받는 곳 열기';
      msg.textContent = s.portable ? '포터블 버전은 스스로 바뀌지 않아요. 설치형(Setup)을 받아 설치하면 그 뒤로는 자동으로 업데이트돼요.'
        : '설치형에서만 자동으로 업데이트돼요.';
      return;
    }
    if (s.state === 'checking') { btn.disabled = true; btn.textContent = '확인 중…'; }
    else if (s.state === 'downloading') { btn.disabled = true; btn.textContent = '받는 중…'; msg.textContent = `새 버전${s.readyVersion ? ` ${s.readyVersion}` : ''}을 받고 있어요${s.percent ? ` (${s.percent}%)` : ''}.`; }
    else if (s.state === 'ready') { btn.textContent = '지금 업데이트'; btn.classList.add('up-ready'); msg.textContent = `새 버전 ${s.readyVersion}을 받아 두었어요. 누르면 다시 시작하면서 바뀝니다. 내 자료는 그대로예요.`; }
    else if (s.state === 'latest' && asked) msg.textContent = '지금이 최신 버전이에요.';
    else if (s.state === 'error' && asked) msg.textContent = `업데이트를 확인하지 못했어요. 인터넷 연결을 확인해 주세요.${s.error ? ` (${s.error})` : ''}`;
    if (s.state !== 'ready') btn.classList.remove('up-ready');
  }

  $('#upBtn').addEventListener('click', async () => { asked = true; show(await window.api.update.check()); });
  window.api.update.onStatus(show);
  window.api.update.status().then(show);
})();
