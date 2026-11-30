// 6-4-1 (FT-UI-022) player panel preview: pure geometry/status helpers and the animal avatar set.
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.resolve(__dirname, '../../..'), ts = require(require.resolve('typescript', { paths: [root] }));
function load(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  vm.runInNewContext(code, { exports, require(id) { if (id in imports) return imports[id]; throw Error(`Unexpected import in ${file}: ${id}`); } });
  return exports;
}
const pp = load('apps/mobile/src/services/playerPanel.ts');
const stage = load('apps/mobile/src/services/tableStage.ts');
// Only turnVisual is used; the shared hand evaluator is not needed for it.
const info = load('apps/mobile/src/services/gameInformation.ts', { '@boardgame/shared': { evaluate: () => null } });

test('default animal is stable per player id and the set covers 12 species', () => {
  assert.equal(pp.ANIMALS.length, 12);
  assert.equal(pp.animalFor('00000000-0000-4000-8000-000000000001'), pp.animalFor('00000000-0000-4000-8000-000000000001'));
  const seen = new Set(Array.from({ length: 400 }, (_, i) => pp.animalFor(`player-${i}`)));
  assert.equal(seen.size, 12, 'every species is reachable');
});

test('panel metrics: one fixed footprint, room for a 7-digit stack, panel row on the anchor', () => {
  for (const imageWidth of [260, 287, 351, 381, 413]) {
    const m = pp.panelMetrics(imageWidth);
    assert.ok(m.width >= 88 && m.width <= 118 && m.avatar >= 26 && m.avatar <= 38, `${imageWidth}`);
    assert.equal(m.height, m.overhang + m.rowHeight + pp.STATUS_BELOW);
    assert.equal(m.offset, (pp.STATUS_BELOW - m.overhang) / 2, 'footprint centre so that the panel row sits on the anchor');
    // Text column = width − avatar ring − gaps − panel padding (PlayerPanel layout).
    const text = m.width - pp.GLOW - (pp.GLOW + m.avatar + 4) - 6;
    assert.ok(pp.stackFont('999,400', text) !== null, `7-digit stack fits at ${imageWidth}`);
  }
  assert.equal(pp.stackFont('123,456,789', 40), null);
  assert.deepEqual(['999', '12.3K', '1M', '12.3M', '1.5B'], [999, 12345, 1_000_000, 12_345_678, 1_500_000_000].map(pp.compactChips));
});

test('single status row: priority order, connection on the avatar', () => {
  const k = s => pp.panelStatus(s).kind;
  assert.equal(k({ winner: true, active: true, allIn: true }), 'winner');
  assert.equal(k({ active: true, seconds: 9, allIn: false }), 'timer');
  assert.equal(pp.panelStatus({ active: true, seconds: 9 }).label, '9');
  assert.equal(k({ active: true, folded: true }), 'fold', 'a folded player is never on the clock');
  assert.equal(k({ allIn: true, contribution: '2,400', action: 'call' }), 'allin');
  assert.equal(k({ folded: true, contribution: '2,400' }), 'fold');
  assert.equal(k({ contribution: '2,400', action: 'bet' }), 'contribution');
  assert.equal(pp.panelStatus({ action: 'raise' }).label, 'RAISE');
  assert.equal(k({ left: true }), 'presence');
  assert.equal(k({}), 'none');
  assert.deepEqual(JSON.parse(JSON.stringify(pp.presence({ connected: false }))), { mark: 'offline', text: '연결 끊김' });
  assert.equal(pp.presence({ connected: false, held: true }).mark, 'reconnect');
  assert.equal(pp.presence({ left: true, connected: false }).mark, 'left');
  assert.equal(pp.presence({ connected: true }).mark, null);
  assert.match(pp.panelLabel('민수', '12,800', { active: true, seconds: 7, connected: false }), /민수, 보유 12,800, 차례 · 7초 남음, 연결 끊김/);
});

