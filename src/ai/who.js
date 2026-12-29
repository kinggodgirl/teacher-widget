// 어느 AI에게 물을지 (⚙ 설정의 AI). 메인과 화면이 함께 씀. 설정: settings.aiWho 'claude'(기본) | 'agy', settings.aiAgyOk 사용 데이터 보내기를 껐다고 표시함
// 두 이름 모두 받침이 없어서 '가', '에게', '의'를 그대로 붙입니다.
(function (root) {
  const LIST = [{ key: 'claude', name: '클로드', app: 'Claude Code' }, { key: 'agy', name: '안티그래비티', app: '안티그래비티 CLI' }];
  const of = (settings) => LIST.find((w) => w.key === settings?.aiWho) || LIST[0];
  const api = { LIST, of, ready: (settings) => of(settings).key !== 'agy' || settings?.aiAgyOk === true };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AiWho = { ...api, name: () => of(state.settings).name };
})(typeof window !== 'undefined' ? window : globalThis);
