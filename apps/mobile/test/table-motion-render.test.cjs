// 8-2 motion layer, panel highlight, hook and table wiring (display only; pointerEvents none; Reduce Motion; restore).
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const { designModules, playerPanel, tokens } = require('./design-stubs.cjs');
const root = path.resolve(__dirname, '../../..');
const jsx = (type, props) => ({ type, props: props || {} });
const clock = { now: 1000 };
function compile(file, imports = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, performance: { now: () => clock.now }, require(id) {
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
      if (id in imports) return imports[id];
      throw Error(`Unexpected import in ${file}: ${id}`);
    } });
  return exports;
}
const plain = v => JSON.parse(JSON.stringify(v));
const motion = compile('apps/mobile/src/services/tableMotion.ts');
// Animated stand-in that records what each motion asks for.
function animated() {
  const log = [];
  class Value { constructor(v) { this.v = v; } setValue(v) { this.v = v; log.push(['set', v]); } interpolate(c) { return { interpolate: c }; } }
  const anim = desc => ({ desc, start() { log.push(['start', desc]); }, stop() { log.push(['stop', desc]); } });
  return { log, Animated: { View: 'AnimatedView', Value, timing: (_v, c) => anim({ timing: c.toValue, duration: c.duration, native: c.useNativeDriver }), delay: ms => ({ delay: ms }),
    sequence: parts => anim({ sequence: parts.map(p => p.desc ?? p) }) }, Easing: { out: f => f, cubic: 'cubic', linear: 'linear', inOut: f => f, sin: 'sin' } };
}
const effects = [];
// useRef: the layer's spot cache (a Map) persists across renders as in React; other refs are per render.
const spotCache = { current: null };
const react = { memo: f => f, useRef: v => Object.prototype.toString.call(v) === '[object Map]' ? (spotCache.current ??= { current: v }) : { current: v }, useLayoutEffect: fn => effects.push(fn), useEffect: fn => effects.push(fn) };
function walk(element) {
  const nodes = [];
  const visit = node => {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(visit);
    nodes.push(node);
    if (typeof node.type === 'function') return visit(node.type(node.props));
    visit(node.props.children);
  };
  visit(element);
  return nodes;
}
const A = animated();
const layerModule = compile('apps/mobile/src/components/TableMotion.tsx', { react, 'react-native': { ...A, StyleSheet: { create: x => x }, Text: 'Text', View: 'View' },
  'react-native-svg': { __esModule: true, default: 'Svg', G: 'G', Path: 'Path' },
  './PokerChip': { ChipStack: 'ChipStack' }, '../services/tableMotion': motion, '../design/tokens': tokens });

const batch = (flights, startedAt = 1000, bets = { a: 20, b: 40 }) => ({ id: 'h1:5', handId: 'h1', startedAt, bets, flights });
const flight = (kind, playerId, from, to, delay, duration, early = false) => ({ id: `${kind}:${playerId}`, kind, playerId, amount: 40, from, to, delay, duration, early });
function geometry() {
  const calls = [];
  return { calls, seats: { a: { x: 50, y: 100 }, b: { x: 300, y: 100 } }, pot: { x: 180, y: 300 }, splash: { x: 180, y: 220 }, splashSize: 36,
    spots: bets => { calls.push(plain(bets)); return { a: { x: 80, y: 160 }, b: { x: 270, y: 160 } }; } };
}

test('layer: nothing to play → nothing drawn; with motion it is pointerEvents none and hidden from screen readers', () => {
  const { TableMotionLayer } = layerModule;
  assert.equal(TableMotionLayer({ motion: motion.EMPTY_MOTION, geometry: geometry() }), null);
  clock.now = 1000;
  const g = geometry();
  const nodes = walk(TableMotionLayer({ motion: { batches: [batch([flight('bet', 'a', 'seat', 'bet', 0, 180)])], flashes: {}, splash: null }, geometry: g }));
  const layer = nodes.find(n => n.props?.testID === 'table-motion');
  assert.equal(layer.props.pointerEvents, 'none');
  assert.equal(layer.props.accessibilityElementsHidden, true);
  assert.equal(layer.props.importantForAccessibility, 'no-hide-descendants');
  assert.equal(layer.props['aria-hidden'], true);
  const chips = nodes.filter(n => n.props?.testID === 'chip-flight');
  assert.equal(chips.length, 1);
  assert.equal(chips[0].props.pointerEvents, 'none');
  const stack = nodes.find(n => n.type === 'ChipStack');
  assert.deepEqual([stack.props.maxColumns, stack.props.maxPerColumn, stack.props.label], [1, 3, false], 'one column of at most 3 chips, whatever the amount');
});

