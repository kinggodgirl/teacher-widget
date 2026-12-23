// 새 쪽지 알림 (메인 프로세스): 쿨메신저 창을 보지 않아도 되게 Windows 알림으로 띄웁니다.
// - 알림을 누르면 위젯이 앞으로 나와 그 쪽지를 엽니다(panel.js 의 openKey).
// - '늘 넘김' 규칙을 둔 사람과, 그 사이 쿨메신저에서 이미 읽은 쪽지는 알리지 않습니다.
// - 한꺼번에 여러 개가 오면(아침에 켤 때 등) 하나로 묶습니다.
const { Notification } = require('electron');

const MAX_EACH = 3;

// 알릴 것 고르기. messages: readRecent 결과(최근 것부터), after: 마지막으로 알린 쪽지 번호
function plan(messages, { after = 0, rules = {} } = {}) {
  const ruleOf = (m) => rules[(m.senderId || m.sender || '').trim()]?.a;
  const fresh = messages.filter((m) => m.key > after && m.unread && ruleOf(m) !== 'skip');
  if (!fresh.length) return [];
  if (fresh.length <= MAX_EACH) {
    return [...fresh].reverse().map((m) => ({
      key: m.key,
      title: m.sender || '새 쪽지',
      body: (m.title || m.text || '').replace(/\s+/g, ' ').slice(0, 120) + (m.files.length ? ` 📎${m.files.length}` : ''),
    }));
  }
  const names = [...new Set(fresh.map((m) => m.sender).filter(Boolean))];
  return [{
    key: 0,
    title: `새 쪽지 ${fresh.length}개`,
    body: names.slice(0, 3).join(', ') + (names.length > 3 ? ` 외 ${names.length - 3}명` : ''),
  }];
}

const live = new Set(); // 누르기 전에 정리(GC)되면 눌러도 반응이 없어서 붙잡아 둠
function show(items, onClick) {
  if (!Notification.isSupported()) return;
  for (const it of items) {
    const n = new Notification({ title: it.title, body: it.body });
    live.add(n);
    const drop = () => live.delete(n);
    n.on('click', () => { drop(); onClick(it.key); });
    n.on('failed', drop);
    if (live.size > 30) live.delete(live.values().next().value);
    n.show();
  }
}

module.exports = { plan, show };
