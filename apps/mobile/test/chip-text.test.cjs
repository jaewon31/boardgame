const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
// FT-BUG-027 (R711-03): exact net chip totals on screen (today's results, friend statistics).
const root = path.resolve(__dirname, '../../..');
const jsx = (type, props) => ({ type, props: props || {} });
function compile(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, BigInt, Number, require(id) {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (id in imports) return imports[id];
    // 8-1: the real UI click service (off unless configured: a press only runs the caller's handler).
    if (id === '../services/uiSound') return require('../src/services/uiSound.ts');
    throw Error(`Unexpected import: ${id}`);
  } });
  return exports;
}
const totals = compile('packages/shared/src/chipTotals.ts');
const review = compile('apps/mobile/src/services/handReview.ts', { '@boardgame/shared': { evaluate: () => ({ score: 0, name: '' }) } });
const chipText = compile('apps/mobile/src/services/chipText.ts', { './handReview': review });
const MAX = BigInt(Number.MAX_SAFE_INTEGER);

test('within the safe range the text is exactly the previous number formatting', () => {
  for (const v of [1, -1, 1234, -98765, 9_007_199_254_740_991, -9_007_199_254_740_991]) {
    assert.equal(chipText.signedChips(BigInt(v)), review.signed(v, x => x.toLocaleString()));
    assert.equal(chipText.signedChips(BigInt(v), ''), (v > 0 ? '+' : '−') + Math.abs(v).toLocaleString(), 'friend statistics form');
  }
  assert.equal(chipText.signedChips(0n), review.signed(0, x => x.toLocaleString()), 'results: ±0');
  assert.equal(chipText.signedChips(0n, ''), (0).toLocaleString(), 'friend statistics: 0 without a sign');
});

test('beyond the safe range every digit is kept (never rounded), both signs', () => {
  assert.equal(chipText.signedChips(MAX + 1n), '+9,007,199,254,740,992');
  assert.equal(chipText.signedChips(-MAX - 2n), '−9,007,199,254,740,993');
  assert.equal(chipText.signedChips(9_099_999_999_909_000n, ''), '+9,099,999,999,909,000');
  assert.equal(chipText.chipSign(-MAX - 2n), -1); assert.equal(chipText.chipSign(0n), 0);
});

test('ranking compares exact totals: values a JS number would merge stay ordered', () => {
  const rows = [{ name: 'low', netChipsText: (MAX + 1n).toString() }, { name: 'high', netChipsText: (MAX + 2n).toString() }, { name: 'num', netChips: 5 }, { name: 'neg', netChipsText: (-MAX - 9n).toString() }];
  assert.equal(Number(MAX + 1n), Number(MAX + 2n), 'as numbers they would tie');
  const sorted = rows.map(r => ({ ...r, exact: totals.exactNetChips(r) })).sort((a, b) => chipText.byChipsDescending(a.exact, b.exact)).map(r => r.name);
  assert.deepEqual(sorted, ['high', 'low', 'num', 'neg']);
  assert.equal(totals.exactNetChips({ netChips: 12 }), 12n, 'older servers (number only) still work');
});
