const { approvalButtons, tableButton, designModules } = require('./design-stubs.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
// FT-FEAT-005 rebuy UI: request form, request/decision status (host approval rows: ApprovalPanel). Server state only.
const root = path.resolve(__dirname, '../../..');
const jsx = (type, props) => ({ type, props: props || {} });
function compile(file, imports) {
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
const native = { View: 'View', Text: 'Text', TextInput: 'TextInput', Modal: 'Modal', KeyboardAvoidingView: 'KeyboardAvoidingView', Platform: { OS: 'web' }, StyleSheet: { create: x => x } };
const ActionButton = props => jsx('ActionButton', props);
// Real shared settings helpers (rebuyLimit, defaults) compiled the same way.
const shared = compile('packages/shared/src/settings.ts', {});
const { RebuyPanel, RebuyForm, parseRebuyAmount, roomRebuyLimit } = compile('apps/mobile/src/components/RebuyPanel.tsx', {
  react: { useState: v => [v, () => {}] }, 'react-native': native, './ActionButton': { ActionButton }, './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton), '@boardgame/shared': shared,
});
const text = node => node == null || typeof node === 'boolean' ? '' : Array.isArray(node) ? node.map(text).join('') : typeof node === 'object' ? text(node.props.children) : String(node);
function walk(root) {
  const nodes = [];
  const visit = node => {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(visit);
    nodes.push(node);
    if (typeof node.type === 'function') return visit(node.type(node.props));
    visit(node.props.children);
  };
  visit(root);
  return { nodes, all: nodes.map(text).join('\n'), button: title => nodes.find(x => x.type === 'ActionButton' && x.props.title === title) };
}
const room = (extra = {}) => ({ code: 'ABCDEFGH', game: 'holdem', hostId: 'h', maxPlayers: 6, rebuyRequests: [], rebuyNotice: null,
  players: [{ id: 'h', nickname: '방장', connected: true, seat: 0, stack: 990, pendingChips: 0 }, { id: 'g', nickname: '친구', connected: true, seat: 1, stack: 1000, pendingChips: 0 }], ...extra });
const request = { id: 'r1', playerId: 'g', nickname: '친구', amount: 700, stack: 1000, pendingChips: 0, expectedStack: 1700, requestedAt: 1 };

test('amount must be a whole positive number within the limit', () => {
  assert.equal(parseRebuyAmount('700'), 700);
  for (const bad of ['', '0', '-5', '1.5', '1e3', 'abc', '1000000001']) assert.equal(parseRebuyAmount(bad), null, bad);
});

test('request form shows current chips, requested chips and expected balance; submit only when valid', () => {
  const sent = [];
  const form = walk(RebuyForm({ stack: 1000, pending: 200, amount: '500', connected: true, onChange() {}, onSubmit: v => sent.push(v), onClose() {} }));
  assert.match(form.all, /보유 칩/); assert.match(form.all, /1,000 \(\+200 반영 예정\)/);
  assert.match(form.all, /승인 후 예상 칩[\s\S]*1,700/);
  form.button('요청 보내기').props.onPress();
  assert.deepEqual(sent, [500]);
  const bad = walk(RebuyForm({ stack: 1000, pending: 0, amount: '0', connected: true, onChange() {}, onSubmit() {}, onClose() {} }));
  assert.equal(bad.button('요청 보내기').props.disabled, true);
  assert.match(bad.all, /1 이상의 정수/);
  const offline = walk(RebuyForm({ stack: 1000, pending: 0, amount: '10', connected: false, onChange() {}, onSubmit() {}, onClose() {} }));
  assert.equal(offline.button('요청 보내기').props.disabled, true);
  const input = form.nodes.find(n => n.type === 'TextInput');
  assert.equal(input.props.keyboardType, 'number-pad');
  const typed = []; walk(RebuyForm({ stack: 0, pending: 0, amount: '', connected: true, onChange: v => typed.push(v), onSubmit() {}, onClose() {} }))
    .nodes.find(n => n.type === 'TextInput').props.onChangeText('1,2a3');
  assert.deepEqual(typed, ['123'], 'digits only');
});

// 6-4-5: chip approvals moved out of the rebuy panel into the single host section (ApprovalPanel, top of the menu).
test('host sees requester, current chips, request and expected chips with approve/reject in the host approval section only', () => {
  const { ApprovalPanel } = compile('apps/mobile/src/components/ApprovalPanel.tsx', { 'react-native': native, './ApprovalButtons': approvalButtons(ActionButton) });
  const calls = [];
  const view = walk(ApprovalPanel({ room: room({ rebuyRequests: [request] }), playerId: 'h', connected: true, onResolveSeat() {}, onResolveRebuy: (id, ok) => calls.push([id, ok]) }));
  assert.match(view.all, /친구 · 칩 추가 요청/);
  assert.match(view.all, /보유 1,000 · 요청 \+700 · 승인 후 1,700/);
  view.button('칩 지급 승인').props.onPress();
  view.button('거절').props.onPress();
  assert.deepEqual(calls, [['r1', true], ['r1', false]]);
  assert.equal(ApprovalPanel({ room: room({ rebuyRequests: [request] }), playerId: 'g', connected: true, onResolveSeat() {}, onResolveRebuy() {} }), null, 'only the host decides');
  // No second approval area: the rebuy panel never shows another player's request or approve/reject buttons.
  assert.equal(RebuyPanel({ room: room({ rebuyRequests: [request] }), playerId: 'h', connected: true, onCancel() {} }), null);
  const guest = walk(RebuyPanel({ room: room({ rebuyRequests: [request] }), playerId: 'g', connected: true, onCancel() {} }));
  assert.equal(guest.button('칩 지급 승인'), undefined);
  assert.equal(guest.button('거절'), undefined);
});

test('requester sees waiting, applied, held-until-hand-end and rejected states, and can cancel', () => {
  const cancels = [];
  const waiting = walk(RebuyPanel({ room: room({ rebuyRequests: [request] }), playerId: 'g', connected: true, onCancel: () => cancels.push(1), onResolve() {} }));
  assert.match(waiting.all, /칩 추가 \+700 승인 대기 중 · 승인 후 1,700칩/);
  waiting.button('요청 취소').props.onPress();
  assert.equal(cancels.length, 1);
  const held = room(); held.players[1].pendingChips = 700;
  assert.match(walk(RebuyPanel({ room: { ...held, rebuyNotice: { requestId: 'r1', amount: 700, approved: true, applied: false, at: 1 } }, playerId: 'g', connected: true, onCancel() {}, onResolve() {} })).all, /\+700 추가 승인됨 · 이번 판이 끝나면 반영/);
  assert.match(walk(RebuyPanel({ room: room({ rebuyNotice: { requestId: 'r1', amount: 700, approved: true, applied: true, at: 1 } }), playerId: 'g', connected: true, onCancel() {}, onResolve() {} })).all, /\+700 추가 완료/);
  assert.match(walk(RebuyPanel({ room: room({ rebuyNotice: { requestId: 'r1', amount: 700, approved: false, applied: false, at: 1 } }), playerId: 'g', connected: true, onCancel() {}, onResolve() {} })).all, /거절했어요\. 보유 칩은 그대로/);
  assert.equal(RebuyPanel({ room: room(), playerId: 'g', connected: true, onCancel() {}, onResolve() {} }), null, 'idle: nothing');
});

// The chip request button moved to the left menu: its visibility checks live in table-seating.test.cjs ([RebuyButton]).
test('older servers: no rebuy panel', () => {
  const legacy = room(); delete legacy.rebuyRequests;
  assert.equal(RebuyPanel({ room: legacy, playerId: 'h', connected: true, onCancel() {}, onResolve() {} }), null);
});

// 2026-11-24 23:25 KST: room rebuy limit and the host's own rebuy.
test('room limit: default is the starting chips, the setting overrides it, and the form refuses more', () => {
  assert.equal(roomRebuyLimit(room({ settings: { startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30 } })), 1000);
  assert.equal(roomRebuyLimit(room({ settings: { startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30, maxRebuy: 5000 } })), 5000);
  assert.equal(parseRebuyAmount('5000', 5000), 5000);
  assert.equal(parseRebuyAmount('5001', 5000), null);
  const over = walk(RebuyForm({ stack: 1000, pending: 0, amount: '6000', limit: 5000, connected: true, onChange() {}, onSubmit() {}, onClose() {} }));
  assert.equal(over.button('요청 보내기').props.disabled, true);
  assert.match(over.all, /1회 최대 5,000칩까지 요청할 수 있어요/);
  assert.match(over.all, /1회 최대 5,000칩/);
});

test('host form says chips are added without approval', () => {
  const form = walk(RebuyForm({ stack: 990, pending: 0, amount: '300', host: true, limit: 1000, connected: true, onChange() {}, onSubmit() {}, onClose() {} }));
  assert.match(form.all, /^칩 추가$/m);
  assert.match(form.all, /방장은 승인 없이 바로 추가돼요/);
  assert.ok(form.button('칩 추가하기'));
});

test('a request dropped because the limit was lowered says why', () => {
  const view = walk(RebuyPanel({ room: room({ rebuyNotice: { requestId: 'r1', amount: 800, approved: false, applied: false, at: 1, reason: 'limit', limit: 500 } }), playerId: 'g', connected: true, onCancel() {}, onResolve() {} }));
  assert.match(view.all, /리바이 최대 수량이 500칩으로 바뀌어 칩 추가 요청\(\+800\)이 취소됐어요/);
});

test('room settings: all fields share one form and the summary includes the rebuy limit', () => {
  const { settingsLabel, RoomSettingsEditor } = compile('apps/mobile/src/components/RoomSettingsEditor.tsx', {
    react: { useState: v => [typeof v === 'function' ? v() : v, () => {}], useRef: v => ({ current: v }), useEffect() {} },
    '../design/outsideGame': { outsideGame: {} }, 'react-native': { ...native, ScrollView: 'ScrollView', Keyboard: { dismiss() {} }, Pressable: 'Pressable' }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@boardgame/shared': shared, './ActionButton': { ActionButton }, './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton),
    '../design/GemSurface': designModules['../design/GemSurface'], '../design/MetalIcon': designModules['../design/MetalIcon'],
  });
  assert.match(settingsLabel({ startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30 }), /리바이 최대 1,000$/);
  assert.match(settingsLabel({ startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30, maxRebuy: 7000 }), /리바이 최대 7,000$/);
  const editor = walk(RoomSettingsEditor({ initial: { startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30 }, onSave() {}, onClose() {} }));
  // 7-5 PLAY-06: SB / BB on screen; every field keeps its full accessible name.
  for (const label of ['시작 칩', 'SB', 'BB', '차례당 제한 시간', '리바이 1회 최대']) assert.ok(editor.all.includes(label), label);
  for (const label of ['시작 칩', '스몰 블라인드', '빅 블라인드', '차례당 제한 시간', '리바이 1회 최대']) assert.ok(editor.nodes.some(n => n.props.accessibilityLabel === label && 'maxLength' in n.props), label);
  assert.ok(editor.button('설정 적용'));
  assert.ok(shared.validRoomSettings({ startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30 }), 'older settings without maxRebuy stay valid');
  for (const bad of [0, -1, 1.5, 1_000_000_001]) assert.equal(shared.validRoomSettings({ startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30, maxRebuy: bad }), false, String(bad));
});

test('starting chips: client accepts 999,999 and 1,000,000, refuses 1,000,001, like the shared server rule (7-1-1)', () => {
  const { settingsFieldError, RoomSettingsEditor } = compile('apps/mobile/src/components/RoomSettingsEditor.tsx', {
    react: { useState: v => [typeof v === 'function' ? v() : v, () => {}], useRef: v => ({ current: v }), useEffect() {} },
    '../design/outsideGame': { outsideGame: {} }, 'react-native': { ...native, ScrollView: 'ScrollView', Keyboard: { dismiss() {} }, Pressable: 'Pressable' }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@boardgame/shared': shared, './ActionButton': { ActionButton }, './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton),
    '../design/GemSurface': designModules['../design/GemSurface'], '../design/MetalIcon': designModules['../design/MetalIcon'],
  });
  assert.equal(shared.MAX_STARTING_CHIPS, 1_000_000);
  const base = { startingChips: '1000', smallBlind: '10', bigBlind: '20', turnSeconds: '30', maxRebuy: '1000' };
  for (const [value, ok] of [['199', false], ['200', true], ['100001', true], ['999999', true], ['1000000', true], ['1000001', false]]) {
    const values = { ...base, startingChips: value };
    assert.equal(settingsFieldError('startingChips', values) === '', ok, `client ${value}`);
    const settings = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Number(v)]));
    assert.equal(shared.validRoomSettings(settings), ok, `shared ${value}`);
  }
  assert.match(settingsFieldError('startingChips', { ...base, startingChips: '1000001' }), /100~1,000,000칩/);
  // The input can hold every legal value (7 digits). 7-5 PLAY-06: the always-on range note is gone; the range is in the error toast.
  const editor = walk(RoomSettingsEditor({ initial: { startingChips: 1_000_000, smallBlind: 10, bigBlind: 20, turnSeconds: 30 }, onSave() {}, onClose() {} }));
  const input = editor.nodes.find(n => n.props.accessibilityLabel === '시작 칩' && 'maxLength' in n.props);
  assert.equal(input.props.maxLength, 7); assert.equal(input.props.value, '1000000');
  assert.doesNotMatch(editor.all, /빅 블라인드의 10배 이상/);
  assert.match(settingsFieldError('startingChips', { ...base, startingChips: '1000001' }), /BB의 10배 이상/);
  // Unset rebuy limit still follows the starting chips.
  assert.equal(editor.nodes.find(n => n.props.accessibilityLabel === '리바이 1회 최대' && 'maxLength' in n.props).props.value, '1000000');
});
