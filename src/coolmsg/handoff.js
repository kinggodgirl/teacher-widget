// 클로드가 대화에서 써 준 쪽지 받기 (메인 프로세스)
// 학교 OneDrive 의 ai\보낼쪽지 폴더에 놓인 JSON 파일을 읽어 새 쪽지 화면에 채울 수 있게 해 둡니다. 보내기는 늘 선생님이 누릅니다.
// 파일: { "to": ["김가람", "교무부 박나래", { "group": "마이리스트 묶음 이름" }], "title": "", "text": "글", "files": ["10_2026학년도/계획.hwpx"] }
//   files 는 OneDrive 폴더 안의 것만(그 폴더부터의 경로 또는 전체 경로). 읽은 파일은 지우고 data.json coolmsgHandoff 에 둡니다.
const fs = require('fs');
const path = require('path');
const { checkFiles } = require('./outgoing');

const flat = (s) => String(s || '').replace(/\s+/g, '').toLowerCase();

/** 이름 글자를 사람으로. { to: [{ id, name, dept }], notes: [못 찾은 까닭] } */
function findPeople(list, { people = [], groups = [] }) {
  const to = [], notes = [];
  const add = (p) => { if (!to.some((x) => x.id === p.id)) to.push({ id: p.id, name: p.name, dept: p.dept }); };
  for (const x of Array.isArray(list) ? list : []) {
    if (x && x.group) {
      const g = groups.find((y) => flat(y.name) === flat(x.group));
      if (g) g.people.forEach(add); else notes.push(`마이리스트에 '${x.group}' 묶음이 없어요.`);
      continue;
    }
    const say = String(x || '').trim();
    const words = say.split(/[\s(),]+/).filter((w) => w && w !== '선생님');
    const who = people.filter((p) => words.includes(p.name));
    const near = who.filter((p) => words.every((w) => w === p.name || flat(p.dept).includes(flat(w))));
    // 부서까지 말했는데 맞는 사람이 없으면 짐작하지 않음
    if (near.length === 1) add(near[0]);
    else if (say) notes.push(near.length ? `'${say}'은(는) 여러 분이에요. 직접 골라 주세요.` : `'${say}'을(를) 사람 목록에서 찾지 못했어요.`);
  }
  return { to, notes };
}

/** 붙일 파일. OneDrive 폴더 밖의 것은 붙이지 않음 */
function findFiles(list, bases) {
  const files = [], notes = [];
  for (const x of Array.isArray(list) ? list : []) {
    const rel = path.normalize(String(x || '').replace(/[\\/]/g, path.sep));
    const tries = path.isAbsolute(rel) ? [rel] : bases.map((b) => path.join(b, rel));
    const inside = tries.filter((p) => bases.some((b) => { const r = path.relative(b, p); return r && !r.startsWith('..') && !path.isAbsolute(r); }));
    const hit = inside.map((p) => checkFiles([p])).find((r) => r.ok);
    if (hit) files.push(...hit.files); else notes.push(`'${path.basename(rel)}' 파일을 붙이지 못했어요.`);
  }
  return { files, notes };
}

function create({ getData, saveData, roots, people, hasDb, send }) {
  const bases = () => roots().map((r) => r.dir);
  const list = () => (Array.isArray(getData().coolmsgHandoff) ? getData().coolmsgHandoff : []);
  const keep = (v) => { const d = getData(); d.coolmsgHandoff = v; saveData(d); };
  function tick() {
    try {
      const ai = bases().map((d) => path.join(d, 'ai')).find((d) => fs.existsSync(d));
      if (!ai || !hasDb()) return; // 쿨메신저가 있는 PC에서만
      const dir = path.join(ai, '보낼쪽지');
      fs.mkdirSync(dir, { recursive: true });
      const got = [];
      for (const n of fs.readdirSync(dir).filter((x) => /\.json$/i.test(x)).sort()) {
        const f = path.join(dir, n);
        let m;
        try {
          if (fs.statSync(f).size > 200 * 1024) continue;
          m = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
        } catch { continue; } // 아직 쓰는 중이면 다음 번에
        if (!m || typeof m !== 'object' || !String(m.text || '').trim()) continue;
        fs.unlinkSync(f); // 지우지 못하면 넘어가지 않음(같은 쪽지가 두 번 생기지 않게)
        got.push({ to: m.to, title: String(m.title || '').slice(0, 200), text: String(m.text).slice(0, 9000), files: m.files });
      }
      if (got.length) { keep([...list(), ...got]); send(list().length); }
    } catch { /* 폴더를 못 읽으면 다음 번에 */ }
  }
  // 하나 꺼내 새 쪽지로. 못 찾은 것은 note 로 알림
  function take() {
    const [m, ...rest] = list();
    if (!m) return { ok: false, error: '남은 쪽지가 없어요.' };
    const all = people();
    if (!all.ok) return all;
    const who = findPeople(m.to, all), f = findFiles(m.files, bases());
    keep(rest);
    return { ok: true, left: rest.length, draft: { to: who.to, title: m.title, text: m.text, files: f.files }, note: [...who.notes, ...f.notes].join(' ') };
  }
  return { tick, take, count: () => list().length };
}

module.exports = { create, findPeople, findFiles };
