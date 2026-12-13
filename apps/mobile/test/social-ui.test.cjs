// FT-FEAT-011 (5단계) client: chat panel, reactions, rabbit hunting, card showing and the hand review.
const { designModules } = require('./design-stubs.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
const jsx = (type, props) => ({ type, props: props || {} });
// Values built inside the vm context have other prototypes: compare structured copies.
const eq = (actual, expected, message) => assert.deepEqual(structuredClone(actual), expected, message);
function compile(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, performance: { now: () => 1000 }, Date, require(id) {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (id in imports) return imports[id];
    if (id === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) };
    if (id === '../design/MetalIcon') return designModules['../design/MetalIcon']; // 6-4-2 in-game metal icons (real)
    if (id === './GameInformation') return require('./game-information-harness.cjs').components;
    if (id === '../services/gameInformation') return require('./game-information-harness.cjs').info;
    if (id === '../design/outsideGame') return { outsideGame: {} };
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
const shared = { ...compile('packages/shared/src/handEvaluation.ts'), EMOTE_IDS: ['heart', 'angry', 'laugh', 'sad', 'surprised', 'thumbs'],
  THROW_IDS: ['water-gun', 'heart-throw', 'arrow', 'tomato', 'egg', 'rose'], CHAT_MAX_LENGTH: 200 };
const social = compile('apps/mobile/src/services/social.ts');
const review = compile('apps/mobile/src/services/handReview.ts', { '@boardgame/shared': shared });
const native = { View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput', Modal: 'Modal', KeyboardAvoidingView: 'KeyboardAvoidingView',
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
const room = (hand, extra = {}) => ({ code: 'ABCDEFGH', game: 'holdem', hostId: 'a', maxPlayers: 10, seatCount: 10, seatRequests: [], rebuyRequests: [], settings: { turnSeconds: 30 },
  chatSession: 's1', players: [{ id: 'a', nickname: 'A', connected: true, seat: 0, stack: 900 }, { id: 'b', nickname: 'B', connected: true, seat: 3, stack: 900 },
    { id: 'z', nickname: 'Z', connected: true, seat: null, stack: 1000 }], handSeats: { a: 0, b: 3 }, holdem: hand, ...extra });
const settled = (extra = {}) => ({ id: 'h1', number: 4, street: 'complete', pot: 30, board: [], players: [hp('a', { cards: ['14s', '13s'], folded: true }), hp('b')],
  payouts: [{ playerId: 'b', amount: 30, handName: '상대 폴드' }], refunds: [], pots: [{ amount: 30, winnerIds: ['b'] }], actorId: null, dealerId: 'a', smallBlindId: 'a', bigBlindId: 'b',
  bigBlind: 20, smallBlind: 10, canReveal: false, ...extra });

test('social helpers: visible cards, card showing, rabbit availability and board placement', () => {
  eq(social.visibleCards(hp('b', { shownCards: [null, '9h'] })), [undefined, '9h'], 'only the shown card');
  eq(social.visibleCards(hp('a', { cards: ['14s', '13s'] })), ['14s', '13s']);
  const r = room(settled());
  assert.equal(social.canShowCard(r, 'a', 0), true, 'a folded player may show after settlement');
  assert.equal(social.canShowCard(room(settled({ street: 'river' })), 'a', 0), false, 'not before settlement');
  assert.equal(social.canShowCard(room(settled({ players: [hp('a', { cards: ['14s', '13s'], shownCards: ['14s', null] }), hp('b')] })), 'a', 0), false, 'already shown');
  assert.equal(social.canShowCard(r, 'z', 0), false, 'spectators have no cards');
  assert.equal(social.canShowCard({ ...r, chatSession: undefined }, 'a', 0), false, 'older server');
  assert.equal(social.rabbitAvailable(r, null), true);
  assert.equal(social.rabbitAvailable(r, { handId: 'h1' }), false, 'opened already');
  assert.equal(social.rabbitAvailable(room(settled({ board: ['2c', '3c', '4c', '5c', '6c'] })), null), false, 'river was dealt');
  const flop = settled({ board: ['2c', '3c', '4c'] });
  eq(social.boardCards(flop, { handId: 'h1', cards: ['5d', '6d'] }, 3).map(s => [s.card, s.rabbit]), [['2c', false], ['3c', false], ['4c', false], ['5d', true], ['6d', true]]);
  eq(social.boardCards(flop, null, 3).map(s => s.card), ['2c', '3c', '4c', undefined, undefined], 'others see only the real board');
  eq(social.boardCards(flop, { handId: 'old', cards: ['5d', '6d'] }, 3).map(s => s.card).slice(3), [undefined, undefined], 'stale rabbit ignored');
  assert.equal(social.throwTarget(r, 'b', 'a'), true);
  assert.equal(social.throwTarget(r, 'a', 'a'), false, 'not yourself');
  assert.equal(social.throwTarget(r, 'z', 'a'), false, 'unseated');
  assert.equal(social.canEmote(r, 'a'), true); assert.equal(social.canEmote(r, 'z'), false);
  assert.equal(social.unreadCount([{ seq: 1, senderId: 'b' }, { seq: 2, senderId: 'a' }, { seq: 3, senderId: 'b' }], 1, 'a'), 1);
  assert.equal(Object.keys(social.REACTION_EMOJI).length, 12);
});

test('table: rabbit icon, rabbit cards only in the viewer board, touchable own cards, throw menu on another seat', () => {
  const layout = compile('apps/mobile/src/services/tableLayout.ts');
  const tableSeat = compile('apps/mobile/src/components/TableSeat.tsx', { '../hooks/useReducedMotion': { useReducedMotion: () => false }, react: { useEffect() {}, useRef: v => ({ current: v }) }, 'react-native': native });
  const calls = [];
  const { PokerTable } = compile('apps/mobile/src/components/PokerTable.tsx', { ...designModules, 'react-native': { ...native, Image: 'Image' }, './PokerCards': { PlayingCard: 'PlayingCard' }, './PokerChip': { ChipStack: 'ChipStack' },
    '../services/betting': { chipLabel: v => String(v) }, '../services/participation': compile('apps/mobile/src/services/participation.ts'), '../services/tableLayout': layout, './TableSeat': tableSeat,
    '../services/handStatus': compile('apps/mobile/src/services/handStatus.ts'), '../services/social': social, './Reactions': { ReactionLayer: 'ReactionLayer', ReactionPicker: 'ReactionPicker' } });
  const socialProps = (extra = {}) => ({ reactions: [], rabbit: null, reveals: {}, picker: null, reactionReady: true, onPicker: p => calls.push(['picker', p]),
    onReact: (...a) => calls.push(['react', ...a]), onRabbit: () => calls.push(['rabbit']), onShowCard: i => calls.push(['show', i]), ...extra });
  const draw = (r, s) => walk(PokerTable({ room: r, playerId: 'a', seconds: 9, connected: true, width: 390, height: 640, onReveal() {}, onPickSeat() {}, social: s }));
  let v = draw(room(settled()), socialProps());
  const rabbit = v.nodes.find(n => n.props?.testID === 'rabbit-hunt');
  assert.ok(rabbit, 'rabbit icon after a hand that ended before the river');
  assert.equal(v.text.join('').includes('래빗'), false, 'no explanatory text');
  rabbit.props.onPress();
  v.nodes.find(n => n.props?.testID === 'show-card-1').props.onPress();
  v.nodes.find(n => n.props?.testID === 'seat-touch').props.onPress();
  v.nodes.find(n => n.props?.testID === 'hero-emote').props.onPress();
  eq(calls, [['rabbit'], ['show', 1], ['picker', { mode: 'throw', targetId: 'b', seat: 3 }], ['picker', { mode: 'emote' }]]);
  // 6-3: the community cards are the PlayingCards inside the board-cards row (seat/hero card sizes follow the table geometry).
  const inBoard = n => { const cards = []; (function down(x) { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(down); if (x.type === 'PlayingCard') cards.push(x.props.card); down(x.props?.children); })(n.props.children); return cards; };
  const board = s => inBoard(draw(room(settled()), socialProps(s)).nodes.find(n => n.props?.testID === 'board-cards'));
  eq(board({ rabbit: { handId: 'h1', cards: ['2d', '3d', '4d', '5d', '6d'] } }), ['2d', '3d', '4d', '5d', '6d'], 'requester sees rabbit cards in board places');
  eq(board({}), [undefined, undefined, undefined, undefined, undefined], 'everyone else: the real (empty) board');
  v = draw(room(settled()), socialProps({ rabbit: { handId: 'h1', cards: ['2d', '3d', '4d', '5d', '6d'] } }));
  assert.equal(v.nodes.some(n => n.props?.testID === 'rabbit-hunt'), false, 'icon gone once opened');
  v = draw(room(settled()), socialProps({ picker: { mode: 'throw', targetId: 'b', seat: 3 } }));
  const picker = v.nodes.find(n => n.type === 'ReactionPicker');
  assert.equal(picker.props.mode, 'throw');
  picker.props.onPick('tomato');
  eq(calls.at(-1), ['react', 'tomato', 'b']);
  v = draw(room(settled({ street: 'turn', actorId: 'b' })), socialProps());
  assert.equal(v.nodes.some(n => /^show-card/.test(n.props?.testID ?? '')), false, 'cards are shown only after settlement');
  assert.equal(v.nodes.some(n => n.props?.testID === 'rabbit-hunt'), false);
  v = draw(room(settled(), { chatSession: undefined }), undefined);
  assert.equal(v.nodes.some(n => n.type === 'ReactionLayer' || n.props?.testID === 'seat-touch'), false, 'older server: no social layer');
  v = draw(room(settled({ players: [hp('a', { cards: ['14s', '13s'] }), hp('b', { shownCards: ['9h', null] })] })), socialProps());
  { // Opponent seat cards = every drawn card minus the five board places and the viewer's two hole cards (which come last).
    const all = v.nodes.filter(n => n.type === 'PlayingCard').map(n => n.props.card), boardCount = inBoard(v.nodes.find(n => n.props?.testID === 'board-cards')).length;
    eq(all.slice(0, all.length - boardCount - 2), ['9h', undefined], 'shown card face up, the other face down'); }
});

test('reveal motions: cards visible when first seen do not animate; a newly shown card and rabbit cards flip once', () => {
  const ref = { current: undefined };
  const { useRevealMotions } = compile('apps/mobile/src/hooks/useRevealMotions.ts', { react: { useRef: v => (ref.current ??= { current: v }) },
    '../services/cardPresentation': { BOARD_DURATION_MS: 360 }, '../services/social': social });
  const hand = settled({ players: [hp('a', { cards: ['14s', '13s'] }), hp('b', { shownCards: ['9h', null] })] });
  eq(useRevealMotions(hand, null, 'a'), {}, 'already visible (reconnect/mount): no replay');
  const shown = settled({ players: [hp('a', { cards: ['14s', '13s'] }), hp('b', { shownCards: ['9h', '8h'] })] });
  eq(Object.keys(useRevealMotions(shown, null, 'a')), ['p:b:1']);
  const withRabbit = useRevealMotions(shown, { handId: 'h1', cards: ['2d', '3d', '4d', '5d', '6d'] }, 'a');
  eq(Object.keys(withRabbit).sort(), ['p:b:1', 'rabbit:0', 'rabbit:1', 'rabbit:2', 'rabbit:3', 'rabbit:4']);
  eq(useRevealMotions({ ...shown, id: 'h2', street: 'preflop' }, null, 'a'), {}, 'new hand: nothing');
});

test('chat panel: unread dot for others only, send clears the input only when sent, 200 limit, older page control', () => {
  const states = []; const refs = []; let cursor = 0;
  const react = { useState(v) { const i = cursor++; if (!(i in states)) states[i] = v; return [states[i], x => { states[i] = typeof x === 'function' ? x(states[i]) : x; }]; },
    useRef(v) { const i = cursor++; return refs[i] ??= { current: v }; }, useEffect() {} };
  const { TableChat } = compile('apps/mobile/src/components/TableChat.tsx', { '../hooks/useReducedMotion': { useReducedMotion: () => false }, react, 'react-native': native, '@boardgame/shared': shared, '../services/social': social });
  const sent = [];
  let accept = true;
  const chat = { session: 's1', loading: false, hasMore: true, messages: [{ seq: 1, senderId: 'b', nickname: 'B', text: 'hi', at: 0 }] };
  const draw = c => { cursor = 0; return walk(TableChat({ chat: c, playerId: 'a', connected: true, onSend: t => { sent.push(t); return accept; }, onLoadOlder: () => sent.push('older') })); };
  let v = draw(chat);
  assert.equal(v.nodes.some(n => n.props?.testID === 'chat-unread'), false, 'history present at join is not new');
  v = draw({ ...chat, messages: [...chat.messages, { seq: 2, senderId: 'a', nickname: 'A', text: 'me', at: 0 }] });
  assert.equal(v.nodes.some(n => n.props?.testID === 'chat-unread'), false, 'own message');
  v = draw({ ...chat, messages: [...chat.messages, { seq: 3, senderId: 'b', nickname: 'B', text: 'new', at: 0 }] });
  assert.ok(v.nodes.find(n => n.props?.testID === 'chat-unread'));
  const input = v.nodes.find(n => n.props?.testID === 'chat-input');
  assert.equal(input.props.maxLength, 200);
  input.props.onChangeText('hello');
  v = draw(chat);
  accept = false; v.nodes.find(n => n.props?.testID === 'chat-send').props.onPress();
  v = draw(chat); assert.equal(v.nodes.find(n => n.props?.testID === 'chat-input').props.value, 'hello', 'kept when not sent');
  accept = true; v.nodes.find(n => n.props?.testID === 'chat-send').props.onPress();
  v = draw(chat); assert.equal(v.nodes.find(n => n.props?.testID === 'chat-input').props.value, '');
  v.nodes.find(n => n.props?.testID === 'chat-older').props.onPress();
  eq(sent, ['hello', 'hello', 'older']);
  assert.equal(v.text.some(t => /입력하세요|200자|사용법/.test(t)), false, 'no usage text');
  assert.equal(draw(null).nodes.length, 0, 'older server: no chat button');
});

test('review model: positions, starting stacks (saved or exact), structured streets, legacy text, final hands, pots', () => {
  const ids = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i }));
  const at = (n, dealer, sb, bb) => review.positionLabels({ players: ids(n), dealerId: 'p' + dealer, smallBlindId: 'p' + sb, bigBlindId: 'p' + bb });
  eq(at(2, 0, 0, 1), { p0: 'BTN/SB', p1: 'BB' });
  eq(at(3, 0, 1, 2), { p0: 'BTN', p1: 'SB', p2: 'BB' });
  eq(['p0', 'p1', 'p2', 'p3', 'p4', 'p5'].map(id => at(6, 0, 1, 2)[id]), ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO']);
  eq(Array.from({ length: 10 }, (_, i) => at(10, 9, 0, 1)['p' + i]), ['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN']);
  const hand = settled({ board: ['2c', '3c', '4c'], players: [hp('a', { stack: 1060, cards: ['14s', '13s'] }), hp('b', { stack: 940, folded: true })],
    payouts: [{ playerId: 'a', amount: 120, handName: '상대 폴드' }] });
  const saved = { hand, netChips: { a: 60, b: -60 }, startingStacks: { a: 1000, b: 1000 }, events: [
    { street: 'preflop', text: 'blinds', board: [], pot: 30, blinds: [{ playerId: 'a', kind: 'sb', amount: 10 }, { playerId: 'b', kind: 'bb', amount: 20 }] },
    { street: 'preflop', text: 'A: 60 raise', board: [], pot: 90, action: { playerId: 'a', kind: 'raise', amount: 50, to: 60, stackBefore: 990, potBefore: 30, toCall: 10 } },
    { street: 'preflop', text: 'B: 40 call', board: [], pot: 120, action: { playerId: 'b', kind: 'call', amount: 40, to: 60, stackBefore: 980, potBefore: 90, toCall: 40 } },
    { street: 'flop', text: '공용 카드 공개', board: ['2c', '3c', '4c'], pot: 120 },
    { street: 'flop', text: 'B: fold', board: ['2c', '3c', '4c'], pot: 120, action: { playerId: 'b', kind: 'fold', amount: 0, to: 0, stackBefore: 940, potBefore: 120, toCall: 0, reason: 'timeout' } },
    { street: 'complete', text: '핸드 종료 · 결과 확정', board: ['2c', '3c', '4c'], pot: 120 }] };
  const streets = review.reviewStreets(saved);
  eq(streets.map(s => [s.street, s.board.length, s.potStart, s.lines.length]), [['preflop', 0, 30, 4], ['flop', 3, 120, 1]]);
  eq(streets[0].lines.map(l => l.blind ?? l.action.kind), ['sb', 'bb', 'raise', 'call']);
  eq(streets[0].lines.slice(2).map(l => review.actionAmount(l.action)), [60, 40], 'raise shows the street total, call the paid amount');
  assert.equal(review.startingStack(saved, 'a'), 1000);
  assert.equal(review.startingStack({ ...saved, startingStacks: undefined }, 'b'), 1000, 'older review: final stack minus saved net (exact)');
  assert.equal(review.startingStack({ ...saved, startingStacks: undefined, netChips: undefined }, 'b'), undefined, 'unknown stays unknown');
  const legacy = { ...saved, events: saved.events.map(({ action, blinds, ...e }) => e) };
  eq(review.reviewStreets(legacy)[0].lines.map(l => l.text), ['blinds', 'A: 60 raise', 'B: 40 call'], 'older reviews: the saved text');
  assert.equal(review.finalHandName(hand, 'a', 'a'), '상대 폴드');
  const showdown = settled({ board: ['2c', '3c', '4c', '9d', '11h'], players: [hp('a', { cards: ['2s', '2h'], revealed: true }), hp('b', { cards: ['3s', '13d'], revealed: true })],
    payouts: [{ playerId: 'a', amount: 100, handName: 'trips' }] });
  assert.equal(review.finalHandName(showdown, 'a', null), 'trips');
  assert.ok(review.finalHandName(showdown, 'b', null), 'a revealed loser gets its hand name');
  assert.equal(review.finalHandName({ ...showdown, players: [showdown.players[0], hp('b', { cards: null })] }, 'b', null), null, 'hidden hand: nothing');
  eq(review.reviewPots({ ...hand, potDisplay: { phase: 'complete', pots: [{ amount: 120, winnerIds: ['a'] }] } }), [{ amount: 120, winnerIds: ['a'] }]);
  assert.equal(review.signed(-60, String), '−60');
});

test('review panel: previous/next hand, BB units, hidden cards face down, no usage notes', () => {
  const states = []; let cursor = 0;
  const effects = [];
  const react = { useState(v) { const i = cursor++; if (!(i in states)) states[i] = v; return [states[i], x => { states[i] = typeof x === 'function' ? x(states[i]) : x; }]; }, useEffect: fn => effects.push(fn) };
  const betting = compile('apps/mobile/src/services/betting.ts');
  const { HandReviewButton } = compile('apps/mobile/src/components/HandReview.tsx', { react, 'react-native': native, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    './PokerCards': { CardFace: 'CardFace' }, '../services/betting': betting, '../services/handReview': review });
  const make = n => ({ hand: settled({ id: 'h' + n, number: n, players: [hp('a', { cards: ['14s', '13s'] }), hp('b', { shownCards: [null, '9h'] })] }), netChips: { a: -10, b: 10 }, startingStacks: { a: 1000, b: 1000 }, events: [] });
  const r = room(settled(), { handReviews: [make(1), make(3), make(2)] });
  const draw = inBB => { cursor = 0; return walk(HandReviewButton({ room: r, playerId: 'a', inBB })); };
  let v = draw(false);
  v.nodes.find(n => n.props?.testID === 'history-toggle').props.onPress();
  v = draw(false);
  const title = () => v.nodes.find(n => n.props?.testID === 'review-title').props.children;
  assert.equal(title(), '#3 · 10/20');
  assert.equal(v.nodes.find(n => n.props?.testID === 'review-newer').props.disabled, true);
  v.nodes.find(n => n.props?.testID === 'review-older').props.onPress();
  v = draw(true);
  assert.match(title(), /^#2 · .*BB/);
  const faces = v.nodes.filter(n => n.type === 'CardFace').map(n => [n.props.card, n.props.back]);
  eq(faces, [['14s', false], ['13s', false], [undefined, true], ['9h', false]], 'own cards, one shown card, the rest face down');
  assert.equal(v.text.join('').includes('최근 10개'), false, 'usage notes removed');
});

test('review panel (index mode): fetches only the shown hand, re-fetches on a new revision, marks voluntary shows', () => {
  const states = []; let cursor = 0; let effects = [];
  const deps = [];
  const react = { useState(v) { const i = cursor++; if (!(i in states)) states[i] = v; return [states[i], x => { states[i] = typeof x === 'function' ? x(states[i]) : x; }]; },
    useEffect(fn, d) { const i = effects.length; effects.push(() => { if (!deps[i] || d.some((x, k) => x !== deps[i][k])) { deps[i] = d; fn(); } }); } };
  const betting = compile('apps/mobile/src/services/betting.ts');
  const { HandReviewButton } = compile('apps/mobile/src/components/HandReview.tsx', { react, 'react-native': native, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    './PokerCards': { CardFace: 'CardFace' }, '../services/betting': betting, '../services/handReview': review });
  const index = [{ handId: 'h2', number: 2, revision: 5, smallBlind: 10, bigBlind: 20 }, { handId: 'h1', number: 1, revision: 3, smallBlind: 10, bigBlind: 20 }];
  const requested = [];
  const detail = { hand: settled({ id: 'h2', number: 2, revision: 5, players: [hp('a', { cards: ['14s', '13s'] }), hp('b', { cards: ['9h', '8h'], revealed: true, voluntaryShown: [0, 1] })] }), netChips: {}, events: [], revealSourcesKnown: true };
  const draw = (r, details) => { cursor = 0; effects = []; const v = walk(HandReviewButton({ room: r, playerId: 'a', details, onRequest: id => requested.push(id) })); effects.forEach(e => e()); return v; };
  const r = room(settled(), { handReviews: undefined, handReviewIndex: index });
  let v = draw(r, {});
  eq(requested, [], 'closed panel: nothing requested');
  v.nodes.find(n => n.props?.testID === 'history-toggle').props.onPress();
  v = draw(r, {});
  eq(requested, ['h2'], 'opening fetches the newest hand only');
  assert.ok(v.nodes.find(n => n.props?.testID === 'review-loading'));
  assert.equal(v.nodes.find(n => n.props?.testID === 'review-title').props.children, '#2 · 10/20', 'title from the index while loading');
  v = draw(r, { h2: detail });
  eq(requested, ['h2'], 'cached: no new request on re-render');
  assert.equal(v.nodes.filter(n => n.props?.testID === 'review-show').length, 1, 'voluntary show marked');
  v = draw(room(settled(), { handReviewIndex: [{ ...index[0], revision: 6 }, index[1]] }), { h2: detail });
  eq(requested, ['h2', 'h2'], 'new revision (a card was shown): fetched again once');
  v.nodes.find(n => n.props?.testID === 'review-older').props.onPress();
  draw(room(settled(), { handReviewIndex: [{ ...index[0], revision: 6 }, index[1]] }), { h2: detail });
  eq(requested, ['h2', 'h2', 'h1'], 'previous hand fetched when selected');
});

test('review source: voluntary, game (showdown), own, hidden, unknown for older reviews', () => {
  const known = { revealSourcesKnown: true }, old = {};
  assert.equal(review.revealSource(known, hp('b', { voluntaryShown: [1], shownCards: [null, '9h'] }), 'a'), 'voluntary');
  assert.equal(review.revealSource(known, hp('b', { cards: ['9h', '8h'], revealed: true }), 'a'), 'game');
  assert.equal(review.revealSource(old, hp('b', { cards: ['9h', '8h'], revealed: true }), 'a'), 'unknown', 'older review: never guessed');
  assert.equal(review.revealSource(known, hp('a', { cards: ['14s', '13s'] }), 'a'), 'own');
  assert.equal(review.revealSource(known, hp('b'), 'a'), 'hidden');
});

test('chat panel fits a short visible area (landscape keyboard, FT-BUG-014): no fixed 280 px on web, list shrinks', () => {
  const css = fs.readFileSync(path.join(root, 'apps/mobile/src/services/useWebLayout.web.ts'), 'utf8');
  assert.match(css, /\[data-chat-panel="true"\] \{ min-height:min\(280px,100%\); \}/);
  assert.match(css, /\[data-chat-panel="true"\] > \[data-testid="chat-list"\] \{ flex-shrink:1 !important; min-height:0 !important; \}/);
  const panelStyle = platform => {
    const states = []; let cursor = 0;
    const react = { useState(v) { const i = cursor++; if (!(i in states)) states[i] = v; return [states[i], () => {}]; }, useRef: v => ({ current: v }), useEffect() {} };
    const { TableChat } = compile('apps/mobile/src/components/TableChat.tsx', { '../hooks/useReducedMotion': { useReducedMotion: () => false }, react, 'react-native': { ...native, Platform: { OS: platform } }, '@boardgame/shared': shared, '../services/social': social });
    const v = walk(TableChat({ chat: { session: 's', loading: false, hasMore: false, messages: [] }, playerId: 'a', connected: true, onSend: () => true, onLoadOlder() {} }));
    const panel = v.nodes.find(n => n.props?.testID === 'web-modal-panel');
    return { flat: Object.assign({}, ...[panel.props.style].flat().filter(Boolean)), data: panel.props.dataSet };
  };
  const web = panelStyle('web'), ios = panelStyle('ios');
  assert.equal(web.flat.minHeight, undefined, 'web: height follows the visible viewport');
  assert.equal(web.flat.maxHeight, '100%');
  eq(web.data, { chatPanel: 'true' });
  assert.equal(ios.flat.minHeight, 280, 'native keeps the previous minimum');
});

test('review panel recovery (FT-BUG-016): closing releases the request; a failed fetch shows a retry control', () => {
  const states = []; let cursor = 0; let effects = []; const deps = [];
  const react = { useState(v) { const i = cursor++; if (!(i in states)) states[i] = v; return [states[i], x => { states[i] = typeof x === 'function' ? x(states[i]) : x; }]; },
    useEffect(fn, d) { const i = effects.length; effects.push(() => { if (!deps[i] || d.some((x, k) => x !== deps[i][k])) { deps[i] = d; fn(); } }); } };
  const { HandReviewButton } = compile('apps/mobile/src/components/HandReview.tsx', { react, 'react-native': native, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    './PokerCards': { CardFace: 'CardFace' }, '../services/betting': compile('apps/mobile/src/services/betting.ts'), '../services/handReview': review });
  const calls = [];
  const r = room(settled(), { handReviews: undefined, handReviewIndex: [{ handId: 'h2', number: 2, revision: 5, smallBlind: 10, bigBlind: 20 }] });
  const draw = failed => { cursor = 0; effects = []; const v = walk(HandReviewButton({ room: r, playerId: 'a', details: {}, failed, onRequest: id => calls.push(['request', id]), onRelease: () => calls.push(['release']) })); effects.forEach(e => e()); return v; };
  let v = draw(null);
  v.nodes.find(n => n.props?.testID === 'history-toggle').props.onPress();
  v = draw(null);
  assert.ok(v.nodes.find(n => n.props?.testID === 'review-loading'));
  v = draw('h2');
  assert.equal(v.nodes.some(n => n.props?.testID === 'review-loading'), false, 'not stuck loading after a failure');
  v.nodes.find(n => n.props?.testID === 'review-retry').props.onPress();
  v.nodes.find(n => n.props?.accessibilityLabel === '히스토리 닫기').props.onPress();
  draw(null);
  eq(calls, [['release'], ['request', 'h2'], ['request', 'h2'], ['release']], 'release while closed, request on open, retry on tap, release on close');
});

test('review panel (FT-BUG-016): a failed update keeps the cached review and offers a retry; success shows the new cards', () => {
  const states = []; let cursor = 0; let effects = []; const deps = [];
  const react = { useState(v) { const i = cursor++; if (!(i in states)) states[i] = v; return [states[i], x => { states[i] = typeof x === 'function' ? x(states[i]) : x; }]; },
    useEffect(fn, d) { const i = effects.length; effects.push(() => { if (!deps[i] || d.some((x, k) => x !== deps[i][k])) { deps[i] = d; fn(); } }); } };
  const { HandReviewButton } = compile('apps/mobile/src/components/HandReview.tsx', { react, 'react-native': native, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    './PokerCards': { CardFace: 'CardFace' }, '../services/betting': compile('apps/mobile/src/services/betting.ts'), '../services/handReview': review });
  const requested = [];
  const make = (revision, shown) => ({ hand: settled({ id: 'h2', number: 2, revision, players: [hp('a', { cards: ['14s', '13s'] }), hp('b', shown ? { voluntaryShown: [1], shownCards: [null, '8h'] } : {})] }), netChips: {}, events: [], revealSourcesKnown: true });
  const at = revision => room(settled(), { handReviews: undefined, handReviewIndex: [{ handId: 'h2', number: 2, revision, smallBlind: 10, bigBlind: 20 }] });
  const draw = (r, details, failed) => { cursor = 0; effects = []; const v = walk(HandReviewButton({ room: r, playerId: 'a', details, failed, onRequest: id => requested.push(id), onRelease() {} })); effects.forEach(e => e()); return v; };
  const has = (v, id) => v.nodes.some(n => n.props?.testID === id);
  const old = make(5, false);
  let v = draw(at(5), { h2: old }, null);
  v.nodes.find(n => n.props?.testID === 'history-toggle').props.onPress();
  v = draw(at(5), { h2: old }, null);
  eq(requested, ['h2']);
  v = draw(at(6), { h2: old }, null); // a card was shown: update in flight
  assert.ok(has(v, 'review-title') && !has(v, 'review-retry') && !has(v, 'review-loading'), 'old review stays while updating');
  v = draw(at(6), { h2: old }, 'h2'); // update timed out
  assert.ok(has(v, 'review-retry'), 'retry offered although a cached review exists');
  assert.ok(has(v, 'review-title') && !has(v, 'review-show'), 'old review still shown, without the new SHOW');
  eq(requested, ['h2', 'h2'], 'no automatic repeat after the failure');
  v.nodes.find(n => n.props?.testID === 'review-retry').props.onPress();
  eq(requested, ['h2', 'h2', 'h2']);
  v = draw(at(6), { h2: make(6, true) }, null);
  assert.ok(!has(v, 'review-retry') && has(v, 'review-show'), 'latest review with SHOW after the retry');
  assert.ok(v.nodes.filter(n => n.type === 'CardFace').some(n => n.props.card === '8h'), 'shown card visible');
});

test('[6-4-2 metal] chat and hand review keep names, testIDs, unread badge and previous/next limits in the in-game look', () => {
  const states = []; const refs = []; let cursor = 0;
  const react = { useState(v) { const i = cursor++; if (!(i in states)) states[i] = v; return [states[i], x => { states[i] = typeof x === 'function' ? x(states[i]) : x; }]; },
    useRef(v) { const i = cursor++; return refs[i] ??= { current: v }; }, useEffect() {} };
  const { TableChat } = compile('apps/mobile/src/components/TableChat.tsx', { '../hooks/useReducedMotion': { useReducedMotion: () => false }, react, 'react-native': native, '@boardgame/shared': shared, '../services/social': social });
  const chat = { session: 's1', loading: false, hasMore: false, messages: [{ seq: 1, senderId: 'b', nickname: 'B', text: 'hi', at: 0 }] };
  const drawChat = (c, connected = true) => { cursor = 0; return walk(TableChat({ chat: c, playerId: 'a', connected, metal: true, onSend: () => true, onLoadOlder() {} })); };
  let v = drawChat(chat);
  assert.equal(v.nodes.some(n => n.props?.testID === 'chat-unread'), false);
  v = drawChat({ ...chat, messages: [...chat.messages, { seq: 2, senderId: 'b', nickname: 'B', text: 'new', at: 1 }] });
  const toggle = v.nodes.find(n => n.props?.testID === 'chat-toggle');
  assert.equal(toggle.props.accessibilityLabel, '채팅 새 메시지 1개');
  assert.ok(v.nodes.find(n => n.props?.testID === 'chat-unread'), 'unread badge keeps its testID');
  assert.ok(v.nodes.some(n => n.props?.accessibilityLabel === '채팅 닫기'));
  assert.equal(v.nodes.find(n => n.props?.testID === 'chat-send').props.disabled, true, 'empty text cannot be sent');

  const effects = []; const rstates = []; let rc = 0;
  const rreact = { useState(x) { const i = rc++; if (!(i in rstates)) rstates[i] = x; return [rstates[i], y => { rstates[i] = typeof y === 'function' ? y(rstates[i]) : y; }]; }, useEffect: fn => effects.push(fn) };
  const betting = compile('apps/mobile/src/services/betting.ts');
  const { HandReviewButton } = compile('apps/mobile/src/components/HandReview.tsx', { react: rreact, 'react-native': native, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    './PokerCards': { CardFace: 'CardFace' }, '../services/betting': betting, '../services/handReview': review });
  const make = n => ({ hand: settled({ id: 'h' + n, number: n }), netChips: { a: -10, b: 10 }, startingStacks: { a: 1000, b: 1000 }, events: [] });
  const r = room(settled(), { handReviews: [make(1), make(2)] });
  const draw = () => { rc = 0; return walk(HandReviewButton({ room: r, playerId: 'a', metal: true })); };
  v = draw();
  const t = v.nodes.find(n => n.props?.testID === 'history-toggle');
  assert.equal(t.props.accessibilityLabel, '핸드 히스토리 열기'); assert.equal(t.props.accessibilityState.expanded, false);
  t.props.onPress(); v = draw();
  assert.equal(v.nodes.some(n => n.props?.testID === 'history-toggle'), false, 'the table arrow is hidden while review is open');
  assert.equal(v.nodes.find(n => n.props?.testID === 'review-newer').props.disabled, true, 'newest: no next');
  assert.equal(v.nodes.find(n => n.props?.testID === 'review-older').props.disabled, false);
  const close = v.nodes.find(n => n.props?.accessibilityLabel === '히스토리 닫기');
  assert.ok(close);
  close.props.onPress();
  assert.ok(draw().nodes.some(n => n.props?.testID === 'history-toggle'), 'the arrow returns after closing review');
});
