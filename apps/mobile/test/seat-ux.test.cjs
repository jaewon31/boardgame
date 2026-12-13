const { approvalButtons, tableButton, designModules } = require('./design-stubs.cjs');
// FT-FEAT-008: table seating, participation states, chip ranking, host approvals (pure logic + panels).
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
    if (id === "../design/outsideGame") return { outsideGame: {} };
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
// vm-context values are re-created in this realm so deepStrictEqual compares structure only.
const plain = fn => (...args) => JSON.parse(JSON.stringify(fn(...args)));
const native = { View: 'View', Text: 'Text', Pressable: 'Pressable', StyleSheet: { create: x => x } };
const ActionButton = props => jsx('ActionButton', props);
const participationModule = compile('apps/mobile/src/services/participation.ts');
const { participation, canPickSeat, capacityFull } = participationModule;
const profitModule = compile('apps/mobile/src/services/profit.ts');
const profitBoard = plain(profitModule.profitBoard), { formatNet } = profitModule;
const layout = compile('apps/mobile/src/services/tableLayout.ts');
const seatRing = plain(layout.seatRing), ringSlots = plain(layout.ringSlots), rowTops = plain(layout.rowTops);
const shared = { DEFAULT_SETTINGS: { startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30 }, MAX_REBUY_CHIPS: 1_000_000_000,
  rebuyLimit: s => s.maxRebuy ?? s.startingChips };
