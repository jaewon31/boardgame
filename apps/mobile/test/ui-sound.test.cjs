// 8-1 (FT-ANIM-017 / FT-ANIM-019): the UI button click. The real UiClick service and the real shared buttons
// (GemSurface, TableButton, design Button / ActionButton, MetalIconButton / MetalLabelButton), ActionBar, RaiseSheet and
// the web dialog run; players are stubs that record pause / seek / play. Playback is checked as calls, not by ear.
const { designModules, tableButtonModule, metal, components, gemSurface } = require('./design-stubs.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
// Same module instance as the one the shared buttons above were compiled against.
const uiSound = require(path.join(root, 'apps/mobile/src/services/uiSound.ts'));
const { UiClick, uiClick, UI_DUPLICATE_MS, UI_RETRY_MS, UI_CLICK_GAIN, withUiClick } = uiSound;
const jsx = (type, props) => ({ type, props: props || {} });

function fakePlayer({ loaded = true } = {}) {
  const log = [];
  return { log, loaded, volume: 0, released: false,
    get isLoaded() { return this.loaded; }, get currentStatus() { return { isLoaded: this.loaded }; },
    pause() { log.push('pause'); }, seekTo(s) { log.push('seek' + s); return Promise.resolve(); },
    play() { log.push('play'); }, release() { this.released = true; log.push('release'); },
    get plays() { return log.filter(e => e === 'play').length; } };
}
function service({ loaded = true, create } = {}) {
  let now = 10_000;
  const made = [];
  const click = new UiClick(() => now);
  const make = create ?? (() => { const p = fakePlayer({ loaded }); made.push(p); return p; });
  click.configure({ enabled: true, volume: 0.28, create: make });
  return { click, made, advance(ms) { now += ms; }, get now() { return now; } };
}

test('8-1 one valid press = one click; the click restarts (pause, seek 0, play) instead of stacking', () => {
  const s = service();
  assert.equal(s.made.length, 0, 'configure creates nothing (7-2-2: no player at app start)');
  s.click.warm();
  assert.equal(s.made.length, 1, 'press-in creates the single player');
  s.click.warm(); s.click.warm();
  assert.equal(s.made.length, 1, 'never a second player');
  assert.equal(s.click.play(), true);
  assert.deepEqual(s.made[0].log, ['pause', 'seek0', 'play']);
  assert.equal(s.made[0].volume, 0.28);
  // Rapid clicks 80 ms apart (also 20 ms: a test driver's pace; UI_DUPLICATE_MS is only for one gesture reported twice) (faster than the 75 ms asset ends): each one stops the previous and starts at 0.
  for (let i = 0; i < 5; i++) { s.advance(80); assert.equal(s.click.play(), true); }
  for (let i = 0; i < 3; i++) { s.advance(20); assert.equal(s.click.play(), true); }
  assert.equal(s.made[0].plays, 9);
  assert.equal(s.made.length, 1, 'one voice: max 1 simultaneous click, no queue');
  assert.deepEqual(s.made[0].log.slice(-3), ['pause', 'seek0', 'play']);
});

test('8-1 the same gesture reported twice (nested handlers, Space + click) plays once; a real second press plays again', () => {
  const s = service();
  assert.equal(s.click.play(), true);
  assert.equal(s.click.play(), false, 'same instant');
  s.advance(UI_DUPLICATE_MS - 1);
  assert.equal(s.click.play(), false, 'within the duplicate window');
  s.advance(1);
  assert.equal(s.click.play(), true, 'a new press after the window');
  assert.equal(s.made[0].plays, 2);
});

test('8-1 an unloaded click is skipped, never played late; off / background stops at once and nothing resumes', async () => {
  const s = service({ loaded: false });
  assert.equal(s.click.play(), false, 'first press while the asset loads: silent');
  assert.equal(s.made[0].plays, 0);
  s.made[0].loaded = true;
  s.advance(500);
  await Promise.resolve();
  assert.equal(s.made[0].plays, 0, 'loading finishing later never plays the missed click');
  assert.equal(s.click.play(), true);
  // Expo Audio Android: the isLoaded getter turns false once a sound ended; a loaded-once player still restarts.
  s.made[0].loaded = false;
  s.advance(100);
  assert.equal(s.click.play(), true, 'ended (Android) is not "unloaded"');
  s.made[0].loaded = true;
  // Expo Audio web: currentStatus.isLoaded is always true; only the getter counts (a fresh unloaded web player is skipped).
  const web = new UiClick(() => 0), webPlayer = fakePlayer({ loaded: false });
  Object.defineProperty(webPlayer, 'currentStatus', { get: () => ({ isLoaded: true }) });
  web.configure({ enabled: true, volume: 0.28, create: () => webPlayer });
  assert.equal(web.play(), false, 'web: not loaded yet → skipped, not played late');
  // Off (UI switch, master, background): the sounding click is paused now, presses are silent, nothing is replayed later.
  s.click.configure({ enabled: false, volume: 0 });
  assert.equal(s.made[0].log.at(-1), 'pause');
  s.advance(100);
  assert.equal(s.click.play(), false);
  s.click.warm();
  s.click.configure({ enabled: true, volume: 0.28 });
  s.advance(100);
  assert.equal(s.made[0].plays, 2, 'turning back on replays nothing');
  assert.equal(s.click.play(), true);
  assert.equal(s.made[0].plays, 3);
  // Volume 0 (master level 0) counts as off.
  s.click.configure({ enabled: true, volume: 0 });
  s.advance(100);
  assert.equal(s.click.play(), false);
});

test('8-1 off from the start creates no player at all; release frees it and the next press-in creates a new one', () => {
  const made = [];
  const click = new UiClick(() => 0);
  click.configure({ enabled: false, volume: 0.28, create: () => { const p = fakePlayer(); made.push(p); return p; } });
  click.warm(); click.play();
  assert.equal(made.length, 0, 'muted / UI off: no audio object is created');
  click.configure({ enabled: true, volume: 0.28 });
  click.warm();
  assert.equal(made.length, 1);
  click.release();
  assert.equal(made[0].released, true);
  click.warm();
  assert.equal(made.length, 2, 'account change → a fresh player for the next account');
});

test('8-1 audio failures never reach the button: creation and playback errors are contained, the handler still runs', () => {
  let now = 0, attempts = 0;
  const click = new UiClick(() => now);
  click.configure({ enabled: true, volume: 0.28, create: () => { attempts++; throw Error('native player unavailable'); } });
  assert.doesNotThrow(() => click.warm());
  assert.equal(click.play(), false);
  assert.equal(attempts, 1, 'a failed creation is not retried on every tap');
  now += UI_RETRY_MS;
  click.play();
  assert.equal(attempts, 2, 'retried after the back-off');
  const broken = { get isLoaded() { return true; }, volume: 0, pause() { throw Error('gone'); }, seekTo() { throw Error('gone'); }, play() { throw Error('gone'); }, release() { throw Error('gone'); } };
  const c2 = new UiClick(() => 0);
  c2.configure({ enabled: true, volume: 0.28, create: () => broken });
  assert.equal(c2.play(), false);
  assert.doesNotThrow(() => c2.configure({ enabled: false, volume: 0 }));
  assert.doesNotThrow(() => c2.release());
  // withUiClick: the handler runs with its arguments and result even if the shared service throws inside.
  const original = uiClick.play;
  uiClick.play = () => { throw Error('boom'); };
  try {
    const wrapped = withUiClick((a, b) => a + b);
    assert.equal(wrapped(2, 3), 5);
  } finally { uiClick.play = original; }
  assert.equal(withUiClick(undefined), undefined, 'no handler stays no handler');
  assert.equal(withUiClick(null), undefined);
  const plain = () => 1;
  assert.equal(withUiClick(plain, false), plain, 'opted out: the handler itself, unchanged');
  assert.equal(UI_CLICK_GAIN, 0.25);
});

// ---- shared buttons and the game controls (real components) ----
/** Points the shared service at a stub player with a controllable clock; returns the play counter. */
function wire() {
  let now = 50_000;
  const player = fakePlayer();
  uiClick.release();
  uiClick.clock = () => now; // test-only: the singleton's clock (Date.now in the app)
  uiClick.configure({ enabled: true, volume: 0.28, create: () => player });
  return { player, get clicks() { return player.plays; }, next() { now += 200; } };
}
const text = n => n == null || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(text).join('') : typeof n === 'object' ? text(n.props.children) : String(n);
function flatten(element) {
  const nodes = [];
  const visit = n => { if (n == null || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(visit); if (typeof n.type === 'function') return visit(n.type(n.props)); nodes.push(n); visit(n.props.children); };
  visit(element);
  return nodes;
}
const pressables = element => flatten(element).filter(n => n.type === 'Pressable');

test('8-1 nested shared buttons (TableButton → GemSurface, ActionButton → Button → GemSurface, metal buttons) click once per press', () => {
  const w = wire();
  let handled = 0;
  const onPress = () => { handled++; };
  const cases = [
    ['GemSurface', jsx(gemSurface.GemSurface, { tone: 'neutral', onPress, children: 'x' })],
    ['TableButton', jsx(tableButtonModule.TableButton, { title: '확인', onPress })],
    ['design Button', jsx(components.Button, { title: '확인', onPress })],
    ['ActionSurface', jsx(components.ActionSurface, { tone: 'neutral', onPress, children: 'x' })],
    ['MetalIconButton', jsx(metal.MetalIconButton, { icon: 'close', label: '닫기', onPress })],
    ['MetalLabelButton', jsx(metal.MetalLabelButton, { title: 'BB', onPress })],
  ];
  for (const [name, element] of cases) {
    const found = pressables(element);
    assert.equal(found.length, 1, name + ': one Pressable (the nested components never add a second press target)');
    const before = w.clicks;
    found[0].props.onPressIn?.({}); found[0].props.onPressOut?.({}); found[0].props.onPress({});
    assert.equal(w.clicks - before, 1, name + ': one click');
    w.next();
  }
  assert.equal(handled, cases.length, 'every original handler ran once');
  // Cancelled touch / scroll: press-in and press-out without onPress → silence. Disabled: the Pressable is disabled
  // (react-native never calls onPress) and the handler passes through unchanged.
  const [table] = pressables(jsx(tableButtonModule.TableButton, { title: '확인', onPress }));
  const before = w.clicks;
  table.props.onPressIn({}); table.props.onPressOut({});
  assert.equal(w.clicks, before, 'press-in/out alone never clicks');
  const [locked] = pressables(jsx(tableButtonModule.TableButton, { title: '확인', disabled: true, onPress }));
  assert.equal(locked.props.disabled, true);
  const [busy] = pressables(jsx(tableButtonModule.TableButton, { title: '확인', busy: true, onPress }));
  assert.equal(busy.props.disabled, true, 'busy locks the press as before');
  // Opt-out keeps the handler and plays nothing.
  const [quiet] = pressables(jsx(gemSurface.GemSurface, { tone: 'fold', clickSound: false, onPress, children: 'x' }));
  w.next(); quiet.props.onPressIn({}); quiet.props.onPress({});
  assert.equal(w.clicks, before, 'clickSound={false}: no click');
  assert.equal(handled, cases.length + 1);
});

function compile(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, setTimeout, clearTimeout, require(id) {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (id in imports) return imports[id];
    if (id === '../services/uiSound') return uiSound;
    throw Error(`Unexpected import: ${id}`);
  } });
  return exports;
}
const betting = compile('apps/mobile/src/services/betting.ts');
const legal = (extra = {}) => ({ canCheck: false, callAmount: 20, canRaise: true, minRaiseTo: 40, maxRaiseTo: 1000, canAllIn: true, ...extra });
const hp = (id, extra = {}) => ({ id, nickname: id, stack: 980, roundBet: 0, totalBet: 0, folded: false, allIn: false, cards: null, revealed: false, ...extra });
const hand = (extra = {}) => ({ id: 'h', revision: 1, number: 1, street: 'preflop', smallBlind: 10, bigBlind: 20, pot: 30, board: [], payouts: [], refunds: [], pots: [],
  players: [hp('me', { roundBet: 0 }), hp('sb', { roundBet: 10 }), hp('bb', { roundBet: 20 })], actorId: 'me', legal: legal(), ...extra });
