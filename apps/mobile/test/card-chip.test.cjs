// Card & chip preview components (not wired into the game): pure chip breakdown, classic card faces, chip piles.
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '../../..'), ts = require(require.resolve('typescript', { paths: [root] }));
const jsx = (type, props) => ({ type, props: props || {} });
function load(file, imports) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require(id) { if (id in imports) return imports[id]; throw Error(`Unexpected import in ${file}: ${id}`); } });
  return exports;
}
const svg = { __esModule: true, default: 'Svg', Circle: 'Circle', Defs: 'Defs', G: 'G', Path: 'Path', Pattern: 'Pattern', Rect: 'Rect', Text: 'SvgText' };
const base = { 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' }, react: { memo: f => f, useId: () => ':r1:' }, 'react-native': { Platform: { OS: 'android' } }, 'react-native-svg': svg };
const chipStack = load('apps/mobile/src/services/chipStack.ts', {});
const tokens = { fontStacks: { sans: 'sans' }, nativeFontFamily: { bold: 'TMInter-Bold' } };
/** Expand function components and collect host nodes. */
function nodes(tree) {
  const out = []; (function walk(n) { if (!n) return; if (Array.isArray(n)) return n.forEach(walk); if (typeof n !== 'object') return;
    if (typeof n.type === 'function') return walk(n.type(n.props)); out.push(n); walk(n.props?.children); })(tree);
  return out;
}

test('chip breakdown is exact, largest first, and never invents chips', () => {
  const { chipBreakdown, CHIP_VALUES } = chipStack;
  for (const amount of [0, 1, 4, 20, 45, 150, 1240, 12500, 98765, 100000, 123457, 999999]) {
    const parts = chipBreakdown(amount);
    assert.equal(parts.reduce((sum, p) => sum + p.value * p.count, 0), amount, `sum ${amount}`);
    const values = parts.map(p => p.value).join(); assert.equal(values, [...parts.map(p => p.value)].sort((a, b) => b - a).join());
    assert.ok(parts.every(p => CHIP_VALUES.includes(p.value) && p.count > 0));
  }
  for (const bad of [-5, NaN, Infinity]) assert.equal(chipBreakdown(bad).length, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(chipBreakdown(98765))).map(p => `${p.value}x${p.count}`), ['50000x1', '10000x4', '5000x1', '1000x3', '500x1', '100x2', '25x2', '5x3']);
});

