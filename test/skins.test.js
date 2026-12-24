// node test/skins.test.js : 어떤 스킨이든 글씨가 바탕과 충분히 벌어지는지 (WCAG AA 4.5:1)
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const vars = {};
const style = { setProperty: (k, v) => { vars[k] = v; }, removeProperty: (k) => { delete vars[k]; } };
const document = {
  documentElement: { style }, body: { classList: { toggle() {} } },
  getElementById: () => ({ removeAttribute() {} }),
};
const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/skins.js'), 'utf8'), { window, document });
const { PRESETS, apply, contrast, parse } = window.Skins;

function check(name, skin) {
  apply(skin);
  const bg = parse(vars['--bg']);
  for (const k of ['--muted', '--ink', '--danger-ink', '--warn-ink', '--sat-ink']) {
    const c = contrast(parse(vars[k]), bg);
    assert.ok(c >= 4.5, `${name} ${k} ${vars[k]} 대비 ${c.toFixed(2)}`);
  }
  for (const [a, b] of [['--main-text', '--main'], ['--on-text', '--on'], ['--accent-text', '--accent']]) {
    const c = contrast(parse(vars[a]), parse(vars[b]));
    assert.ok(c >= 4.5, `${name} ${a} / ${b} 대비 ${c.toFixed(2)}`);
  }
}
for (const preset of Object.keys(PRESETS)) check(preset, { preset });
// 직접 고른 색: 밝은 막대에 흰 글씨, 흐린 글씨가 아주 연한 경우
check('custom', { preset: 'strawberry', custom: { main: '#c9822e', mainText: '#ffffff', muted: '#d8c8b0', bg: '#fdf5e6', soft: '#fbecd2', text: '#5b3a1f' } });
// 고른 스킨 자체는 바꾸지 않음 (화면에 칠할 때만 보정)
const custom = { main: '#c9822e', mainText: '#ffffff' };
apply({ preset: 'green', custom });
assert.strictEqual(custom.main, '#c9822e');
assert.strictEqual(PRESETS.green.vars.muted, '#8a8372');
console.log('skins ok');
