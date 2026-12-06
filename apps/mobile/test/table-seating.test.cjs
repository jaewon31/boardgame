const { approvalButtons, tableButton } = require('./design-stubs.cjs');
// Table seating UI (FT-FEAT-001~006 checks moved from the removed SeatPanel/RebuyButton, FT-FEAT-008).
const { designModules, playerPanel } = require('./design-stubs.cjs');
// Each test names the former check it carries over; the conditions are kept, only the component changed:
// seat grid → TableSeatMap/TableSeat, status line → ParticipationBanner, host rows → ApprovalPanel,
// stand-up and chip request buttons → left menu (SideMenuDrawer).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
const jsx = (type, props) => ({ type, props: props || {} });
function compile(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, require(id) {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (id in imports) return imports[id];
    if (id === '../design/outsideGame') return { outsideGame: {} };
    if (id === './GameInformation') return require('./game-information-harness.cjs').components;
    if (id === '../services/gameInformation') return require('./game-information-harness.cjs').info;
    // 6-5-6: shared fonts / Reduce Motion / metal glyph stand-ins for components that now use them.
    if (id === '../design/tokens') return { font: () => ({}) };
    if (id === '../hooks/useReducedMotion') return { useReducedMotion: () => false };
    if (id === '../design/MetalIcon') return { MetalGlyph: 'MetalGlyph', MetalIconButton: 'MetalIconButton', MetalLabelButton: 'MetalLabelButton' };
    throw Error(`Unexpected import: ${id}`);
  } });
  return exports;
}
const native = { View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput', Modal: 'Modal', KeyboardAvoidingView: 'KAV',
  Platform: { OS: 'web' }, StyleSheet: { create: x => x }, Animated: { View: 'AnimatedView', Value: function (v) { this.v = v; }, loop: () => ({ start() {}, stop() {} }), sequence() {}, timing() {} } };
const ActionButton = props => jsx('ActionButton', props);
const hooks = { useState: v => [typeof v === 'function' ? v() : v, () => {}], useEffect() {}, useRef: v => ({ current: v }) };
const shared = compile('packages/shared/src/settings.ts');
const participationModule = compile('apps/mobile/src/services/participation.ts');
const layout = compile('apps/mobile/src/services/tableLayout.ts');
const tableSeat = compile('apps/mobile/src/components/TableSeat.tsx', { '../hooks/useReducedMotion': { useReducedMotion: () => false }, react: hooks, 'react-native': native });
// TableSeatMap measures its width with onLayout; the test renders it at 390 px.
const { TableSeatMap } = compile('apps/mobile/src/components/TableSeatMap.tsx', { react: { useState: () => [390, () => {}] }, 'react-native': { ...native, Image: 'Image', useWindowDimensions: () => ({ height: 844 }) },
  '../services/participation': participationModule, '../services/tableLayout': layout, './TableSeat': tableSeat,
  './PlayerPanel': { EmptySeatPanel: 'EmptySeatPanel', PlayerPanel: 'PlayerPanel' }, '../services/playerPanel': playerPanel,
  '../design/tableSkins': compile('apps/mobile/src/design/tableSkins.ts', { './assets': { assets: { tables: { holdemPortrait: { aspectRatio: 941 / 1672 } } } } }) });
