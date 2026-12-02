// 6-4-5 winning-hand emphasis: which board and hole cards are marked, from the server's public result only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
const { info } = require('./game-information-harness.cjs');
const { tableButtonModule } = require('./design-stubs.cjs');
const shared = (() => { const exports = {}; vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, 'packages/shared/src/handEvaluation.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, require() { return {}; } }); return exports; })();

const cards = s => s.split(' ');
// Results come from a vm realm: compare their JSON.
const same = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);
/** A settled showdown; each winner's payout carries the server's hand name (the shared evaluator the server uses). */
function settled(board, players, winners, extra = {}) {
  const ps = players.map(([id, hole, more = {}]) => ({ id, nickname: id, cards: cards(hole), revealed: true, folded: false, ...more }));
  return { id: 'h', street: 'complete', board: cards(board), players: ps,
    payouts: winners.map(id => ({ playerId: id, amount: 100, handName: shared.evaluate([...ps.find(p => p.id === id).cards, ...cards(board)]).name })),
    pots: [{ amount: 100 * winners.length, winnerIds: winners }], ...extra };
}

test('one winner: the five cards are marked (two hole cards + three board cards), the other board cards dimmed', () => {
  // a: pair of aces + board kings → two pair AAKK + Q kicker uses both aces.
  const h = settled('13s 13d 12c 4h 2s', [['a', '14h 14d'], ['b', '11c 10c']], ['a']);
  const win = info.winningHighlight(h);
  same(win.hole, { a: ['14h', '14d'] });
  same(win.board, ['13s', '13d', '12c']);
  same(h.board.map(c => info.boardMark(win, c)), ['used', 'used', 'used', 'dim', 'dim']);
  same(['14h', '14d'].map(c => info.holeMark(win, 'a', c)), ['used', 'used']);
  assert.equal(info.holeMark(win, 'b', '11c'), null, 'losers keep their cards as they are');
});

test('the board plays: all five board cards marked, the winner\'s own cards dimmed', () => {
  const h = settled('10c 11c 12c 13c 14c', [['a', '2h 3d'], ['b', '4s 5s']], ['a', 'b']);
  const win = info.winningHighlight(h);
  same(win.board, h.board);
  same(win.hole, { a: [], b: [] });
  same(['2h', '3d'].map(c => info.holeMark(win, 'a', c)), ['dim', 'dim']);
});

test('split pot, same five on the board: one board mark; each winner\'s used hole card marked', () => {
  // Both make the 6-high... use a straight 5-6-7-8-9 with one hole 9 each.
  const h = settled('5c 6d 7h 8s 2c', [['a', '9h 3d'], ['b', '9c 3s']], ['a', 'b']);
  const win = info.winningHighlight(h);
  same(win.board, ['5c', '6d', '7h', '8s']);
  same(win.hole, { a: ['9h'], b: ['9c'] });
});

test('the board plays but a hole card ties a board card: the board five is shown, the hole card dimmed', () => {
  // 9s ties the board 9c inside the 6-10 straight; the evaluator could pick either, the table shows the board.
  const h = settled('6c 7s 8d 9c 10h', [['a', '14s 13d'], ['b', '9s 9h']], ['a', 'b']);
  const win = info.winningHighlight(h);
  same(win.board, h.board);
  same(win.hole, { a: [], b: [] });
});

test('winners with different fives (side pot): the board is left alone, each winner\'s own cards still marked', () => {
  const h = settled('14s 13s 7d 4c 2h', [['a', '14h 14d'], ['b', '4h 4d'], ['c', '3c 3d']], ['a', 'b']);
  // a (all-in for the main pot): AAA-K-7 uses A K 7 of the board; b wins the side pot with 444-A-K (4 A K).
  h.pots = [{ amount: 150, winnerIds: ['a'] }, { amount: 50, winnerIds: ['b'] }];
  const win = info.winningHighlight(h);
  assert.equal(win.board, null);
  same(h.board.map(c => info.boardMark(win, c)), [null, null, null, null, null]);
  same(win.hole.a, ['14h', '14d']);
  same(win.hole.b, ['4h', '4d']);
});

test('nothing is emphasised without a showdown, before the river, or when a paid winner cannot be confirmed', () => {
  const won = settled('13s 13d 12c 4h 2s', [['a', '14h 14d'], ['b', '11c 10c']], ['a']);
  // Win without showdown: the server names it "상대 폴드"; a voluntary show then must not invent a five.
  assert.equal(info.winningHighlight({ ...won, payouts: [{ playerId: 'a', amount: 100, handName: '상대 폴드' }] }), null);
  assert.equal(info.winningHighlight({ ...won, board: won.board.slice(0, 4) }), null);
  assert.equal(info.winningHighlight({ ...won, street: 'river' }), null);
  // A paid winner whose cards are not public: no partial emphasis.
  const two = settled('5c 6d 7h 8s 2c', [['a', '9h 3d'], ['b', '9c 3s']], ['a', 'b']);
  two.players[1].revealed = false;
  assert.equal(info.winningHighlight(two), null);
});

test('TableButton: role → gem tone, busy keeps full strength with "… 중", disabled dims; touch box ≥ 44', () => {
  const { TableButton, ROLE_TONE } = tableButtonModule;
  same(ROLE_TONE, { primary: 'approve', secondary: 'neutral', danger: 'decline' });
  const node = props => TableButton({ title: '승인', onPress() {}, ...props });
  const primary = node({ role: 'primary' });
  assert.equal(primary.props.tone, 'approve');
  assert.ok(primary.props.style.some(s => s && s.minHeight >= 44));
  const busy = node({ role: 'primary', busy: true });
  assert.equal(busy.props.disabled, true); assert.equal(busy.props.dim, false);
  assert.equal(busy.props.accessibilityLabel, '승인 처리 중'); assert.equal(busy.props.children.props.children, '승인 중…');
  const off = node({ disabled: true });
  assert.equal(off.props.tone, 'neutral'); assert.equal(off.props.disabled, true); assert.equal(off.props.dim, true);
  assert.equal(node({ role: 'danger' }).props.tone, 'decline');
});
