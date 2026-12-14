// 8-2 R1 (AN82-01 · AN82-02 · AN82-04): regression tests from the user's play feedback.
//  AN82-01 — no payout before the showdown is on screen (river reveal, squeeze, showdown cards, WINNER look first).
//  AN82-02 — chips go to the pot only when the server ends the betting round; bets with players still to act stay at
//            the bettor's own spot.
// Event order is asserted with start / end times (ms after the snapshot), not only counts.
// TABLE_MOTION_SRC=<file> runs the same tests against another tracker build (used once to show the 8-2 build failing).
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
const clock = { now: 0 };
const load = (file, imports = {}) => { const exports = {}; vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.isAbsolute(file) ? file : path.join(root, file), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { exports, performance: { now: () => clock.now }, require(id) { if (id in imports) return imports[id]; throw Error(`Unexpected import in ${file}: ${id}`); } }); return exports; };
const M = load(process.env.TABLE_MOTION_SRC ?? 'apps/mobile/src/services/tableMotion.ts');
const plain = v => JSON.parse(JSON.stringify(v));
const MS = M.MOTION_MS;

let rev = 0;
function hand(street, players, extra = {}) {
  return { id: extra.id ?? 'h1', number: extra.number ?? 1, revision: extra.revision ?? ++rev, street, bigBlind: 20, smallBlind: 10, board: extra.board ?? [], pot: 0,
    potDisplay: extra.potDisplay, runout: extra.runout ?? null,
    players: players.map(([id, stack, roundBet, totalBet, more = {}]) => ({ id, nickname: id, stack, roundBet, totalBet, folded: false, allIn: stack === 0, cards: null, revealed: false, ...more })),
    payouts: extra.payouts ?? [], refunds: extra.refunds ?? [], pots: extra.pots ?? [] };
}
const room = holdem => ({ code: 'ROOM1', holdem, settings: { startingChips: 1000 }, players: [] });
function seen(first) { const t = new M.TableMotionTracker(); t.update(room(first), true, 0); return t; }
/** [kind:player:from>to, start, end] of a batch, sorted by start. */
const timeline = b => b ? plain(b.flights.map(f => [`${f.kind}:${f.playerId}:${f.from}>${f.to}`, f.delay, f.delay + f.duration]).sort((x, y) => x[1] - y[1])) : [];
const kindsOf = b => plain((b?.flights ?? []).map(f => f.kind));
const BOARD5 = ['As', 'Ks', 'Qs', 'Js', '10s'], BOARD4 = BOARD5.slice(0, 4);
/** Card presentation as useGameAudio reports it: the river card revealed at `riverAt` (360 ms flip). */
const cards = (boardCount, riverAt, extra = {}) => ({ handId: 'h1', boardCount, board: riverAt === undefined ? {} : { 4: { id: 'h1:board:4', startedAt: riverAt, durationMs: 360 } }, ...extra });

// ── AN82-02 ───────────────────────────────────────────────────────────────────────────────────────────────────────────

test('AN82-02 blinds: the blinds move to their own spots; nothing is collected right after they are posted', () => {
  const t = new M.TableMotionTracker(); t.update({ code: 'ROOM1', holdem: null, players: [] }, true, 0);
  const u = t.update(room(hand('preflop', [['a', 990, 10, 10], ['b', 980, 20, 20], ['c', 1000, 0, 0]], { revision: 0 })), true, 10);
  assert.deepEqual(timeline(u.batch), [['bet:a:seat>bet', 0, MS.bet], ['bet:b:seat>bet', 0, MS.bet]]);
});

