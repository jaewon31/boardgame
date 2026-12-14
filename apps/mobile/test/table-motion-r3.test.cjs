// 8-2 R3 (Codex final verification, user approved): C82-F01 a pot sound not ready at its payout is dropped (never played
// late, never after the victory sound), C82-F02 payout chips drawn with each winner's paid share of each pot, C82-F03 a
// rebuy to the same total after a chip reset is highlighted again. `R3_SRC=<another apps/mobile/src>` runs these against
// that tree (before/after evidence).
const { test } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const root = path.resolve(__dirname, '../../..');
const SRC = process.env.R3_SRC || path.join(root, 'apps/mobile/src');
function compile(rel) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(SRC, rel), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require(id) { throw Error(`Unexpected import in ${rel}: ${id}`); } });
  return exports;
}
const M = compile('services/tableMotion.ts');
const S = require(path.join(SRC, 'services/audioScheduler.ts'));
const plain = v => JSON.parse(JSON.stringify(v));

// ── C82-F01 ──
/** Scheduler with a controllable clock, per-sound readiness and seek; plays are recorded with the clock time. */
function scheduler({ notReady = new Set(), seek } = {}) {
  const t = { now: 0 }, plays = [], ends = {}, errors = [];
  const players = {};
  const player = sound => players[sound] ??= {
    get isLoaded() { return !notReady.has(sound); }, get currentStatus() { return { isLoaded: !notReady.has(sound) }; }, volume: 0, pause() {},
    seekTo: () => (seek?.[sound] ? seek[sound]() : Promise.resolve()), play() { if (players[sound].throwOnPlay) throw Error('play failed'); plays.push([sound, t.now]); } };
  const s = new S.AudioScheduler({ player: sound => (players[sound]?.gone ? undefined : player(sound)), gain: () => 0.5,
    onEnd: (sound, done) => { ends[sound] = done; return () => {}; }, error() { errors.push(t.now); }, trace() {} }, () => t.now);
  s.setEnabled(true);
  const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
  const step = async (to, every = 16) => { while (t.now < to) { t.now = Math.min(to, t.now + every); s.tick(); await flush(); } };
  return { s, t, plays, ends, errors, players, player, notReady, flush, step, names: () => plays.map(p => p[0]) };
}
const pot = (h = 'h') => ({ id: `${h}:12:potCollect`, sound: 'potCollect', waitFor: 'payout' });
const victory = (h = 'h') => ({ id: `${h}:12:victory`, sound: 'victory' });
const shuffle = (h = 'h') => ({ id: `${h}:13:shuffle`, sound: 'shuffle' });

test('C82-F01 Codex repro: nothing before 400 ms; pot not ready at the 400 ms payout → dropped; ready at 650 ms → still never played; no victory/pot inversion', async () => {
  const k = scheduler({ notReady: new Set(['potCollect']) });
  k.s.enqueue([pot(), victory()]);
  k.s.release('h', 400);
  k.t.now = 399; k.s.tick(); await k.flush();
  assert.deepEqual(k.plays, [], 'nothing before the payout');
  k.t.now = 400; k.s.tick(); await k.flush();
  assert.deepEqual(plain(k.plays), [['victory', 400]], 'the victory sound is not held back by a pot sound that cannot play');
  k.t.now = 650; k.notReady.delete('potCollect'); k.ends.victory(); k.s.tick(); await k.flush();
  await k.step(2000);
  assert.deepEqual(k.names(), ['victory'], 'the late pot sound is never played');
});

test('C82-F01 pot skipped → victory → shuffle keep their order; normal path pot → victory → shuffle unchanged', async () => {
  const skip = scheduler({ notReady: new Set(['potCollect']) });
  skip.s.enqueue([pot(), victory(), shuffle()]);
  skip.s.release('h', 400);
  await skip.step(400);
  assert.deepEqual(plain(skip.plays), [['victory', 400]]);
  skip.notReady.delete('potCollect');
  skip.ends.victory(); await skip.step(420);
  assert.deepEqual(skip.names(), ['victory', 'shuffle']);
  const ok = scheduler();
  ok.s.enqueue([pot(), victory(), shuffle()]);
  ok.s.release('h', 400);
  await ok.step(400);
  assert.deepEqual(plain(ok.plays), [['potCollect', 400]], 'with the payout, at its moment');
  ok.ends.potCollect(); await ok.step(420);
  assert.deepEqual(ok.names(), ['potCollect', 'victory']);
  ok.ends.victory(); await ok.step(440);
  assert.deepEqual(ok.names(), ['potCollect', 'victory', 'shuffle']);
});

