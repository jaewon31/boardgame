// 6-4-2 (FT-UI-012) function icon set: symbol data, state looks, label ink and touch metrics.
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '../../..'), ts = require(require.resolve('typescript', { paths: [root] }));
function load(file) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, require(id) { throw Error(`Unexpected import in ${file}: ${id}`); } });
  return exports;
}
const icons = load('apps/mobile/src/design/functionIcons.ts');

test('every requested function has a symbol and a Korean name', () => {
  for (const name of ['settings', 'friends', 'chat', 'review', 'invite', 'rebuy', 'rank', 'leave', 'standUp', 'soundOn', 'soundOff', 'emoji', 'seat', 'spectate', 'approve', 'chevronLeft', 'chevronRight', 'menu', 'close'])
    assert.ok(icons.GLYPHS[name], name);
  assert.equal(icons.FUNCTION_ICONS.length, 25); // 6-5-6: + rabbit (R656-11); 7-3: + crown (host)
  for (const name of icons.FUNCTION_ICONS) {
    const g = icons.GLYPHS[name];
    assert.ok(g.fill || g.stroke, `${name} draws something`);
    for (const d of [g.fill, g.stroke].filter(Boolean)) {
      assert.match(d, /^M[-\d.\sMmLlHhVvCcQqAaZz]+$/, `${name} uses plain path commands`);
      assert.ok(!/NaN|undefined/.test(d), name);
      const nums = d.match(/-?\d+(\.\d+)?/g).map(Number);
      assert.ok(nums.every(n => n >= -24 && n <= 24), `${name} stays on the 24 grid`);
    }
    assert.ok(icons.ICON_LABELS[name], `${name} has a name`);
  }
});

test('states: green default, brighter active with a static ring, grey disabled, ruby danger (6-5-1)', () => {
  const L = icons.ICON_LOOKS;
  assert.equal(L.default.halo, null); assert.ok(L.active.halo); assert.equal(L.disabled.halo, null); assert.equal(L.danger.halo, null);
  const sat = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };
  // Not a yellow gold: the main symbol tone stays below ~60 % saturation (tokens.gold family).
  assert.ok(L.default.glyph.slice(0, 3).every(c => sat(c) < 0.55), 'lit stops are champagne, not yellow');
  assert.ok(L.disabled.glyph.every(c => sat(c) < 0.06), 'disabled symbol is grey');
  const [r, g] = [1, 3].map(i => parseInt(L.danger.body[1].slice(i, i + 2), 16));
  assert.ok(r > 120 && g < 60, 'danger face is ruby');
  assert.notEqual(L.default.body[0], L.disabled.body[0]);
  // Thin champagne border on the square face; active uses the brighter selected ring colour.
  assert.equal(L.default.edge, '#C9A75A'); assert.equal(L.danger.edge, '#C9A75A'); assert.equal(L.active.edge, '#F6E3AE');
  assert.equal(icons.iconMetrics(40).radius, 6, 'square tiles');
});

test('label ink is one flat ivory, readable (WCAG 4.5:1) on every body stop', () => {
  for (const state of ['default', 'active', 'danger']) for (const bg of icons.ICON_LOOKS[state].body)
    assert.ok(icons.contrast(icons.ICON_INK.label, bg) >= 4.5, `${state} ${bg}`);
  // Labels sit outside the active tile (captions) or on the dark pill body; disabled text stays ≥ 4.5:1.
  for (const bg of icons.ICON_LOOKS.disabled.body) assert.ok(icons.contrast(icons.ICON_INK.labelDisabled, bg) >= 4.5, bg);
  assert.ok(icons.contrast(icons.ICON_BADGE.text, icons.ICON_BADGE.fill) >= 4.5, 'badge count');
});

test('metrics: symbol scales with the tile and small tiles still get a 44 px target', () => {
  assert.deepEqual([36, 44, 56].map(s => icons.iconMetrics(s).glyph), [22, 26, 34]);
  assert.equal(icons.iconMetrics(36).slop, 4); assert.equal(icons.iconMetrics(48).slop, 0);
});