test('AN82-02 bet / raise / partial call with players still to act (3 players): own spot only, never the pot, until the last call', () => {
  const t = seen(hand('preflop', [['a', 1000, 0, 0], ['b', 990, 10, 10], ['c', 980, 20, 20]]));
  const steps = [
    ['a raises to 60', [['a', 940, 60, 60], ['b', 990, 10, 10], ['c', 980, 20, 20]], 'preflop'],
    ['b calls (c still to act)', [['a', 940, 60, 60], ['b', 940, 60, 60], ['c', 980, 20, 20]], 'preflop'],
    ['c re-raises to 200 (a and b to act again)', [['a', 940, 60, 60], ['b', 940, 60, 60], ['c', 800, 200, 200]], 'preflop'],
    ['a calls (b still to act)', [['a', 800, 200, 200], ['b', 940, 60, 60], ['c', 800, 200, 200]], 'preflop'],
  ];
  for (const [label, players, street] of steps) {
    const u = t.update(room(hand(street, players)), true, 0);
    assert.deepEqual(kindsOf(u.batch), ['bet'], `${label}: one bet motion, no collection`);
    assert.equal(u.batch.flights[0].to, 'bet', `${label}: to the bettor's own spot`);
  }
  // b calls last: the server ends the round (flop in the same snapshot) → b's call first, then every bet together.
  const last = t.update(room(hand('flop', [['a', 800, 0, 200], ['b', 800, 0, 200], ['c', 800, 0, 200]], { board: BOARD5.slice(0, 3) })), true, 0);
  assert.deepEqual(timeline(last.batch), [['bet:b:seat>bet', 0, MS.bet],
    ['collect:a:bet>pot', MS.bet, MS.bet + MS.collect], ['collect:b:bet>pot', MS.bet, MS.bet + MS.collect], ['collect:c:bet>pot', MS.bet, MS.bet + MS.collect]]);
  const collect = last.batch.flights.filter(f => f.kind === 'collect');
  assert.ok(collect.every(f => f.delay >= MS.bet), 'the collection starts when the last call has arrived at its spot');
  assert.deepEqual(plain(last.batch.bets), { a: 200, b: 200, c: 200 }, 'collected from the pills as they stood');
});

test('AN82-02 a street that ends with checks has nothing to collect; a POT change alone never collects', () => {
  const t = seen(hand('flop', [['a', 800, 0, 200], ['b', 800, 0, 200]], { board: BOARD5.slice(0, 3) }));
  assert.equal(t.update(room(hand('flop', [['a', 800, 0, 200], ['b', 800, 0, 200]], { board: BOARD5.slice(0, 3) })), true, 0).batch, null, 'check');
  assert.equal(t.update(room(hand('turn', [['a', 800, 0, 200], ['b', 800, 0, 200]], { board: BOARD4 })), true, 0).batch, null, 'checked through: nothing moves');
  const pot = t.update(room(hand('turn', [['a', 800, 0, 200], ['b', 800, 0, 200]], { board: BOARD4, potDisplay: { phase: 'betting', total: 999, pending: 0, pots: [], refunds: [] } })), true, 0);
  assert.equal(pot.batch, null, 'a POT number change without a bet or a round end moves nothing');
});

test('AN82-02 a left / disconnected player\'s pot contribution is not a street bet: not collected again', () => {
  // d left after putting 100 in on the preflop (shown as "팟 기여" by the table): totalBet 100, roundBet 0 this street.
  const t = seen(hand('flop', [['a', 800, 0, 200], ['b', 800, 50, 250], ['d', 900, 0, 100, { folded: true }]], { board: BOARD5.slice(0, 3) }));
  const u = t.update(room(hand('turn', [['a', 750, 0, 250], ['b', 750, 0, 250], ['d', 900, 0, 100, { folded: true }]], { board: BOARD4 })), true, 0);
  assert.deepEqual(timeline(u.batch).map(x => x[0]), ['bet:a:seat>bet', 'collect:a:bet>pot', 'collect:b:bet>pot'], 'only this street\'s bets');
});

test('AN82-02 the same snapshot again does not collect twice', () => {
  const t = seen(hand('preflop', [['a', 980, 20, 20], ['b', 960, 40, 40]], { revision: 40 }));
  const close = hand('flop', [['a', 960, 0, 40], ['b', 960, 0, 40]], { revision: 41, board: BOARD5.slice(0, 3) });
  assert.deepEqual(kindsOf(t.update(room(close), true, 0).batch), ['bet', 'collect', 'collect']);
  assert.equal(t.update(room({ ...close }), true, 5).batch, null);
});