function controls() {
  const states = []; let cursor = 0;
  const react = { useEffect() {}, useRef: v => ({ current: v }), useMemo: f => f(), useState(initial) { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
    return [states[i], v => { states[i] = typeof v === 'function' ? v(states[i]) : v; }]; } };
  const alerts = [];
  const native = { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', StyleSheet: { create: x => x }, Platform: { OS: 'web' },
    PanResponder: { create: c => ({ panHandlers: { __responder: c } }) } };
  const RaiseGauge = compile('apps/mobile/src/components/RaiseGauge.tsx', { react, 'react-native': native, '../services/betting': betting });
  const gaugeLook = { wrap: {}, track: {}, edge: label => jsx('Text', { children: label }), body: () => null };
  const Sheet = compile('apps/mobile/src/components/RaiseSheet.tsx', { react, 'react-native': native, '../services/betting': betting, ...designModules,
    '../services/platformUI': { Alert: { alert: (...a) => alerts.push(a) } }, './RaiseGauge': RaiseGauge, './RaiseGaugeMetal': { METAL_GAUGE: gaugeLook },
    './PokerChip': { ChipStack: 'ChipStack' } });
  const ActionBar = compile('apps/mobile/src/components/ActionBar.tsx', { react, 'react-native': native, '../services/betting': betting, ...designModules });
  const view = element => { cursor = 0; const nodes = flatten(element);
    return { nodes, button: label => nodes.find(n => n.type === 'Pressable' && (n.props.accessibilityLabel ?? text(n)) === label), byId: id => nodes.filter(n => n.props?.testID === id) }; };
  return { view, Sheet, ActionBar: ActionBar.ActionBar, alerts };
}
const press = node => { node.props.onPressIn?.({}); node.props.onPressOut?.({}); node.props.onPress({}); };

