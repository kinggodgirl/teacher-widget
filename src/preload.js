const { contextBridge, ipcRenderer, webUtils } = require('electron');
contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (partial) => ipcRenderer.invoke('data:save', partial),
  opacity: (v) => ipcRenderer.invoke('win:opacity', v),
  lock: (v) => ipcRenderer.invoke('win:lock', v),
  importTimetable: () => ipcRenderer.invoke('tt:import'),
  exportTimetable: (times, cells) => ipcRenderer.invoke('tt:export', times, cells),
  comciSync: (opts) => ipcRenderer.invoke('comci:sync', opts),
  comciBoard: () => ipcRenderer.invoke('comci:board'), // 전교 시간표 (who-now.js)
  comciManual: () => ipcRenderer.invoke('comci:manual'),
  onComciStatus: (fn) => ipcRenderer.on('comci:status', (_e, v) => fn(v)),
  onTimetableImported: (fn) => ipcRenderer.on('tt:imported', (_e, res) => fn(res)),
  pickImage: (kind) => ipcRenderer.invoke('skin:pickImage', kind),
  exportSkin: (skin) => ipcRenderer.invoke('skin:export', skin),
  importSkin: () => ipcRenderer.invoke('skin:import'),
  onSettingsChanged: (fn) => ipcRenderer.on('settings:changed', (_e, v) => fn(v)),
  hide: () => ipcRenderer.invoke('win:hide'),
  listFonts: (refresh) => ipcRenderer.invoke('fonts:list', refresh), // 설치된 글꼴 (fonts.js)
  // 쿨메신저 → 할 일 (src/coolmsg/)
  coolList: () => ipcRenderer.invoke('coolmsg:list'),
  coolSearch: (q, offset) => ipcRenderer.invoke('coolmsg:search', q, offset), // 지난 쪽지까지 검색
  coolTitleSample: () => ipcRenderer.invoke('coolmsg:titleSample'), // 이름을 가린 제목 연습용 글 (coolmsg/title-sample.js)
  coolTitleLog: () => ipcRenderer.invoke('coolmsg:titleLog'), // 쪽지와 정한 제목 기록 (coolmsg/title-log.js)
  coolTitleLogClear: () => ipcRenderer.invoke('coolmsg:titleLogClear'),
  coolTitleLogShow: () => ipcRenderer.invoke('coolmsg:titleLogShow'),
  coolPeople: () => ipcRenderer.invoke('coolmsg:people'), // 마이리스트와 사람 목록 (coolmsg/people.js)
  coolPickFiles: () => ipcRenderer.invoke('coolmsg:pickFiles'), // 새 쪽지 (coolmsg/outgoing.js, remote.js)
  coolCheckFiles: (paths) => ipcRenderer.invoke('coolmsg:checkFiles', paths),
  coolCompose: (msg, opts) => ipcRenderer.invoke('coolmsg:compose', msg, opts),
  coolHandoffCount: () => ipcRenderer.invoke('coolmsg:handoffCount'), // 클로드가 써 준 쪽지 (coolmsg/handoff.js)
  coolHandoffTake: () => ipcRenderer.invoke('coolmsg:handoffTake'),
  onCoolHandoff: (fn) => ipcRenderer.on('coolmsg:handoff', (_e, n) => fn(n)),
  coolSent: () => ipcRenderer.invoke('coolmsg:sent'), // 보낸 쪽지 (coolmsg/sent.js)
  coolSentFiles: (key) => ipcRenderer.invoke('coolmsg:sentFiles', key), // 보낸 내 파일 정리 (filing/sent-main.js)
  coolSentTidy: (key, i, role, parts) => ipcRenderer.invoke('coolmsg:sentTidy', key, i, role, parts),
  coolSentReveal: (key, i) => ipcRenderer.invoke('coolmsg:sentReveal', key, i),
  coolSeen: (key) => ipcRenderer.invoke('coolmsg:seen', key),
  coolQuick: (payload) => ipcRenderer.invoke('coolmsg:quick', payload),
  dateGetHotkey: () => ipcRenderer.invoke('dateKey:get'), // 오늘 날짜 입력 단축키 (date-key.js)
  dateSetHotkey: (acc) => ipcRenderer.invoke('dateKey:set', acc),
  coolGetHotkey: () => ipcRenderer.invoke('coolmsg:getHotkey'),
  coolSetHotkey: (acc) => ipcRenderer.invoke('coolmsg:setHotkey', acc),
  onCoolNew: (fn) => ipcRenderer.on('coolmsg:new', (_e, v) => fn(v)),
  coolDetail: (key) => ipcRenderer.invoke('coolmsg:detail', key), // 원래 모양·첨부 (coolmsg/attach.js)
  coolOpenFile: (key, i, opts) => ipcRenderer.invoke('coolmsg:openFile', key, i, opts), // 넣은 파일(작업본) 먼저, opts.original: 원본
  coolPlaces: (key) => ipcRenderer.invoke('coolmsg:places', key), // 이 쪽지 첨부를 넣은 폴더들
  coolOpenPlace: (key, dir) => ipcRenderer.invoke('coolmsg:openPlace', key, dir),
  coolFileTo: (key, i, role, opts) => ipcRenderer.invoke('coolmsg:fileTo', key, i, role, opts), // 업무 폴더에 넣기 (filing/)
  coolRevealFile: (key, i) => ipcRenderer.invoke('coolmsg:revealFile', key, i),
  coolPickFilesDir: () => ipcRenderer.invoke('coolmsg:pickFilesDir'),
  coolOpenLink: (url) => ipcRenderer.invoke('coolmsg:openLink', url),
  coolViewer: (key) => ipcRenderer.invoke('coolmsg:openViewer', key),
  coolOpened: (key) => ipcRenderer.invoke('coolmsg:opened', key), // 위젯에서 열어 봄 (coolmsg/seen.js)
  coolMarkRead: (m) => ipcRenderer.invoke('coolmsg:markRead', m), // 쿨메신저 읽음·답장 (coolmsg/remote.js)
  coolReply: (m, text, opts) => ipcRenderer.invoke('coolmsg:reply', m, text, opts), // opts.send: 확인 뒤 바로 보내기
  onCoolRead: (fn) => ipcRenderer.on('coolmsg:read', (_e, keys) => fn(keys)), // 미뤄 둔 읽음이 끝남
  onCoolOpen: (fn) => ipcRenderer.on('coolmsg:open', (_e, key) => fn(key)), // 새 쪽지 알림을 누름
  onTodoAdd: (fn) => ipcRenderer.on('todo:add', (_e, item) => fn(item)),
  links: { // 할 일의 관련 파일·링크 (todo-links.js)
    open: (s) => ipcRenderer.invoke('links:open', s),
    reveal: (s) => ipcRenderer.invoke('links:reveal', s),
    pick: () => ipcRenderer.invoke('links:pick'),
    pathForFile: (f) => { try { return webUtils.getPathForFile(f); } catch { return ''; } },
  },
  ai: { // AI에게 묻기 (ai/main.js)
    tidy: (m) => ipcRenderer.invoke('ai:tidy', m),
    batch: (list) => ipcRenderer.invoke('ai:batch', list),
    next: (t) => ipcRenderer.invoke('ai:next', t),
    reply: (m) => ipcRenderer.invoke('ai:reply', m),
    polish: (text) => ipcRenderer.invoke('ai:polish', text),
    status: () => ipcRenderer.invoke('ai:status'),
    showRecord: () => ipcRenderer.invoke('record:show'), // 주간 업무 기록 (ai/record.js)
  },
  flow: { // 업무 흐름 글 복사·저장 (flow/flow-ui.js)
    copy: (text) => ipcRenderer.invoke('flow:copy', text),
    save: (text, name) => ipcRenderer.invoke('flow:save', text, name),
  },
  phone: { // 폰으로 보내기 (phone-sync-ui.js)
    status: () => ipcRenderer.invoke('phone:status'),
    exportNow: () => ipcRenderer.invoke('phone:exportNow'),
    suggest: () => ipcRenderer.invoke('phone:suggest'),
    pickFolder: () => ipcRenderer.invoke('phone:pickFolder'),
    open: () => ipcRenderer.invoke('phone:open'),
    onStatus: (fn) => ipcRenderer.on('phone:status', (_e, v) => fn(v)),
  },
  phoneInbox: { // 폰에서 적은 것 받기 (phone-inbox-ui.js)
    onOps: (fn) => ipcRenderer.on('phoneInbox:ops', (_e, v) => fn(v)),
    applied: (names) => ipcRenderer.invoke('phoneInbox:applied', names),
  },
  pcSync: { // 두 PC 자료 합치기 (pc-sync-ui.js)
    status: () => ipcRenderer.invoke('pcsync:status'),
    now: () => ipcRenderer.invoke('pcsync:now'),
    replace: () => ipcRenderer.invoke('pcsync:replace'),
    pickFolder: () => ipcRenderer.invoke('pcsync:pickFolder'),
    open: () => ipcRenderer.invoke('pcsync:open'),
    onStatus: (fn) => ipcRenderer.on('pcsync:status', (_e, v) => fn(v)),
  },
  update: { // 설정의 업데이트 확인 (updater-ui.js)
    status: () => ipcRenderer.invoke('update:status'),
    check: () => ipcRenderer.invoke('update:check'),
    onStatus: (fn) => ipcRenderer.on('update:status', (_e, v) => fn(v)),
  },
  search: { // 업무 폴더 맞춤 검색 (search/search.js)
    config: () => ipcRenderer.invoke('search:config'),
    run: (req) => ipcRenderer.invoke('search:run', req),
    subdirs: (scope, sub) => ipcRenderer.invoke('search:subdirs', scope, sub),
    check: () => ipcRenderer.invoke('search:check'),
    ready: () => ipcRenderer.invoke('search:ready'), // 켜는 중인 Everything 기다리기
    opened: (p) => ipcRenderer.send('search:opened', p), // 최근에 연 파일로 기억
    copyPath: (p) => ipcRenderer.send('search:copyPath', p),
    drag: (p) => ipcRenderer.send('search:drag', p),
    menu: () => ipcRenderer.invoke('search:menu'),
    openConfig: () => ipcRenderer.invoke('search:openConfig'),
    esHelp: () => ipcRenderer.invoke('search:esHelp'),
    skin: () => ipcRenderer.invoke('search:skin'),
    hide: () => ipcRenderer.send('search:hide'),
    onOpen: (fn) => ipcRenderer.on('search:open', () => fn()), // 검색 전용 창이 뜰 때
    onReset: (fn) => ipcRenderer.on('search:reset', () => fn()),
  },
  neis: { // 급식·학사일정 (school.js)
    searchSchool: (name, key) => ipcRenderer.invoke('neis:searchSchool', name, key),
    schedule: (school, from, to, key) => ipcRenderer.invoke('neis:schedule', school, from, to, key),
    meals: (school, from, to, key) => ipcRenderer.invoke('neis:meals', school, from, to, key),
    openKeyPage: () => ipcRenderer.invoke('neis:openKeyPage'),
  },
});
