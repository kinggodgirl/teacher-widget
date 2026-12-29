// 쿨메신저 관리함 미리 열어 두기: 관리함이 닫혀 있는데 위젯에서 안 본 쪽지가 있으면 읽음·답장·첨부 받기가 모두 막히므로,
// 열어도 안 본 쪽지가 읽음이 되지 않는 때를 골라 미리 뒤에 열어 둡니다. 열린 뒤에는 미뤄 둔 읽음도 이어서 합니다.
// - 열어도 되는 때: 안 읽은 쪽지가 없거나, 저절로 읽음이 될 가장 최근 쪽지가 위젯에서 이미 본 것일 때
// - 창이 잠깐 앞에 나올 수 있어, 손을 멈춘 때만 하고 내 수업 시간에는 하지 않습니다(TV에 보일 수 있음).
const IDLE_SEC = 10;
const GAP = 10 * 60 * 1000;     // 못 열었거나 아직 때가 아니면 이만큼 뒤에
const GAP_OK = 30 * 60 * 1000;  // 열려 있으면 이만큼 뒤에 다시 확인

// unread: 안 읽은 쪽지 번호들(모르면 null), seen: 위젯에서 이미 본 쪽지 번호들
const safeToOpen = (unread, seen) => !!unread && (!unread.length || seen.includes(Math.max(...unread)));

// quiet(): 지금 창을 열어도 되는 때인지, prepare(): 관리함 열기 { ok }, flush(): 미뤄 둔 읽음 이어서
function create({ quiet, unread, seen, prepare, flush, now = Date.now }) {
  let next = 0; let busy = false;
  return {
    async tick() {
      if (busy || now() < next || !quiet()) return false;
      busy = true;
      try {
        next = now() + GAP;
        if (!safeToOpen(unread(), seen())) return false;
        const r = await prepare();
        if (!r.ok) return false;
        next = now() + GAP_OK;
        flush();
        return true;
      } finally { busy = false; }
    },
  };
}

module.exports = { create, safeToOpen, IDLE_SEC };
