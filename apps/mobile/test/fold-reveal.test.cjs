// FT-UI-026 fold / card show in the game: card looks per viewer, the local reservation toggle and its storage.
const { designModules, showReserve } = require('./design-stubs.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
const jsx = (type, props) => ({ type, props: props || {} });
const eq = (actual, expected, message) => assert.deepEqual(structuredClone(actual), expected, message);
function compile(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, performance: { now: () => 1000 }, Date, require(id) {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (id in imports) return imports[id];
    if (id === '../design/MetalIcon') return designModules['../design/MetalIcon'];
    if (id === './GameInformation') return require('./game-information-harness.cjs').components;
    if (id === '../services/gameInformation') return require('./game-information-harness.cjs').info;
    // 6-5-6: shared fonts / Reduce Motion / metal glyph stand-ins for components that now use them.
    if (id === '../design/tokens') return { font: () => ({}) };
    if (id === '../hooks/useReducedMotion') return { useReducedMotion: () => false };
    if (id === '../design/MetalIcon') return { MetalGlyph: 'MetalGlyph', MetalIconButton: 'MetalIconButton', MetalLabelButton: 'MetalLabelButton' };
    // 8-1: the real UI click service (off unless configured: a press only runs the caller's handler).
    if (id === '../services/uiSound') return require('../src/services/uiSound.ts');
    throw Error(`Unexpected import: ${id}`);
  } });
  return exports;
}
const social = compile('apps/mobile/src/services/social.ts');
const native = { View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput', Modal: 'Modal', Image: 'Image',
  Platform: { OS: 'web' }, StyleSheet: { create: x => x, absoluteFill: {} },
  Animated: { View: 'AnimatedView', Value: function (v) { this.v = v; this.interpolate = () => 0; }, loop: () => ({ start() {}, stop() {} }), sequence() {}, timing: () => ({ start() {}, stop() {} }) }, Easing: { linear: 0 } };
function walk(node, out = { nodes: [], text: [] }) {
  if (node == null || typeof node === 'boolean') return out;
  if (Array.isArray(node)) { node.forEach(n => walk(n, out)); return out; }
  if (typeof node !== 'object') { out.text.push(String(node)); return out; }
  if (typeof node.type === 'function') return walk(node.type(node.props), out);
  out.nodes.push(node); walk(node.props?.children, out);
  return out;
}
const hp = (id, extra = {}) => ({ id, nickname: id.toUpperCase(), stack: 900, roundBet: 0, totalBet: 0, folded: false, allIn: false, cards: null, revealed: false, ...extra });
const room = hand => ({ code: 'ABCDEFGH', game: 'holdem', hostId: 'a', maxPlayers: 10, seatCount: 10, seatRequests: [], rebuyRequests: [], settings: { turnSeconds: 30 },
  chatSession: 's1', players: [{ id: 'a', nickname: 'A', connected: true, seat: 0, stack: 900 }, { id: 'b', nickname: 'B', connected: true, seat: 3, stack: 900 },
    { id: 'c', nickname: 'C', connected: true, seat: 6, stack: 900 }, { id: 'z', nickname: 'Z', connected: true, seat: null, stack: 1000 }], handSeats: { a: 0, b: 3, c: 6 }, holdem: hand });
const settled = (extra = {}) => ({ id: 'h1', number: 4, street: 'complete', pot: 30, board: [], players: [],
  payouts: [{ playerId: 'b', amount: 30, handName: '상대 폴드' }], refunds: [], pots: [{ amount: 30, winnerIds: ['b'] }], actorId: null, dealerId: 'a', smallBlindId: 'a', bigBlindId: 'b',
  bigBlind: 20, smallBlind: 10, canReveal: false, ...extra });
const running = players => settled({ street: 'turn', actorId: 'b', payouts: [], players });