test('pile columns are capped for drawing but keep the real counts', () => {
  const { stackColumns, chipValueLabel } = chipStack;
  const cols = JSON.parse(JSON.stringify(stackColumns(98765)));
  assert.deepEqual(cols, [{ value: 50000, count: 1, shown: 1 }, { value: 10000, count: 4, shown: 4 }, { value: 5000, count: 1, shown: 1 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(stackColumns(2000, { maxPerColumn: 1 }))), [{ value: 1000, count: 2, shown: 1 }]);
  assert.equal(stackColumns(0).length, 0);
  assert.deepEqual([1, 25, 100, 1000, 5000, 50000].map(chipValueLabel), ['1', '25', '100', '1K', '5K', '50K']);
});

test('classic cards: ivory face, upright corner index, red/black suits, plain navy back', () => {
  const { ClassicCardArtwork, rankLabel, cardInk } = load('apps/mobile/src/components/ClassicCard.tsx', base);
  for (const suit of ['s', 'h', 'd', 'c']) for (let rank = 2; rank <= 14; rank++) {
    const card = `${rank}${suit}`, all = nodes(ClassicCardArtwork({ card, width: 44 }));
    const root = all[0];
    assert.equal(root.type, 'Svg'); assert.equal(root.props.height, 44 * 1.4); assert.equal(root.props.viewBox, '0 0 100 140');
    const text = all.filter(n => n.type === 'SvgText');
    assert.equal(text.length, 1); assert.equal(text[0].props.children, rankLabel(card));
    const red = suit === 'h' || suit === 'd';
    assert.equal(text[0].props.fill, red ? cardInk.red : cardInk.black);
    assert.ok(all.some(n => n.type === 'Rect' && n.props.fill === cardInk.face), 'ivory face');
    assert.ok(!all.some(n => n.type === 'G' && /rotate|skew/.test(n.props.transform ?? '')), 'drawn upright, no perspective');
  }
  for (const props of [{ back: true, card: '14s' }, {}]) {
    const all = nodes(ClassicCardArtwork({ ...props, width: 30 }));
    // 2026-11-30: no lattice, emblem or gradient; only the thin ivory border around a navy field.
    assert.deepEqual(all.map(n => n.type).join(), 'Svg,G,Rect,Rect');
    assert.ok(all.some(n => n.type === 'Rect' && n.props.fill === cardInk.face));
    assert.ok(all.some(n => n.type === 'Rect' && n.props.fill === cardInk.back));
    assert.ok(!all.some(n => n.type === 'SvgText'), 'back never shows a rank');
  }
});

test('adopted face = round 2 tuning + bolder index; round 1 kept for comparison', () => {
  const m = load('apps/mobile/src/components/ClassicCard.tsx', base);
  const { faceRound1: r1, faceTuned: t, faceTunedBold: b, faceAdopted } = m;
  assert.equal(faceAdopted, b); assert.equal(m.ClassicCardArtworkTunedBold, m.ClassicCardArtwork);
  assert.ok(t.indexX > r1.indexX && t.indexY > r1.indexY && t.pipY > r1.pipY, 'index moved away from the corner');
  assert.ok(t.bigX + t.bigSize / 2 <= 100 - 9 && t.bigY + t.bigSize / 2 <= 140 - 12, 'large suit keeps a margin to the edges');
  assert.ok(t.bigX - t.bigSize / 2 - (t.indexX + t.pipSize / 2) >= 4, 'large suit clears the small suit');
  assert.equal(JSON.stringify({ ...b, stroke: 0 }), JSON.stringify({ ...t, stroke: 0 })); assert.ok(b.stroke > t.stroke);
  for (const [Art, spec] of [[m.ClassicCardArtworkRound1, r1], [m.ClassicCardArtwork, b]]) for (const card of ['14s', '10h', '12d']) {
    const all = nodes(Art({ card, width: 24 })), text = all.find(n => n.type === 'SvgText');
    assert.equal(all[0].props.height, 24 * 1.4); assert.equal(text.props.strokeWidth, spec.stroke);
    assert.equal(text.props.x, card.startsWith('10') ? spec.tenX : spec.indexX);
  }
});

test('chips: one svg per pile, bounded nodes, labels only when large enough', () => {
  const { PokerChip, ChipStack, chipTones, CHIP_LABEL_MIN, CHIP_STACK_LABEL_MIN } = load('apps/mobile/src/components/PokerChip.tsx', { ...base, '../services/chipStack': chipStack, '../design/tokens': tokens });
  for (const value of chipStack.CHIP_VALUES) assert.ok(chipTones[value], `tone ${value}`);
  assert.equal(new Set(Object.values(chipTones).map(t => t.body)).size, chipStack.CHIP_VALUES.length, 'distinct body colours');
  assert.equal(nodes(PokerChip({ value: 1000, size: CHIP_LABEL_MIN - 1 })).filter(n => n.type === 'SvgText').length, 0);
  assert.equal(nodes(PokerChip({ value: 1000, size: CHIP_LABEL_MIN })).find(n => n.type === 'SvgText').props.children, '1K');
  assert.equal(ChipStack({ amount: 0, chipSize: 30 }), null);
  const pile = nodes(ChipStack({ amount: 999999, chipSize: 24 }));
  assert.equal(pile.filter(n => n.type === 'Svg').length, 1);
  assert.ok(pile.length < 200, `nodes ${pile.length}`);
  assert.equal(pile.filter(n => n.type === 'SvgText').length, 0, 'small pile has no foreshortened label');
  assert.equal(nodes(ChipStack({ amount: 500, chipSize: CHIP_STACK_LABEL_MIN })).filter(n => n.type === 'SvgText').length, 1);
});
