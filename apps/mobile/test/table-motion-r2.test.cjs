// 8-2 R2 (user approved, independent UX reviews): UX-M1 pot sound with the payout, UX-M2 no bet pills after the hand,
// UX82-01 status pill above the all-in light, UX-R2 no blink between consecutive all-ins, UX-R3 splash clear of the
// all-in equity line. `R2_SRC=<another apps/mobile/src>` runs these against that tree (before/after evidence).
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const { designModules, playerPanel, tokens } = require('./design-stubs.cjs');
const root = path.resolve(__dirname, '../../..');
const SRC = process.env.R2_SRC || path.join(root, 'apps/mobile/src');
const at = rel => path.join(SRC, rel);
const jsx = (type, props) => ({ type, props: props || {} });
const clock = { now: 0 };
function compile(file, imports = {}) {
  const exports = {}, full = file.startsWith('apps/mobile/src/') ? at(file.slice('apps/mobile/src/'.length)) : path.join(root, file);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(full, 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, performance: { now: () => clock.now }, require(id) {
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
      if (id in imports) return imports[id];
      throw Error(`Unexpected import in ${file}: ${id}`);
    } });
  return exports;
}
const plain = v => JSON.parse(JSON.stringify(v));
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
const M = compile('apps/mobile/src/services/tableMotion.ts');
const S = require(at('services/audioScheduler.ts'));
const { SoundEvents } = require(at('services/soundEvents.ts'));

// ── fixtures ──
const hp = (id, stack, roundBet, totalBet, extra = {}) => ({ id, nickname: id, stack, roundBet, totalBet, folded: false, allIn: false, cards: null, revealed: false, ...extra });
const BOARD5 = ['2c', '7d', '9h', 'Js', 'Kd'];
const hand = (street, players, extra = {}) => ({ id: 'h1', number: 1, revision: { preflop: 1, flop: 2, turn: 3, river: 4, complete: 5 }[street] ?? 1, street, board: street === 'complete' || street === 'river' ? BOARD5 : [],
  players, bigBlind: 20, smallBlind: 10, pot: 0, actorId: null, payouts: [], refunds: [], pots: [], ...extra });
const room = h => ({ code: 'R', players: h ? h.players.map(p => ({ id: p.id, paidIn: 1000, seat: 0 })) : [], settings: { startingChips: 1000 }, holdem: h });

// Scheduler with a controllable clock and stub players; plays are recorded with the clock time.
function scheduler() {
  const t = { now: 0 }, plays = [], ends = {}, players = {}, paused = {};
  const player = sound => players[sound] ??= { isLoaded: true, get currentStatus() { return { isLoaded: true }; }, volume: 0, pause() { paused[sound] = (paused[sound] ?? 0) + 1; }, seekTo: () => Promise.resolve(), play() { plays.push([sound, t.now]); } };
  const s = new S.AudioScheduler({ player, gain: () => 0.5, onEnd: (sound, done) => { ends[sound] = done; return () => {}; }, error() {}, trace() {} }, () => t.now);
  s.setEnabled(true);
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  const step = async (to, every = 16) => { while (t.now < to) { t.now = Math.min(to, t.now + every); s.tick(); await flush(); } };
  return { s, t, plays, ends, paused, flush, step, names: () => plays.map(p => p[0]) };
}
const pot = (handId = 'h1') => ({ id: `${handId}:5:potCollect`, sound: 'potCollect', waitFor: 'payout' });

// ── UX-M1: pot sound with the payout ──
test('UX-M1 sound events: the pot cue of a settled hand waits for the payout (one per hand)', () => {
  const ev = new SoundEvents();
  ev.update(hand('river', [hp('a', 900, 0, 100), hp('b', 900, 0, 100)]), 'a', true, 0);
  const done = hand('complete', [hp('a', 1100, 0, 100), hp('b', 900, 0, 100)], { payouts: [{ playerId: 'a', amount: 200 }] });
  const cues = ev.update(done, 'a', true, 0);
  const p = cues.filter(c => c.sound === 'potCollect');
  assert.equal(p.length, 1);
  assert.equal(p[0].waitFor, 'payout', 'held until the table payout starts');
  assert.deepEqual(cues.map(c => c.sound).filter(x => x === 'potCollect' || x === 'victory'), ['potCollect', 'victory'], 'order kept: pot, then victory');
  assert.equal(ev.update(done, 'a', true, 0).filter(c => c.sound === 'potCollect').length, 0, 'the same snapshot again: no second pot cue');
});