test('FT-UI-026 table: grey backs for others, local reservation toggle, gold only for chosen shows', () => {
  const { PokerTable } = compile('apps/mobile/src/components/PokerTable.tsx', { ...designModules, 'react-native': native, './PokerCards': { PlayingCard: 'PlayingCard' }, './PokerChip': { ChipStack: 'ChipStack' },
    '../services/betting': { chipLabel: v => String(v) }, '../services/participation': compile('apps/mobile/src/services/participation.ts'), '../services/tableLayout': compile('apps/mobile/src/services/tableLayout.ts'),
    './TableSeat': compile('apps/mobile/src/components/TableSeat.tsx', { '../hooks/useReducedMotion': { useReducedMotion: () => false }, react: { useEffect() {}, useRef: v => ({ current: v }) }, 'react-native': native }),
    '../services/handStatus': compile('apps/mobile/src/services/handStatus.ts'), '../services/social': social, './Reactions': { ReactionLayer: 'ReactionLayer', ReactionPicker: 'ReactionPicker' } });
  const calls = [];
  const socialProps = (extra = {}) => ({ reactions: [], rabbit: null, reveals: {}, picker: null, reactionReady: true, onPicker() {}, onReact() {}, onRabbit() {},
    onShowCard: i => calls.push(['show', i]), onReserve: i => calls.push(['reserve', i]), reserved: [false, false], ...extra });
  const draw = (hand, viewer, s = socialProps()) => walk(PokerTable({ room: room(hand), playerId: viewer, seconds: 9, connected: true, width: 390, height: 640, onReveal() {}, onPickSeat() {}, social: s }));
  // Every drawn hole card: FoldRevealCard look + the value its PlayingCard child gets (null = back).
  const looks = v => v.nodes.filter(n => n.type === 'FoldRevealCard').map(n => [n.props.look, n.props.children.props.card ?? null]);
  const has = (v, part) => JSON.stringify(looks(v)).includes(part);

  // Hand running, A folded. A's own view: grey but readable faces; each card toggles a local reservation, nothing is sent.
  let v = draw(running([hp('a', { cards: ['14s', '13s'], folded: true }), hp('b'), hp('c')]), 'a');
  eq(looks(v).slice(-2), [['folded', '14s'], ['folded', '13s']]);
  v.nodes.find(n => n.props?.testID === 'reserve-card-1').props.onPress();
  eq(calls, [['reserve', 1]]);
  assert.equal(v.nodes.some(n => /^show-card/.test(n.props?.testID ?? '')), false, 'no show request while the hand runs');
  assert.equal(v.text.join('').includes('폴드'), false, 'no fold text');
  v = draw(running([hp('a', { cards: ['14s', '13s'], folded: true }), hp('b'), hp('c')]), 'a', socialProps({ reserved: [false, true] }));
  eq(looks(v).slice(-2), [['folded', '14s'], ['reserved', '13s']], 'right reserved (lift + gold), left still grey');
  const right = v.nodes.find(n => n.props?.testID === 'reserve-card-1');
  assert.equal(right.props.accessibilityState.selected, true);
  assert.equal(right.props.accessibilityLabel, '2번째 카드 공개 예약 취소');
  // A not folded: no reservation.
  v = draw(running([hp('a', { cards: ['14s', '13s'] }), hp('b'), hp('c')]), 'a');
  assert.equal(v.nodes.some(n => /^reserve-card/.test(n.props?.testID ?? '')), false);

  // Others (player B, spectator Z): A's seat keeps two grey backs, no face, no trace of a reservation.
  for (const viewer of ['b', 'z']) {
    v = draw(running([hp('a', { folded: true }), hp('b', { cards: viewer === 'b' ? ['2c', '3c'] : null }), hp('c')]), viewer);
    assert.ok(has(v, '["folded",null],["folded",null]'), viewer + ' sees two grey backs');
    assert.equal(looks(v).some(([look, card]) => look !== 'live' && card && card !== '2c' && card !== '3c'), false, viewer + ' gets no folded face');
  }
  // Settled: A showed the left card. B and Z see it gold with its face; the right card stays a grey back.
  for (const viewer of ['b', 'z']) {
    v = draw(settled({ players: [hp('a', { folded: true, shownCards: ['14s', null] }), hp('b', { cards: viewer === 'b' ? ['2c', '3c'] : null }), hp('c', { folded: true })] }), viewer);
    assert.ok(has(v, '["shown","14s"],["folded",null]'), viewer + ' ' + JSON.stringify(looks(v)));
  }
  // Older server (no canTapCard / cardVisibility): the shown card is not touchable (no hiding); the other can still be shown.
  calls.length = 0;
  v = draw(settled({ players: [hp('a', { folded: true, cards: ['14s', '13s'], shownCards: ['14s', null] }), hp('b'), hp('c', { folded: true })] }), 'a', socialProps({ reserved: [true, false] }));
  eq(looks(v).slice(-2), [['shown', '14s'], ['folded', '13s']]);
  assert.ok(v.nodes.some(n => n.props?.testID === 'shown-card-0'));
  v.nodes.find(n => n.props?.testID === 'show-card-1').props.onPress();
  eq(calls, [['show', 1]]);
  // Both shown (server turns that into revealed + cards): still the gold look, not a showdown.
  v = draw(settled({ players: [hp('a', { folded: true, cards: ['14s', '13s'], revealed: true }), hp('b', { cards: ['2c', '3c'] }), hp('c', { folded: true })] }), 'b');
  assert.ok(has(v, '["shown","14s"],["shown","13s"]'));
  // Win without showdown: B (winner) showed the right card; everyone sees it gold.
  v = draw(settled({ players: [hp('a', { folded: true }), hp('b', { shownCards: [null, '9h'] }), hp('c', { folded: true })] }), 'a');
  assert.ok(has(v, '["live",null],["shown","9h"]'), JSON.stringify(looks(v)));
  // The winner's own view: a touch shows the card.
  calls.length = 0;
  v = draw(settled({ players: [hp('a', { folded: true }), hp('b', { cards: ['9c', '9h'] }), hp('c', { folded: true })] }), 'b');
  v.nodes.find(n => n.props?.testID === 'show-card-0').props.onPress();
  eq(calls, [['show', 0]]);
  // FT-UI-026 hide / show again (server with cardVisibility): a shown card takes a touch too, labelled as hiding.
  calls.length = 0;
  v = draw(settled({ players: [hp('a', { folded: true, cards: ['14s', '13s'], shownCards: ['14s', null] }), hp('b'), hp('c', { folded: true })] }), 'a', socialProps({ reserved: [true, false], canTapCard: () => true }));
  const hideLeft = v.nodes.find(n => n.props?.testID === 'shown-card-0');
  eq([hideLeft.type, hideLeft.props.accessibilityLabel, hideLeft.props.accessibilityState.selected], ['Pressable', '1번째 카드 다시 숨기기', true]);
  hideLeft.props.onPress(); v.nodes.find(n => n.props?.testID === 'show-card-1').props.onPress();
  eq(calls, [['show', 0], ['show', 1]], 'both go to the one toggle handler');
  // After hiding: the folded card is grey and small again for me, and a grey back for others; a hidden winner card is a normal face.
  v = draw(settled({ players: [hp('a', { folded: true, cards: ['14s', '13s'], voluntaryShown: [0] }), hp('b'), hp('c', { folded: true })] }), 'a', socialProps({ canTapCard: () => true }));
  eq(looks(v).slice(-2), [['folded', '14s'], ['folded', '13s']]);
  v = draw(settled({ players: [hp('a', { folded: true, voluntaryShown: [0] }), hp('b', { cards: ['2c', '3c'] }), hp('c', { folded: true })] }), 'b');
  assert.ok(has(v, '["folded",null],["folded",null]'), 'history alone (voluntaryShown) never draws a face');
  v = draw(settled({ players: [hp('a', { folded: true }), hp('b', { cards: ['9c', '9h'], voluntaryShown: [0] }), hp('c', { folded: true })] }), 'b', socialProps({ canTapCard: () => true }));
  eq(looks(v).slice(-2), [['live', '9c'], ['live', '9h']]);
  // 6-4-4 wrap-up: a mucked showdown loser touches own cards too (show / hide / show again); the winner's forced cards take no touch.
  {
    const sdHand = extra => settled({ payouts: [{ playerId: 'b', amount: 30, handName: '원페어' }], players: [hp('a', { cards: ['14s', '13s'], ...extra }), hp('b', { cards: ['2c', '3c'], revealed: true }), hp('c', { folded: true })] });
    const tapRule = h => i => !social.forcedPublic(h.players.find(p => p.id === 'a'), h) && !!h.players.find(p => p.id === 'a').cards?.[i];
    let h = sdHand({}); calls.length = 0;
    v = draw(h, 'a', socialProps({ canTapCard: tapRule(h) }));
    eq(looks(v).slice(-2), [['live', '14s'], ['live', '13s']], 'loser: plain until shown');
    v.nodes.find(n => n.props?.testID === 'show-card-1').props.onPress();
    eq(calls, [['show', 1]]);
    h = sdHand({ shownCards: [null, '13s'] });
    v = draw(h, 'a', socialProps({ canTapCard: tapRule(h) }));
    eq(looks(v).slice(-2), [['live', '14s'], ['shown', '13s']], 'loser shown card is gold');
    assert.ok(v.nodes.some(n => n.props?.testID === 'shown-card-1' && n.type === 'Pressable'), 'and can be hidden');
    h = sdHand({ revealed: true, voluntaryShown: [0, 1] });
    v = draw(h, 'b', socialProps({ canTapCard: () => false }));
    assert.ok(has(v, '["shown","14s"],["shown","13s"]'), 'others: both chosen (gold), incl. a legacy whole-hand reveal');
    eq(social.forcedPublic(h.players[1], h), true, 'the winner is forced');
    assert.equal(v.text.join('').includes('모두에게 공개'), false, 'no reveal button or note');
  }
  // A real showdown is not a choice: revealed cards keep the normal look.
  v = draw(settled({ players: [hp('a', { cards: ['14s', '13s'], revealed: true }), hp('b', { cards: ['2c', '3c'], revealed: true }), hp('c', { folded: true })] }), 'a');
  assert.equal(looks(v).some(([look]) => look === 'shown'), false);
});

