const $ = (s) => document.querySelector(s);
let payload = null;
let kind = 'todo'; // 'todo' 할 일 | 'event' 내 일정
// 마감일 단추 (../due-quick.js): 글에서 찾은 날짜, 없으면 오늘
let due = DueQuick.today();
let date = DueQuick.today(); // 일정 날짜
let shown = []; // 그때 보여 준 제목 추천 (제목 기록에 함께 남김)
let eventText = ''; // 일정을 뽑은 글 (고치면 위젯이 이 글로 배움)
const showDue = () => {
  if (kind === 'event') {
    const t = $('#time').value, e = $('#end').value;
    $('#dueText').textContent = `📅 ${DueQuick.label(date)}${t ? ` ${t}${e ? `~${e}` : ''}` : ''}`;
  } else $('#dueText').textContent = due ? `📅 ${DueQuick.label(due)}까지` : '마감 없음';
};
let picked = false; // 마감 단추를 직접 눌렀으면 글 속 날짜보다 우선
const dueRow = DueQuick.build({ value: due, onPick: (v) => { picked = true; due = v; showDue(); $('#text').focus(); } });
$('#dueBox').append(dueRow);
const dateRow = DueQuick.build({ value: date, none: false, event: true, onPick: (v) => { date = v; showDue(); } });
$('#dateBox').append(dateRow);

// 할 일과 일정은 추천하는 내용도 다름 (일정은 '안내' 같은 말과 날짜를 뺌). 직접 고친 글은 그대로 둠
const suggest = { todo: '', event: '' };
function setKind(k) {
  const same = $('#text').value === suggest[kind];
  kind = k;
  if (same) $('#text').value = suggest[k];
  document.body.classList.toggle('event', k === 'event');
  for (const b of $('#kind').children) b.classList.toggle('on', b.dataset.k === k);
  const edit = !!payload?.event;
  const full = String(payload?.text || '').trim();
  document.querySelector('.head b').textContent = k === 'event' ? (edit ? '일정 고치기' : '일정으로 추가') : full ? '할 일로 추가' : '할 일 적기';
  document.querySelector('button.primary').textContent = edit ? '저장 (Enter)' : '추가 (Enter)';
  $('#text').placeholder = k === 'event' ? '일정 내용' : '할 일';
  showDue();
}
// 제목 추천 단추 (title-suggest.js). 칸에 든 것은 눌린 모양으로
const WHY = { 클로드: '클로드가 쪽지를 읽고 정한 제목이에요', 전에: '비슷한 쪽지에 전에 적은 제목이에요', 제목: '쪽지 제목을 다듬었어요', 본문: '쪽지 본문에서 부탁한 일이에요', 문장: '짧게 줄이기 어려워 쪽지의 문장을 그대로 가져왔어요', 원래: '쪽지 제목 그대로예요' };
function drawTitles(list) {
  const box = $('#titles');
  box.hidden = list.length < 2;
  box.replaceChildren(...(box.hidden ? [] : list).map((s) => {
    const b = document.createElement('button');
    b.type = 'button'; b.title = `${s.text}\n${WHY[s.why]}`; b.dataset.t = s.text;
    const why = document.createElement('i'); why.textContent = s.why;
    const text = document.createElement('span'); text.textContent = s.text;
    b.append(why, text);
    b.addEventListener('click', () => { $('#text').value = suggest.todo = s.text; markTitle(); $('#text').focus(); });
    return b;
  }));
}
function markTitle() { for (const b of $('#titles').children) b.setAttribute('aria-pressed', String(b.dataset.t === $('#text').value.trim())); }
function fillEvent(e) {
  date = e.date || DueQuick.today();
  dateRow.set(date);
  $('#time').value = e.time || ''; $('#end').value = e.end || ''; $('#place').value = e.place || '';
}

