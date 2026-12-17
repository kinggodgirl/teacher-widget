const $ = (s) => document.querySelector(s);
let payload = null;
window.quick.onInit((p) => {
  payload = p;
  const lines = String(p.text || '').trim();
  $('#text').value = p.suggest || DueDate.suggestTitle(p.title, lines);
  DueDate.useModel(p.dueModel || null); // 위젯이 배운 가중치로 고르기
  $('#due').value = DueDate.parseDue(`${p.title || ''}\n${lines}`, p.date) || '';
  $('#src').textContent = p.sender ? `· ${p.sender}` : '';
  $('#full').textContent = lines;
  $('#fullBox').style.display = lines && lines !== $('#text').value ? '' : 'none';
  $('#text').focus(); $('#text').select();
});
$('#noDue').addEventListener('click', () => { $('#due').value = ''; $('#text').focus(); });
$('#cancel').addEventListener('click', () => window.quick.close());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.quick.close(); });
$('#f').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('#text').value.trim();
  if (!text) return;
  const full = String(payload?.text || '').trim();
  window.quick.submit({
    text, due: $('#due').value || undefined,
    from: payload?.sender || undefined,
    note: full && full !== text ? full.slice(0, 2000) : undefined,
    msgKey: payload?.key,
    // 날짜를 찾은 원문: 위젯이 이걸로 배우고(날짜를 고쳤다면), 나중에 📅로 고칠 때도 씀
    learn: { t: `${payload?.title || ''}\n${full}`, b: payload?.date },
  });
});
