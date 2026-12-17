// ⚙ 설정 > 스킨 > 글꼴: 이 컴퓨터에 설치된 글꼴에서 고르기
// 기본 글꼴 4개(#fontSel의 처음 option들) 아래에 "이 컴퓨터의 글꼴" 묶음을 붙인다.
// 값은 'local:글꼴이름' (skins.js fontCss가 CSS로 바꿈). 고르면 renderer.js의 change 처리기가 바로 적용·저장한다.
(() => {
  const sel = document.getElementById('fontSel');
  if (!sel) return;
  const LOCAL = 'local:';

  // 찾기 칸 + 다시 읽기 + 미리보기
  const box = document.createElement('div');
  box.className = 'font-picker';
  box.innerHTML = `
    <div class="fp-row">
      <input id="fontSearch" type="search" placeholder="글꼴 찾기 (예: 나눔, 손글씨) · Enter로 바로 적용">
      <button id="fontReload" class="small" title="글꼴을 새로 설치했으면 눌러서 목록 다시 읽기">🔄</button>
    </div>
    <div id="fontPreview" class="fp-preview">가나다라 오늘도 힘내요! ABC 123</div>
    <div id="fontStatus" class="fp-status"></div>`;
  sel.closest('label').after(box);
  const search = box.querySelector('#fontSearch');
  const status = box.querySelector('#fontStatus');
  const preview = box.querySelector('#fontPreview');

  const group = document.createElement('optgroup');
  group.label = '이 컴퓨터의 글꼴';
  sel.appendChild(group);

  let fonts = null; // 설치된 글꼴 이름 목록
  let loading = null;

  const nameOf = (v) => (typeof v === 'string' && v.startsWith(LOCAL) ? v.slice(LOCAL.length) : null);
  function option(name) {
    const o = document.createElement('option');
    o.value = LOCAL + name;
    o.textContent = name;
    o.style.fontFamily = Skins.fontCss(LOCAL + name);
    return o;
  }
  // 지금 고른 글꼴이 목록에 없어도(아직 안 읽었거나 지워진 글꼴) 고른 상태로 보이게
  function ensure(value) {
    const name = nameOf(value);
    if (name && ![...sel.options].some((o) => o.value === value)) group.prepend(option(name));
    updatePreview(value);
  }
  function updatePreview(value) {
    const v = value || sel.value;
    preview.style.fontFamily = Skins.fontCss(v);
    const name = nameOf(v);
    if (name && fonts && fonts.length && !fonts.includes(name)) {
      status.textContent = `"${name}" 글꼴이 이 컴퓨터에 없어 기본 글꼴로 보입니다.`;
    } else if (fonts) {
      status.textContent = `설치된 글꼴 ${fonts.length}개`;
    }
  }

  function render() {
    const q = search.value.trim().toLowerCase();
    const cur = sel.value;
    group.textContent = '';
    const list = (fonts || []).filter((n) => !q || n.toLowerCase().includes(q));
    const frag = document.createDocumentFragment();
    for (const n of list) frag.appendChild(option(n));
    group.appendChild(frag);
    group.label = q ? `이 컴퓨터의 글꼴 ("${search.value.trim()}" ${list.length}개)` : '이 컴퓨터의 글꼴';
    ensure(cur);
    sel.value = cur;
    return list;
  }

  async function fromChromium() {
    if (typeof window.queryLocalFonts !== 'function') return [];
    try {
      const all = await window.queryLocalFonts();
      return [...new Set(all.map((f) => f.family))];
    } catch { return []; }
  }

  function load(refresh) {
    if (loading && !refresh) return loading;
    status.textContent = '글꼴 목록 읽는 중…';
    loading = (async () => {
      let names = [];
      try { names = await window.api.listFonts(!!refresh); } catch { names = []; }
      if (!names.length) names = await fromChromium();
      const ko = (s) => /[가-힣]/.test(s);
      fonts = [...new Set(names)].filter((n) => n && !n.startsWith('@'))
        .sort((a, b) => (ko(b) - ko(a)) || a.localeCompare(b, 'ko'));
      render();
      if (!fonts.length) status.textContent = '글꼴 목록을 읽지 못했습니다. 찾기 칸에 글꼴 이름을 쓰고 Enter를 누르면 그 글꼴로 바뀝니다.';
      else updatePreview();
    })();
    return loading;
  }

  function choose(value) {
    sel.value = value;
    sel.dispatchEvent(new Event('change')); // renderer.js가 state.skin.font 저장 + 적용
    updatePreview(value);
  }

  // 설정 화면이 처음 보일 때 목록 읽기
  new IntersectionObserver((entries, obs) => {
    if (entries.some((e) => e.isIntersecting)) { load(); obs.disconnect(); }
  }).observe(sel);
  sel.addEventListener('focus', () => load());
  sel.addEventListener('change', () => updatePreview());

  search.addEventListener('input', () => {
    const list = render();
    // 찾은 첫 글꼴을 미리보기에
    preview.style.fontFamily = list.length ? Skins.fontCss(LOCAL + list[0]) : Skins.fontCss(sel.value);
  });
  search.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    await load();
    const q = search.value.trim();
    if (!q) return;
    const list = render();
    const exact = list.find((n) => n.toLowerCase() === q.toLowerCase());
    const pick = exact || list[0] || q; // 목록에 없으면 쓴 이름 그대로 시도
    ensure(LOCAL + pick);
    choose(LOCAL + pick);
  });
  box.querySelector('#fontReload').addEventListener('click', () => load(true));

  window.FontPicker = { ensure, load };
})();
