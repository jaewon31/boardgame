const { test } = require('node:test');
const { designModules, actionFinish, gemSurface } = require('./design-stubs.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
const jsx = (type, props) => ({ type, props: props || {} });
const flatStyle = style => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
function compile(file, imports) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, performance, require(id) {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (id in imports) return imports[id];
    if (id === "../design/outsideGame") return { outsideGame: {} };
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
const betting = compile('apps/mobile/src/services/betting.ts', {});
// FT-FEAT-008 physical-seat table helpers. These rooms carry no seatCount, so the dealt-player table is drawn.
const physicalSeatStubs = { '../services/participation': { canPickSeat: () => false, handRunning: () => false, legacySeats: () => true, viewerSeat: () => null },
  '../services/tableLayout': {}, './TableSeat': { TableSeat: 'TableSeat', seatInfo: () => ({}) },
  '../services/handStatus': compile('apps/mobile/src/services/handStatus.ts', {}),
  // FT-FEAT-011 (real pure helpers; the reaction layer is opaque here).
  '../services/social': compile('apps/mobile/src/services/social.ts', {}), './Reactions': { ReactionLayer: 'ReactionLayer', ReactionPicker: 'ReactionPicker' } };
function harness({ legal = {}, connected = true, error = null, inBB = false, bigBlind = 20 } = {}) {
  const states = [], actions = [], alerts = [];
  let cursor = 0, nodes = [];
  const native = { ...Object.fromEntries(['View', 'Text', 'Pressable', 'TextInput', 'Modal', 'KeyboardAvoidingView'].map(x => [x, x])), useWindowDimensions: () => ({ width: 390, height: 844 }),
    Keyboard: { addListener: () => ({ remove() {} }) } };
  Object.assign(native, { StyleSheet: { create: x => x }, Platform: { OS: 'android' }, Alert: { alert: (...args) => alerts.push(args) } });
  const hand = { id: 'h', revision: 1, number: 1, street: 'preflop', smallBlind: bigBlind / 2, bigBlind, pot: 30,
    players: [{ id: 'me', nickname: 'ME', roundBet: 10, stack: 990 }], payouts: [], refunds: [], pots: [],
    actorId: 'me', lastEvent: '개인 패를 배분하고 블라인드를 냈습니다.',
    legal: legal === null ? null : { minRaiseTo: 40, maxRaiseTo: 1000, canRaise: true, canAllIn: true, canCheck: false, callAmount: 10, ...legal } };
  const react = { useMemo: fn => fn(), useEffect() {}, useLayoutEffect() {}, useCallback: fn => fn, useRef: v => ({ current: v }), useState(initial) { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
      return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; } };
  // FT-FEAT-009: the action bar and the raise panel are their own components; render them for real.
  const ActionBar = compile('apps/mobile/src/components/ActionBar.tsx', { react, 'react-native': native, '../services/betting': betting, ...designModules });
  // 6-4-3 (A): the raise sheet sits over the table above the bar; the bar's third button confirms. Real sheet + controls.
  const RaiseSheet = compile('apps/mobile/src/components/RaiseSheet.tsx', { react, 'react-native': native, '../services/betting': betting, ...designModules,
    '../services/platformUI': { Alert: native.Alert }, './RaiseGauge': { RaiseGauge: 'RaiseGauge' }, './RaiseGaugeMetal': { METAL_GAUGE: {} }, './PokerChip': { ChipStack: 'ChipStack' } });
  const RaiseControls = compile('apps/mobile/src/components/RaiseControls.tsx', { react, 'react-native': native, './ActionBar': ActionBar, './RaiseSheet': RaiseSheet,
    './RaiseGaugeMetal': { RaiseGaugeDock: 'RaiseGaugeDock' }, '../design/actionFinish': actionFinish });
  const { GameScreen } = compile('apps/mobile/src/screens/GameScreen.tsx', { ...designModules,
    '../hooks/useBettingUnit': { useBettingUnit: () => react.useState(inBB) },
    // FT-BUG-029: the real display clock (its effects are inert in this harness; time behaviour is in render-clock.test.cjs).
    '../hooks/useDisplayClock': compile('apps/mobile/src/hooks/useDisplayClock.ts', { react, 'react-native': native }),
    '../hooks/useShowReservations': { useShowReservations: () => ({ cards: [false, false], reserving: false, toggle() {}, tap() {}, canTap: () => false }) },
    react,
    'react-native': native, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '../services/platformUI': {Alert:native.Alert},
    '@boardgame/shared': { DEFAULT_SETTINGS: { startingChips: 1000 } }, '../services/betting': betting,
    '../components/SoundSettings': { SoundSettings: 'SoundSettings' }, '../components/HandReview': { HandReviewButton: 'HandReviewButton' },
    '../components/RoomRecords': { RoomRecords: 'RoomRecords' }, '../components/RiverSqueeze': { RiverSqueeze: 'RiverSqueeze' },
    '../components/PokerTable': { PokerTable: 'PokerTable' }, '../design/TableButton': { TableButton: 'ActionButton' },
    // FT-FEAT-008 left menu, participation strip and buy-in sheet (rendered as opaque elements here).
    '../components/SideMenu': { SideMenuButton: 'SideMenuButton', SideMenuDrawer: 'SideMenuDrawer' },
    '../components/ParticipationBanner': { ParticipationBanner: 'ParticipationBanner' }, '../components/BuyInSheet': { BuyInSheet: 'BuyInSheet' },
    '../components/ActionBar': ActionBar, '../components/RaiseControls': RaiseControls,
    // FT-FEAT-011 chat button and reveal motions (opaque here; covered by social-ui.test.cjs).
    '../components/TableChat': { TableChat: 'TableChat' }, '../hooks/useRevealMotions': { useRevealMotions: () => ({}) },
    '../services/social': { socialSupported: () => false },
    // 7-3: spectating-host mark in the header (opaque here; host-transfer-ui.test.cjs renders it).
    '../components/HostMark': { HostMark: 'HostMark' },
  });
  function render() {
    cursor = 0; nodes = [];
    function visit(node, parent) {
      if (node == null || typeof node === 'boolean') return;
      if (Array.isArray(node)) return node.forEach(n => visit(n, parent));
      if (typeof node !== 'object') { assert.equal(parent?.type, 'Text', `Raw text: ${node}`); return; }
      if (node.type === 'Modal' && !node.props.visible) return;
      // Function components (ActionBar, raise controls, sheet) are expanded in place, like React would render them.
      if (typeof node.type === 'function') return visit(node.type(node.props), parent);
      node.parent = parent; nodes.push(node);
      visit(node.props.children, node.type === 'Fragment' ? parent : node);
    }
    visit(GameScreen({ audio: {}, room: { code: 'ABC', holdem: hand }, playerId: 'me', connected, error,
      onAct: (...args) => actions.push(args) }));
    return nodes;
  }
  const text = node => typeof node === 'boolean' ? '' : Array.isArray(node) ? node.map(text).join('') : typeof node === 'object' && node ? text(node.props.children) : node ?? '';
  const button = label => nodes.find(n => n.type === 'Pressable' && (n.props.accessibilityLabel || text(n)) === label);
  function press(label) { const n = button(label); assert.ok(n, `Missing ${label}`); if (!n.props.disabled) n.props.onPress(); render(); }
  function input(value) { nodes.find(n => n.type === 'TextInput').props.onChangeText(value); render(); }
  function enter() { nodes.find(n => n.type === 'TextInput').props.onSubmitEditing(); render(); }
  render();
  return { render, press, input, enter, button, actions, alerts, hand, labels: () => nodes.filter(n => n.type === 'Text').map(text).join('|'), nodes: () => nodes };
}
test('repeated game messages disappear while errors remain visible', () => {
  for (const legal of [null, {}]) {
    const h = harness({ legal });
    assert.doesNotMatch(h.labels(), /개인 패를 배분|친구의 행동을 기다리는/);
  }
  const h = harness({ error: '요청을 처리하지 못했어요.' });
  assert.match(h.labels(), /요청을 처리하지 못했어요/);
  h.press('오류 자세히 보기'); assert.equal(h.alerts[0][1], '요청을 처리하지 못했어요.');
});
test('raise sheet: presets, typing and the bar confirm send the street total; Enter only closes the keyboard', () => {
  const h = harness(); h.press('레이즈 금액 선택');
  assert.doesNotMatch(h.labels(), /칩 단위 입력|총 베팅|추가|까지 레이즈/);
  h.press('3× 60'); // 2×/3×/4× of the bet faced (FT-FEAT-009); same 60-chip total
  assert.equal(h.nodes().find(n => n.type === 'TextInput').props.value, '60');
  assert.ok(h.button('레이즈 60 확정'), 'the bar third button shows the amount it confirms');
  h.input('80'); h.enter();
  assert.deepEqual(h.actions, [], 'Enter / keypad done never sends a bet (6-4-3 A)');
  h.press('레이즈 80 확정');
  assert.deepEqual(h.actions, [['raise', 80]]);
  assert.equal(h.button('올인'), undefined, 'sheet closed after confirming');
  assert.ok(h.button('레이즈 금액 선택'), 'the third button is the opener again (a second tap cannot send twice)');
});
test('invalid totals cannot raise; boundaries and short-stack maximum remain accepted', () => {
  const h = harness(); h.press('레이즈 금액 선택');
  for (const value of ['', '0', '-1', '39', '1001', '1.5', 'abc']) {
    h.input(value); assert.equal(h.button('레이즈 확정').props.disabled, true); h.press('레이즈 확정'); h.enter();
  }
  assert.deepEqual(h.actions, []);
  for (const value of ['40', '1000']) { h.input(value); assert.equal(h.button(`레이즈 ${Number(value).toLocaleString()} 확정`).props.disabled, false); }
  const short = harness({ legal: { minRaiseTo: 40, maxRaiseTo: 30 } });
  short.press('레이즈 금액 선택'); short.input('30'); assert.equal(short.button('레이즈 30 확정').props.disabled, false);
});
test('all-in sits in the sheet (matte purple) and requires explicit confirmation; round X closes', () => {
  const h = harness(); h.press('레이즈 금액 선택');
  const allIn = h.button('올인');
  assert.ok(allIn);
  const face = h.render().find(n => n.props.testID === 'gem-face' && n.props.dataSet?.tone === 'allIn');
  assert.equal(face?.props.dataSet.finish, 'matte');
  assert.equal(flatStyle(face.props.style).backgroundColor, '#5B4669');
  h.press('올인'); assert.deepEqual(h.actions, []);
  assert.equal(h.alerts[0][2][0].style, 'cancel');
  assert.equal(h.alerts[0][2][1].style, 'destructive');
  h.alerts[0][2][1].onPress(); h.render();
  assert.deepEqual(h.actions, [['allIn']]); assert.equal(h.button('올인'), undefined);
  const x = harness(); x.press('레이즈 금액 선택'); x.press('닫기'); assert.equal(x.button('올인'), undefined); assert.deepEqual(x.actions, []);
});
test('all-in-only hands retain access and disconnected actions stay disabled', () => {
  const h = harness({ legal: { canRaise: false } }); h.press('레이즈 금액 선택'); h.input('40');
  assert.equal(h.button('레이즈 확정'), undefined); assert.equal(h.button('올인').props.disabled, false);
  const noAllIn = harness({ legal: { canAllIn: false } }); noAllIn.press('레이즈 금액 선택');
  assert.equal(noAllIn.button('올인').props.disabled, true);
  const disconnected = harness({ connected: false }); disconnected.press('레이즈 금액 선택');
  assert.equal(disconnected.button('올인'), undefined); disconnected.press('폴드'); assert.deepEqual(disconnected.actions, []);
});
test('fold, call and check keep their original actions', () => {
  for (const [label, legal, action] of [['폴드', {}, 'fold'], ['콜10', {}, 'call'], ['체크', { canCheck: true }, 'check']]) {
    const h = harness({ legal }); h.press(label); assert.deepEqual(h.actions, [[action]]);
  }
});

// 6-3: on the table artwork the pot is a pill under the printed card slots and names/chips sit in seat panels
// (concept board). The pot still renders before the board and keeps its touch target and exact text.
test('pot renders with the board; names and chips sit on seat panels, only deliberate tags carry their own backing', () => {
  const { PokerTable } = compile('apps/mobile/src/components/PokerTable.tsx', {
    'react-native': { Platform: { OS: 'android' }, View: 'View', Text: 'Text', Pressable: 'Pressable', Image: 'Image', ScrollView: 'ScrollView', StyleSheet: { create: x => x } },
    './PokerCards': { PlayingCard: 'PlayingCard' }, './PokerChip': { ChipStack: 'ChipStack' }, ...designModules,
    '../services/betting': betting, ...physicalSeatStubs,
  });
  for (const won of [false, true]) {
    const players = ['me', 'friend'].map(id => ({ id, nickname: id, stack: 950, roundBet: 40, cards: ['14s', '13h'] }));
    const hand = { id: 'h', street: won ? 'complete' : 'flop', players, payouts: won ? [{ playerId: 'friend', amount: 80 }] : [],
      actorId: 'friend', board: ['2s', '3s', '4s'], bigBlind: 20, smallBlind: 10, pot: 80 };
    const nodes = [];
    function walk(node, parent) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(n => walk(n, parent));
      if (typeof node.type === 'function') return walk(node.type(node.props), parent);
      node.parent = parent; nodes.push(node); walk(node.props.children, node);
    }
    walk(PokerTable({ room: { holdem: hand, players: players.map(p => ({ ...p, connected: true })) }, playerId: 'me',
      seconds: 10, width: 360, height: 600, connected: true }));
    const pot = nodes.find(n => n.type === 'Text' && Array.isArray(n.props.children) && n.props.children[0] === 'POT  ');
    assert.ok(pot);
    // The pot now has a touch target. Keep its amount and position above all five board cards.
    const board = nodes.find(n => n.type === 'View' && Array.isArray(n.props.children) && n.props.children.length === 5 && n.props.children.every(c => c?.type === 'PlayingCard'));
    assert.ok(board);
    assert.ok(nodes.indexOf(pot) < nodes.indexOf(board));
    assert.equal(board.props.children.length, 5);
    assert.deepEqual(Array.from(pot.props.children), ['POT  ', '80']);
    assert.equal(pot.parent.props.accessibilityLabel, '팟 상세 정보');
    const name = nodes.find(n => n.type === 'Text' && n.props.children === 'friend');
    // The seat panel (name's parent) carries the backing; the name and chip texts themselves do not.
    assert.ok(flatStyle(name.parent.props.style).backgroundColor);
    const backed = new Set(['D', 'SB', 'BB']);
    for (const node of nodes.filter(n => n.type === 'Text')) {
      const style = flatStyle(node.props.style);
      if (node.props.testID === 'current-hand' || backed.has(node.props.children) || String(node.props.children?.[0] ?? '').startsWith('★')) continue;
      assert.equal(style.backgroundColor, undefined, JSON.stringify(node.props.children)); assert.equal(style.borderWidth, undefined);
    }
  }
});

// 6-4-6 (FT-UI-019): moved from the removed legacy RaisePanel tests — sending happens through the game's bar.
test('BB mode on the game bar: a BB total is sent as whole chips; chip/BB toggles keep the exact chips', () => {
  const h = harness({ inBB: true }); h.press('레이즈 금액 선택');
  h.input('2.5');
  h.press('레이즈 2.5 BB 확정');
  assert.deepEqual(h.actions, [['raise', 50]], 'integer chips sent');
  const t = harness({ bigBlind: 300, legal: { minRaiseTo: 600, maxRaiseTo: 5000 } }); t.press('레이즈 금액 선택');
  t.input('1001');
  for (let i = 0; i < 3; i++) t.press('칩과 BB 표시 전환'); // chips → BB → chips → BB
  t.press('칩과 BB 표시 전환');                          // back to chips
  t.render();                                           // React re-renders after the sheet's unit sync (setState in render)
  assert.equal(t.nodes().find(n => n.type === 'TextInput').props.value, '1001');
  t.press('레이즈 1,001 확정');
  assert.deepEqual(t.actions, [['raise', 1001]], 'the exact chips survive the toggles');
});

// 7-3: host crown on the game table follows room.hostId (another seat, the viewer's own hero panel, nobody seated).
test('host crown on the table: on the host seat or the hero panel, moves with room.hostId, labelled for screen readers', () => {
  const { PokerTable } = compile('apps/mobile/src/components/PokerTable.tsx', {
    'react-native': { Platform: { OS: 'android' }, View: 'View', Text: 'Text', Pressable: 'Pressable', Image: 'Image', ScrollView: 'ScrollView', StyleSheet: { create: x => x } },
    './PokerCards': { PlayingCard: 'PlayingCard' }, './PokerChip': { ChipStack: 'ChipStack' }, ...designModules,
    '../services/betting': betting, ...physicalSeatStubs,
  });
  const players = ['me', 'friend', 'third'].map(id => ({ id, nickname: id, stack: 950, roundBet: 0, cards: ['14s', '13h'] }));
  const hand = { id: 'h', street: 'flop', players, payouts: [], actorId: 'friend', board: ['2s', '3s', '4s'], bigBlind: 20, smallBlind: 10, pot: 60 };
  const crowns = hostId => {
    const nodes = [];
    const walk = (node, parent) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(n => walk(n, parent));
      if (typeof node.type === 'function') return walk(node.type(node.props), parent);
      node.parent = parent; nodes.push(node); walk(node.props.children, node);
    };
    walk(PokerTable({ room: { hostId, holdem: hand, players: players.map((p, i) => ({ ...p, seat: i, connected: true })) }, playerId: 'me', seconds: 10, width: 320, height: 600, connected: true }));
    const panelOf = n => { while (n && !['player-panel', 'panel-hero'].includes(n.props?.testID)) n = n.parent; return n; };
    const nameIn = panel => panel && nodes.find(n => n.props.testID === 'panel-name' && panelOf(n) === panel)?.props.children;
    return { marks: nodes.filter(n => n.props.testID === 'panel-host').map(n => [panelOf(n)?.props.testID, nameIn(panelOf(n))]),
      labels: nodes.filter(n => n.props.testID === 'web-seat').map(n => n.props.accessibilityLabel).sort() };
  };
  const friend = crowns('friend');
  assert.deepEqual(friend.marks, [['player-panel', 'friend']]);
  assert.deepEqual(friend.labels, ['friend 자리, 방장', 'third 자리']);
  assert.deepEqual(crowns('me').marks, [['panel-hero', 'me']], 'the viewer sees its own crown');
  assert.deepEqual(crowns('third').marks, [['player-panel', 'third']], 'moves with hostId');
  assert.deepEqual(crowns('spectator').marks, [], 'a host who is not dealt in has no seat panel here');
});
