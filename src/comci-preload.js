// 컴시간 창 전용: 사이트가 받아 푼 시간표 자료(JSON)를 그대로 한 부 보관해 둡니다.
// 사이트 동작은 바꾸지 않고, 사이트 스스로 해석한 결과만 window.__twCap 에 담습니다.
(() => {
  const parse = JSON.parse;
  JSON.parse = function (...args) {
    const r = parse.apply(this, args);
    try {
      if (r && typeof r === 'object' && !Array.isArray(r) && r['교사수'] && r['학급수']) window.__twCap = r;
    } catch {}
    return r;
  };
})();
