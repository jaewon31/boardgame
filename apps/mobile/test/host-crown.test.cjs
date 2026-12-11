// 7-3 host crown on the player panel: shown only for the host, fixed size, inside the panel's top-right corner, clear of
// the name (which stops before it), the stack line, the card strip (either side), the D/SB/BB discs and the status row.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { PlayerPanel, playerPanel: pp } = require('./design-stubs.cjs');

function render(props) {
  const nodes = [];
  const visit = (node, parent) => {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(n => visit(n, parent));
    if (typeof node.type === 'function') return visit(node.type(node.props), parent);
    node.parent = parent; nodes.push(node); visit(node.props.children, node);
  };
  visit(PlayerPanel.PlayerPanel({ name: '아주긴닉네임열두글자까지', stack: '1,234,567', animal: 'cat', state: { connected: true }, ...props }));
  const byId = id => nodes.find(n => n.props.testID === id);
  return { nodes, byId };
}
const flat = s => Array.isArray(s) ? Object.assign({}, ...s.flat(Infinity).filter(Boolean).map(flat)) : (s || {});

test('only the host panel has the crown; the screen reader label says 방장', () => {
  const m = pp.panelMetrics(351);
  assert.equal(render({ metrics: m }).byId('panel-host'), undefined);
  const host = render({ metrics: m, host: true });
  assert.ok(host.byId('panel-host'));
  assert.match(host.byId('player-panel').props.accessibilityLabel, /^아주긴닉네임열두글자까지, 방장, 보유 1,234,567/);
  assert.doesNotMatch(render({ metrics: m }).byId('player-panel').props.accessibilityLabel, /방장/);
  // Inside a labelled seat button the panel stays decorative (the button label carries 방장 instead).
  assert.equal(render({ metrics: m, host: true, decorative: true }).byId('player-panel').props.accessibilityLabel, undefined);
});

test('geometry at every table size (320 px .. wide) and the hero panel: fixed size, no overlap with name, stack, cards, discs, status', () => {
  const sizes = [260, 287, 351, 381, 413].map(w => ['seat', pp.panelMetrics(w)]).concat([['hero', pp.panelMetrics(351)]]);
  for (const [variant, m] of sizes) for (const cardSide of ['start', 'end']) {
    const v = render({ metrics: m, host: true, variant, cardSide, cards: [undefined, undefined], badges: ['D', 'SB'], state: { connected: true, active: true, seconds: 12 } });
    const crown = flat(v.byId('panel-host').props.style), box = flat(v.byId('panel-box').props.style);
    const size = variant === 'hero' ? 12 : 10;
    assert.deepEqual([crown.width, crown.height], [size, size], 'fixed size');
    const P = m.panelHeight, panelTop = m.overhang + (m.rowHeight - P) / 2;
    assert.equal(box.top, panelTop);
    // Vertically: inside the rim, in the name line (upper half), above the stack line.
    assert.ok(crown.top >= panelTop + 1 && crown.top + size <= panelTop + P / 2 + 2, `${variant} ${m.width}: crown ${crown.top}..${crown.top + size}, panel ${panelTop}..${panelTop + P}`);
    // Horizontally: the name's right margin keeps it out of the crown's column.
    const name = flat(v.byId('panel-name').props.style);
    const nameRight = pp.GLOW + box.borderWidth + box.paddingRight + name.marginRight;
    assert.ok(nameRight >= crown.right + size, `name ends ${nameRight} px from the right, crown starts ${crown.right + size}`);
    // Card strip (either side) ends at the panel's top rim; the crown starts below it.
    const cards = flat(v.byId('panel-cards').props.style);
    const cw = Math.round(m.card), cardsBottom = cards.top + cw * 1.4;
    assert.ok(cardsBottom <= crown.top, `${variant} ${cardSide}: cards end ${cardsBottom}, crown ${crown.top}`);
    // D/SB/BB discs sit at the avatar's lower left; the status row is under the panel.
    const discs = flat(v.byId('panel-badges').props.style), status = flat(v.byId('panel-status').props.style);
    assert.equal(discs.left, 0);
    assert.ok(status.top >= crown.top + size, 'status row below the crown');
  }
});

test('the crown never changes the panel footprint and has no motion', () => {
  const m = pp.panelMetrics(287);
  const a = render({ metrics: m }), b = render({ metrics: m, host: true });
  assert.deepEqual(flat(a.byId('player-panel').props.style), flat(b.byId('player-panel').props.style));
  assert.equal(b.byId('panel-host').props.pointerEvents, 'none', 'never takes a touch');
  assert.ok(!b.nodes.some(n => n.type === 'AnimatedView' && n.parent === b.byId('panel-host')), 'static');
});

// 7-3 spectating host: crown + nickname at the end of the room info line, only while the host has no seat.
test('header host mark: only for a host without a seat, follows room.hostId, ellipsised name, labelled 방장', () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
  const file = path.resolve(__dirname, '../src/components/HostMark.tsx'), exports = {};
  const jsx = (type, props) => ({ type, props: props || {} });
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
    { exports, require: id => ({ 'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': { StyleSheet: { create: x => x }, Text: 'Text', View: 'View' },
      '../design/MetalIcon': { MetalGlyph: 'MetalGlyph' }, '../design/tokens': { font: () => ({}), gold: { light: '#E3C98A' } } })[id] });
  const room = hostId => ({ hostId, players: [{ id: 'a', nickname: 'A', seat: 0 }, { id: 'w', nickname: '아주아주긴관전방장닉네임', seat: null }, { id: 'u', nickname: 'U' }] });
  assert.equal(exports.HostMark({ room: room('a') }), null, 'seated host: panel crown only');
  assert.equal(exports.HostMark({ room: room('gone') }), null, 'unknown host');
  const mark = exports.HostMark({ room: room('w') });
  assert.equal(mark.props.accessibilityLabel, '방장 아주아주긴관전방장닉네임');
  const [glyph, name] = mark.props.children;
  assert.deepEqual([glyph.type, glyph.props.name, glyph.props.size], ['MetalGlyph', 'crown', 12]);
  assert.deepEqual([name.props.numberOfLines, name.props.ellipsizeMode, name.props.style.color], [1, 'tail', '#E3C98A']);
  assert.equal(exports.HostMark({ room: room('u') }), null, 'older servers send no seat: unknown, so no header mark');
});