test('C82-F01 async start: a seek that resolves after the payout window never plays the pot; the victory follows without inversion', async () => {
  let resolveSeek;
  const k = scheduler({ seek: { potCollect: () => new Promise(r => { resolveSeek = r; }) } });
  k.s.enqueue([pot(), victory()]);
  k.s.release('h', 400);
  await k.step(400);
  assert.deepEqual(k.plays, [], 'seeking: nothing yet, the victory waits behind the pot (order)');
  await k.step(400 + S.PAYOUT_LATE_MS + 32);
  assert.deepEqual(k.names(), ['victory'], 'the pot start is ended unplayed after its window; the victory goes on');
  assert.ok(k.plays[0][1] <= 400 + S.PAYOUT_LATE_MS + 32, 'the victory is not held longer than the window');
  resolveSeek(); await k.flush(); await k.step(2000);
  assert.deepEqual(k.names(), ['victory'], 'the seek finishing late plays nothing');
});

test('C82-F01 cancelled seek (hand change / mute / background / account): it completes late and plays nothing; the next hand\'s pot still busy → dropped', async () => {
  // Only the first seek hangs (the cancelled one); a later seek of the voice completes at once.
  let resolveSeek, seeks = 0;
  const k = scheduler({ seek: { potCollect: () => seeks++ ? Promise.resolve() : new Promise(r => { resolveSeek = r; }) } });
  k.s.enqueue([pot('h1'), victory('h1')]);
  k.s.release('h1', 100);
  await k.step(112);
  k.s.cancel();
  // Next hand: its payout comes while the old seek still holds the voice.
  k.s.enqueue([pot('h2'), victory('h2')]);
  k.s.release('h2', 200);
  await k.step(208);
  assert.deepEqual(k.names(), ['victory'], 'the pot that cannot start with its payout is dropped; the victory plays');
  resolveSeek(); await k.flush(); k.ends.victory(); await k.step(3000);
  assert.deepEqual(k.names(), ['victory'], 'neither the cancelled hand\'s pot nor the dropped one plays after the victory');
  for (const off of [true]) { k.s.setEnabled(!off); k.s.setEnabled(off); } // mute and back: nothing old comes back
  await k.step(3500);
  assert.deepEqual(k.names(), ['victory']);
});

test('C82-F01 failures free the result lane: seek rejected, play throwing, voice gone at the payout', async () => {
  const rejected = scheduler({ seek: { potCollect: () => Promise.reject(Error('seek failed')) } });
  rejected.s.enqueue([pot(), victory()]); rejected.s.release('h', 50);
  await rejected.step(80);
  assert.deepEqual(rejected.names(), ['victory'], 'seek failure: the lane is released at once');
  const thrown = scheduler();
  thrown.player('potCollect').throwOnPlay = true;
  thrown.s.enqueue([pot(), victory()]); thrown.s.release('h', 50);
  await thrown.step(80);
  assert.deepEqual(thrown.names(), ['victory'], 'play failure: the lane is released');
  const gone = scheduler();
  gone.player('potCollect').gone = true;
  gone.s.enqueue([pot(), victory()]); gone.s.release('h', 50);
  await gone.step(80);
  assert.deepEqual(gone.names(), ['victory'], 'no voice at the payout: dropped, not waited for');
  gone.player('potCollect').gone = false; gone.ends.victory(); await gone.step(1000);
  assert.deepEqual(gone.names(), ['victory']);
});

test('C82-F01 lane taken at the payout moment → the pot is dropped, not played after it', async () => {
  const k = scheduler();
  k.s.enqueue([{ id: 'h0:9:victory', sound: 'victory' }]); await k.flush();
  assert.deepEqual(k.names(), ['victory']);
  k.s.enqueue([pot('h')]); k.s.release('h', 16);
  await k.step(48);
  k.ends.victory(); await k.step(1000);
  assert.deepEqual(k.names(), ['victory'], 'no late pot sound after the lane frees');
});

