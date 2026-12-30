// 최근에 연 파일: 위젯에서 연 것(userData\search-recent.json) + Windows 의 '최근 항목'(다른 프로그램에서 연 것도 들어 있음)
const { shell } = require('electron');
const fs = require('fs');
const path = require('path');

const KEEP = 200;     // 위젯에서 연 것 기억하는 수
const MAX_LNK = 200;  // 최근 항목에서 읽는 바로 가기 수

function init({ app }) {
  const file = () => path.join(app.getPath('userData'), 'search-recent.json');
  const dir = () => process.env.TW_RECENT_DIR || (process.platform === 'win32' ? path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Recent') : '');
  let opened = null; // [{ path, t }] 최근 것부터
  function load() {
    if (!opened) {
      try { opened = JSON.parse(fs.readFileSync(file(), 'utf8')).filter((x) => x && typeof x.path === 'string' && x.t); } catch { opened = []; }
    }
    return opened;
  }
  function add(p) {
    cache = null;
    opened = [{ path: p, t: Date.now() }, ...load().filter((x) => x.path !== p)].slice(0, KEEP);
    fs.promises.writeFile(file(), JSON.stringify(opened), 'utf8').catch(() => {});
  }

  const targets = new Map(); // 바로 가기 이름|고친 때 → 원래 파일 (다시 읽지 않게)
  async function fromWindows() {
    const d = dir();
    if (!d) return [];
    let names;
    try { names = (await fs.promises.readdir(d)).filter((n) => /\.lnk$/i.test(n)); } catch { return []; }
    const lnks = (await Promise.all(names.map(async (n) => {
      try { return { n, t: (await fs.promises.stat(path.join(d, n))).mtimeMs }; } catch { return null; }
    }))).filter(Boolean).sort((a, b) => b.t - a.t).slice(0, MAX_LNK);
    const out = [];
    for (const { n, t } of lnks) {
      const k = `${n}|${t}`;
      if (!targets.has(k)) {
        let p = '';
        try { p = shell.readShortcutLink(path.join(d, n)).target || ''; } catch { /* 웹 주소 등 */ }
        targets.set(k, p);
      }
      if (targets.get(k)) out.push({ path: targets.get(k), t });
    }
    if (targets.size > MAX_LNK * 5) targets.clear();
    return out;
  }

  // 최근 것부터. 공유 폴더(\\서버)는 꺼져 있으면 오래 멈추므로 뺌
  let cache = null, cacheAt = 0; // 글자를 칠 때마다 다시 읽지 않게 3초
  async function list() {
    if (cache && Date.now() - cacheAt < 3000) return cache;
    const seen = new Set();
    cache = [...load(), ...await fromWindows()].sort((a, b) => b.t - a.t).filter((x) => {
      const k = x.path.toLowerCase();
      if (seen.has(k) || x.path.startsWith('\\\\')) return false;
      seen.add(k); return true;
    });
    cacheAt = Date.now();
    return cache;
  }
  return { add, list };
}
module.exports = { init };
