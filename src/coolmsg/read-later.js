// 읽음 미루기: 쿨메신저 관리함이 닫혀 있어 지금 읽음으로 못 바꾼 쪽지를 기억해 두었다가,
// 관리함이 열린 다음(다른 쪽지를 읽음 처리하거나 첨부를 받은 뒤) 이어서 읽음으로 바꿉니다.
// data.json: coolmsgReadLater = [쪽지 key]
const MAX = 50;

// get/set: 저장된 목록, isUnread(key): true|false|null, read(key): { ok, code? }
function create({ get, set, isUnread, read }) {
  const list = () => (Array.isArray(get()) ? get() : []);
  const remove = (key) => { if (list().includes(key)) set(list().filter((k) => k !== key)); };
  return {
    list,
    remove,
    add(key) { if (!list().includes(key)) set([...list(), key].slice(-MAX)); },
    // 관리함이 열려 있을 때만 부름. 관리함이 다시 닫혔으면 거기서 멈추고 남겨 둠. 돌려주는 값: 읽음이 된 key
    async flush() {
      const done = [];
      for (const key of [...list()]) {
        if (isUnread(key) !== true) { remove(key); done.push(key); continue; }
        const r = await read(key);
        if (r.ok) { remove(key); done.push(key); continue; }
        if (r.code === 'managerClosed') break;
        remove(key); // 관리함에서 못 찾는 쪽지 등: 되풀이하지 않음
      }
      return done;
    },
  };
}

module.exports = { create };