test('8-1 action bar: executing fold / check / call / raise keeps only the game sound; reservations, cancels and opening the raise sheet click', () => {
  const w = wire(), c = controls();
  const acts = [], pre = [];
  let opened = 0;
  const bar = (extra = {}) => jsx(c.ActionBar, { hand: hand(), playerId: 'me', connected: true, inBB: false, preAction: null, onAct: a => acts.push(a), onOpenRaise: () => { opened++; }, onPreAction: a => pre.push(a), ...extra });
  // My turn: CALL / FOLD execute → no click (the server's action sound plays); raise opener → click.
  let v = c.view(bar());
  press(v.nodes.find(n => n.type === 'Pressable' && text(n).startsWith('콜'))); w.next();
  press(v.button('폴드')); w.next();
  assert.deepEqual(acts, ['call', 'fold']);
  assert.equal(w.clicks, 0, 'actual actions: no UI click');
  press(v.button('레이즈 금액 선택')); w.next();
  assert.equal(opened, 1); assert.equal(w.clicks, 1, 'opening the raise amount selection clicks');
  v = c.view(bar({ hand: hand({ legal: legal({ canCheck: true, callAmount: 0 }) }) }));
  press(v.nodes.find(n => n.type === 'Pressable' && text(n) === '체크')); w.next();
  assert.deepEqual(acts, ['call', 'fold', 'check']);
  assert.equal(w.clicks, 1, 'check executes silently (game sound only)');
  // Raise sheet open: the bar's confirm executes → no click.
  let confirmed = 0;
  v = c.view(bar({ raise: { amount: 60, onConfirm: () => { confirmed++; } } }));
  press(v.byId('raise-confirm')[0]); w.next();
  assert.equal(confirmed, 1); assert.equal(w.clicks, 1, 'raise confirmation: no click');
  // Off turn: reservations and cancels click (fold, unconditional call, PLAY-02 check-only).
  const off = (extra = {}) => bar({ hand: hand({ actorId: 'sb', legal: null }), ...extra });
  v = c.view(off());
  press(v.button('폴드 예약')); w.next();
  press(v.button('콜 예약')); w.next();
  v = c.view(off({ preAction: 'fold' }));
  press(v.button('폴드 예약 취소')); w.next();
  const evenHand = hand({ actorId: 'sb', legal: null, players: [hp('me', { roundBet: 20 }), hp('sb', { roundBet: 20 }), hp('bb', { roundBet: 20 })] });
  v = c.view(off({ hand: evenHand }));
  press(v.button('체크 예약')); w.next();
  v = c.view(off({ hand: evenHand, preAction: 'check' }));
  press(v.button('체크 예약 취소')); w.next();
  assert.deepEqual(pre, ['fold', 'callAny', null, 'check', null]);
  assert.equal(w.clicks, 6, 'five reservation / cancel presses, one click each');
  // PLAY-02: the server cancels the check reservation (a bet arrived). Re-rendering with no reservation plays nothing.
  for (let i = 0; i < 3; i++) c.view(off({ hand: hand({ actorId: 'sb', legal: null, revision: 2 + i }), preAction: null }));
  assert.equal(w.clicks, 6, 'automatic cancel / state change / render: no click');
  // Disabled raise placeholder off turn.
  const raiseOff = c.view(off()).button('레이즈 (내 차례에만)');
  assert.equal(raiseOff.props.disabled, true);
  // Disconnected: every action is disabled (react-native never calls onPress).
  v = c.view(bar({ connected: false }));
  assert.ok(v.nodes.filter(n => n.type === 'Pressable').every(n => n.props.disabled), 'all disabled when disconnected');
});