test('FT-UI-026 reservation storage: one entry, flags only, stale entries ignored', () => {
  const key = showReserve.reserveKey('a', 'ROOM', 'h1');
  const raw = showReserve.writeReserve(key, [true, false], 1000);
  eq(Object.keys(JSON.parse(raw)).sort(), ['at', 'cards', 'key']);
  eq(showReserve.readReserve(raw, key, 2000), [true, false]);
  assert.equal(showReserve.readReserve(raw, showReserve.reserveKey('a', 'ROOM', 'h2'), 2000), null, 'another hand');
  assert.equal(showReserve.readReserve(raw, showReserve.reserveKey('b', 'ROOM', 'h1'), 2000), null, 'another player');
  assert.equal(showReserve.readReserve(raw, showReserve.reserveKey('a', 'OTHER', 'h1'), 2000), null, 'another room');
  assert.equal(showReserve.readReserve(raw, key, 1000 + showReserve.RESERVE_TTL_MS), null, 'too old');
  assert.equal(showReserve.readReserve('{"key":"x","cards":[true],"at":1}', 'x', 2), null, 'malformed');
  assert.equal(showReserve.readReserve(JSON.stringify({ key, cards: [true, false], at: 1, card: '14s' }), key, 2), null, 'no extra fields (no card values)');
  assert.equal(showReserve.canReserve({ street: 'turn' }, { folded: true, cards: ['14s', '13s'] }), true);
  assert.equal(showReserve.canReserve({ street: 'complete' }, { folded: true, cards: ['14s', '13s'] }), false);
  assert.equal(showReserve.canReserve({ street: 'turn' }, { folded: false, cards: ['14s', '13s'] }), false);
  const { validBrowserSettings } = compile('apps/mobile/src/services/browserStorage.ts', { './showReserve.ts': showReserve });
  assert.equal(validBrowserSettings('table-show-reserve', raw), true);
  assert.equal(validBrowserSettings('table-show-reserve', '{"key":"k","cards":["14s",null],"at":1}'), false);
});

