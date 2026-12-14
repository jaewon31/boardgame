// 8-2 (FT-ANIM-005~009 · 006 · 013): chip / all-in / rebuy motion from consecutive server snapshots (display only).
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
const load = (file, imports = {}, extra = {}) => { const exports = {}; vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText,
  { exports, require(id) { if (id in imports) return imports[id]; throw Error(`Unexpected import in ${file}: ${id}`); }, ...extra }); return exports; };
const M = load('apps/mobile/src/services/tableMotion.ts');
const plain = v => JSON.parse(JSON.stringify(v));

// A hand snapshot: players [id, stack, roundBet, totalBet, extra?].
let rev = 0;
function hand(street, players, extra = {}) {
  return { id: extra.id ?? 'h1', number: extra.number ?? 1, revision: extra.revision ?? ++rev, street, bigBlind: 20, smallBlind: 10, board: [], pot: 0,
    players: players.map(([id, stack, roundBet, totalBet, more = {}]) => ({ id, nickname: id, stack, roundBet, totalBet, folded: false, allIn: stack === 0, cards: null, revealed: false, ...more })),
    payouts: extra.payouts ?? [], refunds: extra.refunds ?? [], pots: extra.pots ?? [] };
}
const room = (holdem, players = [], extra = {}) => ({ code: extra.code ?? 'ROOM1', holdem, settings: { startingChips: 1000 }, players, ...extra });
const member = (id, paidIn, stack = 1000, seat = 0) => ({ id, nickname: id, connected: true, seat, stack, paidIn });
/** Tracker that already saw `first` (the silent restore). */
function seen(first) { const t = new M.TableMotionTracker(); assert.deepEqual(plain(t.update(first, true, 0)), { batch: null, flashes: [], splash: null }, 'a first snapshot is a restore'); return t; }
const kinds = u => u.batch ? plain(u.batch.flights.map(f => `${f.kind}:${f.playerId}:${f.from}>${f.to}@${f.delay}/${f.duration}`)) : [];

test('motion lengths are the approved values (8-2 R1, AN82-03·04)', () => {
  assert.deepEqual(plain(M.MOTION_MS), { bet: 120, collect: 150, award: 220, allIn: 1000, rebuy: 250 });
});

test('blinds: a new hand seen from its first state moves SB and BB from the seat to their bets; joined later: nothing', () => {
  const t = seen(room(null));
  const u = t.update(room(hand('preflop', [['a', 990, 10, 10], ['b', 980, 20, 20], ['c', 1000, 0, 0]], { revision: 0 })), true, 100);
  assert.deepEqual(kinds(u), ['bet:a:seat>bet@0/120', 'bet:b:seat>bet@0/120']);
  assert.deepEqual(plain(u.batch.bets), { a: 10, b: 20 });
  assert.equal(u.splash, null, 'no all-in');
  const late = seen(room(null)).update(room(hand('preflop', [['a', 990, 10, 10], ['b', 980, 20, 20]], { revision: 3 })), true, 0);
  assert.equal(late.batch, null, 'a hand first seen after its start gets no catch-up motion');
});

test('call / bet / raise: only the chips this action added move, to the pill the table now draws; check and fold move nothing', () => {
  const pre = hand('preflop', [['a', 990, 10, 10], ['b', 980, 20, 20]]);
  const t = seen(room(pre));
  const call = t.update(room(hand('preflop', [['a', 980, 20, 20], ['b', 980, 20, 20]])), true, 10);
  assert.deepEqual(kinds(call), ['bet:a:seat>bet@0/120']);
  assert.equal(call.batch.flights[0].amount, 10, 'the added 10, not the street total 20');
  assert.deepEqual(plain(call.batch.bets), { a: 20, b: 20 });
  const raise = t.update(room(hand('preflop', [['a', 980, 20, 20], ['b', 920, 80, 80]])), true, 20);
  assert.equal(raise.batch.flights[0].amount, 60, 'raise to 80 from 20 adds 60');
  const check = t.update(room(hand('preflop', [['a', 980, 20, 20], ['b', 920, 80, 80]])), true, 30);
  assert.equal(check.batch, null, 'no chip change → no motion');
  const fold = t.update(room(hand('preflop', [['a', 980, 20, 20, { folded: true }], ['b', 920, 80, 80]])), true, 40);
  assert.equal(fold.batch, null);
});