test('turn ring follows the existing server-clock timer thresholds', () => {
  for (const s of [30, 15, 14, 6, 5, 1, 0]) {
    const a = pp.turnRing(s, 30000), b = info.turnVisual(s, 30000);
    assert.equal(a.ratio, b.ratio); assert.equal(a.low, b.ratio <= 0.2);
    assert.equal(a.color === '#FF847C', b.color === '#FF847C', `low colour at ${s}s`);
  }
});

test('animal avatars: one clipped svg per species, each drawn differently', () => {
  const jsx = (type, props) => ({ type, props: props || {} });
  const svg = { __esModule: true, default: 'Svg', Circle: 'Circle', ClipPath: 'ClipPath', Defs: 'Defs', Ellipse: 'Ellipse', G: 'G', Path: 'Path', Rect: 'Rect' };
  const { AnimalAvatar } = load('apps/mobile/src/components/AnimalAvatar.tsx', { 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' }, react: { memo: f => f, useId: () => ':r1:' }, 'react-native-svg': svg });
  const flat = n => !n || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(flat) : typeof n.type === 'function' ? flat(n.type(n.props)) : [n, ...flat(n.props?.children)];
  const drawn = pp.ANIMALS.map(kind => {
    const nodes = flat(AnimalAvatar({ kind, size: 32 }));
    assert.equal(nodes[0].type, 'Svg'); assert.equal(nodes[0].props.width, 32);
    assert.ok(nodes.some(n => n.type === 'ClipPath'), `${kind} is clipped to a circle`);
    return JSON.stringify(nodes.map(n => [n.type, n.props.d ?? n.props.cx ?? '', n.props.fill ?? '']));
  });
  assert.equal(new Set(drawn).size, 12);
});

test('stageLayout without podOf is unchanged; with panel metrics the footprint is offset', () => {
  const W = 941, H = 1672, slot = (x, right) => ({ x: x / W, y: 741 / H, w: (right - x) / W, h: (853 - 741) / H });
  const skin = { size: { width: W, height: H }, boardSlots: [slot(196, 293), slot(309, 406), slot(422, 519), slot(534, 631), slot(645, 745)],
    ring: [[0.11, 0.71], [0.07, 0.555], [0.07, 0.4], [0.19, 0.245], [0.5, 0.155], [0.81, 0.245], [0.93, 0.4], [0.93, 0.555], [0.89, 0.71]], bottom: [0.5, 0.815], heroBottom: 0.9 };
  const plain = stage.stageLayout(390, 678, skin, 9, true), same = stage.stageLayout(390, 678, skin, 9, true, undefined);
  assert.equal(JSON.stringify(plain), JSON.stringify(same));
  assert.equal(plain.pod.offset, undefined);
  const withPanel = stage.stageLayout(390, 678, skin, 9, true, pp.panelMetrics);
  assert.equal(withPanel.image.width, plain.image.width, 'table size is still chosen with the current seat size');
  assert.ok(withPanel.pod.offset < 0 && withPanel.pod.width === pp.panelMetrics(plain.image.width).width);
});

test('turn glow: colour and strength step up at 50 % and 20 %, pulse never faster than 1.4 s', () => {
  const calm = pp.turnGlow(24, 30000), half = pp.turnGlow(12, 30000), low = pp.turnGlow(4, 30000);
  assert.deepEqual([calm.phase, half.phase, low.phase], ['calm', 'half', 'low']);
  assert.equal(new Set([calm.core, half.core, low.core]).size, 3);
  assert.ok(calm.intensity < half.intensity && half.intensity < low.intensity);
  assert.ok([calm, half, low].every(g => g.pulseMs >= 1400), 'slow breathing, no blink');
  // Same thresholds as the server-clock timer (turnRing): exactly 50 % and 20 % switch phase.
  assert.equal(pp.turnGlow(15, 30000).phase, 'half'); assert.equal(pp.turnGlow(6, 30000).phase, 'low');
  const layers = pp.haloLayers(low.intensity);
  assert.equal(layers.length, 3); assert.ok(layers.every((l, i) => i === 0 || (l.spread > layers[i - 1].spread && l.alpha < layers[i - 1].alpha)), 'soft halo fades outward');
  assert.ok(layers.every(l => l.alpha <= 1));
});

test('2026-11-30 decisions: compact stacks only as 1M / 12.5M / 123.5M, animated glow with a static fallback', () => {
  assert.deepEqual([1_000_000, 1_234_567, 12_500_000, 123_456_789].map(pp.compactChips), ['1M', '1.2M', '12.5M', '123.5M']);
  // The full number is kept whenever it fits; the short form is only the fallback (PlayerPanel uses stackFont first).
  assert.ok(pp.stackFont('1,000,000', 60) !== null);
  const env = (reducedMotion, lowPower) => ({ reducedMotion, lowPower });
  assert.equal(pp.resolveGlow('animated', env(false, false)), 'animated');
  assert.equal(pp.resolveGlow('animated', env(true, false)), 'strong');
  assert.equal(pp.resolveGlow('animated', env(false, true)), 'strong');
  assert.equal(pp.resolveGlow('basic', env(true, true)), 'basic');
  assert.equal(pp.lowPowerHint(null), false);
  assert.equal(pp.lowPowerHint({ hardwareConcurrency: 8, deviceMemory: 8 }), false);
  assert.equal(pp.lowPowerHint({ hardwareConcurrency: 2 }), true);
  assert.equal(pp.lowPowerHint({ deviceMemory: 1 }), true);
  assert.equal(pp.lowPowerHint({ hardwareConcurrency: 8, connection: { saveData: true } }), true);
});

test('game mapping: panel state from the server state only (same rules as the former seat line and TurnTimer)', () => {
  const hand = { actorId: 'b', runout: null, street: 'turn', payouts: [] };
  const room = { players: [{ id: 'a', connected: true }, { id: 'b', connected: true }, { id: 'c', connected: false, seatHeldUntil: 123 }, { id: 'd', connected: true, standingUp: true }] };
  const st = (id, extra = {}, h = hand) => pp.panelStateFor({ id, folded: false, allIn: false, ...extra }, h, room, 17);
  assert.equal(pp.panelStatus(st('b')).kind, 'timer');
  assert.equal(pp.panelStatus(st('b')).label, '17');
  assert.equal(pp.panelStatus(st('b', {}, { ...hand, runout: { phase: 'dealing' } })).kind, 'none', 'no clock during a runout');
  assert.equal(pp.panelStatus(st('b', {}, { ...hand, street: 'complete' })).kind, 'none', 'no clock after settlement');
  assert.equal(pp.panelStatus(st('a')).kind, 'none', 'only the actor is on the clock');
  assert.equal(pp.presence(st('c')).mark, 'reconnect', 'held seat = reconnect waiting');
  assert.equal(pp.panelStatus(st('d')).label, '판 후 일어남');
  // Departed (no longer a room member): "퇴장" first, keeping fold / all-in.
  assert.equal(pp.panelStatus(st('z', { folded: true })).label, '퇴장 · FOLD');
  assert.equal(pp.panelStatus(st('z', { allIn: true })).label, '퇴장 · ALL-IN');
  assert.equal(pp.panelStatus(st('z')).label, '퇴장');
  assert.equal(pp.presence(st('z')).mark, 'left');
  assert.equal(pp.panelStatus(st('a', {}, { ...hand, payouts: [{ playerId: 'a', amount: 40 }] })).kind, 'winner');
});

test('connection in words when nothing more important is shown (held seat = "자리 보존")', () => {
  assert.equal(pp.panelStatus({ connected: false }).label, '연결 끊김');
  assert.equal(pp.panelStatus({ connected: false, held: true }).label, '자리 보존');
  assert.equal(pp.panelStatus({ connected: false, allIn: true }).label, 'ALL-IN', 'more important states keep priority');
  assert.equal(pp.panelStatus({ connected: false, contribution: '2,400' }).kind, 'contribution');
});