test('UX-M1 scheduler: the held pot cue starts exactly at the released payout moment; victory and shuffle stay behind it', async () => {
  const k = scheduler();
  k.s.enqueue([pot(), { id: 'h1:5:victory', sound: 'victory' }, { id: 'h1:between-hands:shuffle', sound: 'shuffle', endAt: 5000 }]);
  await k.step(300);
  assert.deepEqual(k.names(), [], 'nothing before the payout (no result sound plays ahead of it)');
  k.s.release('h1', 390);
  await k.step(389, 1);
  assert.deepEqual(k.names(), [], 'not one tick early');
  await k.step(400, 1);
  assert.deepEqual(plain(k.plays), [['potCollect', 390]], 'pot sound starts at the payout moment (same clock)');
  k.ends.potCollect(); await k.step(420);
  assert.deepEqual(k.names(), ['potCollect', 'victory'], 'then victory');
  k.ends.victory(); await k.step(440);
  assert.deepEqual(k.names(), ['potCollect', 'victory', 'shuffle'], 'then shuffle');
});

test('UX-M1 scheduler: fold win — at the payout moment the pot sound neither waits for nor cuts the fold sound (both play)', async () => {
  const k = scheduler();
  k.s.enqueue([{ id: 'h1:4:fold', sound: 'fold' }]); await k.flush();
  const kStart = k.paused.fold ?? 0; // start() resets the voice with one pause before it plays
  k.s.enqueue([pot()]);
  k.s.release('h1', 150);
  await k.step(160, 1);
  assert.deepEqual(plain(k.plays), [['fold', 0], ['potCollect', 150]], 'with the chips at 150 ms, not after the 400 ms yield');
  assert.equal((k.paused.fold ?? 0) - kStart, 0, 'the fold sound is not interrupted (heard in full)');
  // Without a payout moment (older behaviour kept for other result cues): the result cue still yields up to 400 ms.
  const y = scheduler();
  y.s.enqueue([{ id: 'h2:4:fold', sound: 'fold' }]); await y.flush();
  const yStart = y.paused.fold ?? 0;
  y.s.enqueue([{ id: 'h2:5:victory', sound: 'victory' }]);
  await y.step(420, 1);
  assert.deepEqual(plain(y.plays), [['fold', 0], ['victory', S.RESULT_YIELD_MS]]);
  assert.equal(y.paused.fold - yStart, 1, '8-1 rule kept for other result cues: the action sound is interrupted after the yield');
});

test('UX-M1 scheduler: a payout moment that arrives first is kept for its cue; cancel (hand change / background / mute) forgets it; never released → dropped, the queue moves on', async () => {
  const k = scheduler();
  k.s.release('h1', 100);
  k.s.enqueue([pot()]);
  await k.step(120, 1);
  assert.deepEqual(plain(k.plays), [['potCollect', 100]]);
  const c = scheduler();
  c.s.release('h1', 100); c.s.cancel();
  c.s.enqueue([pot()]);
  await c.step(300);
  assert.deepEqual(c.names(), [], 'a cancelled moment is not reused');
  const n = scheduler();
  n.s.enqueue([pot('h3'), { id: 'h3:5:victory', sound: 'victory' }]);
  await n.step(5100, 50);
  assert.deepEqual(n.names(), [], 'never released (safety net): the held result cues expire at their 5 s limit, nothing plays late');
  n.s.enqueue([{ id: 'h5:5:victory', sound: 'victory' }]); await n.step(5200, 16);
  assert.deepEqual(n.names(), ['victory'], 'the lane is free again for the next hand');
  const d = scheduler();
  d.s.enqueue([pot()]); d.s.enqueue([pot()]); d.s.release('h1', 50); d.s.release('h1', 60);
  await d.step(200);
  assert.deepEqual(d.names(), ['potCollect'], 'one pot sound per hand, whatever the releases');
  const o = scheduler();
  o.s.enqueue([pot('h4')]); o.s.release('h9', 10);
  await o.step(100);
  assert.deepEqual(o.names(), [], 'another hand\'s payout never releases it');
});

