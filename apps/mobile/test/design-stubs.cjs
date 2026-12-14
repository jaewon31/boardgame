// 6-3: real design/table-geometry modules for the hand-rolled compile() harnesses in these tests.
// Pure presentation helpers; the table artwork require() is replaced by a placeholder asset.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
const jsx = (type, props) => ({ type, props: props || {} });
// 8-1: the real UI click service (off unless configured, so a press only runs the caller's handler here).
const uiSound = require(path.join(root, 'apps/mobile/src/services/uiSound.ts'));
function load(file, imports) {
  const exports = {};
  imports = { 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' }, ...imports };
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require(id) { if (id in imports) return imports[id]; if (id === "./outsideGame") return load("apps/mobile/src/design/outsideGame.ts", {}); if (id === '../services/uiSound') return uiSound; throw Error(`Unexpected import in ${file}: ${id}`); } });
  return exports;
}
const reactNative = { Platform: { OS: 'android' }, StyleSheet: { create: x => x, absoluteFill: {} } };
const tokens = load('apps/mobile/src/design/tokens.ts', { 'react-native': reactNative });
const assets = { assets: { tables: { holdemPortrait: { source: 1, aspectRatio: 941 / 1672, resizeMode: 'contain' } } } };
const tableSkins = load('apps/mobile/src/design/tableSkins.ts', { './assets': assets });
const tableStage = load('apps/mobile/src/services/tableStage.ts', {});
const functionIcons = load('apps/mobile/src/design/functionIcons.ts', {});
// 6-5-1: the shared flat face (GemSurface) is drawn by every button family, so it loads first.
// 6-4-3 / 6-4-4: gem action finish (real tokens + real GemSurface; SVG opaque) for ActionBar and the raise controls.
const actionFinish = load('apps/mobile/src/design/actionFinish.ts', { './functionIcons': functionIcons });
const gemSurface = load('apps/mobile/src/design/GemSurface.tsx', { './tokens': tokens, './actionFinish': actionFinish,
  react: { useId: () => 'id', useState: v => [typeof v === 'function' ? v() : v, () => {}] },
  'react-native': { ...reactNative, Pressable: 'Pressable', View: 'View' },
  'react-native-svg': { default: 'Svg', Defs: 'Defs', LinearGradient: 'LinearGradient', RadialGradient: 'RadialGradient', Rect: 'Rect', Stop: 'Stop' } });
// Real shared components (ActionSurface/Button render a Pressable the tests can inspect); SVG decoration is opaque.
const components = load('apps/mobile/src/design/components.tsx', { './tokens': tokens, './GemSurface': gemSurface, './actionFinish': actionFinish,
  react: { useId: () => 'id', useState: v => [typeof v === 'function' ? v() : v, () => {}] },
  'react-native': { ...reactNative, ActivityIndicator: 'ActivityIndicator', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View' },
  'react-native-svg': { default: 'Svg', Circle: 'Circle', Defs: 'Defs', LinearGradient: 'LinearGradient', Path: 'Path', Rect: 'Rect', Stop: 'Stop' } });
// 6-4-1 (FT-UI-022): the real player panel (pure service + component). Hooks/animation are inert stand-ins so the
// render tests see the actual panel tree (names, status pill, turn-timer, PlayingCard from renderCard).
const playerPanel = load('apps/mobile/src/services/playerPanel.ts', {});
// FT-UI-022 bet placement (real, pure): bets inside the felt, toward the board, clear of everything.
const chipStack = load('apps/mobile/src/services/chipStack.ts', {});
const betPlacement = load('apps/mobile/src/services/betPlacement.ts', { './chipStack': chipStack, './playerPanel': playerPanel });
const inertValue = class { constructor(v) { this.v = v; } setValue(v) { this.v = v; } interpolate() { return 1; } };
const PlayerPanel = load('apps/mobile/src/components/PlayerPanel.tsx', {
  react: { memo: f => f, useEffect: () => {}, useRef: v => ({ current: v }), useSyncExternalStore: (_s, get) => get() },
  'react-native': { ...reactNative, StyleSheet: { create: x => x, absoluteFill: {} }, Platform: { OS: 'android', select: o => o.android ?? o.default }, Text: 'Text', View: 'View',
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) }, Animated: { View: 'AnimatedView', Value: inertValue, loop: () => ({ start() {}, stop() {} }), sequence: () => ({}), timing: () => ({}) }, Easing: { inOut: f => f, sin: 0, linear: 0 } },
  'react-native-svg': { default: 'Svg', Circle: 'Circle', G: 'G', Path: 'Path' },
  './PokerCards': { CardFace: 'CardFace', useReducedMotion: () => false },
  './AnimalAvatar': { AnimalAvatar: 'AnimalAvatar' },
  '../services/playerPanel': playerPanel, '../design/tokens': tokens,
  // 8-2 R1: the all-in light keyframes come from the motion service (pure; its other imports are types).
  '../services/tableMotion': load('apps/mobile/src/services/tableMotion.ts', {}),
});
// 6-4-2 (FT-UI-012): the real metal icon buttons (Pressable with the caller's name, testID, handler and disabled); SVG is opaque.
const metal = load('apps/mobile/src/design/MetalIcon.tsx', { './tokens': tokens, './functionIcons': functionIcons, './GemSurface': gemSurface, './actionFinish': actionFinish,
  react: { useId: () => 'id', useState: v => [typeof v === 'function' ? v() : v, () => {}] },
  'react-native': { ...reactNative, Pressable: 'Pressable', Text: 'Text', View: 'View' },
  'react-native-svg': { default: 'Svg', Defs: 'Defs', G: 'G', LinearGradient: 'LinearGradient', Path: 'Path', RadialGradient: 'RadialGradient', Rect: 'Rect', Stop: 'Stop' } });
