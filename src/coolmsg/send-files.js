// 보낼 파일 고르는 줄 (새 쪽지 compose.js, 답장 reply.js 가 함께 씀)
// 단추로 고르거나 zone 에 끌어다 놓습니다. 파일은 옮기지 않고 경로만 기억합니다.
(function () {
  const { h } = window.TW;
  const api = window.api;
  const sizeText = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

  // files: 처음 파일들 [{ path, name, size }], onChange(files)
  function create({ zone, files = [], onChange = () => {} }) {
    let list = [...files]; let off = false;
    const row = h('div', { class: 'sf-list' });
    const note = h('div', { class: 'cr-note', role: 'status' });
    const btn = h('button', { class: 'small', type: 'button', title: '파일을 이 창에 끌어다 놓아도 돼요', onclick: async () => add(await api.coolPickFiles()) }, '파일 붙이기');

    function draw() {
      btn.disabled = off;
      row.replaceChildren(...list.map((f) => h('span', { class: 'sf-file', title: f.path },
        h('span', { class: 'sf-name' }, f.name), h('small', {}, sizeText(f.size)),
        h('button', { type: 'button', disabled: off, 'aria-label': `${f.name} 빼기`, onclick: () => set(list.filter((x) => x !== f)) }, '×'))));
    }
    function set(v) { list = v; draw(); onChange(list); }
    function add(r) {
      if (!r) return;
      note.textContent = r.error || '';
      const fresh = (r.files || []).filter((f) => !list.some((x) => x.path === f.path));
      if (fresh.length) set([...list, ...fresh]);
    }
    const hasFiles = (e) => !off && [...(e.dataTransfer?.types || [])].includes('Files');
    zone.addEventListener('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy'; zone.classList.add('sf-drop');
    });
    zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('sf-drop'); });
    zone.addEventListener('drop', async (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); e.stopPropagation();
      zone.classList.remove('sf-drop');
      add(await api.coolCheckFiles([...e.dataTransfer.files].map((f) => api.links.pathForFile(f))));
    });
    draw();
    return { btn, row, note, get: () => list, set, lock(v) { off = v; draw(); } };
  }

  window.CoolFiles = { create };
})();
