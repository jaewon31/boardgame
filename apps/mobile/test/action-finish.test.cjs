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
const outside = load('apps/mobile/src/design/outsideGame.ts');
const finish = load('apps/mobile/src/design/actionFinish.ts', { './functionIcons': icons, './outsideGame': outside });

// 6-5-1 (FT-UI-031): reference docs/design/references/unified-button-system.png — ruby FOLD, deep-green CALL, champagne
// RAISE, amethyst ALL-IN; general / approve = the icon tiles' deep green; decline = ruby. One thin champagne border.
test('unified face colours: action tones, general green shared with the icon tiles, ruby decline', () => {
  assert.deepEqual([...finish.GEM_LOOKS.fold.body], ['#B7303A', '#A2232F', '#8A1A26', '#6C1220']);
  assert.deepEqual([...finish.GEM_LOOKS.raise.body], ['#E9D6A3', '#D9BF83', '#C6A76A', '#A98A50']);
  // General buttons and icon tiles are the same green array (no drift between button families).
  for (const tone of ['neutral', 'approve']) assert.equal(finish.GEM_LOOKS[tone].body, icons.ICON_LOOKS.default.body, tone);
  const hue = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return { r, g, b }; };
  for (const tone of ['fold', 'decline']) { const c = hue(finish.GEM_LOOKS[tone].body[1]); assert.ok(c.r > 2 * c.g && c.r > 2 * c.b, tone + ' is ruby'); }
  for (const tone of ['call', 'neutral']) { const c = hue(finish.GEM_LOOKS[tone].body[1]); assert.ok(c.g > c.r && c.g > c.b, tone + ' is green'); }
  const p = hue(finish.GEM_LOOKS.allIn.body[1]); assert.ok(p.r > p.g && p.b > p.g, 'all-in stays amethyst');
  // Thin champagne border on every dark face; the champagne face gets a lighter cream edge.
  for (const tone of ['fold', 'call', 'allIn', 'approve', 'decline', 'neutral']) assert.equal(finish.GEM_LOOKS[tone].edge, finish.FACE_EDGE, tone);
  assert.notEqual(finish.GEM_LOOKS.raise.edge, finish.FACE_EDGE);
  // Restrained gradient: top and bottom stops of a tone stay in the same family (no white crown, no black base).
  const lum = hex => icons.contrast(hex, '#000000');
  for (const [tone, look] of Object.entries(finish.GEM_LOOKS)) assert.ok(lum(look.body[0]) / lum(look.body[look.body.length - 1]) < 2.6, tone);
});

test('label ink: dark ink on champagne, light ink elsewhere, readable on every face stop', () => {
  assert.equal(finish.GEM_LOOKS.raise.ink.color, '#1E170B');
  for (const [tone, look] of Object.entries(finish.GEM_LOOKS))
    for (const bg of look.body) assert.ok(icons.contrast(look.ink.color, bg) >= 4.5, `${tone} on ${bg}: ${icons.contrast(look.ink.color, bg).toFixed(2)}`);
});

test('button face: radius 4–6, one 1 px border, pressed only darkens, selected ring, readable disabled', () => {
  const f = finish.BUTTON_FACE;
  assert.ok(f.radius >= 4 && f.radius <= 6); assert.equal(f.border, 1);
  assert.ok(f.pressed > 0 && f.pressed < 0.5);
  assert.equal(Object.keys(f).some(k => /shift|translate|scale|offset/i.test(k)), false, 'no movement value exists');
  assert.ok(f.highlight <= 0.2, 'restrained upper light (no gloss)');
  assert.equal(f.selected.width, 2);
  assert.ok(f.disabled.opacity >= 0.7 && f.disabled.opacity < 1, 'disabled dims but the label stays readable');
  assert.ok(f.disabled.alpha > 0.4 && f.disabled.alpha < 0.8, 'disabled face is greyed (lower saturation)');
});

test('raise sheet height: 170 / 118 compact; rows keep 44 px touch height', () => {
  assert.equal(finish.raiseSheetHeight('bar'), 170);
  assert.equal(finish.raiseSheetHeight('bar', true), 118);
  assert.equal(finish.raiseSheetHeight('panel'), 170 + 56);
  const r = finish.RAISE_SHEET.rows;
  assert.ok(r.header >= 44 && r.preset >= 44 && r.amount >= 44);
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

test('approved Matte action colours retain contrast for normal, pressed and disabled labels', () => {
  const expected = { fold: '#8C303E', call: '#39444F', raise: '#C4B28C', allIn: '#5B4669', disabled: '#292C30' };
  for (const [tone, fill] of Object.entries(expected)) {
    const look = finish.ACTION_MATTE[tone];
    assert.equal(look.fill, fill, tone);
    assert.ok(icons.contrast(look.ink, look.fill) >= 4.5, tone);
    assert.ok(icons.contrast(look.ink, look.pressed) >= 4.5, tone + ' pressed');
    if (tone !== 'disabled') assert.ok(icons.contrast(look.pressed, '#000000') < icons.contrast(look.fill, '#000000'), tone + ' pressed darkens');
  }
  assert.equal(finish.ACTION_SELECTION, '#DCC38F');
});
