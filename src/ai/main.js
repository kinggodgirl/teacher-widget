// AI에게 묻기 (메인 프로세스). 클로드(claude.js)와 안티그래비티(agy.js) 중 설정에서 고른 쪽에게만 보냄: 쪽지 정리(하나, 또는 고른 여러 개)·답 추천·다듬기·다음 할 일. 단추를 누를 때만 부르고, 그 글만 이름을 가려서 보냅니다.
// 첨부와 보낸 사람은 보내지 않습니다. 답 추천은 말투를 닮게 하려고 전에 보낸 짧은 답장 몇 개를 함께 보냅니다.
const path = require('path');
const fs = require('fs');
const Who = require('./who');
const ENGINE = { claude: require('./claude'), agy: require('./agy') };
const T = require('./tasks');
const mask = require('./mask');
const reader = require('../coolmsg/reader');

function init({ ipcMain, app, getData }) {
  const customDir = () => (getData().settings || {}).coolmsgDir || undefined;
  const dir = (name) => { const d = path.join(app.getPath('userData'), name); fs.mkdirSync(d, { recursive: true }); return d; };
  const cwd = () => dir('claude-empty'); // 빈 폴더. 다른 폴더의 CLAUDE.md·GEMINI.md 를 읽지 않게
  const settings = () => getData().settings || {};
  const who = () => Who.of(settings());
  let known = null; // { at, names }. 쪽지 전체를 읽는 일이라 하루에 몇 번만
  function names() {
    if (known && Date.now() - known.at < 6 * 3600e3) return known.names;
    const r = reader.everything({ customDir: customDir() });
    if (!r.ok) return null;
    known = { at: Date.now(), names: [...r.names, (getData().settings || {}).teacherName].filter(Boolean) };
    return known.names;
  }
  let busy = false;
  // work(names) → { task, input, done(답) }
  async function go(work) {
    if (busy) return { ok: false, error: '앞에 부탁한 일을 하는 중이에요. 끝난 뒤 다시 눌러 주세요.' };
    const w0 = who(); // 묻는 사이에 설정을 바꿔도 하나로
    if (!Who.ready(settings())) return { ok: false, need: 'consent', error: '⚙ 설정의 AI에서 안티그래비티의 사용 데이터 보내기를 껐다고 표시해 주세요. 그 전에는 보내지 않아요.' };
    busy = true;
    try {
      const list = names();
      if (!list) return { ok: false, error: '가릴 이름을 쿨메신저에서 읽지 못해서 보내지 않았어요. 잠시 뒤 다시 눌러 주세요.' };
      const w = work(list);
      const r = await ENGINE[w0.key].ask(w.task, w.input, { cwd: cwd(), files: dir('ai-files'), wait: w.wait });
      return r.ok ? { ok: true, ...w.done(r.value) } : r;
    } catch (e) {
      console.error('AI에게 묻지 못함:', e.message);
      return { ok: false, error: `${w0.name}에게 묻지 못했어요. 다시 눌러 주세요.` };
    } finally { busy = false; }
  }
  const textOf = (m) => `${m.title || ''}\n${m.full || m.text || ''}`;
  ipcMain.handle('ai:tidy', (_e, m) => go((list) => {
    const k = mask.create([...list, m.sender], [textOf(m)]);
    return { task: T.TIDY, input: T.tidyInput(m, k.hide), done: (v) => T.cleanTidy(v, k.show) };
  }));
  // 밀린 쪽지 여러 개를 한 번에 (ai/batch-ui.js). 고른 것만 옴
  ipcMain.handle('ai:batch', (_e, all) => go((list) => {
    const ms = (Array.isArray(all) ? all : []).slice(0, T.BATCH_MAX);
    const k = mask.create([...list, ...ms.map((m) => m.sender)].filter(Boolean), ms.map(textOf));
    return { task: T.BATCH, input: T.batchInput(ms, k.hide), wait: 180 * 1000, done: (v) => ({ items: T.cleanBatch(v, ms, k.show) }) };
  }));
  // 할 일 하나의 다음 할 일 (flow/flow-ui.js). t: { text, before, after, body, date, from }
  ipcMain.handle('ai:next', (_e, t) => go((list) => {
    const k = mask.create([...list, t.from].filter(Boolean), [t.text, t.body, ...(t.before || []), ...(t.after || [])]);
    return { task: T.NEXT, input: T.nextInput(t, k.hide), done: (v) => ({ steps: T.cleanNext(v, t, k.show) }) };
  }));
  ipcMain.handle('ai:reply', (_e, m) => go((list) => {
    const sent = reader.readSent({ customDir: customDir(), limit: 200 });
    const past = T.pastReplies(sent.ok ? sent.messages : [], m.sender);
    const k = mask.create([...list, m.sender], [textOf(m), ...past]);
    return { task: T.REPLY, input: T.replyInput(m, past, k.hide), done: (v) => ({ replies: T.cleanReplies(v, k.show) }) };
  }));
  ipcMain.handle('ai:polish', (_e, text) => go((list) => {
    const k = mask.create(list, [text]);
    const before = k.hide(text);
    return { task: T.POLISH, input: T.polishInput(text, k.hide), done: (v) => {
      const c = T.changed(before, v.text);
      return { text: k.show(v.text).trim(), gone: c.gone.map(k.show), added: c.added.map(k.show) };
    } };
  }));
  ipcMain.handle('ai:status', () => ENGINE[who().key].status({ cwd: cwd() }));
  return { names };
}
module.exports = { init };
