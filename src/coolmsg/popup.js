// 새 쪽지 팝업 화면 (notify.js 가 띄움)
const $ = (id) => document.getElementById(id);
pop.onView((v) => {
  $('head').textContent = v.head;
  $('more').textContent = v.more;
  $('rows').replaceChildren(...v.rows.map((m) => {
    const b = document.createElement('button');
    b.className = 'row';
    const who = document.createElement('b'); who.textContent = m.sender;
    const title = document.createElement('span'); title.textContent = (m.title || '(제목 없음)') + (m.files ? ` 📎${m.files}` : '');
    b.append(who, title);
    b.addEventListener('click', () => pop.open(m.key));
    return b;
  }));
  pop.size($('box').offsetHeight);
});
$('head').addEventListener('click', () => pop.open(0));
$('more').addEventListener('click', () => pop.open(0));
$('x').addEventListener('click', () => pop.close());
document.addEventListener('mouseenter', () => pop.hover(true));
document.addEventListener('mouseleave', () => pop.hover(false));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') pop.close(); });
