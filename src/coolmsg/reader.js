// 쿨메신저 받은 쪽지 읽기 (메인 프로세스)
// 쿨메신저는 쪽지를 %LOCALAPPDATA%\CoolMessenger\Memo\*.udb 에 암호 없는 SQLite(WAL)로 저장합니다.
// 원본은 절대 열지 않고, udb·-wal·-shm 을 임시 폴더에 복사한 뒤 복사본만 읽습니다.
const fs = require('fs');
const os = require('os');
const path = require('path');

let sqlite = null;
try { sqlite = require('node:sqlite'); } catch { /* 아주 오래된 Electron */ }

function memoDirCandidates() {
  const subs = [
    ['CoolMessenger', 'Memo'], ['CoolMessenger Files', 'Memo'], ['Documents', 'CoolMessenger Files', 'Memo'],
    ['Documents', 'CoolMessenger', 'Memo'], ['CoolMessenger', 'Data', 'Memo'], ['CoolMessenger'],
  ];
  const out = [];
  for (const v of ['LOCALAPPDATA', 'APPDATA', 'USERPROFILE', 'PROGRAMDATA']) {
    const base = process.env[v];
    if (base) for (const s of subs) out.push(path.join(base, ...s));
  }
  return out;
}

function copyDb(src) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-coolmsg-'));
  const dst = path.join(dir, 'copy.udb');
  for (const ext of ['', '-wal', '-shm']) {
    if (fs.existsSync(src + ext)) fs.copyFileSync(src + ext, dst + ext);
  }
  return { dir, dst };
}

function withCopy(src, fn) {
  if (!sqlite) throw new Error('이 버전에서는 쪽지 파일을 읽을 수 없어요.');
  const { dir, dst } = copyDb(src);
  let db;
  try {
    db = new sqlite.DatabaseSync(dst);
    return fn(db);
  } finally {
    try { db && db.close(); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function countRecv(file) {
  try {
    return withCopy(file, (db) => {
      const t = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='tbl_recv'").get();
      return t ? db.prepare('SELECT COUNT(*) n FROM tbl_recv').get().n : 0;
    });
  } catch { return 0; }
}

function listUdb(dir) {
  const out = [];
  try {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isFile() && /\.udb$/i.test(e.name)) out.push(p);
      else if (e.isDirectory() && !/CustomData/i.test(e.name)) {
        try { for (const f of fs.readdirSync(p)) if (/\.udb$/i.test(f)) out.push(path.join(p, f)); } catch {}
      }
    }
  } catch {}
  return out;
}

// 쪽지가 든 udb 고르기 — 같은 폴더에 빈 계정 DB, 설정용 udb가 섞여 있어 '내용'으로 고름
let cachedFile = null;
function findDb(customDir) {
  if (cachedFile && fs.existsSync(cachedFile) && (!customDir || cachedFile.startsWith(customDir))) return cachedFile;
  const dirs = customDir ? [customDir] : memoDirCandidates();
  let best = null;
  for (const d of dirs) {
    for (const f of listUdb(d)) {
      const n = countRecv(f);
      if (n > 0) {
        const mt = fs.statSync(f).mtimeMs;
        if (!best || n > best.n || (n === best.n && mt > best.mt)) best = { f, n, mt };
      }
    }
    if (best) break;
  }
  cachedFile = best ? best.f : null;
  return cachedFile;
}

function fileStamp(f) {
  let s = '';
  for (const ext of ['', '-wal']) { try { const st = fs.statSync(f + ext); s += `${st.size}:${st.mtimeMs};`; } catch {} }
  return s;
}

const parseAttach = (s) => {
  const parts = String(s || '').split('|');
  if (parts.length < 5) return [];
  const rest = parts.slice(3); const names = [];
  for (let i = 0; i + 1 < rest.length; i += 3) if (rest[i + 1] && rest[i + 1].trim()) names.push(rest[i + 1]);
  return names;
};

// '2026/09/02 15:55:52 (수)' → ISO
const parseDate = (s) => {
  const m = String(s || '').match(/(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).toISOString() : null;
};

// 인용된 이전 대화("…님이 보낸글 >>") 앞부분만
const recentPart = (body) => {
  const lines = String(body || '').replace(/\r/g, '').split('\n');
  const i = lines.findIndex((l, k) => k > 0 && /(님이\s*보낸\s*글|메시지\s*전달)\s*>>|^-{5,}\s*(original|원본)/i.test(l));
  return (i > 0 ? lines.slice(0, i) : lines).join('\n').trim();
};

function readRecent({ customDir, limit = 40, afterKey = 0 } = {}) {
  const file = findDb(customDir);
  if (!file) {
    return { ok: false, error: '쿨메신저 쪽지 파일을 찾지 못했어요. 이 컴퓨터에서 쿨메신저에 로그인한 적이 있는지 확인해 주세요.' };
  }
  try {
    return withCopy(file, (db) => {
      const cols = new Set(db.prepare('PRAGMA table_info(tbl_recv)').all().map((r) => r.name));
      for (const c of ['MessageKey', 'Sender', 'ReceiveDate', 'MessageText']) {
        if (!cols.has(c)) throw new Error(`쿨메신저 파일 구조가 바뀐 것 같아요 (${c} 없음). 단축키나 끌어놓기로 추가해 주세요.`);
      }
      const pick = (c) => (cols.has(c) ? c : `'' AS ${c}`);
      const where = cols.has('DeletedDate') ? 'AND DeletedDate IS NULL' : '';
      const rows = db.prepare(
        `SELECT MessageKey, Sender, ReceiveDate, ${pick('Title')}, MessageText, ${pick('FilePath')}
         FROM tbl_recv WHERE MessageKey > ? ${where} ORDER BY MessageKey DESC LIMIT ?`
      ).all(afterKey, limit);
      const maxKey = db.prepare('SELECT MAX(MessageKey) k FROM tbl_recv').get().k || 0;
      return {
        ok: true, maxKey,
        messages: rows.map((r) => {
          const sender = String(r.Sender || '');
          const m = sender.match(/^\s*(.*?)\s*\(([^()]*)\)\s*$/);
          const whole = String(r.MessageText || '').replace(/\r/g, '').trim();
          const text = recentPart(r.MessageText);
          return {
            key: Number(r.MessageKey),
            sender: m ? m[1] : sender.trim(),
            date: parseDate(r.ReceiveDate),
            title: String(r.Title || '').trim(),
            text,
            full: whole !== text ? whole : undefined, // 전달·답장으로 붙은 앞 글까지 (자세히 보기용)
            senderId: m ? m[2] : '',
            files: parseAttach(r.FilePath),
          };
        }),
      };
    });
  } catch (e) {
    cachedFile = null;
    return { ok: false, error: e.message || String(e) };
  }
}

module.exports = { readRecent, findDb, fileStamp, _recentPart: recentPart };