test('all-in: chip move + 1,000 ms splash + seat flash for the all-in player (own or another seat); a newer all-in replaces the splash', () => {
  const t = seen(room(hand('flop', [['a', 500, 0, 100], ['b', 700, 0, 100], ['c', 300, 0, 100]])));
  const u = t.update(room(hand('flop', [['a', 0, 500, 600], ['b', 700, 0, 100], ['c', 300, 0, 100]])), true, 50);
  assert.deepEqual(kinds(u), ['bet:a:seat>bet@0/120']);
  assert.equal(u.splash.playerId, 'a'); assert.equal(u.splash.durationMs, 1000);
  assert.deepEqual(plain(u.flashes.map(f => [f.kind, f.playerId, f.durationMs])), [['allIn', 'a', 1000]]);
  const v = t.update(room(hand('flop', [['a', 0, 500, 600], ['b', 700, 0, 100], ['c', 0, 300, 400]])), true, 200);
  assert.equal(v.splash.playerId, 'c', 'a short all-in call is an all-in too');
  let state = M.mergeMotion(M.EMPTY_MOTION, u, 'h1', 50);
  state = M.mergeMotion(state, v, 'h1', 200);
  assert.equal(state.splash.playerId, 'c', 'one splash at a time: the newest replaces the old one');
  assert.deepEqual(plain(Object.keys(state.flashes).sort()), ['a', 'c'], 'both seats keep their own highlight until it ends');
});

test('street-ending call in the same snapshot as the next street: the call moves first, then every bet is collected together', () => {
  const t = seen(room(hand('preflop', [['a', 980, 20, 20], ['b', 920, 80, 80], ['c', 1000, 0, 0, { folded: true }]])));
  const u = t.update(room(hand('flop', [['a', 920, 0, 80], ['b', 920, 0, 80], ['c', 1000, 0, 0, { folded: true }]], { board: ['2c', '3d', '4h'] })), true, 0);
  assert.deepEqual(kinds(u), ['bet:a:seat>bet@0/120', 'collect:a:bet>pot@120/150', 'collect:b:bet>pot@120/150']);
  assert.deepEqual(plain(u.batch.bets), { a: 80, b: 80 }, 'spots are the pills as they stood, the call included');
  const [, mine, theirs] = u.batch.flights;
  assert.equal(mine.early, false, 'the caller\'s chips appear at the pill only when they get there');
  assert.equal(theirs.early, true, 'a pill that vanished with this snapshot waits at its spot until it moves');
});

test('runout: bets stay as pills until the next street, then are collected; no bet motion without chips', () => {
  const t = seen(room(hand('preflop', [['a', 0, 500, 500], ['b', 500, 500, 500]])));
  const runout = t.update(room(hand('preflop', [['a', 0, 500, 500], ['b', 500, 500, 500]])), true, 0);
  assert.equal(runout.batch, null, 'betting closed (runout starts): the pills still show, nothing moves yet');
  const flop = t.update(room(hand('flop', [['a', 0, 0, 500], ['b', 500, 0, 500]])), true, 10);
  assert.deepEqual(kinds(flop), ['collect:a:bet>pot@0/150', 'collect:b:bet>pot@0/150']);
});

