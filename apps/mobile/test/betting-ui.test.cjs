// FT-FEAT-009: betting math (presets, BB/chip conversion, gauge) and the action bar / raise panel behaviour.
const { designModules } = require('./design-stubs.cjs');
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
  vm.runInNewContext(code, { exports, setTimeout, clearTimeout, require(id) {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (id in imports) return imports[id];
    throw Error(`Unexpected import: ${id}`);
  } });
  return exports;
}
const plain = v => JSON.parse(JSON.stringify(v));
const betting = compile('apps/mobile/src/services/betting.ts');
const legal = (extra = {}) => ({ canCheck: false, callAmount: 20, canRaise: true, minRaiseTo: 40, maxRaiseTo: 1000, canAllIn: true, ...extra });
const hp = (id, extra = {}) => ({ id, nickname: id, stack: 980, roundBet: 0, totalBet: 0, folded: false, allIn: false, cards: null, revealed: false, ...extra });
const hand = (extra = {}) => ({ id: 'h', revision: 1, number: 1, street: 'preflop', smallBlind: 10, bigBlind: 20, pot: 30, board: [], payouts: [], refunds: [], pots: [],
  players: [hp('me', { roundBet: 0 }), hp('sb', { roundBet: 10 }), hp('bb', { roundBet: 20 })], actorId: 'me', legal: legal(), ...extra });

test('presets: preflop 2x/3x/4x of BB, then of the current raise; postflop facing a bet uses the bet', () => {
  assert.deepEqual(plain(betting.raisePresets(hand())).map(p => [p.label, p.value]), [['2x', 40], ['3x', 60], ['4x', 80]]);
  const raised = hand({ players: [hp('me'), hp('sb', { roundBet: 10 }), hp('bb', { roundBet: 60 })], legal: legal({ minRaiseTo: 100 }) });
  assert.deepEqual(plain(betting.raisePresets(raised)).map(p => p.value), [120, 180, 240]);
  const flopBet = hand({ street: 'flop', pot: 100, players: [hp('me'), hp('v', { roundBet: 50 })], legal: legal({ minRaiseTo: 100 }) });
  assert.equal(betting.raiseKind(flopBet), 'raise');
  assert.deepEqual(plain(betting.raisePresets(flopBet)).map(p => [p.label, p.value]), [['2x', 100], ['3x', 150], ['4x', 200]]);
});

test('presets: postflop with no bet uses 1/3, 1/2 and the pot (BET); out-of-range values are moved to the edge and flagged', () => {
  const flop = hand({ street: 'flop', pot: 300, players: [hp('me'), hp('v')], legal: legal({ canCheck: true, callAmount: 0, minRaiseTo: 20, maxRaiseTo: 200 }) });
  assert.equal(betting.raiseKind(flop), 'bet');
  assert.deepEqual(plain(betting.raisePresets(flop)).map(p => [p.label, p.value, p.clamped]), [['1/3 팟', 100, false], ['1/2 팟', 150, false], ['팟', 200, true]]);
  const tiny = hand({ street: 'turn', pot: 30, players: [hp('me'), hp('v')], legal: legal({ canCheck: true, callAmount: 0, minRaiseTo: 20, maxRaiseTo: 500 }) });
  assert.deepEqual(plain(betting.raisePresets(tiny)).map(p => [p.value, p.clamped]), [[20, true], [20, true], [30, false]]);
  assert.deepEqual(plain(betting.raisePresets(hand({ legal: legal({ canRaise: false }) }))), [], 'all-in only: no presets');
});