// Tracker + hook: the payout moment, also under Reduce Motion; none for a restored (reconnected) settled hand.
function hookHarness(reduced) {
  const ref = { current: null }, layout = [];
  const { useTableMotion } = compile('apps/mobile/src/hooks/useTableMotion.ts', { react: { useRef: () => ref, useLayoutEffect: fn => layout.push(fn) }, '../services/tableMotion': M,
    './useReducedMotion': { useReducedMotion: () => reduced }, '../components/PlayerPanel': { usePageVisible: () => true } });
  const calls = [];
  const render = (r, cards) => { layout.length = 0; const s = useTableMotion(r, true, cards, (h, t) => calls.push([h, t])); layout.forEach(fn => fn()); return s; };
  return { render, calls };
}
const live = [hp('a', 900, 0, 100), hp('b', 900, 0, 100)];
const settled = (extra = {}) => hand('complete', [hp('a', 1100, 0, 100), hp('b', 900, 0, 100)], { pots: [{ amount: 200, winnerIds: ['a'] }], payouts: [{ playerId: 'a', amount: 200 }], ...extra });
const riverOnScreen = startedAt => ({ handId: 'h1', boardCount: 5, holePending: false, board: { 4: { id: 'r', startedAt, durationMs: 360 } } });

test('UX-M1 hook: the payout moment is reported once — showdown: river on screen + 360 + 400 ms; Reduce Motion too (no chips drawn)', () => {
  for (const reduced of [false, true]) {
    const k = hookHarness(reduced);
    clock.now = 0; k.render(room(hand('river', live)), riverOnScreen(-1000));
    clock.now = 100; const done = room(settled());
    k.render(done, { handId: 'h1', boardCount: 4, holePending: false, board: {} });
    assert.deepEqual(k.calls, [], 'river not on screen yet: no payout, no pot sound');
    clock.now = 120; k.render(done, riverOnScreen(120));
    assert.deepEqual(plain(k.calls), [['h1', 120 + 360 + M.SHOWDOWN_HOLD_MS]], reduced ? 'Reduce Motion: same logical moment' : 'with the chips');
    clock.now = 200; k.render(done, riverOnScreen(120)); k.render(room(settled({ revision: 6 })), riverOnScreen(120));
    assert.equal(k.calls.length, 1, 'once per hand');
  }
});

test('UX-M1 hook: fold win — the moment the collection ends; restored settled hand (reconnect): no payout moment', () => {
  const k = hookHarness(false);
  clock.now = 0; k.render(room(hand('flop', [hp('a', 900, 40, 140), hp('b', 900, 0, 100, {})])));
  clock.now = 50; k.render(room(hand('complete', [hp('a', 1140, 0, 100), hp('b', 900, 0, 100, { folded: true })], { refunds: [{ playerId: 'a', amount: 40 }], pots: [{ amount: 200, winnerIds: ['a'] }], payouts: [{ playerId: 'a', amount: 200 }] })), riverOnScreen(-1000));
  assert.equal(k.calls.length, 1);
  assert.deepEqual(plain(k.calls), [['h1', 50]], 'fold win, uncalled bet refunded (nothing to collect): the payout and its pot sound start at once, no board wait');
  const r = hookHarness(false);
  clock.now = 0; r.render(room(settled()), riverOnScreen(-1000)); r.render(room(settled()), riverOnScreen(-1000));
  assert.deepEqual(r.calls, [], 'a settled hand seen first (reconnect / refresh): silent');
});

