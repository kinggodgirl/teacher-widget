// 이 PC에 깔린 Claude Code(claude -p)에게 한 번 묻고 답 받기 (메인 프로세스)
// - 선생님이 직접 로그인해 둔 것을 그대로 부릅니다. 위젯은 로그인 정보를 읽거나 넣지 않습니다.
// - API 키로 요금이 나가지 않게, 키가 든 환경 변수는 빼고 부릅니다 (구독 사용량으로만).
// - 도구·MCP·훅·설정 없이 글만 주고받고, 대화를 디스크에 남기지 않습니다. 글은 명령줄이 아니라 표준 입력으로 줍니다.
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const WAIT = 90 * 1000;
const NO_ENV = /^(?:ANTHROPIC_|CLAUDE_CODE_USE_|CLAUDECODE$)/i;
const cleanEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => !NO_ENV.test(k)));

function candidates(env = process.env, win = process.platform === 'win32') {
  const home = env.USERPROFILE || env.HOME || '';
  const name = win ? 'claude.exe' : 'claude';
  const out = [home && path.join(home, '.local', 'bin', name)];
  if (win && env.LOCALAPPDATA) out.push(path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', name));
  if (win && env.APPDATA) out.push(path.join(env.APPDATA, 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', name));
  for (const d of String(env.PATH || env.Path || '').split(path.delimiter)) if (d) out.push(path.join(d.replace(/^"|"$/g, ''), name));
  return out.filter(Boolean);
}
const find = () => candidates().find((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }) || '';

const MISSING = { ok: false, need: 'install', error: '이 PC에서 Claude Code를 찾지 못했어요. ⚙ 설정의 클로드에서 준비하는 방법을 볼 수 있어요.' };
const LOGIN = { ok: false, need: 'login', error: 'Claude Code에 로그인되어 있지 않아요. ⚙ 설정의 클로드에서 방법을 볼 수 있어요.' };

function run(args, { input = '', cwd, wait = WAIT, exe = find() } = {}) {
  return new Promise((resolve) => {
    if (!exe) return resolve({ missing: true });
    let out = '', late = false, p;
    try { p = spawn(exe, args, { cwd, env: cleanEnv(), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); } catch (e) { return resolve({ failed: e.message }); }
    const timer = setTimeout(() => { late = true; p.kill(); }, wait);
    p.stdout.setEncoding('utf8'); p.stdout.on('data', (s) => { out += s; });
    p.stdin.on('error', () => {}); // 먼저 끝난 경우
    p.on('error', (e) => { clearTimeout(timer); resolve({ failed: e.message }); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ out, code, late }); });
    p.stdin.end(input);
  });
}

function readAnswer(r) {
  if (r.missing) return MISSING;
  if (r.failed) return { ok: false, error: `Claude Code를 켜지 못했어요. (${r.failed})` };
  if (r.late) return { ok: false, error: '답이 너무 오래 걸려서 멈췄어요. 잠시 뒤 다시 눌러 주세요.' };
  let j = null;
  try { j = JSON.parse(r.out); } catch { /* 아래에서 */ }
  const say = String(j?.result || r.out || '');
  if (j && !j.is_error && j.structured_output) return { ok: true, value: j.structured_output };
  if (/not logged in|\/login|sign(?:ed)? in|authenticat|oauth|401/i.test(say)) return LOGIN;
  if (/limit/i.test(say)) return { ok: false, error: '클로드 구독 사용량을 다 썼어요. 조금 뒤에 다시 해 주세요.' };
  return { ok: false, error: j && !j.is_error ? '클로드가 알맞은 답을 주지 않았어요. 다시 눌러 주세요.' : '클로드의 답을 받지 못했어요. 인터넷 연결을 보고 다시 눌러 주세요.' };
}

/** task: { system, schema }, input: 이미 가린 글, cwd: 빈 폴더 */
async function ask(task, input, { cwd, exe, wait } = {}) {
  return readAnswer(await run([
    '-p', '--output-format', 'json', '--json-schema', JSON.stringify(task.schema), '--system-prompt', task.system,
    '--model', 'sonnet', '--effort', 'low', '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands', '--no-session-persistence',
  ], { input, cwd, exe, wait }));
}

/** 깔렸는지, 로그인했는지. 사용량은 쓰지 않음 */
async function status({ cwd, exe } = {}) {
  const r = await run(['auth', 'status'], { cwd, wait: 20000, exe });
  if (r.missing) return MISSING;
  let j = null;
  try { j = JSON.parse(r.out); } catch { /* 옛 판 */ }
  if (!j) return { ok: false, error: 'Claude Code는 있지만 상태를 알 수 없어요. 새 판으로 올려 주세요.' };
  return j.loggedIn ? { ok: true } : LOGIN;
}
module.exports = { ask, status, readAnswer, candidates, cleanEnv };
