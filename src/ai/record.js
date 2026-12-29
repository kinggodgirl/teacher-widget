// 주간 업무 기록 (메인 프로세스): 할 일이 어떻게 흘렀는지 주마다 파일 하나로 남김. 금요일에 클로드와 함께 돌아볼 때 씁니다.
// - 할 일 글·날짜·상태와 내 일정만 씁니다. 쪽지 본문, 보낸 사람, 기다리는 사람, 파일 경로는 넣지 않고 담임 일은 개수만 적습니다.
// - 글 속의 아는 이름과 전화번호는 ○○ 로 가립니다. 위젯이 어디로 보내지는 않고 OneDrive 폴더에 저장만 합니다.
// - 미룬 날짜처럼 나중에는 알 수 없는 것은 바뀔 때 적어 둡니다 (userData/work-record.json).
const path = require('path');
const fs = require('fs');
const Flow = require('../flow/flow');
const { evLine, evOrder } = require('../ui/dom');

const DAYS = '일월화수목금토';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monday = (d) => plus(d, -((d.getDay() + 6) % 7));
const nice = (v) => { const [y, m, d] = v.split('-').map(Number); return `${m}/${d}(${DAYS[new Date(y, m - 1, d).getDay()]})`; };
const mine = (list) => (list || []).filter((x) => x && typeof x.text === 'string' && !x.hr);

const snap = (list) => Object.fromEntries(mine(list).map((x) => [x.id, { t: x.text, due: x.due || '', done: !!x.done, g: x.gtd || '' }]));
// 앞에 본 것과 견주어 달라진 일. [{ at, id, k: add·done·undo·due·wait·gone, t, a: 전, b: 뒤 }]
function diff(prev, list, now = new Date()) {
  const next = snap(list), at = now.getTime(), out = [];
  const favs = new Set(mine(list).filter((x) => x.fav).map((x) => String(x.id)));
  for (const [id, x] of Object.entries(next)) {
    const p = prev[id];
    const put = (k, more) => out.push({ at, id, k, t: x.t, ...more });
    if (!p) { put('add'); if (x.done) put('done'); continue; }
    if (x.done && !p.done) put('done');
    if (!x.done && p.done && !favs.has(id)) put('undo'); // 자주 하는 일은 다음 날 저절로 풀림
    if (x.due !== p.due && !x.done) put('due', { a: p.due, b: x.due });
    if (x.g === 'wait' && p.g !== 'wait') put('wait');
  }
  const hr = new Set((list || []).filter((x) => x && x.hr).map((x) => String(x.id)));
  for (const [id, p] of Object.entries(prev)) if (!next[id] && !hr.has(id)) out.push({ at, id, k: 'gone', t: p.t });
  return out;
}

