// 7-5 PLAY-01 / 04 / 05 / 06 focused unit checks (PLAY-02 and PLAY-07 rules: server tests pre-action / cardPresentation).
const { approvalButtons, tableButton, designModules } = require('./design-stubs.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '../../..');
const load = p => import(pathToFileURL(path.join(root, p)).href);
const jsx = (type, props) => ({ type, props: props || {} });

// ---------- PLAY-01: invite code input ----------
test('PLAY-01 invite code: typed / pasted text is read back to the code; rules unchanged', async () => {
  const { normalizeInviteInput: n, isInviteCode } = await load('apps/mobile/src/services/invite.ts');
  const cases = [
    ['ab3d5fgh', 'AB3D5FGH'], ['AB3D5FGH', 'AB3D5FGH'],
    ['ＡＢ３Ｄ５ＦＧＨ', 'AB3D5FGH'],                      // full-width (전자) mode, letters and digits
    ['ab３d５fgh', 'AB3D5FGH'],                           // full-width digits only
    ['뮤3ㅇ5ㄹ호', 'AB3D5FGH'], ['뮤3ㅇ5ㅀㅗ', 'AB3D5FGH'], // Korean (두벌식) mode: a b 3 d 5 f g h
    ['ㅁㅠ3ㅇ5ㄹㅎㅗ', 'AB3D5FGH'],
    [' AB3D5FGH\n', 'AB3D5FGH'], ['AB3D-5FGH', 'AB3D5FGH'], ['AB3D 5FGH', 'AB3D5FGH'], ['　AB3D5FGH', 'AB3D5FGH'],
    ['https://friends-table-staging.pages.dev/join/ab3d5fgh', 'AB3D5FGH'],
    ['초대 링크: https://x.pages.dev/join/AB3D5FGH\n링크가 열리지 않으면 코드로 입장해 주세요.', 'AB3D5FGH'],
  ];
  for (const [input, code] of cases) { assert.equal(n(input), code, JSON.stringify(input)); assert.equal(isInviteCode(n(input)), true); }
  // Still refused by the unchanged client rule (8 of A–Z / 2–9): wrong length, 0 / 1, other symbols, Hangul that maps to too many keys.
  for (const bad of ['AB3D5FG', 'AB3D5FGHJ', 'AB3D5FG1', '0B3D5FGH', 'AB3D5FG!', '뮤3ㅇ5ㄹ호ㅎ', '']) assert.equal(isInviteCode(n(bad)), false, bad);
  const home = fs.readFileSync(path.join(root, 'apps/mobile/src/screens/HomeScreen.tsx'), 'utf8');
  assert.match(home, /maxLength=\{Platform\.OS === 'web' \? 96 : 8\}/, 'web keeps a pasted link whole; native unchanged');
  assert.match(home, /onChangeText=\{text => \{ setCode\(Platform\.OS === 'web' \? text : text\.toUpperCase\(\)\.replace\(\/\\s\/g, ''\)\)/, 'web never rewrites text while an IME composes');
});

// ---------- PLAY-04: all-in equity vs an independent reference (exact boards) ----------
test('PLAY-04 exact-mode equity equals an independent evaluator and enumeration (flop, turn, split, dead, side pot, folded cards)', async () => {
  const product = await load('apps/mobile/src/services/showdownEquity.ts');
  const ref = await load('docs/verification/7-5/scripts/equity-reference.mjs');
  const h = s => s.split(' ').filter(Boolean);
  const input = (board, players, pots, knownExtra = '') => ({ handId: 'v', board: h(board), knownExtra: h(knownExtra),
    players: players.map(([id, c]) => ({ id, cards: h(c) })), pots: pots ?? [{ amount: 1000, eligibleIds: players.map(p => p[0]) }] });
  const scenarios = [
    input('12h 7h 2c', [['a', '12s 12d'], ['b', '14h 13h']]),
    input('12h 7h 2c 3d', [['a', '12s 12d'], ['b', '14h 13h']]),
    input('14s 13s 12s 11s', [['a', '2c 3d'], ['b', '2h 3h']]),
    input('14h 14d 14c 2s', [['a', '13h 13d'], ['b', '12s 11s']]),
    input('10h 7c 2h 4s', [['a', '14s 14d'], ['b', '13d 13c'], ['c', '9h 8h']], undefined, '6h 5h'),
    input('10h 7c 2h', [['a', '14s 14d'], ['b', '13d 13c'], ['c', '9h 8h']], [{ amount: 300, eligibleIds: ['a', 'b', 'c'] }, { amount: 800, eligibleIds: ['b', 'c'] }]),
  ];
  for (const s of scenarios) {
    const got = await product.calculateEquity(s), want = ref.exact(s);
    assert.equal(got.mode, 'exact'); assert.equal(got.samples, want.boards);
    for (const p of want.players) {
      assert.ok(Math.abs(got.shares.find(x => x.id === p.id).share - p.equity) < 1e-9, `${s.board.join(' ')} ${p.id}`);
      p.pots.forEach((pot, i) => { const g = got.pots[i].players.find(x => x.id === p.id); if (g) for (const k of ['win', 'tie', 'share']) assert.ok(Math.abs(g[k] - pot[k]) < 1e-9, `${k} pot ${i}`); });
    }
  }
  const split = await product.calculateEquity(scenarios[2]);
  assert.deepEqual(split.pots[0].players.map(p => [p.win, p.tie, p.share]), [[0, 1, .5], [0, 1, .5]], 'a chop is a tie, not a win; the shown share is 50%');
  const dead = await product.calculateEquity(scenarios[3]);
  assert.deepEqual(dead.shares.map(p => p.share), [1, 0], 'drawing dead 0% / certain win 100%');
  // The label shown in the game is the pot share (ties split), and the details keep win / tie apart.
  const ui = fs.readFileSync(path.join(root, 'apps/mobile/src/components/GameInformation.tsx'), 'utf8');
  assert.match(ui, /기대 팟 지분 · \$\{result\.shares/); assert.match(ui, /승리 \{percent\(p\.win\)\} · 무승부 \{percent\(p\.tie\)\} · 지분 \{percent\(p\.share\)\}/);
});

// ---------- PLAY-06: settings editor toast (mini hook runtime with fake timers) ----------
function miniReact() {
  const state = [], refs = []; let cursor = 0, refCursor = 0, effects = [];
  return {
    react: {
      useState(init) { const i = cursor++; if (!(i in state)) state[i] = typeof init === 'function' ? init() : init; return [state[i], v => { state[i] = typeof v === 'function' ? v(state[i]) : v; }]; },
      useRef(init) { const i = refCursor++; if (!(i in refs)) refs[i] = { current: init }; return refs[i]; },
      useEffect(fn) { effects.push(fn); },
    },
    begin() { cursor = 0; refCursor = 0; effects = []; },
  };
}
const native = { View: 'View', Text: 'Text', TextInput: 'TextInput', Modal: 'Modal', ScrollView: 'ScrollView', KeyboardAvoidingView: 'KeyboardAvoidingView', Pressable: 'Pressable', Platform: { OS: 'web' }, StyleSheet: { create: x => x }, Keyboard: { dismiss() {} } };
function compile(file, imports, timers) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { exports, Date, ...timers, require(id) {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
    if (id in imports) return imports[id];
    if (id === '../design/outsideGame') return { outsideGame: {} };
    if (id === '../design/tokens') return { font: () => ({}) };
    if (id === '../hooks/useReducedMotion') return { useReducedMotion: () => false };
    // 8-1: the real UI click service (off unless configured: a press only runs the caller's handler).
    if (id === '../services/uiSound') return require('../src/services/uiSound.ts');
    throw Error(`Unexpected import: ${id}`);
  } });
  return exports;
}
const text = n => n == null || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(text).join('') : typeof n === 'object' ? text(n.props.children) : String(n);
function walk(node) {
  const nodes = []; const visit = n => { if (n == null || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(visit); if (typeof n.type === 'function') return visit(n.type(n.props)); nodes.push(n); visit(n.props.children); };
  visit(node); return { nodes, all: nodes.map(text).join('|'), byId: id => nodes.find(n => n.props?.testID === id), input: label => nodes.find(n => n.type === 'TextInput' && n.props.accessibilityLabel === label) };
}
test('PLAY-06 settings: no always-on range notes; an invalid 적용 shows a 3 s toast (restarted with the latest error), saves nothing, keeps the draft', async () => {
  const sharedMod = await load('packages/shared/src/index.ts');
  let now = 0; const timers = new Map(); let id = 0;
  const fake = { setTimeout: (fn, ms) => { timers.set(++id, { fn, at: now + ms }); return id; }, clearTimeout: t => timers.delete(t) };
  const advance = ms => { now += ms; for (const [k, t] of [...timers]) if (t.at <= now) { timers.delete(k); t.fn(); } };
  const mini = miniReact();
  const ActionButton = p => jsx('ActionButton', p);
  const { RoomSettingsEditor, SETTINGS_TOAST_MS } = compile('apps/mobile/src/components/RoomSettingsEditor.tsx', { react: mini.react, 'react-native': native,
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }, '@boardgame/shared': sharedMod, './ActionButton': { ActionButton },
    './ApprovalButtons': approvalButtons(ActionButton), '../design/TableButton': tableButton(ActionButton), '../design/GemSurface': designModules['../design/GemSurface'], '../design/MetalIcon': designModules['../design/MetalIcon'] }, fake);
  assert.equal(SETTINGS_TOAST_MS, 3000);
  const saved = [];
  const render = () => { mini.begin(); return walk(RoomSettingsEditor({ initial: { startingChips: 1000, smallBlind: 10, bigBlind: 20, turnSeconds: 30 }, onSave: v => { saved.push(v); }, onClose() {} })); };
  let v = render();
  assert.doesNotMatch(v.all, /이상|이하|10배|별도|한도/, 'no always-on condition notes');
  assert.match(v.all, /SB\|/); assert.match(v.all, /BB\|/);
  const apply = view => view.nodes.find(n => n.type === 'ActionButton' && n.props.title === '설정 적용');
  assert.notEqual(apply(v).props.disabled, true, 'apply is never disabled, so the error can always be shown');
  v.input('스몰 블라인드').props.onChangeText('50'); v = render();             // SB ≥ BB
  await apply(v).props.onPress(); v = render();
  assert.match(text(v.byId('settings-toast')), /^SB · 1 이상이고 BB보다 작아야 해요\.$/);
  assert.equal(saved.length, 0, 'nothing saved or sent');
  assert.equal(v.input('스몰 블라인드').props.value, '50', 'draft kept');
  advance(2000);
  v.input('스몰 블라인드').props.onChangeText('10'); v.input('시작 칩').props.onChangeText('150'); v = render();
  await apply(v).props.onPress(); v = render();                                  // latest error, timer restarts
  assert.match(text(v.byId('settings-toast')), /^시작 칩 · 100~1,000,000칩, BB의 10배 이상이어야 해요\.$/);
  advance(2500); v = render();
  assert.ok(v.byId('settings-toast'), 'still shown 2.5 s after the second 적용 (timer restarted)');
  advance(600); v = render();
  assert.equal(v.byId('settings-toast'), undefined, 'gone 3 s after the latest 적용');
  v.input('시작 칩').props.onChangeText('2000'); v = render();
  await apply(v).props.onPress();
  assert.equal(JSON.stringify(saved), JSON.stringify([{ startingChips: 2000, smallBlind: 10, bigBlind: 20, turnSeconds: 30, maxRebuy: 1000 }]), 'a valid draft saves');
});

// ---------- PLAY-05 / PLAY-03 / PLAY-06: river squeeze ----------
test('PLAY-05 squeeze: fully open publishes once through the reveal request; PLAY-03 no text selection on web only; 공개', () => {
  const src = fs.readFileSync(path.join(root, 'apps/mobile/src/components/RiverSqueeze.tsx'), 'utf8');
  assert.match(src, /useEffect\(\(\) => \{ if \(opening >= 1 && connected\) reveal\(\); \}, \[opening, connected\]\);/);
  assert.match(src, /if \(!latest\.current\.connected \|\| sent\.current\) return;\n\s+sent\.current = true;/, 'one request until the server answers');
  assert.match(src, /title="공개" accessibilityLabel="모두에게 리버 공개"/);
  assert.match(src, /const WEB_NO_SELECT = Platform\.OS === 'web' \? \(\{ userSelect: 'none' \} as object\) : null;/);
  assert.match(src, /testID="river-squeeze" style=\{\[styles\.screen, WEB_NO_SELECT,/, 'only the squeeze sheet');
  const globalCss = ['apps/mobile/src/services/useWebLayout.web.ts', 'apps/mobile/public/index.html'].map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  assert.doesNotMatch(globalCss, /user-select:\s*none/, 'no global user-select change');
});