test('FT-UI-026 chosen vs forced public cards (what may be hidden and what is drawn gold)', () => {
  const sd = (players, extra = {}) => settled({ players, payouts: [{ playerId: 'b', amount: 30, handName: '원페어' }], ...extra });
  // Showdown winner: public by the game, never a chosen show, never hideable.
  let h = sd([hp('a', { cards: ['14s', '13s'], revealed: true, voluntaryShown: [0, 1] }), hp('b', { cards: ['2c', '3c'], revealed: true })]);
  eq([social.forcedPublic(h.players[1], h), social.chosenOpen(h.players[1], h, 0)], [true, false]);
  // The mucked loser who showed both: chosen (voluntaryShown), not forced.
  eq([social.forcedPublic(h.players[0], h), social.chosenOpen(h.players[0], h, 0), social.chosenOpen(h.players[0], h, 1)], [false, true, true]);
  // All-in showdown: everyone forced.
  h = sd([hp('a', { cards: ['14s', '13s'], revealed: true }), hp('b', { cards: ['2c', '3c'], revealed: true })], { allInShowdown: true });
  eq([social.forcedPublic(h.players[0], h), social.chosenOpen(h.players[0], h, 0)], [true, false]);
  // Folded / no-showdown winner: revealed = both chosen; a running hand never counts.
  h = settled({ players: [hp('a', { folded: true, revealed: true, cards: ['14s', '13s'] }), hp('b', { revealed: true, cards: ['2c', '3c'] })] });
  eq([social.chosenOpen(h.players[0], h, 1), social.chosenOpen(h.players[1], h, 0), social.forcedPublic(h.players[1], h)], [true, true, false]);
  eq(social.chosenOpen(h.players[0], { ...h, street: 'river' }, 0), false);
  eq(social.cardVisibilitySupported({ cardVisibility: true }), true);
  eq(social.cardVisibilitySupported({}), false);
});

