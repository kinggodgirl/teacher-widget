const $ = (s) => document.querySelector(s);
let payload = null;
// 마감일 단추 (../due-quick.js): 글에서 찾은 날짜, 없으면 오늘
let due = DueQuick.today();
const showDue = () => { $('#dueText').textContent = due ? `📅 ${DueQuick.label(due)}까지` : '마감 없음'; };
let picked = false; // 마감 단추를 직접 눌렀으면 글 속 날짜보다 우선
const dueRow = DueQuick.build({ value: due, onPick: (v) => { picked = true; due = v; showDue(); $('#text').focus(); } });
$('#dueBox').append(dueRow);
showDue();
window.quick.onInit((p) => {
  payload = p;
  const lines = String(p.text || '').trim();
  $('#text').value = p.suggest || DueDate.suggestTitle(p.title, lines);
  DueDate.useModel(p.dueModel || null); // 위젯이 배운 가중치로 고르기
  due = DueDate.parseDue(`${p.title || ''}\n${lines}`, p.date) || DueQuick.today();
  dueRow.set(due); showDue();
  $('#hr').checked = !!p.hr; // 쪽지의 '담임'으로 열었으면 켜 둠
  document.querySelector('.head b').textContent = lines ? '할 일로 추가' : '할 일 적기';
  $('#src').textContent = p.sender ? `· ${p.sender}` : '';
  $('#full').textContent = lines;
  $('#fullBox').style.display = lines && lines !== $('#text').value ? '' : 'none';
  $('#text').focus(); $('#text').select();
});
// 직접 적을 때: '금요일까지'처럼 쓰면 그 날짜로 (위젯의 할 일 칸과 같게)
$('#text').addEventListener('input', () => {
  if (picked || String(payload?.text || '').trim()) return;
  due = DueDate.parseDue($('#text').value) || DueQuick.today();
  dueRow.set(due); showDue();
});
$('#cancel').addEventListener('click', () => window.quick.close());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.quick.close(); });
$('#f').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('#text').value.trim();
  if (!text) return;
  const full = String(payload?.text || '').trim();
  window.quick.submit({
    text, due: due || undefined, hr: $('#hr').checked || undefined,
    from: payload?.sender || undefined,
    note: full && full !== text ? full.slice(0, 2000) : undefined,
    msgKey: payload?.key,
    // 날짜를 찾은 원문: 위젯이 이걸로 배우고(날짜를 고쳤다면), 나중에 📅로 고칠 때도 씀
    learn: full ? { t: `${payload?.title || ''}\n${full}`, b: payload?.date } : DueDate.parseDue(text) ? { t: text, b: payload?.date } : undefined,
  });
});
