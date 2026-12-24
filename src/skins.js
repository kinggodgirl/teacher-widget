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
      vars: { main: '#86c9e6', mainText: '#17394a', accent: '#ffe7a0', text: '#23404f', muted: '#7d9fb0',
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

  // ---------- 읽히는 진하기 ----------
  // 스킨마다 바탕이 달라서, 흐린 글씨와 강조 글씨는 바탕과의 대비를 재서 모자라면 글씨 색 쪽으로 당깁니다.
  const parse = (c) => {
    const s = String(c).trim();
    if (s[0] === '#') {
      const h = s.length === 4 ? s.slice(1).replace(/./g, '$&$&') : s.slice(1);
      return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1);
    }
    const n = (s.match(/[\d.]+/g) || [0, 0, 0]).map(Number);
    return [n[0], n[1], n[2], n[3] ?? 1];
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const lum = (c) => {
    const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const toHex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  // color 를 text 쪽으로 조금씩 섞어 grounds 모두와 min 이상 벌어지는 첫 색
  function readable(color, text, grounds, min) {
    const [a, b] = [parse(color), parse(text)];
    for (let k = 0; k < 1; k += 0.05) {
      const c = [0, 1, 2].map((i) => a[i] * (1 - k) + b[i] * k);
      if (grounds.every((g) => contrast(c, g) >= min)) return toHex(c);
    }
    return toHex(b);
  }
  // 색칠한 칸 위의 글씨: 스킨 글씨 색이 읽히면 그대로, 아니면 검정·흰색 가운데 또렷한 쪽
  function textOn(fill, text, ground) {
    const f = over(parse(fill), ground);
    if (contrast(parse(text), f) >= 7) return text;
    return ['#1f1f1f', '#ffffff'].sort((x, y) => contrast(parse(y), f) - contrast(parse(x), f))[0];
  }

  function apply(skin) {
    const s = { ...DEFAULT_SKIN, ...skin };
    const p = PRESETS[s.preset] || PRESETS.green;
    const root = document.documentElement.style;
    const vars = { ...p.vars, ...s.custom };
    for (const [k, css] of Object.entries(VAR_NAMES)) root.setProperty(css, vars[k]);
    const alpha = s.panelAlpha ?? p.panelAlpha;
    root.setProperty('--panel', `rgba(${p.panel},${alpha})`);
    const bg = parse(vars.bg);
    const panel = over([...p.panel.split(',').map(Number), alpha], bg);
    const grounds = [bg, panel, over(parse(vars.soft), bg)];
    // 막대 색: 막대 글씨가 안 읽히면 막대를 조금 더 진하게(글씨가 어두우면 더 밝게)
    const main = readable(vars.main, lum(parse(vars.mainText)) > 0.4 ? '#000000' : '#ffffff', [parse(vars.mainText)], 4.5);
    vars.main = main;
    root.setProperty('--main', main);
    const dark = lum(bg) < 0.2;
    root.setProperty('--danger-ink', readable(dark ? '#ff8f80' : '#c8372d', vars.text, grounds, 4.5));
    root.setProperty('--warn-ink', readable(dark ? '#ffb65c' : '#c46f17', vars.text, grounds, 4.5));
    root.setProperty('--sat-ink', readable(dark ? '#8fb4ff' : '#3a6fd0', vars.text, grounds, 4.5));
    // 켜진 탭·단추: 어두운 스킨은 막대 색이 바탕에 묻혀서 밝은 판으로 바꿈
    root.setProperty('--on', dark ? toHex(over([...parse(vars.text).slice(0, 3), 0.88], bg)) : main);
    root.setProperty('--on-text', dark ? toHex(bg) : vars.mainText);
    if (dark) root.setProperty('--ctl', toHex(over([...parse(vars.text).slice(0, 3), 0.1], bg))); else root.removeProperty('--ctl');
    root.setProperty('--muted', readable(vars.muted, vars.text, grounds, 5.5));
    root.setProperty('--ink', readable(vars.main, vars.text, grounds, 5.5));
    root.setProperty('--accent-text', textOn(vars.accent, vars.text, panel));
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

  window.Skins = { PRESETS, FONTS, DEFAULT_SKIN, apply, colorsOf, fontCss, cssFamily, LOCAL, readable, textOn, contrast, parse };
})();