const rebuyModule = compile('apps/mobile/src/components/RebuyPanel.tsx', { react: { useState: v => [v, () => {}] },
  'react-native': { ...native, KeyboardAvoidingView: 'KAV', Modal: 'Modal', Platform: { OS: 'web' }, TextInput: 'TextInput' }, '@boardgame/shared': shared, './ActionButton': { ActionButton }, './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton) });
const buyInModule = compile('apps/mobile/src/components/BuyInSheet.tsx', { '../hooks/useReducedMotion': { useReducedMotion: () => false }, react: { useEffect() {}, useState: v => [v, () => {}] },
  'react-native': { ...native, KeyboardAvoidingView: 'KAV', Modal: 'Modal', Platform: { OS: 'web' }, TextInput: 'TextInput' },
  '@boardgame/shared': shared, './ActionButton': { ActionButton }, './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton), './RebuyPanel': rebuyModule,
  '../design/GemSurface': designModules['../design/GemSurface'] });
const buyInPlan = plain(buyInModule.buyInPlan);
const { ApprovalPanel, pendingApprovals } = compile('apps/mobile/src/components/ApprovalPanel.tsx', { 'react-native': native, './ActionButton': { ActionButton }, './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton) });
const { ProfitBoard } = compile('apps/mobile/src/components/ProfitBoard.tsx', { 'react-native': native, '../services/profit': profitModule });
const { seatInfo } = compile('apps/mobile/src/components/TableSeat.tsx', { '../hooks/useReducedMotion': { useReducedMotion: () => false }, react: { useEffect() {}, useRef: v => ({ current: v }) },
  'react-native': { ...native, Animated: { View: 'AnimatedView', Value: function (v) { this.v = v; } }, Platform: { OS: 'web' } } });

const text = node => node == null || typeof node === 'boolean' ? '' : Array.isArray(node) ? node.map(text).join('') : typeof node === 'object' ? text(node.props.children) : String(node);
function flatten(element) {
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
const base = (extra = {}) => ({ code: 'ABCDEFGH', game: 'holdem', hostId: 'h', maxPlayers: 6, seatCount: 10, maxMembers: 20, seatRequests: [], seatNotice: null, rebuyRequests: [],
  settings: { startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30 },
  players: [{ id: 'h', nickname: '방장', connected: true, seat: 0, stack: 1000, pendingChips: 0, standingUp: false, paidIn: 1000, net: 0 },
    { id: 'g', nickname: '친구', connected: true, seat: null, stack: 1000, pendingChips: 0, standingUp: false, paidIn: 1000, net: 0 }], ...extra });

test('participation: can sit, waiting approval, rejected, spectating when full', () => {
  assert.equal(participation(base(), 'g', true).kind, 'can-sit');
  assert.match(participation(base(), 'g', true).text, /테이블의 빈자리를 눌러 방장에게 착석을 요청/);
  assert.match(participation(base({ holdem: { street: 'flop', players: [] } }), 'g', true).text, /다음 판부터 참여/);
  const pending = base({ seatRequests: [{ id: 'r', playerId: 'g', nickname: '친구', seat: 4, kind: 'sit', stack: 1000, requestedAt: 1 }] });
  assert.deepEqual([participation(pending, 'g', true).kind, participation(pending, 'g', true).seat], ['pending', 4]);
  assert.match(participation(pending, 'g', true).text, /5번 자리 · 방장 승인 대기 중/);
  const rejected = base({ seatNotice: { requestId: 'r', seat: 2, approved: false, at: 1 } });
  assert.equal(participation(rejected, 'g', true).kind, 'rejected');
  assert.match(participation(rejected, 'g', true).text, /3번 자리 요청을 거절/);
  const full = base({ maxPlayers: 2, players: [...base().players, { id: 'x', nickname: 'X', connected: true, seat: 3, stack: 1000 }] });
  assert.equal(capacityFull(full), true);
  assert.equal(participation(full, 'g', true).kind, 'spectating');
  assert.match(participation(full, 'g', true).text, /관전 중 · 착석 정원이 찼어요/);
  assert.equal(canPickSeat(full, 'g', true), false);
});

test('participation: next-hand wait, playing, standing up, reconnecting and restored seat', () => {
  const seated = base({ players: [base().players[0], { ...base().players[1], seat: 5 }] });
  assert.equal(participation(seated, 'g', true).kind, 'seated');
  const midHand = { ...seated, holdem: { street: 'turn', players: [{ id: 'h' }, { id: 'x' }] } };
  assert.equal(participation(midHand, 'g', true).kind, 'waiting-next-hand');
  assert.match(participation(midHand, 'g', true).text, /6번 자리에 앉았어요\. 다음 판부터 카드를 받아요/);
  assert.equal(participation({ ...seated, holdem: { street: 'turn', players: [{ id: 'g' }] } }, 'g', true).kind, 'playing');
  const standing = base({ players: [base().players[0], { ...base().players[1], seat: 5, standingUp: true, stack: 1250 }] });
  assert.match(participation(standing, 'g', true).text, /이번 판이 끝나면 자리에서 일어나요\. 보유 1,250칩은 그대로/);
  assert.equal(participation(seated, 'g', false).kind, 'reconnecting');
  assert.match(participation(seated, 'g', false).text, /6번 자리와 칩은 잠시 보존/);
  assert.equal(participation({ ...seated, seatRestore: { seat: 5, stack: 990, at: 1 } }, 'g', true).kind, 'restored');
  assert.equal(canPickSeat(seated, 'g', true), false, 'a seated player cannot take a second seat');
  assert.equal(canPickSeat(base(), 'g', false), false, 'offline cannot request');
});

test('table seat labels keep the "N번 자리 …" names; requests reserve, held seats say so', () => {
  const room = base({ seatRequests: [{ id: 'r', playerId: 'g', nickname: '친구', seat: 4, kind: 'sit', stack: 1000, requestedAt: 1 }],
    players: [base().players[0], base().players[1], { id: 'x', nickname: '끊김', connected: false, seat: 7, seatHeldUntil: Date.now() + 9e4, stack: 900 }] });
  // 7-3 (FT-UI-035, user-approved): the host is shown by the crown; the state line no longer starts with "방장 · ".
  assert.deepEqual([seatInfo(room, 0, 'g').label, seatInfo(room, 0, 'g').detail, seatInfo(room, 0, 'g').host], ['방장', '착석', true]);
  assert.equal(seatInfo(room, 4, 'h').label, '친구 요청 중');
  assert.equal(seatInfo(room, 4, 'h').reserved, true);
  assert.equal(seatInfo(room, 7, 'h').detail, '연결 끊김 · 자리 보존 중');
  assert.equal(seatInfo(room, 9, 'h').label, '빈자리');
  assert.equal(seatInfo({ ...room, holdem: { street: 'flop', players: [{ id: 'x' }] } }, 0, 'g').detail, '다음 판 참여');
});

test('ten physical seats around the table; the viewer\'s seat is left for the bottom centre', () => {
  assert.deepEqual(seatRing(10, 3), [4, 5, 6, 7, 8, 9, 0, 1, 2]);
  assert.deepEqual(seatRing(10, null), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const nine = ringSlots(seatRing(10, 3));
  assert.equal(nine.length, 9);
  assert.equal(new Set(nine.map(s => `${s.x}:${s.row}`)).size, 9, 'every seat has its own position');
  assert.deepEqual(nine.filter(s => s.row === 0).map(s => s.x), [0.5]);
  const ten = ringSlots(seatRing(10, null));
  assert.equal(new Set(ten.map(s => `${s.x}:${s.row}`)).size, 10);
  assert.equal(ten.filter(s => s.row === 0).length, 2);
  // Empty rows are short; rows with players are full height; spare space stretches them.
  const { tops, needed } = rowTops(nine, seat => seat === 4, 128, 56, 0);
  assert.equal(needed, 128 + 56 * 4);
  assert.ok(tops.every((t, i) => i === 0 || t > tops[i - 1]));
  assert.equal(rowTops(nine, () => false, 128, 56, 560).heights.reduce((a, b) => a + b, 0), 560);
});

test('buy-in amount: from the held chips up to held + the rebuy limit; the part above the held chips is the extra request', () => {
  assert.deepEqual(buyInPlan(base(), 'g', 3, ''), { seat: 3 }, 'empty = sit with the held chips, no extra');
  assert.deepEqual(buyInPlan(base(), 'g', 3, '1000'), { seat: 3 });
  assert.deepEqual(buyInPlan(base(), 'g', 3, '1500'), { seat: 3, extra: 500 });
  assert.match(buyInPlan(base(), 'g', 3, '2001').error, /최대 2,000칩까지 \(보유 1,000 \+ 1회 추가 1,000\)/);
  assert.match(buyInPlan(base(), 'g', 3, '900').error, /보유 칩 1,000칩보다 적게/);
  assert.match(buyInPlan(base(), 'g', 3, '1.5').error, /정수/);
  const broke = base({ players: [base().players[0], { ...base().players[1], stack: 0 }] });
  assert.match(buyInPlan(broke, 'g', 3, '').error, /보유 칩이 없어요/);
  assert.deepEqual(buyInPlan(broke, 'g', 3, '800'), { seat: 3, extra: 800 });
  assert.deepEqual(buyInPlan({ ...base(), settings: { ...base().settings, maxRebuy: 5000 } }, 'g', 3, '6000'), { seat: 3, extra: 5000 });
  const pending = base({ rebuyRequests: [{ id: 'b', playerId: 'g', nickname: '친구', amount: 100, stack: 1000, pendingChips: 0, expectedStack: 1100, requestedAt: 1 }] });
  assert.deepEqual(buyInPlan(pending, 'g', 3, ''), { seat: 3 }, 'a pending chip request: sit with the held chips only');
  assert.match(buyInPlan(pending, 'g', 3, '1200').error, /대기 중인 칩 추가 요청/);
});

test('host approval panel lists seat and chip requests; others see nothing and no badge', () => {
  const room = base({ seatRequests: [{ id: 's1', playerId: 'g', nickname: '친구', seat: 2, kind: 'resit', stack: 1250, requestedAt: 1 }],
    rebuyRequests: [{ id: 'b1', playerId: 'g', nickname: '친구', amount: 300, stack: 1250, pendingChips: 0, expectedStack: 1550, requestedAt: 1 }] });
  assert.equal(pendingApprovals(room, 'h'), 2);
  assert.equal(pendingApprovals(room, 'g'), 0);
  const calls = [];
  const nodes = flatten(ApprovalPanel({ room, playerId: 'h', connected: true, onResolveSeat: (id, ok) => calls.push(['seat', id, ok]), onResolveRebuy: (id, ok) => calls.push(['chips', id, ok]) }));
  const all = nodes.map(text).join('\n');
  assert.match(all, /친구 · 3번 자리 · 재착석 · 보유 1,250칩/);
  assert.match(all, /요청 \+300 · 승인 후 1,550/);
  const buttons = nodes.filter(n => n.type === 'ActionButton');
  buttons.find(b => b.props.title === '승인').props.onPress();
  buttons.find(b => b.props.title === '칩 지급 승인').props.onPress();
  buttons.filter(b => b.props.title === '거절').forEach(b => b.props.onPress());
  assert.deepEqual(calls, [['seat', 's1', true], ['chips', 'b1', true], ['seat', 's1', false], ['chips', 'b1', false]]);
  assert.equal(ApprovalPanel({ room, playerId: 'g', connected: true, onResolveSeat() {} }), null, 'host only');
  assert.ok(flatten(ApprovalPanel({ room, playerId: 'h', connected: false, onResolveSeat() {}, onResolveRebuy() {} })).filter(n => n.type === 'ActionButton').every(b => b.props.disabled));
});

test('ranking: highest net first, ties share a rank, unknown last; signs are explicit', () => {
  const room = base({ players: [
    { id: 'a', nickname: 'A', net: -300, paidIn: 1500, stack: 1200 }, { id: 'b', nickname: 'B', net: 500, paidIn: 1000, stack: 1500 },
    { id: 'c', nickname: 'C', net: null, paidIn: null, stack: 800 }, { id: 'd', nickname: 'D', net: 0, paidIn: 1000, stack: 1000 },
    { id: 'e', nickname: 'E', net: 0, paidIn: 2000, stack: 2000 }] });
  const rows = profitBoard(room);
  assert.deepEqual(rows.map(r => r.nickname), ['B', 'D', 'E', 'A', 'C']);
  assert.deepEqual(rows.map(r => r.rank), [1, 2, 2, 4, null]);
  assert.deepEqual(rows.map(r => r.tone), ['up', 'even', 'even', 'down', 'unknown']);
  assert.deepEqual([500, -300, 0, null, 12345].map(formatNet), ['+500', '−300', '0', '집계 불가', '+12,345']);
  const all = flatten(ProfitBoard({ room, playerId: 'a' })).map(text).join('\n');
  assert.match(all, /A \(나\)/);
  assert.match(all, /집계 불가: 이 기능 이전에 저장된 방/);
  assert.match(flatten(ProfitBoard({ room: base({ players: [{ id: 'a', nickname: 'A', stack: 1 }] }), playerId: 'a' })).map(text).join(''), /지원하지 않아요/, 'older server');
});