test('BB/chip: display, typing and repeated toggles never change the chip amount; BB input becomes whole chips', () => {
  assert.equal(betting.chipLabel(60, 20, true), '3 BB');
  assert.equal(betting.chipLabel(57, 20, true), '2.85 BB');
  assert.equal(betting.chipLabel(1234, 20, false), '1,234');
  assert.equal(betting.parseAmount('2.5', true, 20), 50);
  assert.equal(betting.parseAmount('2.33', true, 30), 70, '69.9 → 70 chips');
  for (const bad of ['', '0', '1.234', 'abc', '-1', '1e3']) assert.equal(betting.parseAmount(bad, true, 20), null, bad);
  for (const bad of ['', '0', '1.5', 'abc', '-1']) assert.equal(betting.parseAmount(bad, false, 20), null, bad);
  let chips = 57;
  for (let i = 0; i < 10; i++) {
    const inBB = i % 2 === 0;
    chips = betting.parseAmount(betting.amountText(chips, inBB, 20), inBB, 20);
  }
  assert.equal(chips, 57, 'ten unit toggles keep 57 chips');
  for (const bb of [2, 20, 30, 100]) for (const c of [bb, bb * 3 + 1, 999, 12345]) assert.equal(betting.parseAmount(betting.amountText(c, true, bb), true, bb), c, `${c}@${bb}`);
  assert.equal(betting.sanitizeAmount('1.2.3x', true), '1.23');
  assert.equal(betting.sanitizeAmount('1.5', false), '15');
});

test('limits: below the minimum or above all-in is refused; the all-in total below the minimum is allowed', () => {
  const l = legal();
  assert.equal(betting.checkRaise(39, l, false, 20).ok, false);
  assert.match(betting.checkRaise(39, l, true, 20).reason, /최소 2 BB/);
  assert.equal(betting.checkRaise(40, l, false, 20).ok, true);
  assert.equal(betting.checkRaise(1001, l, false, 20).ok, false);
  assert.equal(betting.checkRaise(30, legal({ minRaiseTo: 40, maxRaiseTo: 30 }), false, 20).ok, true, 'short-stack maximum');
  assert.equal(betting.checkRaise(100, legal({ canRaise: false }), false, 20).ok, false);
});

test('gauge: bottom = minimum, top = maximum, whole chips, and the same value round-trips', () => {
  assert.equal(betting.gaugeValue(0, 40, 1000), 40);
  assert.equal(betting.gaugeValue(1, 40, 1000), 1000);
  assert.equal(betting.gaugeValue(1.7, 40, 1000), 1000);
  assert.equal(betting.gaugeValue(-3, 40, 1000), 40);
  assert.equal(betting.gaugeValue(0.5, 40, 1000), 520);
  for (const v of [40, 41, 333, 999, 1000]) assert.equal(betting.gaugeValue(betting.gaugeRatio(v, 40, 1000), 40, 1000), v);
});

