// 스킨(테마) 정의와 적용. 무늬는 모두 CSS로 그린 것이라 그림 파일이 필요 없습니다.
(() => {
  const PRESETS = {
    green: {
      name: '기본 초록',
      vars: { main: '#2f5d50', mainText: '#ffffff', accent: '#ffe58a', text: '#2b2b2b', muted: '#8a8372',
        line: '#e3ddcf', bg: '#fbfaf7', soft: '#f3f0e8', today: '#eef5f1' },
      panel: '255,255,255', panelAlpha: 0.55, radius: 6,
    },
    strawberry: {
      name: '딸기우유',
      vars: { main: '#f7b3c9', mainText: '#7a4e31', accent: '#fff1a8', text: '#7a4e31', muted: '#c0889c',
        line: '#efc1d0', bg: '#fff3f7', soft: '#fde7f0', today: '#fff8fb' },
      pattern: 'repeating-linear-gradient(0deg, rgba(247,179,201,.28) 0 9px, transparent 9px 18px), repeating-linear-gradient(90deg, rgba(247,179,201,.28) 0 9px, transparent 9px 18px)',
      patternSize: 'auto',
      panel: '255,255,255', panelAlpha: 0.75, radius: 12,
    },
    sky: {
      name: '하늘 물방울',
      vars: { main: '#86c9e6', mainText: '#ffffff', accent: '#ffe7a0', text: '#2d4a5a', muted: '#7d9fb0',
        line: '#c3e4f2', bg: '#e9f7fd', soft: '#dbf2fb', today: '#f4fbff' },
      pattern: 'radial-gradient(circle, rgba(255,255,255,.95) 2.5px, transparent 3.2px)',
      patternSize: '16px 16px',
      panel: '255,255,255', panelAlpha: 0.7, radius: 12,
    },
    lemon: {
      name: '레몬 줄무늬',
      vars: { main: '#f2c94c', mainText: '#5a4614', accent: '#ffd0a8', text: '#4d4020', muted: '#a8955c',
        line: '#efdf9f', bg: '#fffbea', soft: '#fff3c4', today: '#fffdf3' },
      pattern: 'repeating-linear-gradient(135deg, rgba(242,201,76,.18) 0 12px, transparent 12px 24px)',
      patternSize: 'auto',
      panel: '255,255,255', panelAlpha: 0.75, radius: 10,
    },
    chalk: {
      name: '칠판',
      vars: { main: '#22382b', mainText: '#f4f1dc', accent: '#c9b45a', text: '#f4f1e4', muted: '#b4c2b2',
        line: 'rgba(255,255,255,.22)', bg: '#30503d', soft: 'rgba(255,255,255,.08)', today: 'rgba(255,255,255,.1)' },
      pattern: 'radial-gradient(rgba(255,255,255,.05) 1px, transparent 1.5px)',
      patternSize: '6px 6px',
      panel: '0,0,0', panelAlpha: 0.2, radius: 6,
    },
    night: {
      name: '밤하늘',
      vars: { main: '#2c3355', mainText: '#e8ebff', accent: '#8f7ad8', text: '#e6e8f2', muted: '#9aa1c0',
        line: 'rgba(255,255,255,.14)', bg: '#1b2033', soft: 'rgba(255,255,255,.06)', today: 'rgba(255,255,255,.07)' },
      pattern: 'radial-gradient(circle at 20% 30%, rgba(255,255,255,.7) 1px, transparent 1.5px), radial-gradient(circle at 70% 75%, rgba(255,255,255,.45) 1px, transparent 1.5px)',
      patternSize: '60px 60px',
      panel: '0,0,0', panelAlpha: 0.45, radius: 8,
    },
  };

  const FONTS = {
    default: '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif',
    round: '"NanumSquareRound", "나눔스퀘어라운드", "Nanum Gothic", "나눔고딕", "Malgun Gothic", sans-serif',
    myeongjo: '"Nanum Myeongjo", "나눔명조", "Batang", "바탕", serif',
    pen: '"Nanum Pen Script", "나눔손글씨 펜", "Nanum Brush Script", "Malgun Gothic", cursive',
  };

  // 'local:글꼴이름' = 이 컴퓨터에 설치된 글꼴 (font-picker.js에서 고름)
  const LOCAL = 'local:';
  const cssFamily = (name) => `"${String(name).replace(/["\\]/g, '')}"`;
  function fontCss(font) {
    if (typeof font === 'string' && font.startsWith(LOCAL)) {
      return `${cssFamily(font.slice(LOCAL.length))}, ${FONTS.default}`;
    }
    return FONTS[font] || FONTS.default;
  }

  const DEFAULT_SKIN = { preset: 'green', custom: {}, panelAlpha: null, bgImage: '', charImage: '', charPos: 'header', font: 'default' };
  const VAR_NAMES = { main: '--main', mainText: '--main-text', accent: '--accent', text: '--text', muted: '--muted',
    line: '--line', bg: '--bg', soft: '--soft', today: '--today' };

  function apply(skin) {
    const s = { ...DEFAULT_SKIN, ...skin };
    const p = PRESETS[s.preset] || PRESETS.green;
    const root = document.documentElement.style;
    const vars = { ...p.vars, ...s.custom };
    for (const [k, css] of Object.entries(VAR_NAMES)) root.setProperty(css, vars[k]);
    const alpha = s.panelAlpha ?? p.panelAlpha;
    root.setProperty('--panel', `rgba(${p.panel},${alpha})`);
    root.setProperty('--radius', `${p.radius}px`);
    root.setProperty('--font', fontCss(s.font));
    if (s.bgImage) {
      root.setProperty('--bg-image', `url("${s.bgImage}")`);
      root.setProperty('--bg-size', 'cover');
    } else {
      root.setProperty('--bg-image', p.pattern || 'none');
      root.setProperty('--bg-size', p.patternSize || 'auto');
    }
    const st = document.getElementById('sticker');
    if (s.charImage) st.src = s.charImage; else st.removeAttribute('src');
    document.body.classList.toggle('char-header', !!s.charImage && s.charPos === 'header');
    document.body.classList.toggle('char-corner', !!s.charImage && s.charPos === 'corner');
  }

  // 지금 보이는 색 (프리셋 + 사용자 변경)
  const colorsOf = (skin) => ({ ...(PRESETS[skin.preset] || PRESETS.green).vars, ...skin.custom });

  window.Skins = { PRESETS, FONTS, DEFAULT_SKIN, apply, colorsOf, fontCss, cssFamily, LOCAL };
})();
