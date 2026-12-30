// 쪽지 자세히 창의 선 아이콘 단추 (window.Ico). 모양은 ui/ui.js 의 탭 아이콘과 같은 규칙(24px, 선 굵기 1.8)
(function () {
  const PATHS = {
    todo: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m8 12 3 3 5-6"/>',
    ref: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8Z"/>',
    skip: '<path d="M5 5.5 12 12l-7 6.5ZM12 5.5 19 12l-7 6.5Z"/>',
    done: '<path d="m4.5 12.5 5 5 10-11"/>',
    hr: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2.1.8 3.5 2.8 3.5 5.5"/>',
    event: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    tidy: '<path d="M4 6h16M4 11h16M4 16h8"/><path d="m18 14 .9 2.1 2.1.9-2.1.9L18 20l-.9-2.1L15 17l2.1-.9Z"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/>',
    big: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
    more: '<circle cx="5" cy="12" r="1.2" fill="black"/><circle cx="12" cy="12" r="1.2" fill="black"/><circle cx="19" cy="12" r="1.2" fill="black"/>',
    next: '<path d="m9 5 7 7-7 7"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M12 10.5v5M9.5 13h5"/>',
    idea: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>',
    fix: '<path d="M4 20l1-4L16 5l3 3L8 19ZM14 7l3 3"/>',
  };
  const url = (name) => `url("data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`)}")`;
  function icon(name) {
    const i = document.createElement('i');
    i.className = 'ui-ico'; i.setAttribute('aria-hidden', 'true');
    i.style.setProperty('--ico', url(name));
    return i;
  }
  // 이름(label)은 화면에 안 보이고, 마우스를 올리면 뜹니다. tip: 이름 아래 덧붙일 설명
  function name(b, label, tip) { b.title = tip ? `${label}\n${tip}` : label; b.setAttribute('aria-label', label); }
  function button(ico, label, { tip, cls = 'ui-iconbtn', onclick } = {}) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls;
    b.append(icon(ico)); name(b, label, tip);
    if (onclick) b.addEventListener('click', onclick);
    return b;
  }
  const change = (b, ico, label) => { b.querySelector('.ui-ico').style.setProperty('--ico', url(ico)); name(b, label); };
  window.Ico = { button, change };
})();