// ---- components ----
function renderer() {
  const states = []; let cursor = 0;
  const react = { useEffect() {}, useRef: v => ({ current: v }), useMemo: f => f(), useState(initial) { const i = cursor++; if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
    return [states[i], v => { states[i] = typeof v === 'function' ? v(states[i]) : v; }]; } };
  const alerts = [];
  const native = { View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', StyleSheet: { create: x => x }, Platform: { OS: 'web' },
    PanResponder: { create: c => ({ panHandlers: { __responder: c } }) } };
  const RaiseGauge = compile('apps/mobile/src/components/RaiseGauge.tsx', { react, 'react-native': native, '../services/betting': betting });
  const RaisePanel = compile('apps/mobile/src/components/RaisePanel.tsx', { react, 'react-native': native, '../services/betting': betting, ...designModules,
    '../services/platformUI': { Alert: { alert: (...a) => alerts.push(a) } }, './RaiseGauge': RaiseGauge });
  const ActionBar = compile('apps/mobile/src/components/ActionBar.tsx', { react, 'react-native': native, '../services/betting': betting, ...designModules });
  const text = n => n == null || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(text).join('') : typeof n === 'object' ? text(n.props.children) : String(n);
  function render(element) {
    cursor = 0; const nodes = [];
    const visit = n => { if (n == null || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(visit); if (typeof n.type === 'function') return visit(n.type(n.props)); nodes.push(n); visit(n.props.children); };
    visit(element);
    return { nodes, all: nodes.map(text).join('|'), button: label => nodes.find(n => n.type === 'Pressable' && (n.props.accessibilityLabel ?? text(n)) === label),
      input: () => nodes.find(n => n.type === 'TextInput'), gauge: () => nodes.find(n => n.props?.testID === 'raise-gauge') };
  }
  return { render, RaisePanel: RaisePanel.RaisePanel, ActionBar: ActionBar.ActionBar, CALL_NOTICE: ActionBar.CALL_NOTICE, alerts };
}

test('raise panel in BB mode: presets, limits, input and the submit button are all in BB; the server still gets chips', () => {
  const r = renderer(), sent = [];
  const props = inBB => ({ hand: hand(), legal: legal(), inBB, connected: true, onSubmit: (...a) => sent.push(a) });
  let view = r.render(jsx(r.RaisePanel, props(true)));
  assert.match(view.all, /2x\|2 BB/); assert.match(view.all, /4x\|4 BB/);
  assert.match(view.all, /BB 단위 · 2 BB ~ 50 BB/);
  assert.equal(view.input().props.value, '2');
  view.input().props.onChangeText('2.5');
  view = r.render(jsx(r.RaisePanel, props(true)));
  assert.match(view.all, /레이즈 2\.5 BB/, 'submit button shows BB');
  assert.match(view.all, /50칩/, 'chip equivalent shown');
  view.button('레이즈').props.onPress();
  assert.deepEqual(sent, [['raise', 50]], 'integer chips sent');
  // Toggle to chips and back: the selected amount stays 50 chips.
  view = r.render(jsx(r.RaisePanel, props(false)));
  view = r.render(jsx(r.RaisePanel, props(false)));
  assert.equal(view.input().props.value, '50');
  assert.match(view.all, /레이즈 50/);
  view = r.render(jsx(r.RaisePanel, props(true)));
  view = r.render(jsx(r.RaisePanel, props(true)));
  assert.equal(view.input().props.value, '2.5');
});

test('raise panel: the gauge and the input always show the same amount; dragging never submits; Enter submits', () => {
  const r = renderer(), sent = [];
  const props = { hand: hand(), legal: legal(), inBB: false, connected: true, onSubmit: (...a) => sent.push(a) };
  let view = r.render(jsx(r.RaisePanel, props));
  const track = () => view.nodes.find(n => n.props?.testID === 'raise-gauge');
  assert.ok(track(), 'vertical gauge present');
  track().props.onLayout({ nativeEvent: { layout: { height: 200 } } });
  view = r.render(jsx(r.RaisePanel, props));
  const pan = track().props.__responder;
  assert.equal(pan.onStartShouldSetPanResponder(), true);
  assert.equal(pan.onPanResponderTerminationRequest(), false, 'keeps the gesture: no scroll takeover while dragging');
  pan.onPanResponderGrant({ nativeEvent: { locationY: 100 } });           // middle of the track
  view = r.render(jsx(r.RaisePanel, props));
  assert.equal(view.input().props.value, '520', 'middle = halfway between 40 and 1000');
  pan.onPanResponderMove({}, { dy: -100 });                                // drag to the top
  view = r.render(jsx(r.RaisePanel, props));
  assert.equal(view.input().props.value, '1000', 'top = maximum');
  pan.onPanResponderMove({}, { dy: 500 });                                 // past the bottom
  view = r.render(jsx(r.RaisePanel, props));
  assert.equal(view.input().props.value, '40', 'bottom = minimum');
  assert.match(view.all, /레이즈 40/, 'submit label shows the dragged amount');
  assert.deepEqual(sent, [], 'dragging never submits');
  const cfg = track();
  // Accessibility increment adjusts the same value as the input.
  cfg.props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } });
  view = r.render(jsx(r.RaisePanel, props));
  const value = Number(view.input().props.value);
  assert.equal(value, 40 + Math.round((1000 - 40) / 20));
  assert.equal(view.nodes.find(n => n.props?.testID === 'raise-gauge').props.accessibilityValue.now, value);
  assert.deepEqual(sent, [], 'adjusting does not submit');
  view.input().props.onSubmitEditing();
  assert.deepEqual(sent, [['raise', value]], 'Enter submits the same amount');
});

