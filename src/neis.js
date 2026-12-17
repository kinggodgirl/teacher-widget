// 나이스(NEIS) 교육정보 개방 포털 Open API: 학교 찾기 · 학사일정 · 급식
// 메인 프로세스에서 요청합니다 (화면 쪽은 보안 정책상 바깥 주소로 직접 요청할 수 없음).
// main.js에서 require('./neis').register(ipcMain, app) 한 줄로 연결합니다.
const path = require('path');
const fs = require('fs');

const BASE = process.env.NEIS_BASE || 'https://open.neis.go.kr/hub';

// 나이스 응답: { 서비스명: [ { head: [ {list_total_count}, {RESULT} ] }, { row: [...] } ] }
// 데이터가 없으면: { RESULT: { CODE: 'INFO-200', MESSAGE: '해당하는 데이터가 없습니다.' } }
function parse(service, json) {
  const body = json && json[service];
  if (!body) {
    const r = (json && json.RESULT) || {};
    if (r.CODE === 'INFO-200') return { total: 0, rows: [] };
    const err = new Error(friendlyError(r.CODE, r.MESSAGE));
    err.code = r.CODE;
    throw err;
  }
  const head = (body.find((x) => x.head) || {}).head || [];
  const total = Number((head.find((h) => h.list_total_count != null) || {}).list_total_count || 0);
  const result = (head.find((h) => h.RESULT) || {}).RESULT || {};
  if (result.CODE && result.CODE !== 'INFO-000') {
    const err = new Error(friendlyError(result.CODE, result.MESSAGE));
    err.code = result.CODE;
    throw err;
  }
  const rows = (body.find((x) => x.row) || {}).row || [];
  return { total, rows };
}

function friendlyError(code, msg) {
  if (code === 'ERROR-290' || code === 'ERROR-300') return '나이스 인증키가 올바르지 않아요. ⚙ 설정에서 인증키를 확인해 주세요.';
  if (code === 'ERROR-337') return '오늘 나이스 요청 한도를 넘었어요. 내일 다시 시도해 주세요.';
  if (code === 'ERROR-500' || code === 'ERROR-600') return '나이스 서버에 문제가 있어요. 잠시 뒤 다시 시도해 주세요.';
  return `나이스 오류 (${code || '알 수 없음'}) ${msg || ''}`.trim();
}

async function getJSON(url) {
  let fetchFn = globalThis.fetch;
  try { const { net } = require('electron'); if (net && net.fetch) fetchFn = net.fetch; } catch {}
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetchFn(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`나이스 서버 응답 오류 (${res.status})`);
    return await res.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('나이스 서버가 응답하지 않아요. 인터넷 연결을 확인해 주세요.');
    if (e.code) throw e;
    if (/fetch|network|ENOTFOUND|ECONN|ERR_/i.test(String(e.message))) throw new Error('나이스 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
    throw e;
  } finally { clearTimeout(timer); }
}

// 여러 쪽에 걸친 결과를 모두 받기. 인증키가 없으면 나이스가 한 번에 5건까지만 주므로 쪽을 넘겨 가며 받음.
async function fetchAll(service, params, key) {
  const pSize = key ? 1000 : 5;
  const maxPages = key ? 5 : 40;
  const rows = [];
  for (let page = 1; page <= maxPages; page++) {
    const q = new URLSearchParams({ Type: 'json', pIndex: String(page), pSize: String(pSize), ...params });
    if (key) q.set('KEY', key);
    const { total, rows: got } = parse(service, await getJSON(`${BASE}/${service}?${q}`));
    rows.push(...got);
    if (!got.length || rows.length >= total) break;
  }
  return rows;
}

// ---------- 학교 찾기 ----------
async function searchSchool(name, key) {
  const n = String(name || '').trim();
  if (!n) return [];
  const rows = await fetchAll('schoolInfo', { SCHUL_NM: n }, key);
  return rows.map((r) => ({
    office: r.ATPT_OFCDC_SC_CODE,
    officeName: r.ATPT_OFCDC_SC_NM,
    code: r.SD_SCHUL_CODE,
    name: r.SCHUL_NM,
    kind: r.SCHUL_KND_SC_NM,
    address: r.ORG_RDNMA || '',
  }));
}