test('flights start from the geometry (seat → bet spot → pot → seat), spots once per batch, ended / off-table flights are not drawn', () => {
  const { TableMotionLayer } = layerModule;
  spotCache.current = null;
  const g = geometry();
  const b = batch([flight('bet', 'a', 'seat', 'bet', 0, 180), flight('collect', 'b', 'bet', 'pot', 180, 220, true), flight('award', 'a', 'pot', 'seat', 400, 320), flight('award', 'zz', 'pot', 'seat', 400, 320)]);
  const draw = now => { clock.now = now; return walk(TableMotionLayer({ motion: { batches: [b], flashes: {}, splash: null }, geometry: g })).filter(n => n.props?.testID === 'chip-flight'); };
  const at = draw(1000);
  assert.deepEqual(at.map(n => [n.props.dataSet.motion, n.props.style[1].left + 7, n.props.style[1].top + 7]), [['bet', 50, 100], ['collect', 270, 160], ['award', 180, 300]],
    'the unknown seat zz gets no flight (no guessed position)');
  draw(1100); draw(1300);
  assert.equal(g.calls.length, 1, 'bet spots computed once for the batch, not on every re-render');
  assert.deepEqual(g.calls[0], { a: 20, b: 40 });
  assert.deepEqual(draw(1500).map(n => n.props.dataSet.motion), ['award'], 'bet (ended 180) and collect (ended 400) are gone');
  assert.equal(draw(1721).length, 0, 'after 720 ms nothing is left');
});

test('a flight runs on the native driver for its remaining time; a delayed one waits hidden (or at its spot when early)', () => {
  const { TableMotionLayer } = layerModule;
  clock.now = 1000; effects.length = 0; A.log.length = 0;
  walk(TableMotionLayer({ motion: { batches: [batch([flight('bet', 'a', 'seat', 'bet', 0, 180), flight('collect', 'b', 'bet', 'pot', 180, 220, true), flight('award', 'a', 'pot', 'seat', 400, 320)])], flashes: {}, splash: null }, geometry: geometry() }));
  effects.forEach(fn => fn());
  const starts = A.log.filter(x => x[0] === 'start').map(x => plain(x[1]));
  assert.deepEqual(starts[0], { timing: 1, duration: 180, native: true });
  assert.deepEqual(starts[1], { sequence: [{ delay: 180 }, { timing: 0, duration: 0, native: true }, { timing: 1, duration: 220, native: true }] });
  assert.deepEqual(starts[2], { sequence: [{ delay: 400 }, { timing: 0, duration: 0, native: true }, { timing: 1, duration: 320, native: true }] });
  assert.deepEqual(A.log.filter(x => x[0] === 'set').map(x => x[1]), [0, 0, -1], 'early collect waits visible (0); the award waits hidden (−1)');
  // Remount half-way (re-render, layout change): continues from where it is, never restarts.
  clock.now = 1090; effects.length = 0; A.log.length = 0;
  walk(TableMotionLayer({ motion: { batches: [batch([flight('bet', 'a', 'seat', 'bet', 0, 180)])], flashes: {}, splash: null }, geometry: geometry() }));
  effects.forEach(fn => fn());
  assert.deepEqual(A.log.map(plain), [['set', 0.5], ['start', { timing: 1, duration: 90, native: true }]]);
});

