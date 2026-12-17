// 할 일 즐겨찾기(별표)
// - 할 일 줄 왼쪽의 ☆ 를 누르면 ★ 가 되고 목록 맨 위에 고정됩니다.
// - 별표 할 일은 "완료한 항목 지우기"를 눌러도 지워지지 않고 체크만 풀려요 (매주 하는 일 등).
// renderer.js 의 renderList 가 TodoFav.decorate(li, item) 를 부릅니다. 값은 할 일의 fav: true
(function () {
  function decorate(li, item) {
    const b = document.createElement('button');
    b.className = `fav${item.fav ? ' on' : ''}`;
    b.textContent = item.fav ? '★' : '☆';
    b.title = item.fav ? '즐겨찾기 풀기' : '즐겨찾기 (맨 위에 고정, 완료해도 안 지워짐)';
    b.addEventListener('click', () => {
      if (item.fav) delete item.fav; else item.fav = true;
      save('checklist'); renderList();
    });
    li.prepend(b);
    if (item.fav) li.classList.add('faved');
  }
  window.TodoFav = { decorate };
  // 자료가 이 파일보다 먼저 읽혔을 수도 있으니 한 번 더 그려서 별표·링크 단추를 붙입니다.
  renderList();
})();
