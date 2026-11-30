// FT-UI-021: bet pill placement in stageLayout (presentation only) — the wider chip pill keeps clear of the
// community cards, the pot, the viewer's block, other seat pods and other pills, and stays on screen.
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '../../..'), ts = require(require.resolve('typescript', { paths: [root] }));
function load(file) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, require(id) { throw Error(`Unexpected import in ${file}: ${id}`); } });
  return exports;
}
const { stageLayout, BET_PILL } = load('apps/mobile/src/services/tableStage.ts');
// Same geometry as design/tableSkins.ts holdemPortrait (kept literal: that module imports image assets).
const W = 941, H = 1672, slot = (x, right) => ({ x: x / W, y: 741 / H, w: (right - x) / W, h: (853 - 741) / H });
const skin = { size: { width: W, height: H }, boardSlots: [slot(196, 293), slot(309, 406), slot(422, 519), slot(534, 631), slot(645, 745)],
  ring: [[0.11, 0.71], [0.07, 0.555], [0.07, 0.4], [0.19, 0.245], [0.5, 0.155], [0.81, 0.245], [0.93, 0.4], [0.93, 0.555], [0.89, 0.71]], bottom: [0.5, 0.815], heroBottom: 0.9 };
// Table area of the game screen: viewport minus the 48 px header and the action footer (~118 px).
const SCREENS = [[320, 568], [360, 800], [390, 844], [430, 932], [768, 1024], [1440, 900]].map(([w, h]) => [w, h - 48 - 118]);
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function pillBox(s, slot) {
  const { pod } = s, w = BET_PILL.w, h = BET_PILL.h;
  if (slot.bet === 'right') return { x: slot.x + pod.width / 2 + 2, y: slot.y - h / 2, w, h };
  if (slot.bet === 'left') return { x: slot.x - pod.width / 2 - 2 - w, y: slot.y - h / 2, w, h };
  const x = slot.betAlign === 'start' ? slot.x - pod.width / 2 : slot.betAlign === 'end' ? slot.x + pod.width / 2 - w : slot.x - w / 2;
  return { x, y: slot.bet === 'below' ? slot.y + pod.height / 2 + 2 : slot.y - pod.height / 2 - 2 - h, w, h };
}

test('bet pill constants match the rendered pill', () => {
  assert.equal(BET_PILL.h, 20); assert.ok(BET_PILL.w >= 80, 'collision width covers 2 chip columns + a 7-character amount');
  assert.equal(BET_PILL.columns, 2); assert.equal(BET_PILL.perColumn, 4);
  assert.ok(BET_PILL.chip * (42 + 11 * BET_PILL.perColumn + 2) / 100 <= BET_PILL.h, 'chip pile fits inside the pill height');
});

test('every seat count and screen: bet pills on screen and clear of cards, pot, viewer and other seats', () => {
  let checked = 0;
  for (const [w, h] of SCREENS) for (let opponents = 1; opponents <= 9; opponents++) for (const seated of [true, false]) {
    const ring = seated ? opponents : opponents + 1;
    if (ring > 10) continue;
    const s = stageLayout(w, h, skin, ring, seated);
    const board = { x: s.board.left, y: s.board.top, w: s.board.right - s.board.left, h: s.board.bottom - s.board.top };
    const pods = s.slots.map(p => ({ x: p.x - s.pod.width / 2, y: p.y - s.pod.height / 2, w: s.pod.width, h: s.pod.height }));
    const hero = seated ? (() => { const hh = s.hero.cardWidth * 1.4 + 100, hw = Math.max(s.hero.width, s.hero.cardWidth * 2.12 + 8); return { x: w / 2 - hw / 2, y: s.hero.bottom - hh, w: hw, h: hh }; })() : null;
    const pills = s.slots.map(p => pillBox(s, p));
    pills.forEach((b, i) => {
      const where = `${w}px ${ring} ring ${seated ? 'seated' : 'spectator'} slot ${i} ${s.slots[i].bet}`;
      assert.ok(b.x >= -0.5 && b.x + b.w <= w + 0.5, `on screen: ${where}`);
      assert.ok(!hit(b, board), `clear of the community cards: ${where}`);
      if (hero) assert.ok(!hit(b, hero), `clear of the viewer's block: ${where}`);
      assert.ok(!pods.some((p, j) => j !== i && hit(b, p)), `clear of other seats: ${where}`);
      assert.ok(!pills.some((p, j) => j < i && hit(b, p)), `clear of earlier pills: ${where}`);
      checked++;
    });
  }
  assert.ok(checked > 300, `checked ${checked}`);
});