test('8-1 raise sheet: amount presets and the all-in opener click; the panel confirm executes silently', () => {
  const w = wire(), c = controls();
  const sent = [];
  const props = confirm => {
    const h = hand(), l = legal();
    return jsx(({ confirm: mode }) => c.Sheet.RaiseSheet({ hand: h, legal: l, inBB: false, connected: true, draft: c.Sheet.useRaiseDraft(h, l, false), confirm: mode,
      onSubmit: (...a) => sent.push(a), onClose() {}, escapeCloses: false }), { confirm });
  };
  let v = c.view(props('bar'));
  const presets = v.byId('raise-preset');
  assert.ok(presets.length >= 3);
  for (const p of presets) { press(p); w.next(); }
  assert.equal(w.clicks, presets.length, 'each preset choice clicks once');
  assert.deepEqual(sent, [], 'a preset only chooses (no bet)');
  press(v.byId('raise-allin')[0]); w.next();
  assert.equal(c.alerts.length, 1, 'all-in asks for confirmation first');
  assert.equal(w.clicks, presets.length + 1, 'opening the all-in confirmation clicks');
  v = c.view(props('panel'));
  press(v.byId('raise-confirm')[0]); w.next();
  assert.equal(sent.length, 1, 'the panel confirm sends the raise');
  assert.equal(w.clicks, presets.length + 1, 'raise execution: no click');
});

