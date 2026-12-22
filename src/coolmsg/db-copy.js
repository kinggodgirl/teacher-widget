// 쿨메신저 쪽지 파일(udb)의 복사본을 만들어 읽기 (메인 프로세스, reader.js 가 씀)
// 원본은 절대 열지 않고, udb·-wal·-shm 을 임시 폴더에 복사한 뒤 복사본만 읽습니다.
const fs = require('fs');
const os = require('os');
const path = require('path');

let sqlite = null;
try { sqlite = require('node:sqlite'); } catch { /* 아주 오래된 Electron */ }

function fileStamp(f) {
  let s = '';
  for (const ext of ['', '-wal']) { try { const st = fs.statSync(f + ext); s += `${st.size}:${st.mtimeMs};`; } catch {} }
  return s;
}

const TMP_PREFIX = 'tw-coolmsg-';
function copyDb(src) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), TMP_PREFIX));
  const dst = path.join(dir, 'copy.udb');
  for (const ext of ['', '-wal', '-shm']) {
    if (fs.existsSync(src + ext)) fs.copyFileSync(src + ext, dst + ext);
  }
  return { dir, dst };
}

// 쪽지 파일은 커서 복사가 느리므로, 마지막 복사본을 잠깐 두었다가 원본이 그대로면 다시 씁니다.
const KEEP_COPY_MS = 5 * 60 * 1000;
let copy = null; // { src, stamp, dir, db }
let copyTimer = null;
function closeCopy({ dir, db }) {
  try { db && db.close(); } catch {}
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 백신이 잡고 있으면 다음에 켤 때 cleanOldCopies 가 지움 */ }
}
function dropCopy() {
  clearTimeout(copyTimer);
  if (copy) closeCopy(copy);
  copy = null;
}
// 비정상 종료로 임시 폴더에 남은 복사본 지우기 (하루 지난 것만)
function cleanOldCopies() {
  try {
    for (const n of fs.readdirSync(os.tmpdir())) {
      if (!n.startsWith(TMP_PREFIX)) continue;
      const p = path.join(os.tmpdir(), n);
      try { if (Date.now() - fs.statSync(p).mtimeMs > 86400000) fs.rmSync(p, { recursive: true, force: true }); } catch {}
    }
  } catch {}
}

// reuse: 원본이 바뀌지 않았으면 지난 복사본을 씀. 읽음 확인처럼 방금 바뀐 것을 봐야 할 때는 쓰지 않음
function withCopy(src, fn, { reuse = false } = {}) {
  if (!sqlite) throw new Error('이 버전에서는 쪽지 파일을 읽을 수 없어요.');
  const stamp = fileStamp(src);
  if (!(reuse && copy && copy.src === src && copy.stamp === stamp)) dropCopy();
  clearTimeout(copyTimer);
  try {
    if (!copy) {
      const { dir, dst } = copyDb(src);
      copy = { src, stamp, dir, db: null };
      copy.db = new sqlite.DatabaseSync(dst);
    }
    const r = fn(copy.db);
    copyTimer = setTimeout(dropCopy, KEEP_COPY_MS);
    copyTimer.unref?.();
    return r;
  } catch (e) {
    dropCopy(); // 쿨메신저가 쓰는 도중에 복사해 깨진 것일 수 있음
    throw e;
  }
}

module.exports = { withCopy, fileStamp, dropCopy, cleanOldCopies };
