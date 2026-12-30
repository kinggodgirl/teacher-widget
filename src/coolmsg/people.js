// 쿨메신저의 사람 목록과 마이리스트 읽기 (메인 프로세스). 원본은 읽기만 하고 고치지 않습니다.
// - 사람: 쪽지 DB 의 tbl_member. 칸 이름과 내용이 엇갈려 있어 MemberID 가 이름, MemberName 이 '12) 1학년 2반', K_MemberID 가 사람 번호입니다.
// - 마이리스트: 문서\CoolMessenger Files\GroupMap 의 파일(UTF-16 ini). [번호] 묶음의 MemberID_n 은 파일 안 번호이고,
//   [MemberKey_번호] 의 SourceID 가 K_MemberID 와 같은 사람 번호입니다.
// 전체 조직도는 PC에 파일로 없어서, 부서 글자로 묶습니다.
const fs = require('fs');
const path = require('path');
const reader = require('./reader');
const { withCopy } = require('./db-copy');

const cut = (s) => { const m = /^(?:(\d+)\)\s*)?(.*)$/s.exec(String(s || '').trim()); return { no: m[1] || '', rest: m[2].trim() }; };
/** '12) 교무기획부(김교무)' → { no, dept, name } */
function split(s) {
  const { no, rest } = cut(s);
  const m = /^(.*?)\s*\(([^()]*)\)$/.exec(rest);
  return m ? { no, dept: m[1].trim(), name: m[2].trim() } : { no, dept: '', name: rest };
}

function parseGroups(text) {
  const sec = new Map(); let cur = null;
  for (const l of String(text).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const h = /^\s*\[(.+)\]\s*$/.exec(l), kv = /^\s*([^=\s]+)\s*=\s*(.*?)\s*$/.exec(l);
    if (h) sec.set(h[1], cur = {}); else if (kv && cur) cur[kv[1]] = kv[2];
  }
  const list = (o, key) => Object.keys(o).filter((k) => k.startsWith(key)).sort((a, b) => a.slice(key.length) - b.slice(key.length)).map((k) => o[k]);
  const top = [...sec.values()].find((o) => 'GroupCount' in o);
  if (!top) return [];
  return list(top, 'GroupID_').map((id) => sec.get(id)).filter((g) => g && g.Name).sort((a, b) => (Number(a.Order) || 0) - (Number(b.Order) || 0)).map((g) => ({
    name: g.Name,
    people: list(g, 'MemberID_').map((id) => sec.get(`MemberKey_${id}`)).filter((p) => p && p.SourceID).map((p) => ({ id: String(p.SourceID), ...split(p.Name) })),
  })).filter((g) => g.people.length);
}

function readText(file) {
  const b = fs.readFileSync(file);
  return b[0] === 0xff && b[1] === 0xfe ? b.toString('utf16le') : b.includes(0) ? b.toString('utf16le') : b.toString('utf8');
}
function readGroups(docs) {
  let best = [];
  for (const d of docs) {
    const dir = path.join(d, 'CoolMessenger Files', 'GroupMap');
    let names = [];
    try { names = fs.readdirSync(dir); } catch { continue; }
    for (const n of names) { // 조직도 펼침 상태만 든 파일도 섞여 있어, 사람이 가장 많은 것
      try { const g = parseGroups(readText(path.join(dir, n))); if (g.flatMap((x) => x.people).length > best.flatMap((x) => x.people).length) best = g; } catch { /* 다음 파일 */ }
    }
  }
  return best;
}

/** { ok, groups: [{ name, people }], people: [{ id, name, dept, no }] } */
function read({ customDir, docs = [] } = {}) {
  const file = reader.findDb(customDir);
  if (!file) return { ok: false, error: '쿨메신저 쪽지 파일을 찾지 못했어요.' };
  try {
    const people = withCopy(file, (db) => {
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='tbl_member'").get()) return [];
      return db.prepare('SELECT K_MemberID k, MemberID n, MemberName d FROM tbl_member').all().map((r) => {
        const { no, rest } = cut(r.d);
        return { id: String(r.k), name: String(r.n || '').trim(), dept: rest, no };
      });
    }, { reuse: true }).filter((p) => p.name);
    const byId = new Map(people.map((p) => [p.id, p]));
    const groups = readGroups(docs).map((g) => ({ name: g.name, people: g.people.map((p) => byId.get(p.id) || p) }));
    for (const p of groups.flatMap((g) => g.people)) if (!byId.has(p.id)) { byId.set(p.id, p); people.push(p); }
    people.sort((a, b) => a.dept.localeCompare(b.dept, 'ko', { numeric: true }) || a.name.localeCompare(b.name, 'ko'));
    return { ok: true, groups, people };
  } catch (e) { return { ok: false, error: e.message || String(e) }; }
}
module.exports = { read, parseGroups, split };