test('AN82-02 all-in runout: nothing is collected when the call closes betting, only when the server deals the next street', () => {
  const t = seen(hand('preflop', [['a', 0, 1000, 1000], ['b', 980, 20, 20]]));
  const call = t.update(room(hand('preflop', [['a', 0, 1000, 1000], ['b', 0, 1000, 1000]], { runout: { phase: 'dealing', nextStreet: 'flop', deadline: 0, playerId: null, card: null } })), true, 0);
  assert.deepEqual(kindsOf(call.batch), ['bet'], 'the call moves to its spot; the runout keeps the pills');
  const flop = t.update(room(hand('flop', [['a', 0, 0, 1000], ['b', 0, 0, 1000]], { board: BOARD5.slice(0, 3) })), true, 0);
  assert.deepEqual(timeline(flop.batch), [['collect:a:bet>pot', 0, MS.collect], ['collect:b:bet>pot', 0, MS.collect]]);
});

test('AN82-02 all-in for more than anyone can call: at the runout the uncalled part goes back to its owner, only the called part to the pot; not returned twice', () => {
  // a shoves 2000, b calls all-in for 1500: the server names a's uncalled 500 as a return (potDisplay.refunds, runout phase).
  const runout = { phase: 'runout', total: 3000, pending: 0, pots: [], refunds: [{ playerId: 'a', amount: 500 }] };
  const t = seen(hand('flop', [['a', 0, 2000, 2000], ['b', 0, 1500, 1500]], { board: BOARD5.slice(0, 3), potDisplay: runout }));
  const turn = t.update(room(hand('turn', [['a', 0, 0, 2000], ['b', 0, 0, 1500]], { board: BOARD4, potDisplay: runout })), true, 0);
  assert.deepEqual(timeline(turn.batch), [['refund:a:bet>seat', 0, MS.award], ['collect:a:bet>pot', 0, MS.collect], ['collect:b:bet>pot', 0, MS.collect]], 'together, when the runout deals the next street');
  assert.deepEqual(plain(turn.batch.flights.map(f => [f.kind, f.playerId, f.amount])), [['refund', 'a', 500], ['collect', 'a', 1500], ['collect', 'b', 1500]], 'only the called 1500 of a\'s bet goes in');
  t.update(room(hand('river', [['a', 0, 0, 2000], ['b', 0, 0, 1500]], { board: BOARD5, potDisplay: runout })), true, 10);
  const done = t.update(room(hand('complete', [['a', 500, 0, 1500], ['b', 3000, 0, 1500]], { board: BOARD5,
    refunds: [{ playerId: 'a', amount: 500 }], pots: [{ amount: 3000, winnerIds: ['b'] }], payouts: [{ playerId: 'b', amount: 3000, handName: 'x' }] })), true, 20);
  assert.ok(!kindsOf(done.batch).includes('refund'), 'the settlement does not return the same 500 again');
});

test('AN82-02 fold win: the unmatched bet goes back from its spot (refund), the matched part to the pot, not as a call', () => {
  // a raises to 60, b (SB 10) folds, c (BB 20) folds: a's 40 above the BB is returned, 20 + 10 + 20 go to the pot.
  const t = seen(hand('preflop', [['a', 940, 60, 60], ['b', 990, 10, 10, { folded: true }], ['c', 980, 20, 20]]));
  const u = t.update(room(hand('complete', [['a', 1030, 20, 20], ['b', 990, 10, 10, { folded: true }], ['c', 980, 20, 20, { folded: true }]],
    { refunds: [{ playerId: 'a', amount: 40 }], pots: [{ amount: 50, winnerIds: ['a'] }], payouts: [{ playerId: 'a', amount: 50, handName: '상대 폴드' }] })), true, 0);
  const tl = timeline(u.batch);
  assert.deepEqual(tl.filter(x => x[0].startsWith('refund')), [['refund:a:bet>seat', 0, MS.award]], 'refund: off the bet at once');
  assert.ok(tl.filter(x => x[0].startsWith('collect')).every(x => x[1] === 0), 'matched chips collected when the hand ends (betting over)');
  assert.ok(!tl.some(x => x[0].startsWith('award')), 'the win itself is never mixed into the settlement batch');
});