// ── UX-M2: no bet pill after the hand ends ──
function table() {
  const native = { View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Image: 'Image', Platform: { OS: 'web' }, StyleSheet: { create: x => x, absoluteFill: {} } };
  let captured = null;
  const { PokerTable } = compile('apps/mobile/src/components/PokerTable.tsx', { ...designModules, 'react-native': native, './PokerCards': { PlayingCard: 'PlayingCard' }, './PokerChip': { ChipStack: 'ChipStack' },
    '../services/betting': { chipLabel: v => String(v) }, '../services/participation': compile('apps/mobile/src/services/participation.ts'), '../services/tableLayout': compile('apps/mobile/src/services/tableLayout.ts'),
    './TableSeat': { TableSeat: 'TableSeat', seatInfo: () => ({}) }, '../services/handStatus': compile('apps/mobile/src/services/handStatus.ts'), '../services/social': compile('apps/mobile/src/services/social.ts'),
    './Reactions': { ReactionLayer: 'ReactionLayer', ReactionPicker: 'ReactionPicker' }, './GameInformation': require('./game-information-harness.cjs').components,
    '../services/gameInformation': require('./game-information-harness.cjs').info, '../services/showReserve': designModules['../services/showReserve'], '../services/uiSound': require('../src/services/uiSound.ts'),
    '../design/MetalIcon': { MetalGlyph: 'MetalGlyph' }, './TableMotion': { TableMotionLayer: props => { captured = props; return null; } } });
  const draw = (holdem, width = 390, height = 640, motion) => walk(PokerTable({ room: { code: 'R', game: 'holdem', hostId: 'a', seatCount: 10, seatRequests: [], rebuyRequests: [], settings: { turnSeconds: 30 },
    players: holdem.players.map((p, i) => ({ id: p.id, nickname: p.id, connected: p.connected ?? true, seat: i, stack: p.stack, ...(p.left ? { seat: null } : {}) })), handSeats: Object.fromEntries(holdem.players.map((p, i) => [p.id, i])), holdem },
    playerId: 'a', seconds: 9, connected: true, width, height, onPickSeat() {}, motion }));
  return { draw, get captured() { return captured; } };
}
const pills = nodes => [...new Set(nodes.filter(n => n.props?.testID === 'seat-bet' || n.props?.testID === 'hero-bet').map(n => n.props.testID))];

test('UX-M2 table: a settled hand shows no street bet pill on any seat (fold win, showdown, runout, last river call); betting in progress keeps them', () => {
  const t = table();
  const betting = hand('river', [hp('a', 900, 40, 140), hp('b', 860, 80, 180), hp('c', 900, 0, 100)], { actorId: 'a' });
  assert.deepEqual(plain(pills(t.draw(betting)).sort()), ['hero-bet', 'seat-bet'], 'players still to act: bets stay on the felt');
  // The server leaves roundBet on the players of a settled hand (fold win / river call); none is drawn any more.
  for (const extra of [{}, { refunds: [{ playerId: 'b', amount: 40 }] }]) {
    const done = hand('complete', [hp('a', 1100, 40, 140), hp('b', 860, 80, 180), hp('c', 900, 0, 100)], { pots: [{ amount: 400, winnerIds: ['a'] }], payouts: [{ playerId: 'a', amount: 400 }], ...extra });
    assert.deepEqual(pills(t.draw(done)), [], 'no seat or hero bet pill after the hand');
  }
});

test('UX-M2 tracker: the last collection draws its chips at the bet spot from its first frame (the pill is gone), as on a street close', () => {
  const t = new M.TableMotionTracker();
  t.update(room(hand('river', [hp('a', 900, 40, 140), hp('b', 900, 0, 100)], { actorId: 'b' })), true, 0);
  const out = t.update(room(hand('complete', [hp('a', 1140, 40, 140), hp('b', 900, 0, 100, { folded: true })], { refunds: [{ playerId: 'a', amount: 40 }], pots: [{ amount: 200, winnerIds: ['a'] }], payouts: [{ playerId: 'a', amount: 200 }] })), true, 10);
  const pre = new M.TableMotionTracker();
  pre.update(room(hand('river', [hp('a', 900, 40, 140), hp('b', 900, 40, 140)], { actorId: 'b' })), true, 0);
  const call = pre.update(room(hand('complete', [hp('a', 1180, 40, 140), hp('b', 900, 40, 140)], { pots: [{ amount: 280, winnerIds: ['a'] }], payouts: [{ playerId: 'a', amount: 280 }] })), true, 10);
  const collects = [...(out.batch?.flights ?? []), ...(call.batch?.flights ?? [])].filter(f => f.kind === 'collect');
  assert.ok(collects.length >= 2 && collects.every(f => f.early), 'collect chips wait at the spot (no empty frames after the pill disappears)');
});

