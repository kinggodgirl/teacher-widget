// 이 PC에 깔린 안티그래비티 CLI(agy)에게 한 번 묻고 답 받기 (메인 프로세스)
// - 선생님이 구글 계정으로 직접 로그인해 둔 것을 그대로 부릅니다. 위젯은 로그인 정보를 읽거나 넣지 않습니다. (약관 6조: 공식 CLI의 headless 사용은 허용)
// - agy에는 도구를 아예 끄는 옵션이 없습니다. 그래서 이번 한 번만 쓰는 설정(--settings)으로 파일·명령·인터넷·MCP를 모두 거부하고, 빈 폴더에서 부릅니다.
//   선생님의 agy 설정 파일은 읽지도 고치지도 않습니다.
// - 사용 데이터 보내기(Enable Telemetry)는 구글 계정에 저장되어 위젯이 확인할 수 없습니다. 그래서 껐다고 직접 표시해야 부릅니다 (main.js).
// 문서: https://antigravity.google/docs/cli/headless , /docs/cli/reference , /docs/permissions
const path = require('path');
const fs = require('fs');
const { run, find, onPath, WAIT } = require('./run');

const NO_ENV = /^(?:GEMINI_|GOOGLE_API_KEY$|GOOGLE_APPLICATION_CREDENTIALS$|GOOGLE_GENAI_|GOOGLE_CLOUD_|AGY_ADC_AUTH$)/i; // 키나 클라우드로 요금이 나가지 않게
const cleanEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([k]) => !NO_ENV.test(k)));
const SETTINGS = {
  model: '', modelProvider: '', useG1Credits: false, // 기본 모델, 계정의 사용량으로만
  toolPermission: 'strict', allowNonWorkspaceAccess: false,
  permissions: { allow: [], deny: ['read_file(*)', 'write_file(*)', 'command(*)', 'read_url(*)', 'execute_url(*)', 'download_url(*)', 'mcp(*)'] },
};

function candidates(env = process.env, win = process.platform === 'win32') {
  const home = env.USERPROFILE || env.HOME || '';
  const name = win ? 'agy.exe' : 'agy';
  return [win && env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'agy', 'bin', name), home && path.join(home, '.local', 'bin', name), ...onPath(name, env)].filter(Boolean);
}

const MISSING = { ok: false, need: 'install', error: '이 PC에서 안티그래비티 CLI를 찾지 못했어요. ⚙ 설정의 AI에서 준비하는 방법을 볼 수 있어요.' };
const LOGIN = { ok: false, need: 'login', error: '안티그래비티에 로그인되어 있지 않아요. ⚙ 설정의 AI에서 방법을 볼 수 있어요.' };
const OLD = { ok: false, need: 'update', error: '안티그래비티 CLI가 옛 판이에요. PowerShell에서 agy update 를 해 주세요.' };
const isOld = (r) => /unknown (?:flag|command|option)|flags? provided but not defined|unrecognized/i.test(r.err || '');

// 줄마다 { event, [event]: {...} }. 마지막 result 만 씀
function lastResult(out) {
  let last = null;
  for (const line of String(out || '').split('\n')) {
    let j = null;
    try { j = JSON.parse(line); } catch { continue; }
    if (j?.event === 'result') last = j.result || null;
  }
  return last;
}
function readAnswer(r) {
  if (r.missing) return MISSING;
  if (r.failed) return { ok: false, error: `안티그래비티를 켜지 못했어요. (${r.failed})` };
  if (r.late) return { ok: false, error: '답이 너무 오래 걸려서 멈췄어요. 잠시 뒤 다시 눌러 주세요.' };
  const j = lastResult(r.out);
  const done = j?.status === 'SUCCESS';
  if (done && j.structured_output && typeof j.structured_output === 'object') return { ok: true, value: j.structured_output };
  if (done) return { ok: false, error: '안티그래비티가 알맞은 답을 주지 않았어요. 다시 눌러 주세요.' };
  const e = j?.error;
  const say = `${typeof e === 'string' ? e : JSON.stringify(e || '')}\n${r.err || ''}`;
  if (isOld(r)) return OLD;
  if (/authentication required|not (?:logged|signed) in|unauthenticated|sign in|\b401\b/i.test(say)) return LOGIN;
  if (/quota|resource_exhausted|rate.?limit|usage limit|\b429\b/i.test(say)) return { ok: false, error: '안티그래비티 사용량을 다 썼어요. 조금 뒤에 다시 해 주세요.' };
  return { ok: false, error: '안티그래비티의 답을 받지 못했어요. 인터넷 연결을 보고 다시 눌러 주세요.' };
}

/** task: { system, schema }, input: 이미 가린 글, cwd: 빈 폴더, files: 설정과 답 모양을 적어 둘 폴더 */
async function ask(task, input, { cwd, files, exe = find(candidates()), wait = WAIT } = {}) {
  if (!exe) return MISSING;
  const put = (name, v) => { const f = path.join(files, name); fs.writeFileSync(f, JSON.stringify(v)); return f; }; // 윈도우에서는 따옴표가 깨질 수 있어 파일로 줌
  const content = `${task.system}\n도구를 쓰지 말고, 아래 글만 보고 바로 답한다.\n\n${input}`; // 지시문을 따로 주는 옵션이 없음
  return readAnswer(await run(exe, [
    '--input-format', 'stream-json', '--output-format', 'stream-json', '--json-schema', put('schema.json', task.schema), '--settings', put('settings.json', SETTINGS),
    '--effort', 'low', '--disable-slash-commands', '--print-timeout', `${Math.round(wait / 1000)}s`,
  ], { input: `${JSON.stringify({ event: 'user', message: { content } })}\n`, cwd, wait: wait + 5000, env: cleanEnv() }));
}

/** 깔렸는지, 로그인했는지. 사용량은 쓰지 않음 */
async function status({ cwd, exe = find(candidates()) } = {}) {
  const r = await run(exe, ['login', '--status'], { cwd, wait: 20000, env: cleanEnv() });
  if (r.missing) return MISSING;
  if (r.failed || r.late) return { ok: false, error: '안티그래비티 CLI는 있지만 상태를 알 수 없어요. 새 판으로 올려 주세요.' };
  return r.code === 0 ? { ok: true } : isOld(r) ? OLD : LOGIN;
}
module.exports = { ask, status, readAnswer, candidates, cleanEnv, SETTINGS };