/** Import map entries for components/screens that use the design system and the table stage. */
// FT-UI-026: real reservation rules; the card wrapper is opaque (its PlayingCard child stays visible to the walkers).
const showReserve = load('apps/mobile/src/services/showReserve.ts', {});
const foldReveal = { FoldRevealCard: 'FoldRevealCard', FOLD_SCALE: 0.88, CARD_LIFT: 6 };
const callNoticeState = { first: true };
// 6-4-5 winning-hand emphasis wrapper (real: a View with a veil or a bar, testID win-card / win-dim).
const winMark = load('apps/mobile/src/components/WinMark.tsx', { 'react-native': { ...reactNative, StyleSheet: { create: x => x, absoluteFill: {}, absoluteFillObject: {} }, Platform: { OS: 'android', select: o => o.android ?? o.default }, View: 'View' } });
const designModules = {
  './FoldRevealCard': foldReveal, './WinMark': winMark, '../hooks/useReducedMotion': { useReducedMotion: () => false },
  // FT-UI-018: first-use call warning (a fresh device by default; tests flip `callNoticeState.first`).
  '../hooks/useCallNotice': { CALL_NOTICE_MS: 5000, useCallNoticeOnce: () => ({ get first() { return callNoticeState.first; }, markSeen() { callNoticeState.first = false; } }) }, '../services/showReserve': showReserve,
  '../design/tokens': tokens, '../design/tableSkins': tableSkins, '../services/tableStage': tableStage,
  '../design/components': components, '../design/MetalIcon': metal, '../design/functionIcons': functionIcons, '../services/playerPanel': playerPanel, './PlayerPanel': PlayerPanel, '../services/betPlacement': betPlacement,
  '../design/actionFinish': actionFinish, '../design/GemSurface': gemSurface,
  // 8-2: the table's motion layer (its own tests load the real one); the table tests draw it as an opaque node.
  './TableMotion': { TableMotionLayer: 'TableMotionLayer' },
};
/**
 * 6-4-4 wrap-up: contract stand-in for ApprovalButtons (the real one draws GemSurface; its lock / double-tap guard is checked
 * in the browser by scripts/test-menu-approval.cjs). Renders the same decline / approve pair as ActionButton nodes,
 * disabled offline, calling onDecide(false / true).
 */
const approvalButtons = ActionButton => ({
  useDecisionLock: () => ({ locked: {}, lock() {} }),
  ApprovalButtons: ({ connected, approveTitle, onDecide }) => [ActionButton({ title: '거절', disabled: !connected, onPress: () => onDecide(false) }),
    ActionButton({ title: approveTitle, disabled: !connected, onPress: () => onDecide(true) })],
});
/**
 * 6-4-5 (FT-UI-028): contract stand-in for the shared TableButton (real one draws GemSurface; its look is checked in the
 * browser). Renders an ActionButton node with the same title / disabled / busy / onPress, plus the role.
 */
const tableButton = ActionButton => ({ ROLE_TONE: { primary: 'approve', secondary: 'neutral', danger: 'decline' },
  TableButton: ({ role = 'secondary', busy, disabled, ...props }) => ActionButton({ ...props, role, busy, secondary: role !== 'primary', disabled: !!disabled || !!busy }) });
// The real TableButton on the real GemSurface (role → gem tone, busy/disabled states) for its own unit test.
const tableButtonModule = load('apps/mobile/src/design/TableButton.tsx', { './GemSurface': gemSurface, './actionFinish': actionFinish, './tokens': tokens,
  'react-native': { ...reactNative, Platform: { OS: 'web' }, Text: 'Text' } });
module.exports = { uiSound, callNoticeState, tableButton, tableButtonModule, approvalButtons, designModules, showReserve, actionFinish, gemSurface, metal, functionIcons, tokens, tableSkins, tableStage, components, playerPanel, PlayerPanel, betPlacement };