test('C82-F01 unchanged: other cues keep ready-first; fold + released pot play together; other result cues keep the 400 ms yield', async () => {
  const k = scheduler({ notReady: new Set(['victory']) });
  k.s.enqueue([victory('a'), shuffle('a')]);
  await k.step(32);
  assert.deepEqual(k.names(), ['shuffle'], 'a result cue without a payout moment: the first ready cue still starts (8-1)');
  const f = scheduler();
  f.s.enqueue([{ id: 'h:11:fold', sound: 'fold' }]); await f.flush();
  f.s.enqueue([pot()]); f.s.release('h', 150);
  await f.step(160, 1);
  assert.deepEqual(plain(f.plays), [['fold', 0], ['potCollect', 150]], 'R2 exception kept: neither waits for nor cuts the fold');
  const y = scheduler();
  y.s.enqueue([{ id: 'g:11:fold', sound: 'fold' }]); await y.flush();
  y.s.enqueue([victory('g')]);
  await y.step(420, 1);
  assert.deepEqual(plain(y.plays), [['fold', 0], ['victory', S.RESULT_YIELD_MS]], 'R2: other result cues still yield up to 400 ms');
});

// ── C82-F02 ──
const hp = (id, stack, totalBet, extra = {}) => ({ id, nickname: id, stack, roundBet: 0, totalBet, allIn: false, folded: false, ...extra });
const roomOf = holdem => ({ code: 'ROOM', holdem, players: [], settings: { startingChips: 1000 } });
const cardsOn = handId => ({ handId, boardCount: 5, holePending: false, board: {} });
function payout(players, complete) {
  const t = new M.TableMotionTracker();
  const hand = { id: 'split', number: 1, revision: 8, street: 'river', players, board: ['10c', '11c', '12c', '13c', '14c'], payouts: [], refunds: [], pots: [] };
  t.update(roomOf(hand), true, 0);
  const out = t.update(roomOf({ ...hand, revision: 9, street: 'complete', ...complete }), true, 100);
  const award = t.armPayout(cardsOn('split'), 100);
  return { out, award, flights: plain((award?.flights ?? []).map(({ playerId, amount, pot }) => ({ playerId, amount, pot }))), t };
}
const sumBy = flights => flights.reduce((m, f) => ({ ...m, [f.playerId]: (m[f.playerId] ?? 0) + f.amount }), {});
const total = flights => flights.reduce((s, f) => s + f.amount, 0);
const three = [hp('a', 900, 960), hp('b', 0, 1580), hp('c', 0, 1580)];
const PAYOUTS3 = [{ playerId: 'a', amount: 960 }, { playerId: 'b', amount: 1580 }, { playerId: 'c', amount: 1580 }];

test('C82-F02 Codex repro: main pot 2,880 over three, side pot 1,240 over two → chips [960, 960, 960, 620, 620]; per player = payouts; total = 4,120', () => {
  const { flights } = payout(three, { payouts: PAYOUTS3,
    pots: [{ amount: 2880, winnerIds: ['a', 'b', 'c'], awards: [960, 960, 960] }, { amount: 1240, winnerIds: ['b', 'c'], awards: [620, 620] }] });
  assert.deepEqual(flights.map(f => f.amount), [960, 960, 960, 620, 620]);
  assert.deepEqual(flights.map(f => [f.playerId, f.pot]), [['a', 0], ['b', 0], ['c', 0], ['b', 1], ['c', 1]], 'one flight per (pot, winner)');
  assert.deepEqual(sumBy(flights), { a: 960, b: 1580, c: 1580 });
  assert.equal(total(flights), 4120);
});

