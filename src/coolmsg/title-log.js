// 쪽지와 선생님이 정한 할 일 제목을 한 줄씩 모아 두는 기록 (title-log.jsonl)
// 할 일을 지워도 남습니다. 나중에 제목 추천을 실제 사례로 가르칠 때 씁니다. 이 PC 안에만 두고 어디로도 보내지 않습니다.
// 한 줄: { at, t: '쪽지 제목\n본문', c: 정한 제목, s: [그때 보여 준 추천], k: 쪽지 번호, old: 1(기능이 생기기 전 할 일에서 옮긴 것) }
const TodoTag = require('../todo-tag');
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 6 * 1024 * 1024; // 넘으면 오래된 절반을 버림 (쪽지 수천 개쯤)
const one = (s) => String(s || '').replace(/\s+/g, ' ').trim();

function create(dir) {
  const file = path.join(dir, 'title-log.jsonl');
  const lines = () => { try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch { return []; } };
  const parse = (l) => { try { return JSON.parse(l); } catch { return null; } };
  const clean = (e) => {
    const t = String(e?.t || '').slice(0, 1500), c = one(e?.c).slice(0, 300);
    if (!c || t.indexOf('\n') < 1) return null; // 쪽지 글이 없으면 배울 것이 없음
    const s = (Array.isArray(e.s) ? e.s : []).map((x) => one(x).slice(0, 100)).filter(Boolean).slice(0, 5);
    const out = { at: e.at || new Date().toISOString(), t, c, s };
    if (Number.isFinite(Number(e.k))) out.k = Number(e.k);
    if (e.old) out.old = 1;
    return out;
  };
  function add(entry) {
    const e = clean(entry);
    if (!e) return false;
    try {
      fs.mkdirSync(dir, { recursive: true });
      if (fs.existsSync(file) && fs.statSync(file).size > MAX_BYTES) { const all = lines(); fs.writeFileSync(file, `${all.slice(Math.floor(all.length / 2)).join('\n')}\n`); }
      fs.appendFileSync(file, `${JSON.stringify(e)}\n`);
      return true;
    } catch (err) { console.error('제목 기록을 못 씀:', err.message); return false; }
  }
  // 기능이 생기기 전에 쪽지로 만든 할 일을 한 번만 옮김. 그때 무엇을 추천했는지는 모름
  function backfill(todos) {
    if (fs.existsSync(file)) return 0;
    let n = 0;
    for (const x of todos || []) if (x && x.msgKey && x.src && add({ at: x.src.b, t: x.src.t, c: TodoTag.strip(x.text), k: x.msgKey, old: 1 })) n++;
    if (!n) { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, ''); } catch { /* 다음에 다시 */ } }
    return n;
  }
  // n: 모은 수, edited: 추천을 그대로 쓰지 않고 직접 고치거나 적은 수 (배울 것이 가장 많은 사례)
  function stat() {
    let n = 0, edited = 0;
    for (const l of lines()) { const e = parse(l); if (!e) continue; n++; if (e.old || !e.s?.length || one(e.s[0]) !== one(e.c)) edited++; }
    return { n, edited, file };
  }
  const clear = () => { try { fs.writeFileSync(file, ''); return true; } catch { return false; } };
  return { add, backfill, stat, clear, file, all: () => lines().map(parse).filter(Boolean) };
}
module.exports = { create };