// ---------- 학사일정 ----------
async function schedule(school, from, to, key) {
  const rows = await fetchAll('SchoolSchedule', {
    ATPT_OFCDC_SC_CODE: school.office, SD_SCHUL_CODE: school.code, AA_FROM_YMD: from, AA_TO_YMD: to,
  }, key);
  const grades = (r) => ['ONE', 'TW', 'THREE', 'FR', 'FIV', 'SIX']
    .map((g, i) => (r[`${g}_GRADE_EVENT_YN`] === 'Y' ? i + 1 : 0)).filter(Boolean);
  return rows.map((r) => ({
    date: r.AA_YMD,
    name: String(r.EVENT_NM || '').trim(),
    kind: r.SBTR_DD_SC_NM || '',      // 휴업일 / 해당없음 ...
    detail: r.EVENT_CNTNT || '',
    grades: grades(r),
  }));
}

// ---------- 급식 ----------
// "나물비빔밥/약고추장1.5.6.16.<br/>청국장찌개(5.6.9.13)<br/>..." -> [{ name, allergy: [1,5,6,16] }]
function parseDishes(s) {
  return String(s || '').split(/<br\s*\/?>/i).map((line) => {
    let t = line.trim();
    let allergy = [];
    // 알레르기 번호: "(5.6.13)" "(5)" 처럼 괄호 안이거나, "5.6.13." 처럼 점으로 끝남
    const m = t.match(/\s*\((\d{1,2}(?:\.\d{1,2})*)\.?\)\s*$/) || t.match(/\s*((?:\d{1,2}\.)+)\s*$/);
    if (m) {
      allergy = m[1].split('.').filter(Boolean).map(Number).filter((n) => n >= 1 && n <= 19);
      t = t.slice(0, m.index).trim();
    }
    return { name: t, allergy };
  }).filter((d) => d.name);
}

async function meals(school, from, to, key) {
  const rows = await fetchAll('mealServiceDietInfo', {
    ATPT_OFCDC_SC_CODE: school.office, SD_SCHUL_CODE: school.code, MLSV_FROM_YMD: from, MLSV_TO_YMD: to,
  }, key);
  return rows.map((r) => ({
    date: r.MLSV_YMD,
    kind: r.MMEAL_SC_NM || '',        // 조식 / 중식 / 석식
    kindCode: Number(r.MMEAL_SC_CODE) || 0,
    dishes: parseDishes(r.DDISH_NM),
    cal: r.CAL_INFO || '',
  }));
}

// ---------- 마지막 결과 보관 (인터넷이 안 될 때 보여 주기) ----------
function cacheStore(app) {
  const file = () => path.join(app.getPath('userData'), 'neis-cache.json');
  let mem = null;
  const load = () => { if (!mem) { try { mem = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { mem = {}; } } return mem; };
  return {
    get: (k) => load()[k],
    set: (k, v) => {
      load()[k] = { at: Date.now(), v };
      try { fs.writeFileSync(file(), JSON.stringify(mem), 'utf8'); } catch {}
    },
  };
}

function register(ipcMain, app) {
  const cache = cacheStore(app);
  const okSchool = (s) => s && /^[A-Z]\d{2}$/.test(s.office) && /^\d{7}$/.test(s.code);
  const okYmd = (s) => /^\d{8}$/.test(s);
  const cleanKey = (k) => (typeof k === 'string' && /^[A-Za-z0-9]{1,64}$/.test(k.trim()) ? k.trim() : '');

  // 결과: { ok: true, data, at } 또는 { ok: false, error, data?(지난 결과), at? }
  const wrap = (cacheKey, fn) => fn().then(
    (v) => { cache.set(cacheKey, v); return { ok: true, data: v, at: Date.now() }; },
    (e) => { const c = cache.get(cacheKey); return { ok: false, error: e.message, data: c ? c.v : null, at: c ? c.at : null }; },
  );

  ipcMain.handle('neis:openKeyPage', () => require('electron').shell.openExternal('https://open.neis.go.kr/'));
  ipcMain.handle('neis:searchSchool', async (_e, name, key) => {
    try { return { ok: true, data: await searchSchool(String(name || '').slice(0, 40), cleanKey(key)) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('neis:schedule', (_e, school, from, to, key) => {
    if (!okSchool(school) || !okYmd(from) || !okYmd(to)) return { ok: false, error: '학교 정보가 없어요.' };
    return wrap(`sch:${school.code}`, () => schedule(school, from, to, cleanKey(key)));
  });
  ipcMain.handle('neis:meals', (_e, school, from, to, key) => {
    if (!okSchool(school) || !okYmd(from) || !okYmd(to)) return { ok: false, error: '학교 정보가 없어요.' };
    return wrap(`meal:${school.code}:${from}`, () => meals(school, from, to, cleanKey(key)));
  });
}

module.exports = { register, searchSchool, schedule, meals, parseDishes, parse };
