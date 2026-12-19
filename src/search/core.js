// 업무 폴더 맞춤 검색: 계산만 하는 부분 (Electron 없이 node 로 시험할 수 있게 따로 둠)
// - scopes.json 읽기 · 학년도 폴더 고르기 · es.exe 인자 만들기 · 출력 글자 풀기 · 학습지 연도 묶기
const path = require('path');

// %USERPROFILE% 같은 환경 변수 바꾸기 (Windows 는 이름의 대소문자를 가리지 않음)
function expandEnv(s, env = process.env) {
  const keys = Object.keys(env);
  return String(s || '').replace(/%([^%]+)%/g, (m, name) => {
    const k = keys.find((x) => x.toLowerCase() === name.toLowerCase());
    return k ? env[k] : m;
  });
}

// 학년도는 3월에 시작: 2027년 1·2월은 2026학년도
function schoolYear(d = new Date()) {
  return d.getMonth() + 1 >= 3 ? d.getFullYear() : d.getFullYear() - 1;
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const yearFolderName = (cfg, year) => String(cfg.yearFolderPattern || '').replace('{year}', year);
function yearFolderRegex(cfg) {
  const p = String(cfg.yearFolderPattern || '');
  const i = p.indexOf('{year}');
  if (i < 0) return null;
  return new RegExp('^' + escRe(p.slice(0, i)) + '(\\d{4})' + escRe(p.slice(i + 6)) + '$');
}
// 설정 파일엔 \ 로 적지만, 시험(리눅스)에서도 돌도록 운영체제 구분자로 이어 붙임
const joinRel = (base, rel) => (rel ? path.join(base, ...String(rel).split(/[\\/]+/).filter(Boolean)) : base);

// 설정 → 실제 폴더들. fsx: { exists(p), listDirs(p) }
function resolve(cfg, { env = process.env, now = new Date(), fsx }) {
  let root = expandEnv(cfg.root, env);
  if (path.sep === '/') root = root.replace(/\\/g, '/'); // 시험(리눅스)용
  root = path.normalize(root);
  const re = yearFolderRegex(cfg);
  const year = schoolYear(now);
  let yearFolder = yearFolderName(cfg, year);
  let yearUsed = year;
  // 새 학년도 폴더를 아직 안 만들었으면 가장 최근 학년도 폴더로
  if (re && !fsx.exists(path.join(root, yearFolder))) {
    const found = fsx.listDirs(root).map((n) => [n, re.exec(n)]).filter((x) => x[1]).map(([n, m]) => [n, Number(m[1])])
      .filter(([, y]) => y <= year).sort((a, b) => b[1] - a[1]);
    if (found.length) [yearFolder, yearUsed] = found[0];
  }
  const scopes = (cfg.scopes || []).filter((s) => s && s.id && s.label).map((s) => {
    const raw = String(s.path || '');
    const inYear = raw.includes('{yearFolder}');
    const rel = raw.replace('{yearFolder}', yearFolder);
    const abs = joinRel(root, rel);
    return {
      id: String(s.id), label: String(s.label), rel, path: abs, exists: fsx.exists(abs),
      inYear, sub: inYear ? raw.split('{yearFolder}')[1].replace(/^[\\/]+/, '') : '',
      subLevels: Array.isArray(s.subLevels) ? s.subLevels.map(String) : [],
      groupYears: !!s.groupYears || (Array.isArray(s.subLevels) && s.subLevels.length > 0),
    };
  });
  return { root, rootExists: fsx.exists(root), year: yearUsed, yearFolder, scopes };
}

// 검색할 폴더들: 범위 폴더 (+ 고른 하위 폴더) + '지난 자료도 보기'면 90_보관 안의 같은 자리
function targets(cfg, res, scopeId, { includeArchive = false, subPath = [] , fsx }) {
  const s = res.scopes.find((x) => x.id === scopeId) || res.scopes[0];
  if (!s) return [];
  const sub = (subPath || []).filter(Boolean);
  const out = [path.join(s.path, ...sub)];
  if (includeArchive && s.rel && cfg.archiveFolder) {
    const arch = path.join(res.root, ...String(cfg.archiveFolder).split(/[\\/]+/));
    const re = yearFolderRegex(cfg);
    if (s.inYear && re) {
      // 90_보관\10_2025학년도\2_담임 처럼 지난 학년도마다
      for (const n of fsx.listDirs(arch)) {
        if (!re.test(n) || n === res.yearFolder) continue;
        out.push(path.join(joinRel(path.join(arch, n), s.sub), ...sub));
      }
    } else {
      out.push(path.join(joinRel(arch, s.rel), ...sub));
    }
  }
  return [...new Set(out)].filter((p, i) => i === 0 || fsx.exists(p));
}

// 빼는 폴더 이름: 기본 제외 - 스위치로 켠 것 + 항상 제외
function exclusions(cfg, { includeInbox = false, includeArchive = false } = {}) {
  const ex = new Set(cfg.excludeByDefault || []);
  if (includeInbox) ex.delete(cfg.inboxFolder || '00_임시보관함');
  if (includeArchive) ex.delete(cfg.archiveFolder || '90_보관');
  for (const a of cfg.alwaysExclude || []) ex.add(a);
  return [...ex].filter(Boolean).sort();
}

// 검색어 → 낱말들. 따옴표는 빼고 띄어쓰기로 나눔 (ES 는 인자를 공백으로 이어 붙여 Everything 에 넘김)
function splitWords(text) {
  return String(text || '').replace(/"/g, ' ').split(/\s+/).filter(Boolean);
}

// es.exe 인자. 빼는 폴더의 공백은 ? (아무 한 글자) 로 바꿔 한 낱말로 유지
function buildArgs({ dir, words = [], exclude = [], exts = [], filesOnly = false, limit = 500, exportFile = '' }) {
  const a = ['-path', dir, '-n', String(limit), '-sort', 'date-modified-descending'];
  if (filesOnly) a.push('/a-d');
  if (exportFile) a.push('-export-txt', exportFile, '-utf8-bom');
  a.push(...words);
  if (exts.length) a.push('ext:' + exts.join(';'));
  for (const n of exclude) a.push('!\\' + String(n).replace(/\s/g, '?') + '\\');
  return a;
}

// 결과 글자 풀기: BOM → UTF-8, 틀리면 CP949 (콘솔 코드페이지 출력일 때)
function decodeOutput(buf) {
  if (!buf || !buf.length) return '';
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch {}
  try { return new TextDecoder('euc-kr').decode(buf); } catch {}
  return buf.toString('latin1');
}

// 파일 이름 규칙: 261218_내용_최종.hwp → 날짜, 학습지 연도 버전 …_25.hwp
const YEAR_RE = /^(.+)_(\d{2})\.([^.]+)$/;
function parseName(name) {
  const out = { date: '', base: '', yy: '', final: /_최종/.test(name) };
  const d = /^(\d{2})(\d{2})(\d{2})(?=[_\s.-]|$)/.exec(name);
  if (d) {
    const mo = Number(d[2]), da = Number(d[3]);
    if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) out.date = `20${d[1]}-${d[2]}-${d[3]}`;
  }
  const m = YEAR_RE.exec(name);
  if (m) { out.base = m[1]; out.yy = m[2]; out.ext = m[3]; }
  return out;
}

// 같은 폴더·같은 이름 앞부분의 연도 버전을 한 줄로 (최신 연도 먼저)
function groupYears(rows) {
  const groups = new Map();
  for (const r of rows) {
    const p = parseName(r.name);
    const key = !r.dir && p.yy ? r.parent + '\u0000' + p.base + '\u0000' + p.ext : r.path;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...r, yy: p.yy || '' });
  }
  const out = [];
  for (const g of groups.values()) {
    g.sort((a, b) => (b.yy || '').localeCompare(a.yy || ''));
    out.push(g);
  }
  return out;
}

module.exports = { expandEnv, schoolYear, yearFolderName, yearFolderRegex, resolve, targets, exclusions, splitWords, buildArgs, decodeOutput, parseName, groupYears };