test('ALL IN splash (8-2 R1, AN82-03 + final wordmark): centred over the felt, 1,000 ms (in 150 · hold 650 · out 200), heavy drawn lavender letters with a purple halo; pointerEvents none', () => {
  const { TableMotionLayer, ALL_IN_INK, ALL_IN_MARK } = layerModule;
  clock.now = 1000; effects.length = 0; A.log.length = 0;
  const nodes = walk(TableMotionLayer({ motion: { batches: [], flashes: {}, splash: { id: 's', playerId: 'a', startedAt: 1000, durationMs: 1000 } }, geometry: geometry() }));
  const s = nodes.find(n => n.props?.testID === 'allin-splash');
  assert.equal(s.props.pointerEvents, 'none');
  assert.equal(s.props.style[1].left + s.props.style[1].width / 2, 180);
  // Final wordmark: drawn SVG letters, not UI text (no font, no CDN, react-native-svg already in the app).
  assert.ok(!nodes.some(n => n.type === 'Text'), 'no UI-font text in the splash');
  const mark = nodes.find(n => n.props?.testID === 'allin-mark');
  assert.equal(mark.type, 'Svg'); assert.equal(mark.props.pointerEvents, 'none');
  assert.ok(nodes.some(n => n.type === 'View' && [n.props?.children].flat().includes(mark)), 'inside a View, so on web it paints above the absolute capsule (a bare <svg> would sit under it)');
  assert.ok(Math.abs(mark.props.width - 36 * 3.8 * (ALL_IN_MARK.width + 24) / ALL_IN_MARK.width) < 1e-6, 'sized from the splash size, inside the capsule');
  assert.ok(mark.props.width < 36 * 4.75, 'narrower than the capsule');
  const paths = nodes.filter(n => n.type === 'Path');
  assert.equal(paths.length, 3, 'two halo strokes under one fill');
  assert.ok(paths.every(p => p.props.d === ALL_IN_MARK.d));
  assert.equal(paths[2].props.fill, '#EEE2FA', 'light lavender letters'); assert.equal(paths[2].props.stroke, undefined, 'no outline on the letters');
  assert.ok(paths.slice(0, 2).every(p => p.props.stroke === ALL_IN_INK.glow && p.props.fill === 'none' && p.props.strokeOpacity <= 0.4), 'soft purple halo underneath');
  assert.equal((ALL_IN_MARK.d.match(/M/g) || []).length, 6, 'A, its counter, L, L, I, N');
  assert.ok(!/[a-z]/.test(ALL_IN_MARK.d.replace(/[MLHVZ0-9 .-]/g, '')), 'straight segments only: upright, angular');
  const plate = Object.assign({}, ...[nodes.find(n => n.props?.testID === 'allin-plate').props.style].flat());
  assert.equal(plate.backgroundColor, ALL_IN_INK.plate, 'a quiet dark capsule behind the letters'); assert.equal(plate.borderWidth, undefined, 'no outline'); assert.equal(ALL_IN_INK.glow, 'rgba(160,96,204,0.7)', 'soft amethyst halo (ALL-IN button family)');
  assert.deepEqual(plain(s.props.style[1].opacity.interpolate), { inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 1, 1, 0] }, 'in 150 · hold 650 · out 200 ms');
  effects.forEach(fn => fn());
  assert.deepEqual(plain(A.log.find(x => x[0] === 'start')[1]), { timing: 1, duration: 1000, native: true });
  clock.now = 2001;
  assert.equal(TableMotionLayer({ motion: { batches: [], flashes: {}, splash: { id: 's', playerId: 'a', startedAt: 1000, durationMs: 1000 } }, geometry: geometry() }), null, 'ended → gone');
});