test('C82-F02 odd chips and several pots (server output: 40 → 14/13/13, 2,973 → 991×3, 2,000 → 1,000×2): drawn as paid, one player in three pots', () => {
  const players = [hp('bb', 0, 3002 - 1001), hp('utg', 0, 1001), hp('d', 0, 2001), hp('sb', 4990, 10, { folded: true })];
  const pots = [{ amount: 40, winnerIds: ['bb', 'utg', 'd'], awards: [14, 13, 13] }, { amount: 2973, winnerIds: ['bb', 'utg', 'd'], awards: [991, 991, 991] },
    { amount: 2000, winnerIds: ['bb', 'd'], awards: [1000, 1000] }];
  const payouts = [{ playerId: 'bb', amount: 2005 }, { playerId: 'utg', amount: 1004 }, { playerId: 'd', amount: 2004 }];
  const { flights } = payout(players, { pots, payouts });
  assert.deepEqual(flights.map(f => f.amount), [14, 13, 13, 991, 991, 991, 1000, 1000]);
  assert.deepEqual(sumBy(flights), { bb: 2005, utg: 1004, d: 2004 });
  assert.equal(total(flights), 5013);
  assert.equal(new Set(flights.map(f => `${f.playerId}:${f.pot}`)).size, flights.length, 'no duplicate (pot, winner)');
});

test('C82-F02 single winners: the whole pot; refunds stay separate refund flights; a repeated snapshot draws nothing again', () => {
  const players = [hp('a', 0, 50), hp('b', 0, 100), hp('c', 300, 100)];
  const { flights, out, t } = payout(players, { payouts: [{ playerId: 'a', amount: 150 }, { playerId: 'b', amount: 100 }], refunds: [{ playerId: 'c', amount: 300 }],
    pots: [{ amount: 150, winnerIds: ['a'] }, { amount: 100, winnerIds: ['b'] }] });
  assert.deepEqual(flights.map(f => [f.playerId, f.amount, f.pot]), [['a', 150, 0], ['b', 100, 1]], 'single winner: exact without shares (older servers too)');
  assert.deepEqual(plain(out.batch.flights.filter(f => f.kind === 'refund').map(f => [f.playerId, f.amount])), [['c', 300]], 'the return is its own flight, not a pot share');
  assert.equal(t.armPayout(cardsOn('split'), 200), null, 'the payout is drawn once');
});

test('C82-F02 older server (split pot without shares): one flight per recipient with the server\'s paid total — never an even split of the pot; without payouts no chips, payout moment kept', () => {
  const { flights } = payout(three, { payouts: PAYOUTS3, pots: [{ amount: 2880, winnerIds: ['a', 'b', 'c'] }, { amount: 1240, winnerIds: ['b', 'c'] }] });
  assert.deepEqual(flights, [{ playerId: 'a', amount: 960, pot: 0 }, { playerId: 'b', amount: 1580, pot: 0 }, { playerId: 'c', amount: 1580, pot: 0 }]);
  assert.equal(total(flights), 4120);
  const bad = payout(three, { payouts: PAYOUTS3, pots: [{ amount: 2880, winnerIds: ['a', 'b', 'c'], awards: [1000, 1000, 1000] }, { amount: 1240, winnerIds: ['b', 'c'], awards: [620, 620] }] });
  assert.deepEqual(sumBy(bad.flights), { a: 960, b: 1580, c: 1580 }, 'shares that do not add up to the pot are not used');
  const none = payout(three, { payouts: [], pots: [{ amount: 2880, winnerIds: ['a', 'b', 'c'] }] });
  assert.deepEqual(none.flights, [], 'nothing exact to draw: no chips');
  assert.ok(none.award && typeof none.award.payoutAt === 'number', 'the payout moment (pot sound) is kept');
});

test('C82-F02 more pairs than the table may draw: one flight per recipient with the paid total', () => {
  const ids = 'abcdefghij'.split('');
  const players = ids.map(id => hp(id, 0, 100));
  const pots = Array.from({ length: 4 }, (_, i) => ({ amount: 1000 - i * 100, winnerIds: ids.slice(i), awards: ids.slice(i).map((_, j, w) => Math.floor((1000 - i * 100) / w.length) + (j < (1000 - i * 100) % w.length ? 1 : 0)) }));
  const paid = {};
  pots.forEach(p => p.winnerIds.forEach((w, i) => { paid[w] = (paid[w] ?? 0) + p.awards[i]; }));
  const { flights } = payout(players, { pots, payouts: Object.entries(paid).map(([playerId, amount]) => ({ playerId, amount })) });
  assert.ok(flights.length <= M.MAX_FLIGHTS);
  assert.deepEqual(sumBy(flights), paid, 'per recipient: the server\'s total');
});

