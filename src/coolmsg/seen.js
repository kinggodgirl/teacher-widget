// 읽음 표시 (메인 프로세스): 쿨메신저의 읽음과 따로, 위젯에서 열어 봤는지를 기억합니다.
// 첨부를 미리 받거나 관리함을 열면 선생님이 안 본 쪽지도 쿨메신저에서는 읽음이 되기 때문입니다.
// data.json: coolmsgOpened = 위젯에서 연 쪽지, coolmsgTouched = 위젯이 조작하다 쿨메신저에서 읽음이 됐을 수 있는 쪽지 (번호, 최근 것만)
// 둘 다 아니면 쿨메신저의 읽음을 따릅니다(쿨메신저에서 직접 읽은 쪽지).
const MAX = 1000;

function create({ getData, saveData }) {
  const list = (name) => (Array.isArray(getData()[name]) ? getData()[name] : []);
  function add(name, keys) {
    const fresh = [...new Set(keys.map(Number))].filter((k) => k > 0 && !list(name).includes(k));
    if (!fresh.length) return;
    const d = getData();
    d[name] = [...list(name), ...fresh].slice(-MAX);
    saveData(d);
  }
  return {
    open: (key) => add('coolmsgOpened', [key]),
    touch: (keys) => add('coolmsgTouched', keys),
    // reader.js 가 읽은 쪽지들의 unread 를 위젯 기준으로 바꿈
    mark(messages) {
      const opened = new Set(list('coolmsgOpened')); const touched = new Set(list('coolmsgTouched'));
      for (const m of messages) m.unread = (!!m.unread || touched.has(m.key)) && !opened.has(m.key) ? true : undefined;
      return messages;
    },
  };
}

module.exports = { create };