test('panel highlight: all-in purple rim + halo / rebuy light, in the panel footprint, pointerEvents none; none without a flash', () => {
  const B = animated(); effects.length = 0;
  const inert = class { constructor(v) { this.v = v; } setValue(v) { this.v = v; } interpolate(c) { return c; } };
  const { PlayerPanel, FLASH_INK } = compile('apps/mobile/src/components/PlayerPanel.tsx', {
    react: { memo: f => f, useEffect: fn => effects.push(fn), useRef: v => ({ current: v }), useSyncExternalStore: (_s, get) => get() },
    'react-native': { StyleSheet: { create: x => x, absoluteFill: {} }, Platform: { OS: 'android', select: o => o.android ?? o.default }, Text: 'Text', View: 'View',
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) }, Animated: { ...B.Animated, Value: inert, loop: () => ({ start() {}, stop() {} }) }, Easing: B.Easing },
    'react-native-svg': { default: 'Svg', Circle: 'Circle', G: 'G', Path: 'Path' }, './PokerCards': { CardFace: 'CardFace', useReducedMotion: () => false },
    './AnimalAvatar': { AnimalAvatar: 'AnimalAvatar' }, '../services/playerPanel': playerPanel, '../design/tokens': tokens, '../services/tableMotion': motion });
  const metrics = playerPanel.panelMetrics(360);
  const draw = flash => walk(PlayerPanel({ name: 'A', stack: '1,000', metrics, state: { allIn: true }, animal: 'cat', flash }));
  assert.ok(!draw(null).some(n => /^panel-flash/.test(n.props?.testID ?? '')));
  clock.now = 1000;
  const all = draw({ id: 'f', playerId: 'a', kind: 'allIn', startedAt: 1000, durationMs: 1000 });
  const fx = all.find(n => n.props?.testID === 'panel-flash-allIn');
  assert.equal(fx.props.pointerEvents, 'none');
  assert.ok(walk(fx).some(n => n.props?.style?.[0]?.borderColor === FLASH_INK.rim), 'amethyst rim');
  assert.ok(all.some(n => n.props?.testID === 'status-allin'), 'the ALL-IN status pill stays');
  const rebuy = draw({ id: 'r', playerId: 'a', kind: 'rebuy', startedAt: 1000, durationMs: 250 });
  assert.ok(rebuy.some(n => n.props?.testID === 'panel-flash-rebuy'));
  effects.forEach(fn => fn());
  assert.ok(B.log.some(x => x[0] === 'start' && x[1].duration === 250 && x[1].native), 'rebuy light runs 250 ms on the native driver');
  assert.ok(B.log.some(x => x[0] === 'start' && x[1].duration === 1000), 'all-in highlight runs 1,000 ms (8-2 R1)');
  assert.deepEqual(plain(fx.props.style[1]?.opacity ?? fx.props.style.opacity), { inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 1, 1, 0] }, 'same keyframes as the splash');
});

test('hook: same snapshot → same state; hidden page / disconnect → nothing, then a silent restore; Reduce Motion → no motion', () => {
  const env = { visible: true, reduced: false };
  const ref = { current: null };
  const { useTableMotion } = compile('apps/mobile/src/hooks/useTableMotion.ts', { react: { useRef: () => ref, useLayoutEffect: fn => fn() }, '../services/tableMotion': motion,
    './useReducedMotion': { useReducedMotion: () => env.reduced }, '../components/PlayerPanel': { usePageVisible: () => env.visible } });
  const hp = (id, stack, roundBet, totalBet) => ({ id, nickname: id, stack, roundBet, totalBet, folded: false, allIn: stack === 0 });
  const room = (revision, players, id = 'h1') => ({ code: 'R', players: [], holdem: { id, number: 1, revision, street: 'preflop', players, pots: [], refunds: [], payouts: [] } });
  const r0 = { code: 'R', players: [] };
  assert.equal(useTableMotion(r0, true), motion.EMPTY_MOTION, 'waiting room first: restore');
  const r1 = room(0, [hp('a', 990, 10, 10), hp('b', 980, 20, 20)]);
  clock.now = 2000;
  const s1 = useTableMotion(r1, true);
  assert.equal(s1.batches.length, 1, 'the first hand after the waiting room: blinds move');
  assert.equal(useTableMotion(r1, true), s1, 're-render with the same snapshot: unchanged');
  env.reduced = true;
  const r2 = room(1, [hp('a', 0, 1000, 1000), hp('b', 980, 20, 20)]);
  assert.equal(useTableMotion(r2, true), motion.EMPTY_MOTION, 'Reduce Motion: nothing plays');
  env.reduced = false;
  env.visible = false;
  assert.equal(useTableMotion(r2, true), motion.EMPTY_MOTION, 'hidden page: everything stops');
  env.visible = true;
  const r3 = room(2, [hp('a', 0, 1000, 1000), hp('b', 0, 1000, 1000)]);
  assert.equal(useTableMotion(r3, true), motion.EMPTY_MOTION, 'first snapshot after returning: silent (no past motion)');
  const r4 = room(3, [hp('a', 0, 1000, 1000), hp('b', 0, 1000, 1000)], 'h1');
  assert.equal(useTableMotion(r4, false), motion.EMPTY_MOTION, 'disconnected: nothing');
});