test('8-1 web dialogs: confirmation buttons click, but the all-in confirmation itself executes with the game sound only', () => {
  const w = wire();
  const ui = compile('apps/mobile/src/services/platformUI.web.tsx', {
    react: { useState: v => [v, () => {}], useSyncExternalStore: (_s, get) => get() },
    'react-native': { Modal: 'Modal', ScrollView: 'ScrollView', StyleSheet: { create: x => x }, Text: 'Text', TextInput: 'TextInput', View: 'View' },
    '../design/TableButton': tableButtonModule, '../design/outsideGame': { outsideGame: {} }, '../hooks/useReducedMotion': { useReducedMotion: () => false },
    '../design/tokens': { font: () => ({}) }, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
  });
  const done = [];
  ui.Alert.alert('올인할까요?', '남은 칩을 모두 베팅합니다.', [{ text: '취소', style: 'cancel', onPress: () => done.push('cancel') }, { text: '올인', style: 'destructive', onPress: () => done.push('allIn') }]);
  let buttons = pressables(jsx(ui.WebDialogs, {}));
  assert.deepEqual(buttons.map(b => b.props.accessibilityLabel), ['취소', '올인']);
  press(buttons[1]); w.next();
  assert.deepEqual(done, ['allIn']);
  assert.equal(w.clicks, 0, 'all-in execution: no click');
  ui.Alert.alert('올인할까요?', '', [{ text: '취소', style: 'cancel', onPress: () => done.push('cancel') }, { text: '올인', style: 'destructive' }]);
  press(pressables(jsx(ui.WebDialogs, {}))[0]); w.next();
  assert.equal(w.clicks, 1, 'cancel clicks');
  ui.Alert.alert('방을 나갈까요?', '', [{ text: '취소', style: 'cancel' }, { text: '나가기', style: 'destructive', onPress: () => done.push('leave') }]);
  buttons = pressables(jsx(ui.WebDialogs, {}));
  press(buttons[1]); w.next();
  assert.deepEqual(done, ['allIn', 'cancel', 'leave']);
  assert.equal(w.clicks, 2, 'ordinary confirmation buttons (approve / reject / leave) click');
});