// ── AN82-01 ───────────────────────────────────────────────────────────────────────────────────────────────────────────

test('AN82-01 river betting in progress and the river squeeze: no payout of any kind', () => {
  const t = seen(hand('turn', [['a', 800, 0, 200], ['b', 800, 0, 200]], { board: BOARD4 }));
  const river = t.update(room(hand('river', [['a', 800, 0, 200], ['b', 800, 0, 200]], { board: BOARD5 })), true, 0);
  assert.equal(river.batch, null);
  const bet = t.update(room(hand('river', [['a', 700, 100, 300], ['b', 800, 0, 200]], { board: BOARD5 })), true, 0);
  assert.deepEqual(kindsOf(bet.batch), ['bet'], 'river bet: to its spot only');
  assert.equal(t.pendingPayout ?? null, null, 'nothing waits to be paid while betting goes on');
  // Squeeze (all-in runout, river held by one player): street stays turn, the river is not public.
  const s = seen(hand('turn', [['a', 0, 0, 1000], ['b', 0, 0, 1000]], { board: BOARD4 }));
  const squeeze = s.update(room(hand('turn', [['a', 0, 0, 1000], ['b', 0, 0, 1000]], { board: BOARD4, runout: { phase: 'squeezing', nextStreet: 'river', deadline: 0, playerId: 'b', card: null } })), true, 0);
  assert.equal(squeeze.batch, null); assert.equal(s.pendingPayout ?? null, null, 'no payout during the squeeze');
});

test('AN82-01 the settlement snapshot itself never starts the winners\' chips (the server sends it with the river / showdown)', () => {
  const t = seen(hand('river', [['a', 800, 100, 300], ['b', 900, 0, 200]], { board: BOARD5 }));
  const u = t.update(room(hand('complete', [['a', 0, 100, 300], ['b', 0, 100, 300]], { board: BOARD5,
    pots: [{ amount: 600, winnerIds: ['a', 'b'] }], payouts: [{ playerId: 'a', amount: 300, handName: 'x' }, { playerId: 'b', amount: 300, handName: 'x' }] })), true, 1000);
  assert.ok(!kindsOf(u.batch).includes('award'), `no award in the settlement batch (got ${kindsOf(u.batch)})`);
  assert.deepEqual(timeline(u.batch), [['bet:b:seat>bet', 0, MS.bet], ['collect:a:bet>pot', MS.bet, MS.bet + MS.collect], ['collect:b:bet>pot', MS.bet, MS.bet + MS.collect]]);
});

test('AN82-01 showdown after an all-in runout: waits for the river card on screen, then the WINNER look, then the payout', () => {
  const t = seen(hand('turn', [['a', 0, 0, 1000], ['b', 0, 0, 1000]], { board: BOARD4 }));
  // The river and the settlement arrive together at t = 1000 (no bets left to collect).
  const u = t.update(room(hand('complete', [['a', 1000, 0, 1000], ['b', 1000, 0, 1000]], { board: BOARD5,
    pots: [{ amount: 2000, winnerIds: ['a', 'b'] }], payouts: [{ playerId: 'a', amount: 1000, handName: 'x' }, { playerId: 'b', amount: 1000, handName: 'x' }] })), true, 1000);
  assert.equal(u.batch, null, 'nothing to collect, and no payout yet');
  assert.equal(t.armPayout(cards(4), 1001), null, 'the screen still shows 4 board cards: wait');
  assert.equal(t.armPayout(cards(5, 1010, { holePending: true }), 1012), null, 'a hole deal still pending: wait');
  // The client reveals the river at 1010 (360 ms flip → fully shown at 1370); WINNER shows with it.
  const pay = t.armPayout(cards(5, 1010), 1020);
  const start = 1020 + pay.flights[0].delay;
  assert.equal(start, 1370 + M.SHOWDOWN_HOLD_MS, 'payout = river fully on screen + hold');
  assert.ok(pay.flights.every(f => f.delay === pay.flights[0].delay), 'split pot: both winners at once');
  assert.deepEqual(plain(pay.flights.map(f => [f.kind, f.playerId, f.from, f.to, f.duration])), [['award', 'a', 'pot', 'seat', MS.award], ['award', 'b', 'pot', 'seat', MS.award]]);
  assert.equal(t.armPayout(cards(5, 1010), 1500), null, 'started once: never again');
});