test('single winner after a fold: last bets collected, the unmatched bet returned from its own spot, then the pot to the winner', () => {
  const t = seen(room(hand('flop', [['a', 800, 100, 200], ['b', 900, 0, 100]])));
  // b folds; the server takes a's unmatched 100 back (totalBet 200 → 100, roundBet 100 → 0) and pays the 200 pot.
  const u = t.update(room(hand('complete', [['a', 1100, 0, 100], ['b', 900, 0, 100, { folded: true }]],
    { refunds: [{ playerId: 'a', amount: 100 }], pots: [{ amount: 200, winnerIds: ['a'] }], payouts: [{ playerId: 'a', amount: 200, handName: '상대 폴드' }] })), true, 0);
  assert.deepEqual(kinds(u), ['refund:a:bet>seat@0/220'], 'nothing left to collect; the refund comes off the bet at once, not as a win');
  assert.equal(t.pendingPayout.showdown, false, 'a win without showdown');
  const pay = t.armPayout(undefined, 5);
  assert.deepEqual(plain(pay.flights.map(f => `${f.kind}:${f.playerId}:${f.from}>${f.to}@${f.delay}/${f.duration}`)), ['award:a:pot>seat@0/220'], 'no board to wait for: the pot goes at once');
});

test('showdown with a final call: call → collect → award; side pots and a split pot go only to the server\'s winners, all at once', () => {
  const t = seen(room(hand('river', [['a', 0, 0, 300], ['b', 400, 200, 500], ['c', 200, 0, 500]])));
  const settled = hand('complete', [['a', 0, 0, 300], ['b', 0, 400, 700], ['c', 0, 200, 700]], {
    pots: [{ amount: 900, winnerIds: ['a'] }, { amount: 800, winnerIds: ['b', 'c'] }],
    payouts: [{ playerId: 'a', amount: 900, handName: 'x' }, { playerId: 'b', amount: 400, handName: 'y' }, { playerId: 'c', amount: 400, handName: 'y' }] });
  // c calls 200 on the river (roundBet stays on a settled hand).
  settled.players[2].roundBet = 200;
  const u = t.update(room(settled), true, 0);
  assert.deepEqual(kinds(u), ['bet:b:seat>bet@0/120', 'bet:c:seat>bet@0/120', 'collect:b:bet>pot@120/150', 'collect:c:bet>pot@120/150']);
  assert.equal(M.batchEnd(u.batch), 270, 'bet 120 + collect 150');
  // 8-2 R1: the awards wait for the cards (armPayout); here the board is already on screen, so they start after the hold.
  const pay = t.armPayout({ handId: 'h1', boardCount: 0, board: {} }, 0);
  assert.deepEqual(plain(pay.flights.map(f => [f.playerId, f.pot, f.delay, f.duration])), [['a', 0, M.SHOWDOWN_HOLD_MS, 220], ['b', 1, M.SHOWDOWN_HOLD_MS, 220], ['c', 1, M.SHOWDOWN_HOLD_MS, 220]], 'collection (270 ms) and the showdown hold, whichever ends later');
});

test('refund of a level nobody else can win comes from the pot (it was already collected), timed with the awards', () => {
  const t = seen(room(hand('river', [['a', 0, 0, 500], ['b', 0, 0, 300]], { revision: 50 })));
  const u = t.update(room(hand('complete', [['a', 200, 0, 300], ['b', 600, 0, 300]], { revision: 51,
    refunds: [{ playerId: 'a', amount: 200 }], pots: [{ amount: 600, winnerIds: ['b'] }], payouts: [{ playerId: 'b', amount: 600, handName: 'x' }] })), true, 0);
  // a's 200 overbet came off totalBet → treated as taken back from a's (empty) street bet: no bet spot, so from the pot.
  assert.deepEqual(kinds(u), ['refund:a:pot>seat@0/220'], 'the refund is not held with the payout');
  assert.deepEqual(plain(t.pendingPayout.flights.map(f => f.playerId)), ['b']);
});