// 8-1 (FT-ANIM-017): the reservation touch clicks; the actual show / hide / show-again touch plays only the card sound
// (cardShow, from the server event), never the UI click.
test('8-1 card touches: reserve / cancel click once; show and hide play no UI click', () => {
  const uiSound = require(path.join(root, 'apps/mobile/src/services/uiSound.ts'));
  let now = 1, plays = 0;
  uiSound.uiClick.release();
  uiSound.uiClick.clock = () => now;
  uiSound.uiClick.configure({ enabled: true, volume: 0.28, create: () => ({ isLoaded: true, volume: 0, pause() {}, seekTo() {}, play() { plays++; }, release() {} }) });
  const { PokerTable } = compile('apps/mobile/src/components/PokerTable.tsx', { ...designModules, 'react-native': native, './PokerCards': { PlayingCard: 'PlayingCard' }, './PokerChip': { ChipStack: 'ChipStack' },
    '../services/betting': { chipLabel: v => String(v) }, '../services/participation': compile('apps/mobile/src/services/participation.ts'), '../services/tableLayout': compile('apps/mobile/src/services/tableLayout.ts'),
    './TableSeat': compile('apps/mobile/src/components/TableSeat.tsx', { '../hooks/useReducedMotion': { useReducedMotion: () => false }, react: { useEffect() {}, useRef: v => ({ current: v }) }, 'react-native': native }),
    '../services/handStatus': compile('apps/mobile/src/services/handStatus.ts'), '../services/social': social, './Reactions': { ReactionLayer: 'ReactionLayer', ReactionPicker: 'ReactionPicker' } });
  const calls = [];
  const socialProps = (extra = {}) => ({ reactions: [], rabbit: null, reveals: {}, picker: null, reactionReady: true, onPicker() {}, onReact() {}, onRabbit() {},
    onShowCard: i => calls.push(['show', i]), onReserve: i => calls.push(['reserve', i]), reserved: [false, false], ...extra });
  const draw = (hand, viewer, s = socialProps()) => walk(PokerTable({ room: room(hand), playerId: viewer, seconds: 9, connected: true, width: 390, height: 640, onReveal() {}, onPickSeat() {}, social: s }));
  const tap = (v, id) => { now += 200; v.nodes.find(n => n.props?.testID === id).props.onPress(); };
  let v = draw(running([hp('a', { cards: ['14s', '13s'], folded: true }), hp('b'), hp('c')]), 'a');
  tap(v, 'reserve-card-0'); tap(v, 'reserve-card-1');
  v = draw(running([hp('a', { cards: ['14s', '13s'], folded: true }), hp('b'), hp('c')]), 'a', socialProps({ reserved: [true, true] }));
  tap(v, 'reserve-card-1');
  eq(calls, [['reserve', 0], ['reserve', 1], ['reserve', 1]]);
  assert.equal(plays, 3, 'reserve, reserve, cancel: one click each');
  v = draw(settled({ players: [hp('a', { folded: true, cards: ['14s', '13s'] }), hp('b'), hp('c', { folded: true })] }), 'a');
  tap(v, 'show-card-0'); tap(v, 'show-card-1');
  eq(calls.slice(3), [['show', 0], ['show', 1]]);
  assert.equal(plays, 3, 'show touches: no UI click (cardShow only)');
  uiSound.uiClick.release();
});