// ── UX82-01: status pill above the all-in light ──
test('UX82-01 panel: the all-in light is drawn under the status row (ALL-IN / FOLD / WINNER pills stay readable); nothing else moves', () => {
  const inert = class { constructor(v) { this.v = v; } setValue(v) { this.v = v; } interpolate(c) { return c; } };
  const { PlayerPanel } = compile('apps/mobile/src/components/PlayerPanel.tsx', {
    react: { memo: f => f, useEffect() {}, useRef: v => ({ current: v }), useSyncExternalStore: (_s, get) => get(), useLayoutEffect() {} },
    'react-native': { StyleSheet: { create: x => x, absoluteFill: {} }, Platform: { OS: 'web', select: o => o.web ?? o.default }, Text: 'Text', View: 'View',
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) }, Animated: { View: 'AnimatedView', Value: inert, timing: () => ({ start() {}, stop() {} }), loop: () => ({ start() {}, stop() {} }) }, Easing: { linear: 'linear', inOut: f => f, sin: 'sin' } },
    'react-native-svg': { default: 'Svg', Circle: 'Circle', G: 'G', Path: 'Path' }, './PokerCards': { CardFace: 'CardFace', useReducedMotion: () => false },
    './AnimalAvatar': { AnimalAvatar: 'AnimalAvatar' }, '../services/playerPanel': playerPanel, '../design/tokens': tokens, '../services/tableMotion': M });
  const metrics = playerPanel.panelMetrics(360);
  for (const state of [{ allIn: true }, { folded: true }, { winner: true }, { turn: true, seconds: 20 }]) {
    clock.now = 0;
    const panel = PlayerPanel({ name: 'A', stack: '0', metrics, state, animal: 'cat', flash: { id: 'f', playerId: 'a', kind: 'allIn', startedAt: 0, durationMs: 1000 } });
    const kids = [panel.props.children].flat(Infinity).filter(Boolean).map(c => c.props?.testID ?? (c.type?.name || c.type));
    const flash = kids.findIndex(k => k === 'PanelFlashView' || k === 'panel-flash-allIn'), status = kids.indexOf('panel-status');
    assert.ok(flash >= 0 && status >= 0 && flash < status, `${JSON.stringify(state)}: light (${flash}) under the status row (${status})`);
    assert.ok(kids.indexOf('panel-avatar') < flash && kids.indexOf('panel-box') < flash, 'still above the panel box and the avatar');
  }
});

// ── UX-R2: one splash, no blink ──
test('UX-R2 splash: a newer all-in carries on from the shown opacity (never back to 0) and lasts 1,000 ms from the newest event', () => {
  const sp = (rev, t) => ({ id: `h1:${rev}:splash`, playerId: 'p' + rev, startedAt: t, durationMs: M.MOTION_MS.allIn });
  let s = M.mergeMotion(M.EMPTY_MOTION, { batch: null, flashes: [], splash: sp(1, 0) }, 'h1', 0);
  s = M.mergeMotion(s, { batch: null, flashes: [], splash: sp(2, 500) }, 'h1', 500);
  assert.equal(s.splash.id, 'h1:2:splash', 'one splash, the newest');
  assert.equal(s.splash.from, 1, 'replaced during the hold: starts fully visible');
  s = M.mergeMotion(s, { batch: null, flashes: [], splash: sp(3, 1400) }, 'h1', 1400);
  assert.ok(s.splash.from > 0.4 && s.splash.from < 0.6, `replaced while fading out: starts where it was (${s.splash.from})`);
  assert.equal(s.splash.startedAt + s.splash.durationMs, 2400, 'ends 1,000 ms after the newest all-in');
  const other = M.mergeMotion(s, { batch: null, flashes: [], splash: null }, 'h2', 1500);
  assert.equal(other.splash, null, 'next hand: the splash is gone');
  const fresh = M.mergeMotion(M.EMPTY_MOTION, { batch: null, flashes: [], splash: sp(4, 0) }, 'h1', 0);
  assert.equal(fresh.splash.from, undefined, 'a first splash still fades in from nothing');
  // Opacity over consecutive all-ins 500 ms apart never dips (sampled every 16 ms).
  let state = M.EMPTY_MOTION, low = 1;
  for (let t = 0; t <= 2600; t += 16) {
    const ev = t % 512 === 0 && t <= 1536 ? sp(t / 512 + 10, t) : null;
    state = M.mergeMotion(state, { batch: null, flashes: [], splash: ev }, 'h1', t);
    const cur = state.splash;
    if (t > 150 && t < 1536 + 800 && cur) low = Math.min(low, M.allInOpacity((t - cur.startedAt) / cur.durationMs, cur.from));
  }
  assert.equal(low, 1, 'fully visible from the first fade-in to the last fade-out');
});

