// 받은 첨부를 업무 폴더에 넣기 (Electron 없이 시험할 수 있게 파일 다루는 부분만)
// 업무 폴더: <OneDrive>\10_2026학년도 아래 번호가 붙은 폴더들. 이름은 해마다 바뀌어서 그때그때 읽습니다.
const fs = require('fs');
const path = require('path');
const FileName = require('./file-name');
const { subdirs, COOL_RE } = require('../coolmsg/recv-files');

// '3_보직(1학년부장)' → { dir, label: '보직' }. 쿨메세지 폴더는 원본 자리라 뺌
function roles(yearDir) {
  if (!yearDir) return [];
  return subdirs(yearDir).map((dir) => ({ dir, m: /^(\d{1,2})_(.+)$/.exec(dir) }))
    .filter((x) => x.m && !COOL_RE.test(x.dir))
    .sort((a, b) => a.m[1] - b.m[1] || a.dir.localeCompare(b.dir, 'ko'))
    .map(({ dir, m }) => ({ dir, label: m[2].replace(/\s*\([^)]*\)\s*$/, '') || m[2] }));
}

function same(a, b) {
  try {
    if (fs.statSync(a).size !== fs.statSync(b).size) return false;
    return fs.readFileSync(a).equals(fs.readFileSync(b));
  } catch { return false; }
}
const samePath = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// src 를 dir 바로 아래에 규칙대로 지은 이름으로 넣음. 덮어쓰지 않음
// - 같은 이름이 있으면: 내용까지 같으면 이미 있는 것, 다르면 날짜 뒤에 -2, -3
// - prev: 이 첨부를 전에 같은 업무 폴더에 넣은 파일(작업본). 하나 더 만들지 않고 이름(과 자리)만 바꿈. 그새 고쳤어도 고친 내용 그대로
// - src 가 벌써 이 폴더에 있으면(전에 옮긴 파일) 역시 이름만 바꿈
// - move: 학생 개인정보 파일. 옮긴 내용을 확인한 뒤에만 원본을 지움
function put(src, dir, parts, { date, move = false, prev = '', mark = '받음' } = {}) {
  const ext = path.extname(src);
  const usePrev = prev && !samePath(prev, src) && fs.existsSync(prev);
  const from = usePrev ? prev : src;
  let to = ''; let already = false;
  for (let no = 1; no < 100 && !to; no++) {
    const p = path.join(dir, FileName.build(parts, { date, ext, no, mark }));
    if (samePath(p, from) || same(p, from)) { to = p; already = true; break; }
    try { fs.copyFileSync(from, p, fs.constants.COPYFILE_EXCL); to = p; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  if (!to) throw new Error('같은 이름의 파일이 너무 많아요.');
  const drop = [];
  if (usePrev && !samePath(prev, to)) drop.push(prev);
  if ((move || samePath(path.dirname(src), dir)) && !samePath(src, to)) drop.push(src);
  let left = ''; // 지우지 않은 원본. locked: 한글에서 열어 둔 경우 등, differs: 작업본과 내용이 다름
  for (const p of drop) {
    if (!same(p, to)) { left ||= 'differs'; continue; }
    try { fs.unlinkSync(p); } catch { left = 'locked'; }
  }
  return { path: to, already, left };
}

// 첨부가 여러 개인 쪽지를 담을 폴더: roleDir 바로 아래에 규칙대로 지은 이름
// - cur: 이 쪽지로 전에 만든 폴더. 이름을 고쳤으면 새로 만들지 않고 이름만 바꿈
// - 다른 쪽지의 같은 이름 폴더와는 섞지 않고 날짜 뒤에 -2, -3
function folder(roleDir, parts, { date, cur = '' } = {}) {
  const at = (no) => path.join(roleDir, FileName.build(parts, { date, no }));
  if (cur && fs.existsSync(cur)) {
    for (let no = 1; no < 100; no++) if (samePath(at(no), cur)) return cur;
  } else cur = '';
  for (let no = 1; no < 100; no++) {
    const p = at(no);
    if (fs.existsSync(p) && !(fs.statSync(p).isDirectory() && !fs.readdirSync(p).length)) continue;
    if (cur) {
      if (fs.existsSync(p)) fs.rmdirSync(p); // 빈 폴더
      fs.renameSync(cur, p);
    } else fs.mkdirSync(p, { recursive: true });
    return p;
  }
  throw new Error('같은 이름의 폴더가 너무 많아요.');
}

// 보낸 파일: 업무 폴더에 있던 내 파일의 이름만 바꿈. 같은 날 또 보냈으면 -2
function rename(src, parts, { date, mark = '보냄' }) {
  for (let no = 1; no < 100; no++) {
    const p = path.join(path.dirname(src), FileName.build(parts, { date, ext: path.extname(src), no, mark }));
    if (samePath(p, src)) return src;
    if (fs.existsSync(p)) continue;
    fs.renameSync(src, p);
    return p;
  }
  throw new Error('같은 이름의 파일이 너무 많아요.');
}

// 파일이 들어 있는 업무 폴더 이름. 업무 폴더 안이 아니면 '' (쿨메세지 월 폴더의 원본도 '')
function roleOf(yearDir, file) {
  const rel = path.relative(yearDir, path.resolve(file));
  const top = rel.split(path.sep)[0];
  return !path.isAbsolute(rel) && rel !== top && roles(yearDir).some((r) => r.dir === top) ? top : '';
}

// 업무 폴더 바로 아래와 그 아래 묶음 폴더에서 이름·크기가 같은 파일 찾기 (보낸 기록에 경로가 없을 때)
function findIn(yearDir, name, size) {
  for (const r of roles(yearDir)) {
    const dir = path.join(yearDir, r.dir);
    for (const d of [dir, ...subdirs(dir).map((n) => path.join(dir, n))]) {
      const p = path.join(d, path.basename(name));
      try { if (fs.statSync(p).isFile() && (!size || fs.statSync(p).size === size)) return p; } catch { /* 없음 */ }
    }
  }
  return '';
}

module.exports = { roles, put, folder, rename, roleOf, findIn, same, samePath };