window.quick.onInit((p) => {
  payload = p;
  const lines = String(p.text || '').trim();
  let titles = [];
  try { titles = p.event ? [] : TitleSuggest.suggest(p.title, lines, p.titleModel); } catch (e) { console.error('제목 추천을 못 만듦:', e); } // 추천이 안 돼도 추가는 할 수 있게
  const ai = p.ai || null; // 쪽지 '정리'에서 열었으면 클로드가 찾은 것을 먼저 (ai/ai-ui.js)
  if (ai?.title) titles = [{ text: ai.title, why: '클로드' }, ...titles.filter((t) => t.text !== ai.title)].slice(0, 3);
  suggest.todo = titles[0]?.text || DueDate.suggestTitle(p.title, lines);
  shown = titles.map((t) => t.text);
  drawTitles(titles);
  $('#text').value = suggest.todo;
  DueDate.useModel(p.dueModel || null); // 위젯이 배운 가중치로 고르기
  due = ai?.due || DueDate.parseDue(`${p.title || ''}\n${lines}`, p.date) || DueQuick.today();
  dueRow.set(due);
  // 일정: 글에서 날짜·시간·장소·내용을 뽑아 채움 (event-parse.js). 이미 있는 일정을 고칠 때는 그 값
  let ev = p.event || EventParse.parse(p.title, lines, p.date, p.periods, p.eventModel);
  eventText = lines;
  // 전달받은 쪽지는 회의 안내가 아래쪽 앞 글에 있으므로 거기서도 찾음
  if (!p.event && p.full && !ev.time && !ev.place) {
    ev = EventParse.parse(p.title, p.full, p.date, p.periods, p.eventModel);
    eventText = p.full;
  }
  if (ai?.event) ev = ai.event;
  suggest.event = ev.text || '';
  fillEvent(ev);
  $('#kind').hidden = !!p.event;
  $('#hr').checked = !!p.hr; // 쪽지의 '담임'으로 열었으면 켜 둠
  $('#src').textContent = p.sender ? `· ${p.sender}` : '';
  $('#full').textContent = lines;
  $('#fullBox').style.display = lines && lines !== $('#text').value ? '' : 'none';
  setKind(p.event || p.kind === 'event' ? 'event' : 'todo');
  markTitle();
  $('#text').focus(); $('#text').select();
});
for (const b of $('#kind').children) b.addEventListener('click', () => { setKind(b.dataset.k); $('#text').focus(); });
// 직접 적을 때: '금요일까지'처럼 쓰면 그 날짜로 (위젯의 할 일 칸과 같게)
$('#text').addEventListener('input', () => {
  markTitle();
  if (kind === 'event' || picked || String(payload?.text || '').trim()) return;
  due = DueDate.parseDue($('#text').value) || DueQuick.today();
  dueRow.set(due); showDue();
});
for (const id of ['#time', '#end']) $(id).addEventListener('input', showDue);
$('#noTime').addEventListener('click', () => { $('#time').value = ''; $('#end').value = ''; showDue(); });
$('#cancel').addEventListener('click', () => window.quick.close());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.quick.close(); });
$('#f').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('#text').value.trim();
  if (!text) return;
  const full = String(payload?.text || '').trim();
  const src = full ? { t: `${payload?.title || ''}\n${full}`, b: payload?.date } : undefined;
  if (kind === 'event') {
    const time = $('#time').value;
    const end = $('#end').value;
    window.quick.submit({
      kind: 'event', id: payload?.event?.id, text, date,
      time: time || undefined, end: time && end > time ? end : undefined,
      place: $('#place').value.trim() || undefined,
      from: payload?.sender || undefined, msgKey: payload?.key,
      src: src && { ...src, t: `${payload.title || ''}\n${eventText}` },
    });
    return;
  }
  window.quick.submit({
    text, due: due || undefined, hr: $('#hr').checked || undefined,
    from: payload?.sender || undefined,
    note: full && full !== text ? full.slice(0, 2000) : undefined,
    msgKey: payload?.key, ai: payload?.ai?.title ? { tag: payload.ai.tag, title: payload.ai.title } : undefined, // 클로드가 고른 앞머리 (todo-tag.js)
    sug: shown.length ? shown : undefined,
    // 날짜를 찾은 원문: 위젯이 이걸로 배우고(날짜를 고쳤다면), 나중에 📅로 고칠 때도 씀
    learn: src || (DueDate.parseDue(text) ? { t: text, b: payload?.date } : undefined),
  });
});
