// 읽음 미루기: 쿨메신저에서 읽음으로 못 바꾼 쪽지를 기억해 두었다가,
// 다음 조작이 잘 된 뒤(다른 쪽지를 읽음 처리하거나 첨부를 받은 뒤) 한 번 더 해 봅니다.
// data.json: coolmsgReadLater = [쪽지 key]
const MAX = 50;

// get/set: 저장된 목록, isUnread(key): true|false|null, read(key): { ok }
function create({ get, set, isUnread, read }) {
  const list = () => (Array.isArray(get()) ? get() : []);
  const remove = (key) => { if (list().includes(key)) set(list().filter((k) => k !== key)); };
  return {
    list,
    remove,
    add(key) { if (!list().includes(key)) set([...list(), key].slice(-MAX)); },
    // 돌려주는 값: 읽음이 된 key
    async flush() {
      const done = [];
      for (const key of [...list()]) {
        if (isUnread(key) !== true) { remove(key); done.push(key); continue; }
        const r = await read(key);
        remove(key); // 이번에도 안 되면(관리함에서 못 찾는 쪽지 등) 되풀이하지 않음
        if (r.ok) done.push(key);
      }
      return done;
    },
  };
}

module.exports = { create };
