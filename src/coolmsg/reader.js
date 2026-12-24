// 쿨메신저 받은 쪽지 읽기 (메인 프로세스)
// 쿨메신저는 쪽지를 %LOCALAPPDATA%\CoolMessenger\Memo\*.udb 에 암호 없는 SQLite(WAL)로 저장합니다.
// 원본은 절대 열지 않고, udb·-wal·-shm 을 임시 폴더에 복사한 뒤 복사본만 읽습니다.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { withCopy, fileStamp } = require('./db-copy');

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

// FilePath: '|개수|총크기;개별크기;…||파일명|코드||파일명|코드|…|'
const parseAttachFull = (s) => {
  const parts = String(s || '').split('|');
  if (parts.length < 5) return [];
  const rest = parts.slice(3); const names = [];
  for (let i = 0; i + 1 < rest.length; i += 3) if (rest[i + 1] && rest[i + 1].trim()) names.push(rest[i + 1]);
  const nums = String(parts[2] || '').split(/[;,]/).map((x) => x.trim()).filter((x) => /^\d+$/.test(x)).map(Number);
  const sizes = nums.length === names.length + 1 ? nums.slice(1) : nums.length === names.length ? nums : [];
  return names.map((name, i) => ({ name, size: sizes[i] || 0 }));
};
const parseAttach = (s) => parseAttachFull(s).map((f) => f.name);

// MessageBody: '{COMP}' + base64 → zlib → UTF-16LE HTML (쿨메신저에서 보이는 서식·표·글꼴 그대로)
// '{COMP}' 표시를 떼지 않으면 base64 앞에 'COMP' 4글자가 섞여 압축 풀기가 모두 실패하고,
// 압축된 바이트를 그대로 글자로 바꾼 깨진 화면이 나왔습니다.
function decodeBody(s) {
  let raw = String(s || '').trim();
  if (!raw) return '';
  if (/^\s*</.test(raw)) return raw; // 이미 HTML
  raw = raw.replace(/^\{[A-Z0-9_]*\}/i, '');
  let buf;
  try { buf = Buffer.from(raw.replace(/\s+/g, ''), 'base64'); } catch { return ''; }
  if (buf.length < 4) return '';
  const tries = [
    () => zlib.inflateSync(buf), () => zlib.inflateRawSync(buf), () => zlib.gunzipSync(buf),
    () => zlib.inflateSync(buf.subarray(4)), () => zlib.inflateRawSync(buf.subarray(4)),
    () => buf,
  ];
  for (const t of tries) {
    let out;
    try { out = t(); } catch { continue; }
    const text = bytesToText(out);
    // 압축이 풀리지 않은 바이트는 깨진 글자(U+FFFD)나 제어 문자가 많으므로 HTML로 치지 않음
    if (/<[a-z!][^>]*>/i.test(text) && !looksBroken(text)) return text;
  }
  return '';
}
function looksBroken(text) {
  const n = Math.min(text.length, 2000);
  if (!n) return true;
  let bad = 0;
  for (let i = 0; i < n; i++) {
    const c = text.charCodeAt(i);
    if (c === 0xfffd || (c < 32 && c !== 9 && c !== 10 && c !== 13)) bad++;
  }
  return bad > n / 50;
}
function bytesToText(b) {
  if (!b || !b.length) return '';
  if (b[0] === 0xff && b[1] === 0xfe) return b.subarray(2).toString('utf16le');
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return b.subarray(3).toString('utf8');
  // 영어·태그 글자 뒤마다 0 이 끼어 있으면 UTF-16LE
  let zeros = 0; const n = Math.min(b.length, 400);
  for (let i = 1; i < n; i += 2) if (b[i] === 0) zeros++;
  return zeros > n / 8 ? b.toString('utf16le') : b.toString('utf8');
}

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

// tbl_recv 한 줄 → 화면에 넘길 쪽지
function toMessage(r) {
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
    fileInfo: parseAttachFull(r.FilePath),
    // 쿨메신저에서 아직 안 연 쪽지: IsUnRead 가 1이 아니라 645·4389 같은 0 아닌 수로 들어감 (실제 PC에서 확인)
    unread: Number(r.IsUnRead) !== 0 || undefined,
  };
}