test('action bar on turn: CHECK or CALL with amount, BET after the flop with no bet, RAISE otherwise; all-in only when raising is closed', () => {
  const r = renderer(), acts = [];
  const props = (h, extra = {}) => ({ hand: h, playerId: 'me', connected: true, inBB: false, preAction: null, onAct: a => acts.push(a), onOpenRaise: () => acts.push('open'), onPreAction() {}, ...extra });
  let v = r.render(jsx(r.ActionBar, props(hand())));
  assert.match(v.all, /폴드콜20레이즈/);
  v = r.render(jsx(r.ActionBar, props(hand({ legal: legal({ canCheck: true, callAmount: 0 }) }))));
  assert.match(v.all, /체크/);
  const flop = hand({ street: 'flop', players: [hp('me'), hp('v')], legal: legal({ canCheck: true, callAmount: 0, minRaiseTo: 20 }) });
  v = r.render(jsx(r.ActionBar, props(flop)));
  assert.ok(v.button('베팅 금액 선택'), 'BET when nobody has bet');
  v = r.render(jsx(r.ActionBar, props(hand({ legal: legal({ canRaise: false }) }))));
  assert.match(v.all, /올인/);
  v = r.render(jsx(r.ActionBar, props(hand(), { inBB: true })));
  assert.match(v.all, /1 BB/, 'call amount in BB');
});

test('action bar off turn: fold/call reservations toggle, replace each other, raise is disabled, the call notice appears', () => {
  const r = renderer(), pre = [];
  const offTurn = hand({ actorId: 'sb', legal: null });
  const props = preAction => ({ hand: offTurn, playerId: 'me', connected: true, inBB: false, preAction, onAct() { throw Error('no immediate action off turn'); }, onOpenRaise() {}, onPreAction: a => pre.push(a) });
  let v = r.render(jsx(r.ActionBar, props(null)));
  assert.equal(v.button('레이즈 (내 차례에만)').props.disabled, true);
  v.button('콜 예약').props.onPress();
  v = r.render(jsx(r.ActionBar, props('call')));
  assert.equal(v.button('콜 예약 취소').props.accessibilityState.selected, true, 'reserved button highlighted');
  assert.ok(v.nodes.some(n => n.props?.testID === 'pre-action-notice' && /무조건 콜/.test(n.props.children)), 'call notice shown');
  v.button('폴드 예약').props.onPress();          // switch to fold (replaces call on the server)
  v = r.render(jsx(r.ActionBar, props('fold')));
  v.button('폴드 예약 취소').props.onPress();      // tap again cancels
  assert.deepEqual(pre, ['call', 'fold', null]);
  for (const me of [hp('me', { folded: true }), hp('me', { stack: 0, allIn: true })]) {
    const done = r.render(jsx(r.ActionBar, { ...props(null), hand: { ...offTurn, players: [me, hp('sb'), hp('bb')] } }));
    assert.equal(done.button('콜 예약').props.disabled, true);
    assert.equal(done.button('폴드 예약').props.disabled, true);
  }
  assert.equal(r.render(jsx(r.ActionBar, { ...props(null), connected: false })).button('콜 예약').props.disabled, true);
  assert.match(r.CALL_NOTICE, /올인 콜/); assert.match(r.CALL_NOTICE, /체크/);
});

test('unit changes preserve exact selected chips even when BB display is rounded',()=>{
 const r=renderer(),sent=[];const h=hand({bigBlind:300,legal:legal({minRaiseTo:600,maxRaiseTo:5000})});
 const props=inBB=>({hand:h,legal:h.legal,inBB,connected:true,onSubmit:(...a)=>sent.push(a)});
 let v=r.render(jsx(r.RaisePanel,props(false)));v.input().props.onChangeText('1001');
 for(const unit of [true,false,true]){v=r.render(jsx(r.RaisePanel,props(unit)));v=r.render(jsx(r.RaisePanel,props(unit)));}
 v.button('레이즈').props.onPress();assert.deepEqual(sent,[['raise',1001]]);
});