test('AN82-01 showdown on a normal river call: the cards are already out; payout after the collection and the WINNER hold', () => {
  const t = seen(hand('river', [['a', 800, 100, 300], ['b', 900, 0, 200]], { board: BOARD5 }));
  t.update(room(hand('complete', [['a', 0, 100, 300], ['b', 1600, 100, 300]], { board: BOARD5,
    pots: [{ amount: 600, winnerIds: ['b'] }], payouts: [{ playerId: 'b', amount: 600, handName: 'x' }] })), true, 2000);
  const pay = t.armPayout(cards(5), 2000);
  const start = 2000 + pay.flights[0].delay;
  assert.ok(start >= 2000 + MS.bet + MS.collect, 'after the call and the collection');
  assert.equal(start, 2000 + Math.max(MS.bet + MS.collect, M.SHOWDOWN_HOLD_MS), 'and after the showdown / WINNER hold');
});

test('AN82-01 side pots: every pot waits the same way and goes only to its server winners; refund is not held', () => {
  const t = seen(hand('turn', [['a', 0, 0, 300], ['b', 0, 0, 700], ['c', 0, 0, 900]], { board: BOARD4 }));
  const u = t.update(room(hand('complete', [['a', 900, 0, 300], ['b', 800, 0, 700], ['c', 200, 0, 700]], { board: BOARD5,
    refunds: [{ playerId: 'c', amount: 200 }], pots: [{ amount: 900, winnerIds: ['a'] }, { amount: 800, winnerIds: ['b', 'c'] }],
    payouts: [{ playerId: 'a', amount: 900, handName: 'x' }, { playerId: 'b', amount: 400, handName: 'y' }, { playerId: 'c', amount: 400, handName: 'y' }] })), true, 0);
  assert.deepEqual(timeline(u.batch), [['refund:c:pot>seat', 0, MS.award]], 'the uncalled 200 goes back at once, not as a win');
  assert.equal(t.armPayout(cards(4), 5), null);
  const pay = t.armPayout(cards(5, 10), 20);
  assert.deepEqual(plain(pay.flights.map(f => [f.playerId, f.pot, 20 + f.delay])), [['a', 0, 370 + M.SHOWDOWN_HOLD_MS], ['b', 1, 370 + M.SHOWDOWN_HOLD_MS], ['c', 1, 370 + M.SHOWDOWN_HOLD_MS]]);
});

test('AN82-01 fold win: no board to wait for; the pot goes when the collection ends', () => {
  const t = seen(hand('flop', [['a', 800, 100, 200], ['b', 900, 0, 100]], { board: BOARD5.slice(0, 3) }));
  t.update(room(hand('complete', [['a', 1100, 0, 100], ['b', 900, 0, 100, { folded: true }]], { board: BOARD5.slice(0, 3),
    refunds: [{ playerId: 'a', amount: 100 }], pots: [{ amount: 200, winnerIds: ['a'] }], payouts: [{ playerId: 'a', amount: 200, handName: '상대 폴드' }] })), true, 0);
  const pay = t.armPayout(cards(3), 0);
  assert.ok(pay, 'starts with 3 board cards (no showdown)');
  assert.equal(pay.flights[0].delay, 0, 'nothing collected (all of a\'s bet was returned): at once');
});

