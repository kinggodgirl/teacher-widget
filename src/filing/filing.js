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
// - prev: 이 첨부를 전에 이 폴더에 넣은 파일. 내용이 그대로면 하나 더 만들지 않고 이름만 바꿈
// - src 가 벌써 이 폴더에 있으면(전에 옮긴 파일) 역시 이름만 바꿈
// - move: 학생 개인정보 파일. 옮긴 내용을 확인한 뒤에만 원본을 지움
function put(src, dir, parts, { date, move = false, prev = '' } = {}) {
  const ext = path.extname(src);
  const usePrev = prev && samePath(path.dirname(prev), dir) && !samePath(prev, src) && same(prev, src);
  const from = usePrev ? prev : src;
  let to = ''; let already = false;
  for (let no = 1; no < 100 && !to; no++) {
    const p = path.join(dir, FileName.build(parts, { date, ext, no }));
    if (samePath(p, from) || same(p, src)) { to = p; already = true; break; }
    try { fs.copyFileSync(from, p, fs.constants.COPYFILE_EXCL); to = p; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  if (!to) throw new Error('같은 이름의 파일이 너무 많아요.');
  const drop = [];
  if (usePrev && !samePath(prev, to)) drop.push(prev);
  if ((move || samePath(path.dirname(src), dir)) && !samePath(src, to)) drop.push(src);
  let left = false; // 지우지 못한 원본 (한글에서 열어 둔 경우 등)
  for (const p of drop) {
    if (!same(p, to)) { left = true; continue; }
    try { fs.unlinkSync(p); } catch { left = true; }
  }
  return { path: to, already, left };
}

module.exports = { roles, put, same };