const { ParticipationBanner } = compile('apps/mobile/src/components/ParticipationBanner.tsx', { 'react-native': native, '../services/participation': participationModule, './ActionButton': { ActionButton }, './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton) });
const approvals = compile('apps/mobile/src/components/ApprovalPanel.tsx', { 'react-native': native, './ActionButton': { ActionButton }, './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton) });
const rebuyPanel = compile('apps/mobile/src/components/RebuyPanel.tsx', { 'react-native': native, '@boardgame/shared': shared, './ActionButton': { ActionButton }, './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton) });
const profitBoard = compile('apps/mobile/src/components/ProfitBoard.tsx', { 'react-native': native, '../services/profit': compile('apps/mobile/src/services/profit.ts') });
const { SideMenuDrawer } = compile('apps/mobile/src/components/SideMenu.tsx', { react: hooks, 'react-native': native,
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }, '../services/shareInvite': { shareInvite: async () => {} },
  '../services/platformUI': { copyText: async () => {} }, '../services/participation': participationModule, './ActionButton': { ActionButton }, './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton),
  './ApprovalPanel': approvals, './ProfitBoard': profitBoard, './RebuyPanel': rebuyPanel, '../design/MetalIcon': designModules['../design/MetalIcon'] });
const { seatsOf, viewerSeat: mySeat } = participationModule;

const text = node => node == null || typeof node === 'boolean' ? '' : Array.isArray(node) ? node.map(text).join('') : typeof node === 'object' ? text(node.props.children) : String(node);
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
  return { nodes, all: nodes.map(text).join('\n'), button: title => nodes.find(x => x.type === 'ActionButton' && x.props.title === title) };
}
/** Renders the lobby table, the participation line and the host approvals for one viewer. */
function render(room, playerId, connected = true) {
  const calls = [];
  const map = walk(TableSeatMap({ room, playerId, connected, onPick: s => calls.push(['request', s]) }));
  const banner = walk(ParticipationBanner({ room, playerId, connected, onCancelSeat: () => calls.push(['cancel']) }));
  const host = walk(approvals.ApprovalPanel({ room, playerId, connected, onResolveSeat: (id, ok) => calls.push(['resolve', id, ok]) }));
  const seat = n => map.nodes.find(x => x.type === 'Pressable' && String(x.props.accessibilityLabel).startsWith(`${n}번 자리`));
  const button = title => banner.button(title) ?? host.button(title);
  return { calls, seat, button, map, host, all: [map.all, banner.all, host.all].join('\n') };
}
// 6-5-1: the menu has one look (metal pill buttons, lobby and game). `button(title)` finds a pill button by its name and
// exposes the same { title, disabled, onPress } the tests read; host approvals (ApprovalButtons stand-in) stay ActionButtons.
function menu(room, playerId, connected = true) {
  const calls = [];
  const view = walk(SideMenuDrawer({ room, playerId, connected, open: true, onClose() {}, onLeave() {}, onStandUp: () => calls.push(['stand']), onResolveSeat() {},
    onRequestRebuy: v => calls.push(['rebuy', v]), onCancelRebuy() {}, onResolveRebuy() {} }));
  const pills = view.nodes.filter(n => n.type === 'Pressable' && JSON.stringify(n.props.children ?? null).includes('metal-pill'));
  const button = title => { const n = pills.find(x => x.props.accessibilityLabel === title);
    return n ? { type: 'MetalLabelButton', props: { title, disabled: !!n.props.disabled, onPress: n.props.onPress } } : view.button(title); };
  return { ...view, calls, pills, button };
}
const base = (extra = {}) => ({ code: 'ABCDEFGH', game: 'holdem', hostId: 'h', maxPlayers: 6, seatRequests: [], seatNotice: null,
  players: [{ id: 'h', nickname: '방장', connected: true, seat: 0 }, { id: 'g', nickname: '친구', connected: true, seat: null }], ...extra });

test('[SeatPanel: six fixed seats] an unseated guest can request an empty seat but not an occupied one', () => {
  const view = render(base(), 'g');
  assert.equal(seatsOf(base()).length, 6);
  assert.equal(view.seat(1).props.disabled, true, 'host seat');
  assert.match(view.seat(1).props.accessibilityLabel, /방장/);
  assert.equal(view.seat(4).props.disabled, false);
  view.seat(4).props.onPress();
  assert.deepEqual(view.calls, [['request', 3]], 'seat 4 is index 3');
  assert.match(view.all, /방장에게 착석을 요청/);
  assert.equal(render(base(), 'g', false).seat(4).props.disabled, true, 'offline cannot request');
});

test('[SeatPanel: host starts unseated] the host picks any seat directly', () => {
  const room = base({ players: [{ id: 'h', nickname: '방장', connected: true, seat: null }, { id: 'g', nickname: '친구', connected: true, seat: null }] });
  const view = render(room, 'h');
  assert.match(view.all, /빈자리를 누르면 바로 앉아요/);
  assert.equal(mySeat(room, 'h'), null);
  for (let n = 1; n <= 6; n++) assert.equal(view.seat(n).props.disabled, false);
  view.seat(1).props.onPress();
  assert.deepEqual(view.calls, [['request', 0]]);
});

test('[SeatPanel: pending request] reserves the seat, shows waiting state and can be cancelled', () => {
  const room = base({ seatRequests: [{ id: 'r1', playerId: 'g', nickname: '친구', seat: 2, kind: 'sit', stack: 1000, requestedAt: 1 }] });
  const view = render(room, 'g');
  assert.match(view.all, /3번 자리 · 방장 승인 대기 중/);
  assert.equal(view.seat(3).props.disabled, true);
  assert.equal(view.seat(5).props.disabled, true, 'no second request while pending');
  view.button('착석 요청 취소').props.onPress();
  assert.deepEqual(view.calls, [['cancel']]);
  assert.equal(view.host.nodes.some(n => n.props?.testID === 'seat-request'), false, 'only the host gets approve/reject');
});

test('[SeatPanel: host decision] host sees requester, seat and chip balance and can approve or reject', () => {
  const room = base({ seatRequests: [{ id: 'r1', playerId: 'g', nickname: '친구', seat: 2, kind: 'resit', stack: 1250, requestedAt: 1 }] });
  const view = render(room, 'h');
  assert.match(view.all, /친구 · 3번 자리 · 재착석 · 보유 1,250칩/);
  view.button('승인').props.onPress(); view.button('거절').props.onPress();
  assert.deepEqual(view.calls, [['resolve', 'r1', true], ['resolve', 'r1', false]]);
});

test('[SeatPanel: rejection, in-hand hint, seated, legacy] rejection notice, next-hand hint, seated player and older servers', () => {
  assert.match(render(base({ seatNotice: { requestId: 'r', seat: 1, approved: false, at: 1 } }), 'g').all, /2번 자리 요청을 거절/);
  assert.match(render(base({ holdem: { street: 'flop', players: [] } }), 'g').all, /다음 판부터 참여/);
  const seated = render(base({ players: [{ id: 'h', nickname: '방장', connected: true, seat: 0 }, { id: 'g', nickname: '친구', connected: true, seat: 5 }] }), 'g');
  assert.equal(seated.seat(2).props.disabled, true, 'a seated player cannot pick another seat');
  // Older server without seat fields: everyone counts as seated, nothing is requestable.
  const legacy = base({ players: [{ id: 'h', nickname: '방장', connected: true }, { id: 'g', nickname: '친구', connected: true }], seatRequests: undefined });
  assert.equal(mySeat(legacy, 'g'), 1);
  assert.ok(render(legacy, 'g').map.nodes.filter(x => x.type === 'Pressable').every(x => x.props.disabled === true));
});

// FT-FEAT-003/004: stand-up control, kept balance and held-seat display (server-owned state only).
const held = (extra = {}) => base({ players: [
  { id: 'h', nickname: '방장', connected: true, seat: 0, stack: 990, seatHeldUntil: null, standingUp: false },
  { id: 'g', nickname: '친구', connected: true, seat: 1, stack: 1010, seatHeldUntil: null, standingUp: false },
  { id: 'x', nickname: '구경', connected: true, seat: null, stack: 1250, seatHeldUntil: null, standingUp: false }], ...extra });

test('[SeatPanel: stand-up] a seated player can stand up from the menu; the button only sends a command', () => {
  const view = menu(held(), 'g');
  view.button('자리에서 일어나기').props.onPress();
  assert.deepEqual(view.calls, [['stand']]);
  assert.equal(menu(held(), 'g', false).button('자리에서 일어나기').props.disabled, true, 'offline cannot stand up');
});

test('[SeatPanel: pending stand-up] after-hand notice and kept balance, without a second button', () => {
  const room = held();
  room.players[1].standingUp = true;
  assert.match(render(room, 'g').all, /이번 판이 끝나면 자리에서 일어나요\. 보유 1,010칩은 그대로 보관돼요/);
  assert.equal(menu(room, 'g').button('자리에서 일어나기'), undefined);
  assert.match(render(room, 'h').seat(2).props.accessibilityLabel, /친구/);
  assert.match(render(room, 'h').all, /이번 판 후 일어남/);
});

test('[SeatPanel: spectator and held seat] a spectator sees its kept balance; a disconnected seat shows it is held', () => {
  assert.match(render(held(), 'x').all, /보유 1,250칩 · 테이블의 빈자리를 눌러 방장에게 착석을 요청하세요/);
  assert.equal(menu(held(), 'x').button('자리에서 일어나기'), undefined);
  const away = held();
  Object.assign(away.players[1], { connected: false, seatHeldUntil: Date.now() + 180000 });
  assert.match(render(away, 'h').all, /연결 끊김 · 자리 보존 중/);
});

test('[SeatPanel: older servers] no stand-up support means no stand-up control', () => {
  const room = base({ players: [{ id: 'h', nickname: '방장', connected: true, seat: 0 }, { id: 'g', nickname: '친구', connected: true, seat: 1 }] });
  assert.equal(menu(room, 'g').button('자리에서 일어나기'), undefined);
  assert.equal(participationModule.canStandUp(room, 'g'), false);
});

test('[SeatPanel: restore and next hand] reconnect inside the hold shows the restored seat; a seat taken mid-hand shows the next-hand notice', () => {
  const restored = held({ seatRestore: { seat: 1, stack: 1010, at: 1 } });
  assert.match(render(restored, 'g').all, /연결이 복구됐어요\. 2번 자리와 보유 1,010칩을 그대로 이어가요/);
  const midHand = held({ holdem: { street: 'flop', players: [{ id: 'h' }, { id: 'x' }] } });
  assert.match(render(midHand, 'g').all, /2번 자리에 앉았어요\. 다음 판부터 카드를 받아요/);
  assert.doesNotMatch(render(held({ holdem: { street: 'flop', players: [{ id: 'h' }, { id: 'g' }] } }), 'g').all, /다음 판부터 카드/);
});

test('[SeatPanel: chip control with stand-up] a rebuy-capable server gives seated players both controls in the menu', () => {
  const view = menu({ ...held(), rebuyRequests: [] }, 'g');
  assert.ok(view.button('자리에서 일어나기'));
  assert.ok(view.button('칩 추가 요청'));
  assert.ok(menu({ ...held(), rebuyRequests: [] }, 'x').button('칩 추가 요청'), 'spectators too');
});

test('[SeatPanel: capacity] capacity six renders all ten physical positions and permits seat ten', () => {
  const room = base({ seatCount: 10, maxMembers: 20 });
  const view = render(room, 'g');
  assert.equal(seatsOf(room).length, 10);
  assert.equal(view.map.nodes.filter(x => x.type === 'Pressable').length, 10);
  assert.equal(view.seat(10).props.disabled, false);
  view.seat(10).props.onPress(); assert.deepEqual(view.calls, [['request', 9]]);
});

test('[SeatPanel: capacity] seated plus pending capacity disables empty physical seats until cancellation', () => {
  const room = base({ maxPlayers: 2, seatCount: 10, seatRequests: [{ id: 'q', playerId: 'other', seat: 8, nickname: 'O' }] });
  assert.equal(render(room, 'g').seat(10).props.disabled, true);
  room.seatRequests = []; assert.equal(render(room, 'g').seat(10).props.disabled, false);
});

const rebuyRequest = { id: 'r1', playerId: 'g', nickname: '친구', amount: 700, stack: 1000, pendingChips: 0, expectedStack: 1700, requestedAt: 1 };
const chipsRoom = (extra = {}) => ({ code: 'ABCDEFGH', game: 'holdem', hostId: 'h', maxPlayers: 6, rebuyRequests: [], rebuyNotice: null, seatRequests: [],
  players: [{ id: 'h', nickname: '방장', connected: true, seat: 0, stack: 990, pendingChips: 0 }, { id: 'g', nickname: '친구', connected: true, seat: 1, stack: 1000, pendingChips: 0 }], ...extra });
test('[RebuyButton] chip request control: shown, hidden while a request (or a buy-in with a seat) is pending, hidden on older servers', () => {
  assert.ok(menu(chipsRoom(), 'g').button('칩 추가 요청'));
  assert.equal(menu(chipsRoom({ rebuyRequests: [rebuyRequest] }), 'g').button('칩 추가 요청'), undefined);
  const withSeat = chipsRoom({ players: [chipsRoom().players[0], { ...chipsRoom().players[1], seat: null }],
    seatRequests: [{ id: 's1', playerId: 'g', nickname: '친구', seat: 3, kind: 'sit', stack: 1000, requestedAt: 1, extraChips: 500 }] });
  assert.equal(menu(withSeat, 'g').button('칩 추가 요청'), undefined, 'the buy-in sent with the seat is the one pending chip request');
  const legacy = chipsRoom(); delete legacy.rebuyRequests;
  assert.equal(menu(legacy, 'g').button('칩 추가 요청'), undefined);
  assert.ok(menu(chipsRoom(), 'h').button('칩 추가'), 'host label');
});

test('seat + buy-in in one host row: requested buy-in total and the extra chips; one approve/reject pair', () => {
  const room = chipsRoom({ players: [chipsRoom().players[0], { ...chipsRoom().players[1], seat: null }],
    seatRequests: [{ id: 's1', playerId: 'g', nickname: '친구', seat: 3, kind: 'sit', stack: 1000, requestedAt: 1, extraChips: 500 }] });
  const view = render(room, 'h');
  assert.match(view.all, /친구 · 4번 자리 · 보유 1,000칩/);
  assert.match(view.all, /바이인 1,500칩 \(추가 \+500\) · 승인하면 자리와 칩이 함께 반영/);
  assert.equal(view.host.nodes.filter(n => n.type === 'ActionButton' && n.props.title === '승인').length, 1);
  assert.equal(approvals.pendingApprovals(room, 'h'), 1, 'one request on the badge');
  assert.match(render(room, 'g').all, /4번 자리 · 추가 칩 \+500칩 포함 · 방장 승인 대기 중/);
});

// FT-FEAT-008 follow-up: players of the running hand vs. the room's current seats.
const handStatus = compile('apps/mobile/src/services/handStatus.ts');
const handRoom = () => {
  const hp = (id, nickname, extra = {}) => ({ id, nickname, stack: 900, roundBet: 0, totalBet: 0, folded: false, allIn: false, cards: null, revealed: false, ...extra });
  return {
    code: 'ABCDEFGH', game: 'holdem', hostId: 'a', maxPlayers: 10, seatCount: 10, seatRequests: [], rebuyRequests: [], settings: { turnSeconds: 30 },
    players: [
      { id: 'a', nickname: 'A', connected: true, seat: 0, stack: 900 },
      { id: 'b', nickname: 'B', connected: false, seat: 4, stack: 0, seatHeldUntil: Date.now() + 9e4 },
      { id: 'e', nickname: 'E', connected: true, seat: 2, stack: 900, standingUp: true },
      { id: 'n', nickname: 'N', connected: true, seat: 7, stack: 1000 }, // sat down after C left; dealt from the next hand
    ],
    handSeats: { a: 0, b: 4, c: 7, e: 2 },
    holdem: { id: 'h1', number: 3, street: 'turn', pot: 300, board: [], players: [hp('a', 'A'), hp('b', 'B', { allIn: true, stack: 0, totalBet: 120 }),
      hp('c', 'C', { folded: true, totalBet: 20 }), hp('e', 'E', { totalBet: 40 })], payouts: [], refunds: [], pots: [], actorId: 'e', bigBlind: 20, smallBlind: 10, canReveal: false },
  };
};
test('seat status: left (fold / all-in), disconnected, all-in then disconnected, standing up, winner after leaving', () => {
  const room = handRoom(), hand = room.holdem, p = id => hand.players.find(x => x.id === id);
  // 6-4-6 (FT-UI-019): the old seat line (handStatus.handPlayerStatus) was replaced by the panel status pill + avatar mark
  // (6-4-1) and is removed; the same eight situations are checked on what the table shows now.
  const { panelStatus, panelStateFor, presence } = playerPanel;
  const seat = (player, h = hand) => { const st = panelStateFor(player, h, room, 9); return [panelStatus(st).label, presence(st).text]; };
  assert.deepEqual(seat(p('c')), ['퇴장 · FOLD', '퇴장']);
  assert.deepEqual(seat({ ...p('c'), folded: false, allIn: true }), ['퇴장 · ALL-IN', '퇴장']);
  assert.deepEqual(seat(p('b')), ['ALL-IN', '재접속 대기'], 'all-in, then disconnected (seat held)');
  assert.deepEqual(seat({ ...p('b'), allIn: false }), ['자리 보존', '재접속 대기']);
  assert.deepEqual(seat({ ...p('b'), allIn: false, folded: true }), ['FOLD', '재접속 대기']);
  assert.deepEqual(seat(p('e')), ['9', ''], 'on the clock');
  assert.deepEqual(seat(p('e'), { ...hand, actorId: 'a' }), ['판 후 일어남', '']);
  assert.deepEqual(seat(p('c'), { ...hand, payouts: [{ playerId: 'c', amount: 50 }] }), ['WINNER', '퇴장'], 'winner after leaving');
  assert.equal(handStatus.showContribution(p('c'), room), true, 'left: bets shown on the table');
  assert.equal(handStatus.showContribution(p('b'), room), true, 'disconnected: bets shown');
  assert.equal(handStatus.showContribution(p('e'), room), false);
  assert.equal(handStatus.handSeatOf(room, 'c'), 7, 'hand seat kept after leaving');
  assert.equal(handStatus.handSeatOf({ ...room, handSeats: undefined }, 'c'), undefined, 'older servers: no seat for a departed player');
});

test('table: the departed player stays at its hand seat with status and bets; the room seat state is separate', () => {
  const stub = { PlayingCard: 'PlayingCard' };
  const { PokerTable } = compile('apps/mobile/src/components/PokerTable.tsx', { ...designModules, 'react-native': { ...native, Image: 'Image' }, './PokerCards': stub, './PokerChip': { ChipStack: 'ChipStack' },
    '../services/betting': { chipLabel: v => String(v) }, '../services/participation': participationModule, '../services/tableLayout': layout, './TableSeat': tableSeat,
    '../services/handStatus': handStatus, '../services/social': compile('apps/mobile/src/services/social.ts'), './Reactions': { ReactionLayer: 'ReactionLayer', ReactionPicker: 'ReactionPicker' } });
  const view = walk(PokerTable({ room: handRoom(), playerId: 'a', seconds: 9, connected: true, width: 390, height: 600, onReveal() {}, onPickSeat() {} }));
  const seatView = label => view.nodes.find(n => n.props?.testID === 'web-seat' && n.props.accessibilityLabel === label);
  const c = seatView('C 자리');
  assert.ok(c, 'C is drawn although no longer a room member');
  // FT-UI-022 panel: one status pill (+ connection mark on the avatar); the contribution moves to the seat's bet spot.
  assert.match(walk(c).all, /퇴장 · FOLD/);
  // FT-UI-022 bet layer: every bet/contribution pill is placed on the felt by betPlacement (not inside the seat box).
  const betTexts = view.nodes.filter(n => n.props?.testID === 'seat-bet').map(n => walk(n).all.replace(/\s+/g, ' ').trim());
  assert.ok(betTexts.some(t => /^팟 기여 20( |$)/.test(t)), `C's contribution is on the table (${betTexts.join(' | ')})`);
  const b = seatView('B 자리');
  assert.match(walk(b).all, /ALL-IN/);
  assert.ok(betTexts.some(t => /^팟 기여 120( |$)/.test(t)), "B's contribution is on the table");
  assert.ok(walk(b).nodes.some(n => /^avatar-mark-(offline|reconnect)$/.test(n.props?.testID ?? '')), 'B shows the connection mark (offline or reconnect-waiting)');
  const e = seatView('E 자리');
  assert.ok(walk(e).nodes.some(n => n.props?.testID === 'turn-timer' && /9초 남음/.test(n.props.accessibilityLabel)), 'E is on the clock');
  assert.equal(view.nodes.some(n => String(n.props?.accessibilityLabel).startsWith('8번 자리 N')), false, 'seat 8 shows the hand player until the hand ends');
  assert.ok(view.nodes.some(n => n.props?.testID === 'web-hero'));
});

test('chip reset warnings: settings that reset chips (and the ranking) are detected; the new-game dialog says so', () => {
  const { resetsChips } = compile('apps/mobile/src/components/RoomSettingsEditor.tsx', { react: hooks,
    'react-native': { ...native, Keyboard: { dismiss() {} } }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@boardgame/shared': shared, './ActionButton': { ActionButton }, './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton),
    '../design/GemSurface': designModules['../design/GemSurface'], '../design/MetalIcon': designModules['../design/MetalIcon'] });
  const initial = { startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30, maxRebuy: 1000 };
  const values = v => Object.fromEntries(Object.entries({ ...initial, ...v }).map(([k, x]) => [k, String(x)]));
  assert.equal(resetsChips(initial, values({})), false);
  assert.equal(resetsChips(initial, values({ maxRebuy: 5000 })), false, 'rebuy limit only: no reset (server rule)');
  for (const k of ['startingChips', 'smallBlind', 'bigBlind', 'turnSeconds']) assert.equal(resetsChips(initial, values({ [k]: initial[k] + 1 })), true, k);
  const editor = fs.readFileSync(path.join(root, 'apps/mobile/src/components/RoomSettingsEditor.tsx'), 'utf8');
  assert.match(editor, /칩 증감 순위표\(순수익\)도 0부터 다시 시작/);
  assert.match(fs.readFileSync(path.join(root, 'apps/mobile/src/screens/LobbyScreen.tsx'), 'utf8'), /<RoomSettingsEditor existingRoom /);
  assert.match(fs.readFileSync(path.join(root, 'apps/mobile/src/screens/GameScreen.tsx'), 'utf8'), /새 경기를 준비할까요\?[^\n]*칩 증감 순위표\(순수익\)도 0부터 다시 시작/);
});

test('[6-4-2 / 6-5-1 metal menu] every menu action is a named pill button; offline disables all actions; handlers run', () => {
  // The previous (ActionButton) look was removed in 6-5-1; this keeps the titles, the disabled rule and the handlers covered.
  const names = view => view.pills.map(n => n.props.accessibilityLabel);
  for (const [room, who] of [[held(), 'g'], [held(), 'x'], [{ ...held(), rebuyRequests: [] }, 'g']]) for (const connected of [true, false]) {
    const view = menu(room, who, connected);
    assert.equal(names(view).includes('초대 코드 복사'), false);
    for (const title of ['초대 링크 공유', '방 나가기']) assert.ok(names(view).includes(title), `${who} has ${title}`);
    for (const n of view.pills) assert.equal(!!n.props.disabled, !connected, `${who} ${n.props.accessibilityLabel} connected=${connected}`);
  }
  const view = menu(held(), 'g', true);
  view.button('자리에서 일어나기').props.onPress();
  assert.deepEqual(view.calls, [['stand']]);
  assert.ok(view.nodes.some(n => n.type === 'Pressable' && n.props.accessibilityLabel === '메뉴 닫기'), 'close keeps its name');
});