test('AN82-01 next hand / reconnect before the payout started: the old payout is dropped, never played in the next hand', () => {
  const settle = (t, at) => t.update(room(hand('complete', [['a', 1000, 0, 1000], ['b', 1000, 0, 1000]], { board: BOARD5,
    pots: [{ amount: 2000, winnerIds: ['a', 'b'] }], payouts: [] })), true, at);
  const t = seen(hand('turn', [['a', 0, 0, 1000], ['b', 0, 0, 1000]], { board: BOARD4 }));
  settle(t, 0);
  t.update(room(hand('preflop', [['a', 990, 10, 10], ['b', 980, 20, 20]], { id: 'h2', number: 2, revision: 0 })), true, 50);
  assert.equal(t.pendingPayout, null);
  assert.equal(t.armPayout({ ...cards(5, 0), handId: 'h2' }, 60), null);
  const r = seen(hand('turn', [['a', 0, 0, 1000], ['b', 0, 0, 1000]], { board: BOARD4 }));
  settle(r, 0);
  r.update(null, false, 10); // disconnected / hidden
  assert.equal(r.pendingPayout, null, 'a restore drops it');
  // A payout armed for h1 is removed from the state when h2 is on screen.
  const state = M.mergeMotion(M.EMPTY_MOTION, { batch: { id: 'p', handId: 'h1', startedAt: 0, bets: {}, flights: [{ id: 'x', kind: 'award', playerId: 'a', amount: 1, from: 'pot', to: 'seat', delay: 600, duration: MS.award, early: false }] }, flashes: [], splash: null }, 'h1', 0);
  assert.equal(M.mergeMotion(state, { batch: null, flashes: [], splash: null }, 'h2', 10).batches.length, 0);
});

test('AN82-01 hook: the payout starts on the render where the card presentation shows the river (no timer)', () => {
  const ref = { current: null };
  const { useTableMotion } = load('apps/mobile/src/hooks/useTableMotion.ts', { react: { useRef: () => ref, useLayoutEffect: fn => fn() }, '../services/tableMotion': M,
    './useReducedMotion': { useReducedMotion: () => false }, '../components/PlayerPanel': { usePageVisible: () => true } });
  const turn = room(hand('turn', [['a', 0, 0, 1000], ['b', 0, 0, 1000]], { board: BOARD4 }));
  clock.now = 0; useTableMotion(turn, true, cards(4));
  // 8-2 R3 (C82-F02): a settlement as the server sends it (each winner's share of the split pot, and the payouts).
  const done = room(hand('complete', [['a', 1000, 0, 1000], ['b', 1000, 0, 1000]], { board: BOARD5, pots: [{ amount: 2000, winnerIds: ['a', 'b'], awards: [1000, 1000] }],
    payouts: [{ playerId: 'a', amount: 1000 }, { playerId: 'b', amount: 1000 }] }));
  clock.now = 100;
  const s1 = useTableMotion(done, true, cards(4));
  assert.equal(s1.batches.length, 0, 'settlement received, cards not yet on screen: nothing');
  clock.now = 120;
  const s2 = useTableMotion(done, true, cards(5, 115));
  assert.equal(s2.batches.length, 1, 'presentation update re-renders the host: the payout is scheduled');
  const f = s2.batches[0].flights[0];
  assert.equal(120 + f.delay, 115 + 360 + M.SHOWDOWN_HOLD_MS);
  assert.equal(useTableMotion(done, true, cards(5, 115)).batches.length, 1, 'later renders: still one payout');
});

// ── AN82-04 ───────────────────────────────────────────────────────────────────────────────────────────────────────────

test('AN82-04 lengths and the sequence gaps follow the constants (no leftover 8-2 values)', () => {
  assert.deepEqual(plain(MS), { bet: 120, collect: 150, award: 220, allIn: 1000, rebuy: 250 });
  assert.deepEqual(plain(M.ALL_IN_KEYS), { in: 0.15, out: 0.8 }, 'in 150 · hold 650 · out 200 ms');
  const src = fs.readFileSync(path.join(root, 'apps/mobile/src/services/tableMotion.ts'), 'utf8') + fs.readFileSync(path.join(root, 'apps/mobile/src/components/TableMotion.tsx'), 'utf8');
  for (const old of ['180', '220 ms', '320', '550']) assert.ok(!new RegExp(`\\b${old}\\b`).test(src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')), `no ${old} left in code`);
});