test('duplicate, older and earlier-hand snapshots never play anything again; a room-only update plays no hand motion', () => {
  const a = hand('preflop', [['a', 990, 10, 10], ['b', 980, 20, 20]], { revision: 5 });
  const b = hand('preflop', [['a', 980, 20, 20], ['b', 980, 20, 20]], { revision: 6 });
  const t = seen(room(a));
  assert.ok(t.update(room(b), true, 0).batch);
  assert.equal(t.update(room({ ...b }), true, 1).batch, null, 'same revision again (a presence change re-sends it)');
  assert.equal(t.update(room(a), true, 2).batch, null, 'older revision');
  assert.equal(t.update(room(b), true, 2.5).batch, null, 'the newer snapshot again after a late older one: the bet does not play twice');
  const old = hand('complete', [['a', 1000, 0, 0], ['b', 1000, 0, 0]], { id: 'h0', number: 0, revision: 99 });
  assert.equal(t.update(room(old), true, 3).batch, null, 'earlier hand');
});

test('restore: disconnected, hidden/background or another room → the next snapshot is silent (no past motion)', () => {
  const a = hand('preflop', [['a', 990, 10, 10], ['b', 980, 20, 20]], { revision: 7 });
  const b = hand('preflop', [['a', 900, 100, 100], ['b', 980, 20, 20]], { revision: 8 });
  for (const gap of ['disconnect', 'room']) {
    const t = seen(room(a));
    if (gap === 'disconnect') assert.equal(t.update(room(a), false, 0).batch, null);
    const next = t.update(room(b, [], gap === 'room' ? { code: 'OTHER' } : {}), true, 10);
    assert.equal(next.batch, null, `${gap}: the change made while away is not played`);
  }
});

test('fast actions: every new snapshot is its own batch; merged state drops other hands and finished motion, no backlog', () => {
  const t = seen(room(hand('preflop', [['a', 990, 10, 10], ['b', 980, 20, 20]], { revision: 10 })));
  let state = M.EMPTY_MOTION;
  const steps = [[['a', 960, 40, 40], ['b', 980, 20, 20]], [['a', 960, 40, 40], ['b', 940, 60, 60]], [['a', 920, 80, 80], ['b', 940, 60, 60]]];
  steps.forEach((players, i) => { state = M.mergeMotion(state, t.update(room(hand('preflop', players, { revision: 11 + i })), true, i * 30), 'h1', i * 30); });
  assert.equal(state.batches.length, 3, 'three quick raises: three short batches running side by side');
  state = M.mergeMotion(state, { batch: null, flashes: [], splash: null }, 'h1', 5000);
  assert.equal(state.batches.length, 0, 'finished batches are dropped at the next update');
  const next = M.mergeMotion({ ...state, batches: [{ id: 'x', handId: 'h1', startedAt: 0, bets: {}, flights: [] }] }, { batch: null, flashes: [], splash: null }, 'h2', 10);
  assert.equal(next.batches.length, 0, 'a new hand drops the previous hand\'s motion');
  const same = M.mergeMotion(M.EMPTY_MOTION, { batch: null, flashes: [], splash: null }, 'h1', 0);
  assert.equal(same, M.EMPTY_MOTION, 'nothing changed → the same state object (no re-render)');
});

test('flight count is capped whatever the amounts (10 seats: bets, collects and per-pot awards)', () => {
  const ids = 'abcdefghij'.split('');
  const t = seen(room(hand('river', ids.map(id => [id, 0, 0, 100]))));
  // 8-2 R3 (C82-F02): server-shaped settlement — each winner's share (odd chips first) and the per-player payouts.
  const pots = Array.from({ length: 5 }, (_, i) => ({ amount: 10_000_000 + i, winnerIds: ids.slice(i, i + 4), awards: [0, 1, 2, 3].map(j => Math.floor((10_000_000 + i) / 4) + (j < (10_000_000 + i) % 4 ? 1 : 0)) }));
  const paid = {};
  pots.forEach(p => p.winnerIds.forEach((w, j) => { paid[w] = (paid[w] ?? 0) + p.awards[j]; }));
  const u = t.update(room(hand('complete', ids.map(id => [id, 1000, 0, 100]), { pots, payouts: Object.entries(paid).map(([playerId, amount]) => ({ playerId, amount })) })), true, 0);
  const pay = t.armPayout(undefined, 0);
  assert.ok((u.batch?.flights.length ?? 0) + pay.flights.length <= M.MAX_FLIGHTS, `${pay.flights.length} flights`);
  assert.deepEqual(plain([...new Set(pay.flights.map(f => f.playerId))].sort()), ids.slice(0, 8).sort(), 'every named winner still gets chips');
  const drawn = {};
  for (const f of pay.flights) drawn[f.playerId] = (drawn[f.playerId] ?? 0) + f.amount;
  assert.deepEqual(drawn, paid, '8-2 R3: per player, the chips drawn add up to what the server paid');
});