// ── C82-F03 ──
const buyRoom = (players, code = 'REBUY', holdem = null) => ({ code, holdem, settings: { startingChips: 1000 }, players: players.map(([id, paidIn]) => ({ id, seat: 0, paidIn, stack: paidIn })) });
const flashes = (t, r, now) => plain(t.update(r, true, now).flashes.filter(f => f.kind === 'rebuy').map(f => f.playerId));

test('C82-F03 Codex repro: paidIn 1,000 → 1,500 → 1,000 (reset) → 1,500 → highlights [0, 1, 0, 1]', () => {
  const t = new M.TableMotionTracker();
  assert.deepEqual([1000, 1500, 1000, 1500].map((paid, i) => flashes(t, buyRoom([['a', paid]]), i * 1000).length), [0, 1, 0, 1]);
});

test('C82-F03 repeated resets and same rebuys; a repeated snapshot never repeats a highlight; players are independent', () => {
  const t = new M.TableMotionTracker();
  const seq = [[1000, 1000], [1500, 1000], [1500, 1000], [1000, 1000], [1500, 1500], [1500, 1500], [1000, 1000], [1500, 1000], [2000, 1500]];
  const got = seq.map(([a, b], i) => flashes(t, buyRoom([['a', a], ['b', b]]), i * 1000));
  assert.deepEqual(got, [[], ['a'], [], [], ['a', 'b'], [], [], ['a'], ['a', 'b']]);
});

test('C82-F03 the reset itself is never a highlight, also when a rebuy highlight was waiting for the hand to end', () => {
  const t = new M.TableMotionTracker();
  const hand = { id: 'h1', number: 1, revision: 1, street: 'river', players: [hp('a', 500, 100)], board: [], payouts: [], refunds: [], pots: [] };
  flashes(t, buyRoom([['a', 1000]], 'REBUY', hand), 0);
  assert.deepEqual(flashes(t, buyRoom([['a', 1500]], 'REBUY', hand), 100), [], 'in the hand: waits');
  assert.deepEqual(flashes(t, buyRoom([['a', 1000]], 'REBUY', null), 200), [], 'chip reset (hand cleared): the waiting highlight is dropped');
  assert.deepEqual(flashes(t, buyRoom([['a', 1500]]), 300), ['a'], 'a new rebuy to the same total: shown once');
});

test('C82-F03 restore (reconnect) after a reset this client did not see; refusals and pending approvals show nothing; another room restores', () => {
  const t = new M.TableMotionTracker();
  flashes(t, buyRoom([['a', 1000]]), 0);
  assert.deepEqual(flashes(t, buyRoom([['a', 1500]]), 100), ['a']);
  t.update(buyRoom([['a', 1500]]), false, 200); // disconnected; the host resets meanwhile
  assert.deepEqual(flashes(t, buyRoom([['a', 1000]]), 300), [], 'restore: nothing');
  assert.deepEqual(flashes(t, buyRoom([['a', 1000]]), 400), [], 'request / refusal: paidIn unchanged');
  assert.deepEqual(flashes(t, buyRoom([['a', 1500]]), 500), ['a'], 'approved after the unseen reset: shown');
  assert.deepEqual(flashes(t, buyRoom([['a', 1000]], 'OTHER'), 600), [], 'another room: restore');
  assert.deepEqual(flashes(t, buyRoom([['a', 1500]], 'OTHER'), 700), ['a']);
});

test('C82-F03 the duplicate record stays bounded (64) with many players and credits', () => {
  const t = new M.TableMotionTracker();
  for (let i = 0; i < 200; i++) flashes(t, buyRoom(Array.from({ length: 10 }, (_, p) => [`p${p}`, 1000 + (i % 7) * 100])), i * 10);
  assert.ok(t.seenRebuy.size <= 64, `kept ${t.seenRebuy.size}`);
});