test('8-1 coverage: every raw Pressable control clicks or is a documented exception', () => {
  const src = f => fs.readFileSync(path.join(root, 'apps/mobile/src', f), 'utf8');
  // Clicking controls (wrapped handler).
  for (const [file, pattern] of [
    ['components/PokerTable.tsx', /에게 이모티콘`} android_disableSound onPress=\{withUiClick\(onPress\)\}/],
    ['components/PokerTable.tsx', /onPress=\{withUiClick\(social!\.onRabbit\)\}/],
    ['components/PokerTable.tsx', /onPress=\{withUiClick\(\(\) => social\.onReserve!\(index\)\)\}/],
    ['components/PokerTable.tsx', /disabled=\{!emote\} onPress=\{withUiClick\(emote\)\}/],
    ['components/RaiseSheet.tsx', /disabled=\{disabled\} onPress=\{withUiClick\(onPress\)\}/],
    ['components/RaiseSheet.tsx', /onPress=\{withUiClick\(done\)\}/],
    ['components/Reactions.tsx', /onPress=\{withUiClick\(\(\) => \{ onPick\(id\); onClose\(\); \}\)\}/],
    ['components/TableChat.tsx', /onPress=\{withUiClick\(onLoadOlder\)\}/],
    ['components/TableSeat.tsx', /onPress=\{withUiClick\(\(\) => touch \?/],
    ['components/GameInformation.tsx', /팟 상세 정보" onPress=\{withUiClick\(/],
    ['components/GameInformation.tsx', /올인 승률 상세" onPress=\{withUiClick\(/],
    ['screens/GameScreen.tsx', /오류 자세히 보기" onPress=\{withUiClick\(/],
    ['screens/HomeScreen.tsx', /onPress=\{withUiClick\(\(\) => setGame\(item\.id\)\)\}/],
    ['screens/FriendsScreen.tsx', /onPress=\{withUiClick\(\(\) => \{ setTab\(id\)/],
    ['screens/FriendsScreen.tsx', /onPress=\{withUiClick\(\(\) => setMenu\(/],
    ['screens/FriendComparisonScreen.tsx', /onPress=\{withUiClick\(\(\) => setSlot\(/],
    ['screens/FriendComparisonScreen.tsx', /onPress=\{withUiClick\(\(\) => choose\(p\.id\)\)\}/],
  ]) assert.match(src(file), pattern, file + ' ' + pattern);
  // Exceptions: the card show / hide touch plays only cardShow (server event); backdrops close by tapping outside;
  // the raise field only focuses its input; the river squeeze is a drag.
  assert.match(src('components/PokerTable.tsx'), /android_disableSound onPress=\{\(\) => social\.onShowCard\(index\)\}/);
  assert.match(src('components/FoldRevealCard.tsx'), /android_disableSound onPress=\{onPress\}/);
  assert.match(src('components/SideMenu.tsx'), /메뉴 바깥 눌러 닫기" onPress=\{close\}/);
  assert.match(src('components/TableChat.tsx'), /채팅 닫기" style=\{StyleSheet\.absoluteFill\} onPress=\{\(\) => setOpen\(false\)\}/);
  assert.match(src('components/Reactions.tsx'), /testID="reaction-backdrop" accessibilityLabel="닫기" onPress=\{onClose\}/);
  assert.doesNotMatch(src('components/RiverSqueeze.tsx'), /uiSound|withUiClick/);
  // Every raw Pressable in the app is one of the above (a new one must be classified).
  const files = ['components', 'screens', 'services', 'design'].flatMap(d => fs.readdirSync(path.join(root, 'apps/mobile/src', d)).filter(f => f.endsWith('.tsx')).map(f => `${d}/${f}`));
  let raw = 0;
  for (const f of files) for (const line of src(f).split('\n')) if (/<Pressable\b/.test(line)) raw++;
  assert.equal(raw, 26, 'raw Pressables: 3 shared buttons + 17 clicking + 6 exceptions (card show, FoldRevealCard, 3 backdrops, raise field); classify any new one');
});

// ---------- 8-1 R1 ----------

test('8-1 R1 C81-02: the river squeeze manual reveal executes without the UI click (game riverReveal only)', () => {
  const src = fs.readFileSync(path.join(root, 'apps/mobile/src/components/RiverSqueeze.tsx'), 'utf8');
  const tag = src.match(/<TableButton\b[^>]*accessibilityLabel="모두에게 리버 공개"[^>]*\/>/);
  assert.ok(tag, 'manual reveal button found');
  assert.match(tag[0], /clickSound=\{false\}/);
  assert.match(tag[0], /onPress=\{reveal\}/, 'the reveal handler itself is unchanged');
  // clickSound={false} reaches GemSurface as withUiClick(onPress, false): the reveal handler itself, unwrapped.
  const reveal = () => {};
  assert.equal(withUiClick(reveal, false), reveal);
});

test('8-1 R1 C81-03: every raw Pressable sets android_disableSound (no Android system click next to or instead of the app click)', () => {
  const dir = path.join(root, 'apps/mobile/src');
  const files = []; (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.tsx')) files.push(p); } })(dir);
  // Opening tag up to its closing '>' (outside braces and strings).
  const tagAt = (s, i) => { let depth = 0, q = null; for (let j = i; j < s.length; j++) { const c = s[j]; if (q) { if (c === q && s[j - 1] !== '\\') q = null; continue; } if (c === '"' || c === "'" || c === '`') { q = c; continue; } if (c === '{') depth++; else if (c === '}') depth--; else if (c === '>' && depth === 0 && s[j - 1] !== '=') return s.slice(i, j + 1); } return ''; };
  const missing = [], seen = [];
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8'), re = /<(Pressable|Touchable\w*)\b/g; let m;
    while ((m = re.exec(s))) {
      const tag = tagAt(s, m.index), where = path.relative(dir, f).replace(/\\/g, '/') + ':' + s.slice(0, m.index).split('\n').length;
      seen.push(where);
      if (!/\bandroid_disableSound\b/.test(tag)) missing.push(where);
    }
  }
  assert.equal(seen.length, 26, 'raw Pressables scanned (same inventory as the coverage test)');
  assert.deepEqual(missing, [], 'Pressables without android_disableSound');
});

// Native player with an asynchronous seek: seekTo resolves (or rejects) when the test says so; the position changes
// only then. play() records the position it starts from.
function asyncPlayer() {
  const log = [], seeks = [];
  const p = { log, seeks, volume: 0, position: 0, released: false, isLoaded: true,
    pause() { if (this.released) throw Error('released player used'); log.push('pause'); },
    seekTo(s) { if (this.released) throw Error('released player used'); log.push('seek' + s); let done, fail; const pr = new Promise((r, j) => { done = r; fail = j; }); seeks.push({ resolve: () => { this.position = s; done(); }, reject: () => fail(Error('seek failed')) }); return pr; },
    play() { if (this.released) throw Error('released player used'); log.push('play@' + this.position); this.position = 0.03; },
    release() { this.released = true; log.push('release'); },
    get plays() { return log.filter(e => e.startsWith('play')); } };
  return p;
}
function nativeService(make = () => asyncPlayer()) {
  let now = 50_000; const made = [];
  const click = new UiClick(() => now);
  click.configure({ enabled: true, volume: 0.28, waitSeek: true, create: () => { const p = make(); made.push(p); return p; } });
  click.warm();
  return { click, made, get p() { return made.at(-1); }, advance(ms) { now += ms; } };
}
const settle = () => new Promise(r => setImmediate(r));

test('8-1 R1 C81-04 native: play waits for the seek, starts at 0 s; presses during the seek join it (one play, no queue)', async () => {
  const s = nativeService(), p = s.p;
  p.position = 0.03; // the previous click is still sounding
  assert.equal(s.click.play(), true);
  assert.deepEqual(p.log, ['pause', 'seek0'], 'stopped now, no play before the seek completed');
  s.advance(30); s.click.play(); s.advance(20); s.click.play();
  assert.equal(p.seeks.length, 1, 'presses during the seek start no second seek');
  await settle(); assert.equal(p.plays.length, 0, 'nothing plays while the seek is pending');
  p.seeks[0].resolve(); await settle();
  assert.deepEqual(p.plays, ['play@0'], 'one play, from 0 s, for the latest press');
  assert.equal(s.click.played, 1);
  // A later press restarts again from 0 s.
  s.advance(200); s.click.play(); p.seeks[1].resolve(); await settle();
  assert.deepEqual(p.plays, ['play@0', 'play@0']);
});

test('8-1 R2 C81-04-R1 native: at most one unfinished seek per player — presses join it at any age, none starts a second', async () => {
  const s = nativeService(), p = s.p;
  s.click.play();
  for (let k = 0; k < 6; k++) { s.advance(40); s.click.play(); } // 240 ms of presses, well past UI_SEEK_STALE_MS
  assert.equal(p.seeks.length, 1, 'one seekTo call for the whole burst (no second seek on the same player)');
  assert.equal(p.plays.length, 0, 'nothing plays before the seek completes');
  s.advance(30); p.seeks[0].resolve(); await settle();
  assert.deepEqual(p.plays, ['play@0'], 'completed 30 ms after the latest press: one play from 0 s');
  assert.equal(p.seeks.length, 1);
  // After it completed, the next valid press starts a fresh seek.
  s.advance(300); s.click.play();
  assert.equal(p.seeks.length, 2, 'a new seek only once the previous one completed');
  s.advance(20); p.seeks[1].resolve(); await settle();
  assert.deepEqual(p.plays, ['play@0', 'play@0']);
});

test('8-1 R2 C81-04-R1 native: the latest press expires after UI_SEEK_STALE_MS (no late click); the seek itself is not abandoned', async () => {
  const s = nativeService(), p = s.p;
  s.click.play(); s.advance(50); s.click.play();
  s.advance(uiSound.UI_SEEK_STALE_MS + 1); p.seeks[0].resolve(); await settle();
  assert.equal(p.plays.length, 0, `completed ${uiSound.UI_SEEK_STALE_MS + 1} ms after the latest press: dropped`);
  assert.equal(p.seeks.length, 1, 'no second seek was started while the first was pending');
  s.advance(10); s.click.play(); assert.equal(p.seeks.length, 2, 'the completed seek frees the player for the next press');
  p.seeks[1].resolve(); await settle(); assert.deepEqual(p.plays, ['play@0']);
});

test('8-1 R2 C81-04-R1 native: Codex path — an older seek can no longer move the newest click back to 0 s', async () => {
  // Codex model: press 1 → seek A pending; press 2 90 ms later; the newest click starts and advances to 18 ms; then
  // the older native seek lands. Before R2 press 2 started seek B on the same player and A later reset the position.
  const s = nativeService(), p = s.p;
  const positions = [];
  const seekTo = p.seekTo.bind(p);
  p.seekTo = x => { const pr = seekTo(x); const entry = p.seeks.at(-1), resolve = entry.resolve; entry.resolve = () => { resolve(); positions.push(['seek', p.position]); }; return pr; };
  s.click.play(); s.advance(90); s.click.play();
  // The newest seek lands first and the click plays; it advances to 18 ms; then any older seek lands.
  s.advance(10); p.seeks.at(-1).resolve(); await settle();
  assert.deepEqual(p.plays, ['play@0'], 'completed 10 ms after press 2: the click plays from 0 s');
  p.position = 0.018; positions.push(['playing', p.position]);
  for (const older of p.seeks.slice(0, -1)) older.resolve();
  await settle();
  assert.equal(p.position, 0.018, 'the playing click is not moved back to 0 s');
  assert.equal(p.seeks.length, 1, 'press 2 joined seek A (no seek B on the same player)');
  assert.deepEqual(positions, [['seek', 0], ['playing', 0.018]], 'exactly one seek landed, before playback started');
});

test('8-1 R2 C81-04-R1 native: mute / background during a seek keep it tracked — no overlapping seek after the return', async () => {
  for (const off of [c => c.configure({ enabled: false, volume: 0.28 }), c => c.stop()]) {
    const s = nativeService(), p = s.p;
    s.click.play(); off(s.click);
    s.click.configure({ enabled: true, volume: 0.28 }); // back on (unmute / return to the app)
    s.advance(uiSound.UI_SEEK_STALE_MS + 20); s.click.play(); // a new valid press while seek 1 is still pending (past 80 ms)
    assert.equal(p.seeks.length, 1, 'the press after the return joins the pending seek');
    s.advance(10); p.seeks[0].resolve(); await settle();
    assert.deepEqual(p.plays, ['play@0'], 'played once, for the new press');
    // Without a new press after the return, the old seek completing plays nothing.
    const t = nativeService(), q = t.p;
    t.click.play(); off(t.click); t.click.configure({ enabled: true, volume: 0.28 });
    t.advance(10); q.seeks[0].resolve(); await settle();
    assert.equal(q.plays.length, 0, 'no new press after the return: silent');
    t.advance(10); t.click.play(); assert.equal(q.seeks.length, 2); q.seeks[1].resolve(); await settle(); assert.deepEqual(q.plays, ['play@0']);
  }
});

test('8-1 R1 C81-04 native: mute / background / release / account change / seek failure during the seek play nothing', async () => {
  // Mute (configure off) and background (useGameAudio configures off) during the seek.
  for (const off of [{ enabled: false, volume: 0.28 }, { enabled: true, volume: 0 }]) {
    const s = nativeService(), p = s.p;
    s.click.play(); s.click.configure(off); p.seeks[0].resolve(); await settle();
    assert.equal(p.plays.length, 0, JSON.stringify(off));
    s.click.configure({ enabled: true, volume: 0.28 }); await settle();
    assert.equal(p.plays.length, 0, 'switching back on replays nothing');
  }
  // stop() (the app goes to the background) during the seek, then on again before it completes.
  { const s = nativeService(), p = s.p; s.click.play(); s.click.stop(); p.seeks[0].resolve(); await settle(); assert.equal(p.plays.length, 0); }
  // release / account change: the released player is never touched again; the new player plays nothing stale.
  { const s = nativeService(), p = s.p;
    s.click.play(); s.click.release(); assert.equal(p.released, true);
    s.click.warm(); const q = s.p; assert.notEqual(q, p);
    assert.doesNotThrow(() => p.seeks[0].resolve()); await settle();
    assert.equal(p.plays.length, 0); assert.equal(q.plays.length, 0);
    assert.equal(s.made.length, 2, 'at most one live player (the released one is gone)');
    s.advance(100); s.click.play(); q.seeks[0].resolve(); await settle(); assert.deepEqual(q.plays, ['play@0']); }
  // Seek failure: nothing plays, nothing throws; the next press works.
  { const s = nativeService(), p = s.p;
    s.click.play(); p.seeks[0].reject(); await settle();
    assert.equal(p.plays.length, 0); assert.ok(s.click.skipped >= 1);
    s.advance(100); s.click.play(); p.seeks[1].resolve(); await settle(); assert.deepEqual(p.plays, ['play@0']); }
  // A synchronous throw from seekTo, or from play after the seek, stays inside the service.
  { const s = nativeService(() => Object.assign(asyncPlayer(), { seekTo() { throw Error('native'); } }));
    let played; assert.doesNotThrow(() => { played = s.click.play(); }); assert.equal(played, false); assert.equal(s.click.skipped, 1); }
  { const s = nativeService(() => Object.assign(asyncPlayer(), { play() { throw Error('native'); } })), p = s.p;
    s.click.play(); p.seeks[0].resolve(); await settle(); assert.equal(s.click.played, 0); assert.equal(s.click.skipped, 1); }
});

test('8-1 R1 C81-04 web: the restart stays synchronous inside the gesture (no await before play)', () => {
  const s = service(); s.click.warm();
  const p = s.made[0];
  // Even if the seek promise never settles, play happens in the same call (user-gesture rule, Chrome currentTime=0).
  p.seekTo = s0 => { p.log.push('seek' + s0); return new Promise(() => {}); };
  assert.equal(s.click.play(), true);
  assert.deepEqual(p.log, ['pause', 'seek0', 'play']);
  // A native player whose seekTo is synchronous (returns nothing) also plays at once.
  const n = nativeService(() => Object.assign(asyncPlayer(), { seekTo(x) { this.log.push('seek' + x); this.position = x; } }));
  n.click.play(); assert.deepEqual(n.p.plays, ['play@0']);
  // No timer of its own (7-2-2): the service source schedules nothing.
  const src = fs.readFileSync(path.join(root, 'apps/mobile/src/services/uiSound.ts'), 'utf8');
  assert.doesNotMatch(src, /setTimeout|setInterval|requestAnimationFrame/);
});