// sinceKey: 이 번호부터는 limit 를 넘어도 함께 읽음 (분류 안 한 쪽지가 밀려 사라지지 않게). 많아도 3,000개까지
function readRecent({ customDir, limit = 40, afterKey = 0, sinceKey = 0 } = {}) {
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
      const read = (cond, n, ...args) => db.prepare(
        `SELECT MessageKey, Sender, ReceiveDate, ${pick('Title')}, MessageText, ${pick('FilePath')}, ${cols.has('IsUnRead') ? 'IsUnRead' : '0 AS IsUnRead'}
         FROM tbl_recv WHERE ${cond} ${where} ORDER BY MessageKey DESC LIMIT ?`
      ).all(...args, n);
      const rows = read('MessageKey > ?', limit, afterKey);
      const last = rows.length ? Number(rows[rows.length - 1].MessageKey) : 0;
      if (sinceKey && last > sinceKey) rows.push(...read('MessageKey >= ? AND MessageKey < ?', 3000, sinceKey, last));
      const maxKey = db.prepare('SELECT MAX(MessageKey) k FROM tbl_recv').get().k || 0;
      return {
        ok: true, maxKey,
        messages: rows.map(toMessage),
      };
    });
  } catch (e) {
    cachedFile = null;
    return { ok: false, error: e.message || String(e) };
  }
}