test('UX-R2 splash render: the replacing splash starts at its carried opacity and full size (no re-pop)', () => {
  const A = { log: [] };
  class Value { constructor(v) { this.v = v; } setValue(v) { this.v = v; } interpolate(c) { return { interpolate: c }; } }
  const layer = compile('apps/mobile/src/components/TableMotion.tsx', { react: { memo: f => f, useRef: v => ({ current: v }), useLayoutEffect() {}, useEffect() {} },
    'react-native': { Animated: { View: 'AnimatedView', Value, timing: () => ({ start() {}, stop() {} }) }, Easing: { linear: 'linear', out: f => f, cubic: 'cubic', inOut: f => f }, StyleSheet: { create: x => x }, Text: 'Text', View: 'View' },
    'react-native-svg': { __esModule: true, default: 'Svg', G: 'G', Path: 'Path' }, './PokerChip': { ChipStack: 'ChipStack' }, '../services/tableMotion': M, '../design/tokens': tokens });
  clock.now = 500;
  const geo = { seats: {}, pot: { x: 0, y: 0 }, splash: { x: 180, y: 200 }, splashSize: 36, spots: () => ({}) };
  const nodes = walk(layer.TableMotionLayer({ motion: { batches: [], flashes: {}, splash: { id: 'h1:2:splash', playerId: 'b', startedAt: 500, durationMs: 1000, from: 1 } }, geometry: geo }));
  const style = nodes.find(n => n.props?.testID === 'allin-splash').props.style[1];
  assert.deepEqual(plain(style.opacity.interpolate.outputRange), [1, 1, 1, 0]);
  assert.deepEqual(plain(style.transform[0].scale.interpolate.outputRange), [1, 1, 1]);
});

// ── UX-R3: ALL IN and the equity line both readable ──
test('UX-R3 table: while the all-in equity line is shown, the splash capsule sits above it (320 px · 10 seats, 390, PC); otherwise unchanged', () => {
  const t = table();
  const cards = { a: ['As', 'Ad'], b: ['Ks', 'Kd'] };
  const runout = (n) => hand('flop', Array.from({ length: n }, (_, i) => { const id = 'abcdefghij'[i]; return hp(id, 0, 0, 1000, id in cards ? { allIn: true, revealed: true, cards: cards[id] } : { folded: true }); }),
    { board: ['2c', '7d', '9h'], allInShowdown: true, actorId: null, runout: { phase: 'dealing' }, potDetails: { pots: [{ amount: 2000, eligibleIds: ['a', 'b'] }] } });
  const quiet = (n) => ({ ...runout(n), allInShowdown: false, runout: null });
  const motion = { batches: [], flashes: {}, splash: null };
  for (const [w, h, n] of [[320, 640, 10], [390, 844, 6], [1280, 800, 3]]) {
    t.draw(runout(n), w, h, motion);
    const g = t.captured.geometry;
    const nodes = t.draw(runout(n), w, h, motion);
    assert.ok(nodes.some(x => x.props?.testID === 'all-in-equity'), 'the equity line is shown');
    const info = nodes.find(x => x.props?.style?.[1]?.bottom !== undefined && x.props?.style?.[0]?.alignItems === 'center');
    const stageH = info.props.style[1].bottom; // distance from the stage bottom to the line's bottom
    t.draw(quiet(n), w, h, motion);
    const plainY = t.captured.geometry.splash.y;
    const plateBottom = g.splash.y + g.splashSize * 1.5 * 0.86 / 2;
    const boardTop = plainY + g.splashSize * 0.9;
    assert.ok(plateBottom <= boardTop - 6 - 34, `${w}px/${n}: capsule bottom ${plateBottom.toFixed(1)} above the two-line equity box (top ${(boardTop - 40).toFixed(1)})`);
    assert.ok(g.splash.y < plainY, 'moved up only while the line is shown');
    assert.ok(stageH > 0);
  }
});