// The table passes its own geometry: every hand player's seat, the viewer's panel, the POT pill and the bet placement.
test('table wiring: the layer gets seat / hero / pot points and the same bet spots the table draws; no layer without motion', () => {
  const native = { View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Image: 'Image', Platform: { OS: 'web' }, StyleSheet: { create: x => x, absoluteFill: {} } };
  const handStatus = compile('apps/mobile/src/services/handStatus.ts');
  const participation = compile('apps/mobile/src/services/participation.ts');
  const layout = compile('apps/mobile/src/services/tableLayout.ts');
  let captured = null;
  const { PokerTable } = compile('apps/mobile/src/components/PokerTable.tsx', { ...designModules, 'react-native': native, './PokerCards': { PlayingCard: 'PlayingCard' }, './PokerChip': { ChipStack: 'ChipStack' },
    '../services/betting': { chipLabel: v => String(v) }, '../services/participation': participation, '../services/tableLayout': layout,
    './TableSeat': { TableSeat: 'TableSeat', seatInfo: () => ({}) }, '../services/handStatus': handStatus, '../services/social': compile('apps/mobile/src/services/social.ts'),
    './Reactions': { ReactionLayer: 'ReactionLayer', ReactionPicker: 'ReactionPicker' }, './GameInformation': require('./game-information-harness.cjs').components,
    '../services/gameInformation': require('./game-information-harness.cjs').info, '../services/showReserve': designModules['../services/showReserve'], '../services/uiSound': require('../src/services/uiSound.ts'),
    '../design/MetalIcon': { MetalGlyph: 'MetalGlyph' }, './TableMotion': { TableMotionLayer: props => { captured = props; return null; } } });
  const hp = (id, extra = {}) => ({ id, nickname: id, stack: 900, roundBet: 0, totalBet: 0, folded: false, allIn: false, cards: null, revealed: false, ...extra });
  const room = { code: 'R', game: 'holdem', hostId: 'a', seatCount: 10, seatRequests: [], rebuyRequests: [], settings: { turnSeconds: 30 },
    players: ['a', 'b', 'c'].map((id, i) => ({ id, nickname: id, connected: true, seat: i * 3, stack: 900 })), handSeats: { a: 0, b: 3, c: 6 },
    holdem: { id: 'h1', number: 1, street: 'preflop', pot: 60, board: [], actorId: 'c', bigBlind: 20, smallBlind: 10, payouts: [], refunds: [], pots: [], canReveal: false,
      players: [hp('a', { roundBet: 10, totalBet: 10 }), hp('b', { roundBet: 20, totalBet: 20 }), hp('c', { roundBet: 0 })] } };
  const nodes = walk(PokerTable({ room, playerId: 'a', seconds: 9, connected: true, width: 390, height: 640, onPickSeat() {} }));
  assert.equal(captured, null, 'no motion prop → no layer');
  const m = { batches: [], flashes: { b: { id: 'x', playerId: 'b', kind: 'allIn', startedAt: 0, durationMs: 550 } }, splash: null };
  const drawn = walk(PokerTable({ room, playerId: 'a', seconds: 9, connected: true, width: 390, height: 640, onPickSeat() {}, motion: m }));
  assert.ok(captured, 'layer drawn with motion');
  const g = captured.geometry;
  assert.deepEqual(plain(Object.keys(g.seats).sort()), ['a', 'b', 'c'], 'every hand player, the viewer included');
  assert.ok(g.pot.x === 195 && g.pot.y > 0 && g.splash.y < g.pot.y, 'pot pill centre; splash above the board');
  // The bet spots for the current bets are where the table draws its pills.
  const spots = g.spots({ a: 10, b: 20 });
  void nodes;
  // TableBets: <View style={[betSpot, { left: box.x, top: box.y + (box.h − variant.h) / 2 }]}><BetPill …/></View>.
  const holders = drawn.filter(n => n.type === 'View' && /^(seat|hero)-bet$/.test(n.props?.children?.props?.testID ?? ''));
  assert.equal(holders.length, 2, 'b on its seat, a (viewer) above its cards');
  for (const h of holders) {
    const id = h.props.children.props.testID === 'hero-bet' ? 'a' : 'b', { left, top } = h.props.style[1], vh = h.props.children.props.variant.h;
    assert.ok(Math.abs(spots[id].y - (top + vh / 2)) < 0.01, `${id}: spot at the pill's vertical centre`);
    assert.ok(spots[id].x > left && spots[id].x < left + 120, `${id}: spot inside the pill`);
  }
  // The all-in flash reaches that seat's panel.
  assert.ok(drawn.some(n => n.props?.flash?.kind === 'allIn' && n.props.name === 'b'), "b's panel gets its highlight");
});
