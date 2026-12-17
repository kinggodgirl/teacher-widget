// 자동 업데이트 (설치형에서만). GitHub Releases에 올린 새 버전을 받아서 다시 시작할 때 바꿉니다.
// 포터블(exe 하나) 버전은 스스로 바뀔 수 없어서 아무것도 하지 않습니다.
const { app, dialog } = require('electron');

const CHECK_EVERY = 6 * 60 * 60 * 1000; // 6시간마다 확인
let updater = null;
let state = 'idle'; // idle | checking | downloading | ready | latest | error
let readyVersion = null;
let onChange = () => {};

const isPortable = () => !!process.env.PORTABLE_EXECUTABLE_FILE;
const supported = () => app.isPackaged && process.platform === 'win32' && !isPortable();

function setState(s) { state = s; try { onChange(s); } catch {} }

function askRestart(version) {
  dialog.showMessageBox({
    type: 'info',
    title: '교사 위젯 업데이트',
    message: `새 버전(${version})을 받아 두었어요.`,
    detail: '지금 다시 시작하면 바로 바뀌어요. "나중에"를 누르면 위젯을 끄거나 컴퓨터를 다시 켤 때 바뀌어요. 내 자료는 그대로 남아요.',
    buttons: ['지금 다시 시작', '나중에'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  }).then((r) => { if (r.response === 0) updater.quitAndInstall(true, true); });
}

/**
 * @param {{ onChange?: (state: string) => void }} opts  상태가 바뀔 때 (트레이 메뉴 다시 그리기 용)
 */
function init(opts = {}) {
  onChange = opts.onChange || onChange;
  if (!supported()) return;
  try {
    ({ autoUpdater: updater } = require('electron-updater'));
  } catch { return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true; // 끌 때 조용히 바꿈
  updater.logger = null;

  let manual = false;
  updater.on('checking-for-update', () => setState('checking'));
  updater.on('update-available', () => setState('downloading'));
  updater.on('update-not-available', () => {
    setState('latest');
    if (manual) dialog.showMessageBox({ type: 'info', title: '교사 위젯', message: `지금이 최신 버전(${app.getVersion()})이에요.`, noLink: true });
    manual = false;
  });
  updater.on('update-downloaded', (info) => {
    readyVersion = info.version;
    setState('ready');
    manual = false;
    askRestart(info.version);
  });
  updater.on('error', (e) => {
    setState('error');
    if (manual) dialog.showMessageBox({ type: 'warning', title: '교사 위젯', message: '업데이트를 확인하지 못했어요.', detail: '인터넷 연결을 확인해 주세요.\n\n' + (e && e.message ? e.message.split('\n')[0] : ''), noLink: true });
    manual = false;
  });

  const check = () => updater.checkForUpdates().catch(() => {});
  setTimeout(check, 30 * 1000); // 켜고 30초 뒤
  setInterval(check, CHECK_EVERY).unref?.();

  module.exports.checkNow = () => {
    if (state === 'ready') return askRestart(readyVersion);
    manual = true;
    check();
  };
  onChange(state); // 트레이 메뉴에 항목 보이기
}

/**
 * 포터블에서 설치형으로 처음 옮겨 왔을 때: 'Windows 시작 시 자동 실행'이 포터블 exe를 가리키고 있으면
 * 설치된 exe로 바꿔 줌. 한 번만 함 (data.installMigrated).
 */
function migrateAutoStart(data, save) {
  if (!supported() || data.installMigrated) return;
  try {
    const exe = process.execPath;
    const items = app.getLoginItemSettings().launchItems || [];
    const others = items.filter((i) => i.path && i.path.toLowerCase() !== exe.toLowerCase());
    // 예전에 자동 실행을 쓰던 사람(포터블 항목이 켜져 있음) 또는 처음 쓰는 사람은 켜 둠
    const wasOn = items.length ? items.some((i) => i.enabled) : true;
    for (const i of others) app.setLoginItemSettings({ openAtLogin: false, path: i.path, name: i.name });
    if (wasOn) app.setLoginItemSettings({ openAtLogin: true, path: exe });
  } catch {}
  data.installMigrated = true;
  data.autoStartInitialized = true;
  save(data);
}

/** 트레이 메뉴에 넣을 항목 (지원하지 않으면 null) */
function menuItem() {
  if (!supported() || !updater) return null;
  const label = {
    checking: '업데이트 확인 중…',
    downloading: '새 버전 받는 중…',
    ready: `새 버전(${readyVersion}) 설치하고 다시 시작`,
  }[state] || `업데이트 확인 (지금 ${app.getVersion()})`;
  return { label, enabled: state !== 'checking' && state !== 'downloading', click: () => module.exports.checkNow() };
}

module.exports = { init, menuItem, migrateAutoStart, checkNow: () => {}, isPortable, supported };