test('rebuy: an approved grant in the balance flashes 250 ms once; request, waiting, refusal or a chip reset do not', () => {
  const t = seen(room(null, [member('a', 1000), member('b', 1000)]));
  assert.equal(t.update(room(null, [member('a', 1000), member('b', 1000)], { rebuyRequests: [{ id: 'r', playerId: 'a', amount: 500 }] }), true, 0).flashes.length, 0, 'request / waiting: nothing');
  const granted = t.update(room(null, [member('a', 1500, 1500), member('b', 1000)]), true, 10);
  assert.deepEqual(plain(granted.flashes.map(f => [f.kind, f.playerId, f.durationMs])), [['rebuy', 'a', 250]]);
  assert.equal(t.update(room(null, [member('a', 1500, 1500), member('b', 1000)]), true, 20).flashes.length, 0, 'the same grant is not shown twice');
  const reset = t.update(room(null, [member('a', 1000, 1000), member('b', 1000)]), true, 30);
  assert.equal(reset.flashes.length, 0, 'chip reset (paidIn back to the starting chips) is not a rebuy');
  const older = seen(room(null, [{ ...member('a', null), paidIn: null }]));
  assert.equal(older.update(room(null, [member('a', 1500, 1500)]), true, 0).flashes.length, 0, 'unknown before (older server) → no guess');
});

test('rebuy during a hand: shown only when the next hand (whose stack includes it) replaces the one on screen', () => {
  const inHand = hand('flop', [['a', 500, 0, 500], ['b', 1500, 0, 500]], { revision: 30 });
  const t = seen(room(inHand, [member('a', 1000, 500), member('b', 1000, 1500, 1)]));
  // Hand settles; the held grant is applied in the same broadcast (paidIn grows) while the seat still shows the hand.
  const done = hand('complete', [['a', 500, 0, 500], ['b', 1500, 0, 500]], { revision: 31, pots: [] });
  assert.equal(t.update(room(done, [member('a', 1300, 800), member('b', 1000, 1500, 1)]), true, 0).flashes.length, 0, 'not yet: the seat shows the settled hand');
  const next = hand('preflop', [['a', 790, 10, 10], ['b', 1480, 20, 20]], { id: 'h2', number: 2, revision: 0 });
  const u = t.update(room(next, [member('a', 1300, 790), member('b', 1000, 1480, 1)]), true, 10);
  assert.deepEqual(plain(u.flashes.map(f => [f.kind, f.playerId])), [['rebuy', 'a']]);
});

test('missing settlement fields (older server): no award or refund motion is guessed', () => {
  const t = seen(room(hand('river', [['a', 900, 0, 100], ['b', 900, 0, 100]])));
  const h = hand('complete', [['a', 1100, 0, 100], ['b', 900, 0, 100]]);
  delete h.pots; delete h.refunds;
  assert.equal(t.update(room(h), true, 0).batch, null);
  // 8-2 R2: the settled hand still has its payout moment (the pot sound starts then), with no chips guessed.
  assert.deepEqual(plain(t.pendingPayout.flights), []);
});