// ---------- 보낸 쪽지 (tbl_send) ----------
// 열 이름은 버전마다 다를 수 있어 후보 중 있는 것을 골라 씁니다. 받는 사람은 여러 명이 이어진 글이라 나눕니다.
const SEND_COLS = {
  key: ['MessageKey', 'SendKey'],
  to: ['Receiver', 'Receivers', 'ReceiverList', 'Recipient', 'RecvList', 'RecvUser', 'ReceiverName'],
  date: ['SendDate', 'SendTime', 'ReceiveDate', 'RegDate'],
  title: ['Title', 'Subject'],
  text: ['MessageText', 'Message', 'Contents'],
  files: ['FilePath'],
};
// 실제 PC(5.73.80.2)의 Receiver 는 '12) 교무기획부(김교무); 3학년(이담임);' 처럼 괄호 안이 이름입니다. '이름(id)' 모양도 읽습니다.
function parseReceivers(s) {
  const out = [];
  for (const part of String(s || '').split(/;/.test(s) ? /[;\r\n]+/ : /[,|\r\n]+/)) {
    const p = part.trim().replace(/^\d+\)\s*/, '');
    if (!p) continue;
    const m = p.match(/^(.*?)\s*\(([^()]*)\)$/);
    if (!m) out.push({ name: p, id: '', dept: '' });
    else if (/[가-힣]/.test(m[2])) out.push({ name: m[2].trim(), id: '', dept: m[1].trim() });
    else out.push({ name: m[1].trim() || m[2], id: m[2], dept: '' });
  }
  return out;
}
function readSent({ customDir, limit = 60, afterKey = 0 } = {}) {
  const file = findDb(customDir);
  if (!file) return { ok: false, error: '쿨메신저 쪽지 파일을 찾지 못했어요.' };
  try {
    return withCopy(file, (db) => {
      const cols = db.prepare('PRAGMA table_info(tbl_send)').all().map((r) => r.name);
      const pick = {};
      for (const [k, names] of Object.entries(SEND_COLS)) pick[k] = names.map((n) => cols.find((c) => c.toLowerCase() === n.toLowerCase())).find(Boolean);
      for (const k of ['key', 'to', 'date', 'text']) {
        if (!pick[k]) throw new Error(`보낸 쪽지를 읽는 방법을 모르겠어요. (${k} 없음, 있는 칸: ${cols.join(', ') || '없음'})`);
      }
      const sel = Object.entries(pick).map(([k, c]) => (c ? `"${c}" AS "${k}"` : `'' AS "${k}"`)).join(', ');
      const del = cols.includes('DeletedDate') ? 'AND DeletedDate IS NULL' : '';
      const rows = db.prepare(`SELECT ${sel} FROM tbl_send WHERE "${pick.key}" > ? ${del} ORDER BY "${pick.key}" DESC LIMIT ?`).all(afterKey, limit);
      return {
        ok: true,
        messages: rows.map((r) => {
          const who = parseReceivers(r.to);
          const whole = String(r.text || '').replace(/\r/g, '').trim();
          const text = recentPart(r.text);
          return {
            key: Number(r.key), to: who.map((x) => x.name), toIds: who.map((x) => x.id), date: parseDate(r.date),
            title: String(r.title || '').trim(), text, full: whole !== text ? whole : undefined, files: parseAttach(r.files),
          };
        }),
      };
    });
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

// 쪽지를 주고받은 사람들 (새 쪽지의 받는 사람 후보). 최근 1년에 많이 주고받은 순, 그 전에만 주고받은 사람은 뒤로
function people({ customDir } = {}) {
  const file = findDb(customDir);
  if (!file) return { ok: false, error: '쿨메신저 쪽지 파일을 찾지 못했어요.' };
  try {
    return withCopy(file, (db) => {
      const now = new Date();
      const since = `${now.getFullYear() - 1}/${String(now.getMonth() + 1).padStart(2, '0')}/01`;
      const all = new Map(); const byName = new Map();
      const add = (p, n) => {
        // 보낸 쪽지에는 아이디가 없음: 그 이름이 한 사람뿐이면 같은 사람으로 보고 부서만 채움
        const named = byName.get(p.name) || [];
        const key = p.id || (named.length === 1 && named[0].id ? named[0].id : `${p.name}/${p.dept}`);
        let x = all.get(key);
        if (!x) { x = { name: p.name, id: p.id, dept: p.dept, n: 0 }; all.set(key, x); byName.set(p.name, [...named, x]); }
        if (!x.dept) x.dept = p.dept;
        x.n += Number(n) || 0;
      };
      for (const r of db.prepare('SELECT Sender s, SUM(ReceiveDate >= ?) n FROM tbl_recv GROUP BY Sender').all(since)) {
        for (const p of parseReceivers(r.s)) if (p.id || p.dept) add(p, r.n); // 괄호가 없는 것은 사람이 아닌 알림
      }
      const cols = db.prepare('PRAGMA table_info(tbl_send)').all().map((r) => r.name);
      if (cols.includes('Receiver') && cols.includes('SendDate')) {
        const q = db.prepare('SELECT Receiver s, SUM(SendDate >= ?) n FROM tbl_send GROUP BY Receiver ORDER BY MAX(MessageKey) DESC'); // 부서는 최근 것으로
        for (const r of q.all(since)) for (const p of parseReceivers(r.s)) add(p, r.n);
      }
      return { ok: true, people: [...all.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ko')) };
    }, { reuse: true });
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

// 쪽지 하나의 원래 모양(HTML)과 첨부 정보
function readOne(key, { customDir } = {}) {
  const file = findDb(customDir);
  if (!file) return { ok: false, error: '쿨메신저 쪽지 파일을 찾지 못했어요.' };
  try {
    return withCopy(file, (db) => {
      const cols = new Set(db.prepare('PRAGMA table_info(tbl_recv)').all().map((r) => r.name));
      const pick = (c) => (cols.has(c) ? c : `'' AS ${c}`);
      const r = db.prepare(
        `SELECT MessageKey, Sender, ReceiveDate, ${pick('Title')}, ${pick('MessageText')}, ${pick('MessageBody')}, ${pick('FilePath')}
         FROM tbl_recv WHERE MessageKey = ?`
      ).get(Number(key));
      if (!r) return { ok: false, error: '쪽지를 찾지 못했어요. 쿨메신저에서 지운 쪽지일 수 있어요.' };
      return {
        ok: true,
        key: Number(r.MessageKey),
        title: String(r.Title || '').trim(),
        sender: String(r.Sender || '').trim(),
        date: parseDate(r.ReceiveDate),
        receiveRaw: String(r.ReceiveDate || ''), // 쿨메신저 창에서 찾을 때 씀 (remote.js)
        html: decodeBody(r.MessageBody),
        text: String(r.MessageText || '').replace(/\r/g, ''),
        files: parseAttachFull(r.FilePath),
      };
    }, { reuse: true });
  } catch (e) {
    cachedFile = null;
    return { ok: false, error: e.message || String(e) };
  }
}

// 쪽지 하나가 쿨메신저에서 아직 안 읽음인지 (읽음 처리 뒤 확인용). 알 수 없으면 null
function isUnread(key, { customDir } = {}) {
  const file = findDb(customDir);
  if (!file) return null;
  try {
    return withCopy(file, (db) => {
      const cols = new Set(db.prepare('PRAGMA table_info(tbl_recv)').all().map((r) => r.name));
      if (!cols.has('IsUnRead')) return null;
      const r = db.prepare('SELECT IsUnRead FROM tbl_recv WHERE MessageKey = ?').get(Number(key));
      return r ? Number(r.IsUnRead) !== 0 : null;
    });
  } catch { return null; }
}

// 쿨메신저에서 아직 안 읽은 쪽지 번호들 (지운 쪽지 빼고)
function unreadKeys({ customDir } = {}) {
  const file = findDb(customDir);
  if (!file) return [];
  try {
    return withCopy(file, (db) => {
      const cols = new Set(db.prepare('PRAGMA table_info(tbl_recv)').all().map((r) => r.name));
      if (!cols.has('IsUnRead')) return [];
      const where = cols.has('DeletedDate') ? 'AND DeletedDate IS NULL' : '';
      return db.prepare(`SELECT MessageKey k FROM tbl_recv WHERE IsUnRead <> 0 ${where}`).all().map((r) => Number(r.k));
    });
  } catch { return null; }
}

// 보낸 쪽지 개수 (바로 보내기 뒤 정말 보내졌는지 확인용). 알 수 없으면 null
function countSent({ customDir } = {}) {
  const file = findDb(customDir);
  if (!file) return null;
  try { return withCopy(file, (db) => Number(db.prepare('SELECT COUNT(*) n FROM tbl_send').get().n)); } catch { return null; }
}

// ---------- 지난 쪽지까지 검색 ----------
// 받은 쪽지 전체의 글자(보낸 사람·제목·본문·첨부 이름)만 한 번 읽어 메모리에 두고, 파일이 바뀌면 다시 읽습니다.
// 받은 쪽지 7천 개쯤이면 글자는 몇 MB라 가볍고, 한 번 읽는 데 1초 안팎입니다.
let index = null; // { file, stamp, rows: [{ m, hay }] } (MessageKey 큰 것부터)
function loadIndex(file) {
  const stamp = fileStamp(file);
  if (index && index.file === file && index.stamp === stamp) return index;
  const rows = withCopy(file, (db) => {
    const cols = new Set(db.prepare('PRAGMA table_info(tbl_recv)').all().map((r) => r.name));
    const pick = (c) => (cols.has(c) ? c : `'' AS ${c}`);
    const where = cols.has('DeletedDate') ? 'WHERE DeletedDate IS NULL' : '';
    const out = [];
    for (const r of db.prepare(
      `SELECT MessageKey, Sender, ReceiveDate, ${pick('Title')}, ${pick('MessageText')}, ${pick('FilePath')}, ${cols.has('IsUnRead') ? 'IsUnRead' : '0 AS IsUnRead'}
       FROM tbl_recv ${where} ORDER BY MessageKey DESC`
    ).iterate()) {
      const m = toMessage(r);
      out.push({ m, hay: [m.sender, m.senderId, m.title, m.full || m.text, m.files.join(' ')].join('\n').toLowerCase() });
    }
    return out;
  }, { reuse: true });
  index = { file, stamp, rows };
  return index;
}

// 띄어 쓴 낱말이 모두 들어 있는 쪽지 (최근 것부터). offset·limit 로 나눠 받음
function search(q, { customDir, limit = 100, offset = 0 } = {}) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { ok: true, total: 0, messages: [] };
  const file = findDb(customDir);
  if (!file) return { ok: false, error: '쿨메신저 쪽지 파일을 찾지 못했어요.' };
  try {
    const { rows } = loadIndex(file);
    const hits = rows.filter((r) => words.every((w) => r.hay.includes(w)));
    return {
      ok: true, total: hits.length, all: rows.length,
      first: rows.length ? rows[rows.length - 1].m.date : null,
      messages: hits.slice(offset, offset + limit).map((r) => r.m),
    };
  } catch (e) {
    cachedFile = null; index = null;
    return { ok: false, error: e.message || String(e) };
  }
}

module.exports = { readRecent, readSent, people, parseReceivers, search, isUnread, unreadKeys, countSent, readOne, findDb, fileStamp, decodeBody, parseAttachFull, _recentPart: recentPart };
