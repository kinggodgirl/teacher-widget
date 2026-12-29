// 이 PC에 깔린 AI 프로그램을 찾아 한 번 부르기 (메인 프로세스). claude.js 와 agy.js 가 함께 씀
// 글은 명령줄이 아니라 표준 입력으로 줍니다. 명령줄은 다른 프로그램이 볼 수 있고 길이도 정해져 있습니다.
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const WAIT = 90 * 1000;
const MAX_ERR = 4000;
const onPath = (name, env) => String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean).map((d) => path.join(d.replace(/^"|"$/g, ''), name));
const find = (list) => list.find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || '';

function run(exe, args, { input = '', cwd, wait = WAIT, env } = {}) {
  return new Promise((resolve) => {
    if (!exe) return resolve({ missing: true });
    let out = '', err = '', late = false, p;
    try { p = spawn(exe, args, { cwd, env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { return resolve({ failed: e.message }); }
    const timer = setTimeout(() => { late = true; p.kill(); }, wait);
    p.stdout.setEncoding('utf8'); p.stdout.on('data', (s) => { out += s; });
    p.stderr.setEncoding('utf8'); p.stderr.on('data', (s) => { if (err.length < MAX_ERR) err += s; });
    p.stdin.on('error', () => {}); // 먼저 끝난 경우
    p.on('error', (e) => { clearTimeout(timer); resolve({ failed: e.message }); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ out, err, code, late }); });
    p.stdin.end(input);
  });
}
module.exports = { run, find, onPath, WAIT };
