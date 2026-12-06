// 6-5-6 (FT-UI-028) final unification: approved Matte fallback faces, one selection colour, and a selection ring that
// focus never draws (R656-02 / R656-14). The raise sheet keeps its bottom spot (user decision 2026-12-06).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const { gemSurface, metal, actionFinish } = require('./design-stubs.cjs');
const root = path.resolve(__dirname, '../../..');
function load(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require(id) { if (id in imports) return imports[id]; throw Error(`Unexpected import: ${id}`); } });
  return exports;
}
const outside = load('apps/mobile/src/design/outsideGame.ts');
/** Every element of a jsx tree (functions are not expanded: GemSurface's faces are recognised by type / testID). */
const nodes = tree => { const out = []; const walk = n => { if (n == null || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(walk); out.push(n); walk(n.props?.children); }; walk(tree); return out; };

test('R656-14: a button without matte / actionMatte draws the approved face, never the 6-5-1 gem face', () => {
  for (const [tone, expect] of Object.entries({ neutral: 'normal', approve: 'primary', decline: 'danger' })) {
    const all = nodes(gemSurface.GemSurface({ tone, children: null }));
    const face = all.find(n => n.props?.testID === 'matte-face');
    assert.ok(face, `${tone}: matte face`);
    assert.ok(!all.some(n => n.type === gemSurface.GemFace), `${tone}: no 6-5-1 gem face`);
    assert.equal(JSON.stringify(face.props.style[1]), JSON.stringify(outside.matteFace(expect, false, false, false)), `${tone} → ${expect}`);
  }
  for (const tone of ['fold', 'call', 'raise', 'allIn']) {
    const all = nodes(gemSurface.GemSurface({ tone, children: null }));
    const face = all.find(n => n.type === gemSurface.ActionMatteFace);
    assert.equal(face?.props.tone, tone, `${tone}: action Matte face of the same role`);
  }
  assert.equal(JSON.stringify(gemSurface.TONE_FALLBACK.neutral), JSON.stringify({ matte: "normal" }));
});

test('R656-02: focus never draws the selection ring; only selected does (focus = the web :focus-visible outline)', () => {
  const idle = nodes(gemSurface.GemSurface({ tone: 'call', actionMatte: 'call', children: null })).find(n => n.type === gemSurface.ActionMatteFace);
  assert.equal(idle.props.selected, false);
  const chosen = nodes(gemSurface.GemSurface({ tone: 'call', actionMatte: 'call', selected: true, children: null })).find(n => n.type === gemSurface.ActionMatteFace);
  assert.equal(chosen.props.selected, true);
  // The surface keeps no focus state of its own: a caller's onFocus is passed through untouched (or absent).
  const pressable = gemSurface.GemSurface({ tone: 'neutral', matte: 'normal', children: null });
  assert.equal(pressable.props.onFocus, undefined);
  const onFocus = () => {};
  assert.equal(gemSurface.GemSurface({ tone: 'neutral', matte: 'normal', onFocus, children: null }).props.onFocus, onFocus);
  const css = fs.readFileSync(path.join(root, 'apps/mobile/src/services/useWebLayout.web.ts'), 'utf8');
  for (const role of ['button', 'tab', 'switch', 'radio', 'slider']) assert.match(css, new RegExp(`\\[role="${role}"\\]:focus-visible`), `${role} keeps a keyboard outline`);
});

test('R656-14: one selection colour; the idle secondary outline and the selected ring come from matteFace', () => {
  assert.equal(actionFinish.ACTION_SELECTION, outside.outsideGame.selection);
  const ring = outside.matteFace('normal', false, true, false);
  assert.equal(ring.borderColor, outside.outsideGame.selection);
  assert.equal(ring.borderWidth, 2);
  const secondary = outside.matteFace('secondary', false, false, false);
  assert.equal(secondary.borderWidth, 1); assert.equal(secondary.borderColor, outside.outsideGame.secondaryEdge);
  assert.equal(outside.matteFace('secondary', true, false, false).borderColor, 'transparent', 'disabled secondary has no outline');
  assert.equal(outside.matteFace('normal', false, false, false).borderColor, 'transparent');
});

test('R656-14: metal icon / label buttons fall back to the D-plan face; the 6-4-2 frame only on explicit preview opt-in', () => {
  const has = (tree, id) => nodes(tree).some(n => n.props?.testID === id);
  assert.ok(has(metal.MetalIconButton({ icon: 'menu', label: '메뉴', onPress() {} }), 'matte-face'));
  assert.ok(has(metal.MetalLabelButton({ icon: 'leave', title: '나가기', danger: true, onPress() {} }), 'matte-face'));
  assert.ok(!has(metal.MetalIconButton({ icon: 'menu', label: '메뉴', legacyMetal: true, onPress() {} }), 'matte-face'));
});
