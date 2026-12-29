// 새 쪽지의 첨부파일 미리 받기 (메인 프로세스)
// 새 쪽지가 오면 적어 두었다가, 손을 멈춘 때 쿨메신저가 받게 합니다(attach.js prefetch). 수업 시간에는 받지 않습니다(받기 창이 TV에 보일 수 있음).
// data.json: coolmsgGetLast = 마지막으로 살펴본 쪽지 번호, coolmsgGetWait = 받을 쪽지 번호들
const MAX_BYTES = 100 * 1024 * 1024; // 한 쪽지의 첨부가 이보다 크면 미리 받지 않음
const RETRY_MS = 10 * 60 * 1000;
const TRIES = 3; // 이만큼 해 보고 안 되면 그만둠 (첨부를 누르면 그때 다시 받음)

// on(): 설정, quiet(): 지금 창을 움직여도 되는 때인지, get(key): 한 쪽지의 첨부 받기 { ok }
function create({ getData, saveData, on, quiet, get, now = Date.now }) {
  const failed = new Map(); // 번호 → { n, at }
  let busy = false;
  const wait = () => (Array.isArray(getData().coolmsgGetWait) ? getData().coolmsgGetWait : []);
  const put = (part) => { const d = getData(); Object.assign(d, part); saveData(d); };
  const drop = (key) => { failed.delete(key); put({ coolmsgGetWait: wait().filter((k) => k !== key) }); };

  return {
    last: () => getData().coolmsgGetLast,
    // messages: 새로 온 쪽지들, maxKey: 지금 가장 큰 번호. 처음 켤 때는 지난 쪽지를 받지 않고 번호만 적음
    add(messages, maxKey, rules = {}) {
      const last = getData().coolmsgGetLast;
      if (last === maxKey) return;
      const fresh = last === undefined || !on() ? [] : messages.filter((m) => m.key > last && m.fileInfo.length
        && m.fileInfo.reduce((n, f) => n + f.size, 0) <= MAX_BYTES && rules[(m.senderId || m.sender || '').trim()]?.a !== 'skip').map((m) => m.key).sort((a, b) => a - b);
      put({ coolmsgGetLast: maxKey, coolmsgGetWait: [...new Set([...wait(), ...fresh])].slice(-50) });
    },
    async tick() {
      if (busy || !on()) return;
      busy = true;
      try {
        for (const key of wait()) {
          if (!quiet()) return;
          const f = failed.get(key);
          if (f && now() - f.at < RETRY_MS) continue;
          const r = await get(key);
          if (r.ok || (f ? f.n : 0) + 1 >= TRIES) drop(key);
          else failed.set(key, { n: (f ? f.n : 0) + 1, at: now() });
        }
      } finally { busy = false; }
    },
  };
}

module.exports = { create };
