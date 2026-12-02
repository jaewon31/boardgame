// 6-4-3 (FT-UI-017) / 6-4-4 (FT-UI-023) preview tokens: gem colours, raise sheet sizing, gauge metal.
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '../../..'), ts = require(require.resolve('typescript', { paths: [root] }));
function load(file, deps = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, require(id) { if (deps[id]) return deps[id]; throw Error(`Unexpected import in ${file}: ${id}`); } });
  return exports;
}
const icons = load('apps/mobile/src/design/functionIcons.ts');
const finish = load('apps/mobile/src/design/actionFinish.ts', { './functionIcons': icons });

test('gem bodies use the requested stops, centre → edge', () => {
  assert.deepEqual([...finish.GEM_LOOKS.fold.body], ['#E64A50', '#BF293C', '#93182D', '#490C1C']);
  assert.deepEqual([...finish.GEM_LOOKS.raise.body], ['#E6CFA0', '#C5A66B', '#A88A50', '#806032']);
  // CALL reuses the 6-4-2 MetalIcon / MetalFrame deep green and gold rim (same arrays, not copies drifting apart).
  assert.equal(finish.GEM_LOOKS.call.body, icons.ICON_LOOKS.default.body);
  for (const tone of ['fold', 'call', 'raise', 'allIn']) assert.equal(finish.GEM_LOOKS[tone].rim, icons.ICON_LOOKS.default.rim, tone);
  assert.deepEqual([...finish.GEM_BODY_STOPS], [0, 0.42, 0.78, 1]);
});

test('label ink: dark flat ink on champagne, light ink elsewhere, readable on the gem centre', () => {
  assert.equal(finish.GEM_LOOKS.raise.ink.color, '#1A140A');
  const c = (tone) => icons.contrast(finish.GEM_LOOKS[tone].ink.color, finish.GEM_LOOKS[tone].body[0]);
  assert.ok(c('raise') >= 7, `raise ${c('raise')}`);
  assert.ok(c('call') >= 4.5, `call ${c('call')}`);
  // Ruby centre is bright by request: ivory ink stays above 3:1 (bold 15 px + dark shadow); recorded for the decision list.
  assert.ok(c('fold') >= 3, `fold ${c('fold')}`);
});

test('pressed state only darkens (no translate value exists to misuse)', () => {
  assert.ok(finish.GEM_PRESSED.shade > 0 && finish.GEM_PRESSED.shade < 0.5);
  assert.ok(finish.GEM_PRESSED.sheenScale > 0 && finish.GEM_PRESSED.sheenScale < 1);
  assert.equal(Object.keys(finish.GEM_PRESSED).some(k => /shift|translate|scale$/i.test(k) && k !== 'sheenScale'), false);
});

test('raise sheet height: 170 / 118 compact; rows keep 44 px touch height', () => {
  assert.equal(finish.raiseSheetHeight('bar'), 170);
  assert.equal(finish.raiseSheetHeight('bar', true), 118);
  assert.equal(finish.raiseSheetHeight('panel'), 170 + 56);
  const r = finish.RAISE_SHEET.rows;
  assert.ok(r.header >= 44 && r.preset >= 44 && r.amount >= 44);
  const rim = finish.gemRim(120, 52);
  assert.ok(rim.rim <= 2.6 && rim.rim >= 1.6 && rim.gap >= 0.8 && rim.inner >= 0.8);
});


test('v2 finish keeps the colours and confines the light crown above the label', () => {
  assert.deepEqual([...finish.GEM_BODY_STOPS_V2], [0, 0.12, 0.7, 1]);
  const crown = finish.GEM_FINISH.crown;
  assert.equal(crown[crown.length - 1][1], 0);
  assert.ok(crown[crown.length - 1][0] <= 0.3, 'crown fades out before the label (starts ≈ 17 % down)');
});

test('gaugeDock: rightmost clear column, capped at max, longest spot when nothing reaches min', () => {
  const xs = [300, 250, 200];
  // Clear: full 220 px track, rightmost column, bottom-aligned.
  let d = finish.gaugeDock({ bottom: 700, top: 50, xs, obstacles: [] });
  assert.deepEqual([d.x, d.length, d.y + d.height, d.ok], [300, 220, 700, true]);
  // A seat right above the column at x 300 → the next column that reaches 160 px wins.
  const seat = { x: 290, y: 400, w: 90, h: 120 };
  d = finish.gaugeDock({ bottom: 700, top: 50, xs, obstacles: [seat] });
  assert.equal(d.x, 200); assert.equal(d.length, 220);
  // Nothing reaches 160: the longest spot is returned, flagged not ok.
  d = finish.gaugeDock({ bottom: 700, top: 50, xs: [300], obstacles: [seat] });
  assert.deepEqual([d.x, d.length, d.ok], [300, 700 - 520 - 48, false]);
  // An obstacle straddling the bottom blocks the column completely.
  d = finish.gaugeDock({ bottom: 700, top: 50, xs: [300], obstacles: [{ x: 300, y: 680, w: 10, h: 40 }] });
  assert.equal(d.length, 0);
});