/** 이번 주 기록 글. hide: 이름 가리기 */
function report(data, log, { now = new Date(), hide = (s) => s } = {}) {
  const from = monday(now), today = ymd(now), end = ymd(plus(from, 6)), nextEnd = ymd(plus(from, 13));
  const list = mine(data.checklist);
  const open = list.filter((x) => !x.done && x.gtd !== 'some');
  const moved = (x) => log.filter((e) => e.k === 'due' && e.id === String(x.id) && e.a && e.b > e.a).length;
  const born = (x) => { const v = x.at || (typeof x.id === 'number' && x.id > 1e12 && x.id < 1e14 ? x.id : 0); return v ? `적은 날 ${nice(ymd(new Date(v)))}` : ''; };
  const row = (x, ...bits) => { const b = [...bits, moved(x) ? `마감을 ${moved(x)}번 미룸` : '', born(x)].filter(Boolean); return `- ${hide(x.text)}${b.length ? ` (${b.join(', ')})` : ''}`; };
  const late = (x) => Math.round((new Date(`${today}T00:00`) - new Date(`${x.due}T00:00`)) / 864e5);
  const byDue = (a, b) => (a.due || '9').localeCompare(b.due || '9');
  const wait = open.filter((x) => x.gtd === 'wait').sort(byDue);
  const act = open.filter((x) => x.gtd !== 'wait').sort(byDue);
  const doneAt = (x) => x.doneAt || log.findLast((e) => e.k === 'done' && e.id === String(x.id))?.at || 0;
  const done = list.filter((x) => x.done && doneAt(x) >= from.getTime()).sort((a, b) => doneAt(a) - doneAt(b));
  const events = (data.calEvents || []).filter((e) => e && e.date >= today && e.date <= nextEnd).sort((a, b) => a.date.localeCompare(b.date) || evOrder(a, b));
  const what = { add: () => '적음', done: () => '끝냄', undo: () => '다시 꺼냄', wait: () => '답 기다림으로 바꿈', gone: () => '지움', due: (e) => (!e.b ? '마감을 없앰' : !e.a ? `마감을 ${nice(e.b)}로 정함` : `마감 ${nice(e.a)} → ${nice(e.b)}`) };
  const week = log.filter((e) => e.at >= from.getTime());
  const flowText = Flow.toText(list, { from: from.getTime(), now });
  const linked = flowText.includes('\n## 이어진 일\n') ? flowText.split('\n## 이어진 일\n')[1].split('\n## ')[0].trim() : '';
  const part = (title, rows) => `\n## ${title}\n\n${rows.length ? rows.join('\n') : '없음'}\n`;
  const hr = (data.checklist || []).filter((x) => x && x.hr && !x.done).length;
  return `# 주간 업무 기록 ${ymd(from)} ~ ${end}

교사 위젯이 저절로 쓰는 파일입니다. 이름과 전화번호는 ○○로 가렸고, 쪽지 본문은 없습니다. 기준: ${today}
${part('답을 기다리는 일', wait.map((x) => row(x, x.due ? `확인할 날 ${nice(x.due)}${x.due < today ? ', 지남' : ''}` : '')))}${
  part('밀린 일', act.filter((x) => x.due && x.due < today).map((x) => row(x, `마감 ${nice(x.due)}, ${late(x)}일 지남`)))}${
  part('이번 주에 남은 일', act.filter((x) => x.due >= today && x.due <= end).map((x) => row(x, `마감 ${nice(x.due)}`)))}${
  part('다음 주까지의 일정', events.map((e) => `- ${nice(e.date)} ${hide(evLine(e))}`))}${
  part('다음 주 마감', act.filter((x) => x.due > end && x.due <= nextEnd).map((x) => row(x, `마감 ${nice(x.due)}`)))}${
  part('마감 없는 일', act.filter((x) => !x.due).map((x) => row(x)))}${
  part('이번 주에 끝낸 일', done.map((x) => `- ${nice(ymd(new Date(doneAt(x))))} ${hide(x.text)}`))}${
  linked ? `\n## 이어진 일의 흐름\n\n${hide(linked)}\n` : ''}${
  part('이번 주에 바뀐 것', week.map((e) => `- ${nice(ymd(new Date(e.at)))} ${hide(e.t)}: ${what[e.k](e)}`))}
담임 일 ${hr}개는 넣지 않았습니다.
`;
}

// 저장할 곳: 학교 OneDrive 의 ai 폴더가 있으면 그 아래, 없으면 교사위젯 폴더 아래
function folder(roots) {
  const dirs = roots.map((r) => r.dir);
  const ai = dirs.map((d) => path.join(d, 'ai')).find((d) => fs.existsSync(d));
  return ai ? path.join(ai, '업무기록') : dirs.length ? path.join(dirs[0], '교사위젯', '업무기록') : '';
}

/** blank(texts): 가리는 함수를 주거나, 이름을 모르면 null (그때는 쓰지 않음) */
function init({ ipcMain, app, shell, getData, roots, blank }) {
  const stateFile = path.join(app.getPath('userData'), 'work-record.json');
  const on = () => (getData().settings || {}).workRecord !== false;
  let saved = null, last = '';
  const load = () => { if (!saved) { try { saved = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { saved = { snap: null, log: [] }; } } return saved; };
  function tick(now = new Date()) {
    try {
      const dir = on() && folder(roots());
      if (!dir) return '';
      const s = load(), list = getData().checklist || [];
      const add = s.snap ? diff(s.snap, list, now) : [];
      if (add.length || !s.snap) {
        saved = { snap: snap(list), log: [...s.log, ...add].filter((e) => e.at > now.getTime() - 60 * 864e5).slice(-3000) };
        fs.writeFileSync(stateFile, JSON.stringify(saved));
      }
      const hide = blank([...mine(list).map((x) => x.text), ...saved.log.map((e) => e.t), ...(getData().calEvents || []).map((e) => evLine(e))]);
      if (!hide) return '';
      const text = report(getData(), saved.log, { now, hide });
      const file = path.join(dir, `업무기록_${ymd(monday(now))}.md`);
      if (text === last && fs.existsSync(file)) return file;
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, text, 'utf8');
      last = text;
      return file;
    } catch (e) { console.error('업무 기록을 못 씀:', e.message); return ''; }
  }
  ipcMain.handle('record:show', () => { const f = tick(); if (f) shell.showItemInFolder(f); return !!f; });
  return { tick, start() { setTimeout(tick, 60 * 1000); setInterval(tick, 10 * 60 * 1000); } };
}
module.exports = { init, diff, report, snap, folder };
