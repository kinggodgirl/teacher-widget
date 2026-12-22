// 자료 파일(data.json) 읽기·쓰기 (메인 프로세스)
// - 쓰기: 잇달아 바뀌면 모아서 한 번에 씁니다. 임시 파일에 다 쓴 뒤 바꿔 넣으므로 쓰다가 꺼져도 예전 파일이 남습니다.
//   백신·OneDrive가 파일을 잠깐 잡고 있으면 다시 해 보고, 그래도 안 되면 조금 뒤에 다시 씁니다.
// - 백업: 하루에 한 번, 그날 처음 쓰기 직전의 파일을 backups/data-날짜.json 으로 복사해 7개까지 둡니다.
// - 읽기: 파일이 깨졌으면 data.broken-시각.json 으로 따로 남기고 가장 최근 백업으로 되살립니다.
//   (예전에는 못 읽으면 빈 자료로 시작해서, 다음 저장 때 원래 자료가 모두 지워졌습니다.)
const nodeFs = require('fs');
const path = require('path');

const KEEP = 7;
const LOCKED = new Set(['EBUSY', 'EPERM', 'EACCES']);
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// 다른 프로그램이 잠깐 잡고 있을 때만 다시 해 봄
function retry(fn, tries) {
  for (let i = 1; ; i++) {
    try { return fn(); } catch (e) {
      if (!LOCKED.has(e.code) || i >= tries) throw e;
      pause(i * 20);
    }
  }
}

function parse(text) {
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch { return null; }
}

/** 임시 파일에 다 쓴 뒤 바꿔 넣기 */
function writeAtomic(file, text, fsx = nodeFs) {
  const tmp = `${file}.tmp`;
  const fd = fsx.openSync(tmp, 'w');
  try {
    fsx.writeFileSync(fd, text, 'utf8');
    fsx.fsyncSync(fd); // 전원이 갑자기 꺼져도 빈 파일로 바뀌지 않게
  } finally { fsx.closeSync(fd); }
  retry(() => fsx.renameSync(tmp, file), 5);
}

function createStore({ file, delay = 200, retryDelay = 3000, now = () => new Date(), onError = () => {}, fsx = nodeFs }) {
  const backupDir = path.join(path.dirname(file), 'backups');
  let pending = null;
  let timer = null;

  function backupNames() {
    try { return fsx.readdirSync(backupDir).filter((n) => /^data-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().reverse(); } catch { return []; }
  }

  /** @returns {{ data: object, status: 'ok'|'new'|'restored'|'lost', from?: string }} 잠겨서 끝내 못 읽으면 던짐 */
  function load() {
    let text;
    try { text = retry(() => fsx.readFileSync(file, 'utf8'), 12); } catch (e) {
      if (e.code === 'ENOENT') return { data: {}, status: 'new' };
      throw e; // 빈 자료로 시작하면 원래 자료를 덮어쓰게 되므로 부르는 쪽에서 멈춤
    }
    const data = parse(text);
    if (data) return { data, status: 'ok' };

    fsx.renameSync(file, path.join(path.dirname(file), `data.broken-${now().getTime()}.json`));
    for (const n of backupNames()) {
      let old = null;
      try { old = parse(fsx.readFileSync(path.join(backupDir, n), 'utf8')); } catch { /* 다음 백업 */ }
      if (!old) continue;
      save(old); flush();
      return { data: old, status: 'restored', from: n.slice(5, 15) };
    }
    return { data: {}, status: 'lost' };
  }

  function backup() {
    const names = backupNames();
    const today = `data-${ymd(now())}.json`;
    if (names.includes(today) || !fsx.existsSync(file)) return;
    fsx.mkdirSync(backupDir, { recursive: true });
    fsx.copyFileSync(file, path.join(backupDir, today));
    for (const n of [today, ...names].slice(KEEP)) fsx.unlinkSync(path.join(backupDir, n));
  }

  const schedule = (ms) => { if (!timer) timer = setTimeout(flush, ms); };

  /** 곧 쓰기. 쓸 때의 내용이 들어감 */
  function save(data) { pending = data; schedule(delay); }

  /** 기다리던 것을 지금 쓰기. 쓸 것이 없거나 잘 썼으면 true */
  function flush() {
    clearTimeout(timer); timer = null;
    if (!pending) return true;
    try { backup(); } catch (e) { onError(e); } // 백업을 못 해도 저장은 함
    try {
      writeAtomic(file, JSON.stringify(pending, null, 2), fsx);
      pending = null;
      return true;
    } catch (e) {
      onError(e);
      schedule(retryDelay);
      return false;
    }
  }

  return { load, save, flush };
}

module.exports = { createStore, writeAtomic };
