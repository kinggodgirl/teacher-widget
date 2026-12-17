// 엑셀(.xlsx) / CSV 파일에서 시간표를 읽어 { cells: {"요일-교시": "과목"}, times: [[시작, 끝]...] } 로 바꿉니다.
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');

const DAY_CHARS = { 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
const TIME_RE = /(\d{1,2})\s*[:시]\s*(\d{2})/g;

function cellText(v) {
  if (v == null) return '';
  if (v instanceof Date) return `${String(v.getUTCHours()).padStart(2, '0')}:${String(v.getUTCMinutes()).padStart(2, '0')}`;
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((r) => r.text).join('');
    if ('result' in v) return cellText(v.result);
    if (v.text) return String(v.text);
    return '';
  }
  return String(v);
}
const clean = (s) => s.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();

function parseCsv(text) {
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === '\t') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); rows.push(row); row = []; cur = '';
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

function decodeText(buf) {
  const utf8 = new TextDecoder('utf-8').decode(buf).replace(/^﻿/, '');
  if (!utf8.includes('�')) return utf8;
  return new TextDecoder('euc-kr').decode(buf); // 한글 엑셀에서 저장한 CSV(CP949)
}

async function readGrids(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.csv' || ext === '.txt' || ext === '.tsv') return [parseCsv(decodeText(fs.readFileSync(file)))];
  if (ext !== '.xlsx') throw new Error('엑셀(.xlsx) 또는 CSV 파일만 불러올 수 있어요. .xls 파일은 엑셀에서 "다른 이름으로 저장 → .xlsx"로 바꿔 주세요.');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  return wb.worksheets.map((ws) => {
    const grid = [];
    ws.eachRow({ includeEmpty: true }, (row, r) => {
      const arr = [];
      row.eachCell({ includeEmpty: true }, (cell, c) => { arr[c - 1] = cellText(cell.value); });
      grid[r - 1] = Array.from(arr, (x) => x || '');
    });
    return Array.from(grid, (x) => x || []);
  });
}

function dayOf(text) {
  const t = clean(text).replace(/[()（）]/g, ' ');
  if (!t || t.length > 12) return 0;
  const m = t.match(/^([월화수목금토])(요일)?(\s|$|\d)/);
  return m ? DAY_CHARS[m[1]] : 0;
}

function extractTimes(text) {
  const out = [];
  for (const m of text.matchAll(TIME_RE)) out.push(`${m[1].padStart(2, '0')}:${m[2]}`);
  return out;
}

// 요일이 가로(열)로 놓인 표를 찾아 읽기
function parseGrid(grid) {
  for (let r = 0; r < grid.length; r++) {
    const dayCols = {};
    (grid[r] || []).forEach((v, c) => { const d = dayOf(v); if (d && !(d in dayCols)) dayCols[d] = c; });
    if (Object.keys(dayCols).length < 3) continue;

    const firstDayCol = Math.min(...Object.values(dayCols));
    const cells = {}, times = [];
    let p = 0, filled = 0;
    for (let rr = r + 1; rr < grid.length; rr++) {
      const row = grid[rr] || [];
      const label = row.slice(0, firstDayCol).map(clean).join(' ');
      const hasContent = Object.values(dayCols).some((c) => clean(row[c] || ''));
      if (!label && !hasContent) { if (p > 0) break; continue; }
      if (/점심|중식|조회|종례|쉬는/.test(label) && !/\d+\s*교시/.test(label)) continue;
      const num = label.match(/(\d+)\s*교시/) || label.match(/^(\d+)(?!\s*[:시]\d)/);
      const idx = num ? Number(num[1]) - 1 : p;
      if (idx < 0 || idx > 11) continue;
      p = idx + 1;
      const t = extractTimes(label);
      if (t.length) times[idx] = t;
      for (const [d, c] of Object.entries(dayCols)) {
        const v = clean(row[c] || '');
        if (v) { cells[`${d}-${idx}`] = v; filled++; }
      }
    }
    if (p > 0) return { cells, times, periods: p, filled, hasSat: 6 in dayCols && Object.keys(cells).some((k) => k.startsWith('6-')) };
  }
  return null;
}

const transpose = (g) => {
  const w = Math.max(0, ...g.map((r) => (r || []).length));
  return Array.from({ length: w }, (_, c) => g.map((r) => (r || [])[c] || ''));
};

async function importTimetable(file) {
  const grids = await readGrids(file);
  const best = pickBestGrid(grids);
  if (!best || best.filled === 0) {
    throw new Error('파일에서 시간표를 찾지 못했어요. 첫 줄에 "월 화 수 목 금", 첫 칸에 "1교시, 2교시…"가 있는 표인지 확인해 주세요.');
  }
  return best;
}

async function writeTemplate(file, times, cells = {}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('시간표');
  ws.addRow(['교시', '시간', '월', '화', '수', '목', '금']);
  times.forEach((t, p) => ws.addRow([`${p + 1}교시`, `${t[0]}~${t[1]}`, ...[1, 2, 3, 4, 5].map((d) => cells[`${d}-${p}`] || '')]));
  ws.columns = [{ width: 8 }, { width: 14 }, ...Array(5).fill({ width: 14 })];
  ws.getRow(1).font = { bold: true };
  ws.eachRow((row) => row.eachCell((c) => { c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; }));
  if (file.toLowerCase().endsWith('.csv')) await wb.csv.writeFile(file, { formatterOptions: { writeBOM: true } });
  else await wb.xlsx.writeFile(file);
}

// 여러 표(2차원 배열) 중 시간표로 가장 그럴듯한 것을 고름
function pickBestGrid(grids) {
  let best = null;
  for (const g of grids) {
    for (const cand of [parseGrid(g), parseGrid(transpose(g))]) {
      if (cand && (!best || cand.filled > best.filled)) best = cand;
    }
  }
  return best;
}

module.exports = { importTimetable, writeTemplate, pickBestGrid };
