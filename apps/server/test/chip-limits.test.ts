// FT-BUG-027 (7-1 R71-01, 7-1-1): chip range and per-room timer failure isolation.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_SETTINGS, MAX_PAID_IN_CHIPS, MAX_REBUY_CHIPS, MAX_STARTING_CHIPS, MAX_TABLE_CHIPS, MIN_STARTING_CHIPS, rebuyLimit, validRoomSettings, type Card, type HoldemView, type LobbyRoom } from '@boardgame/shared';
import { HoldemHand } from '../src/holdem/hand.ts';
import { newDeck, shuffledDeck } from '../src/holdem/cards.ts';
import { chipGrantRefusal, chipsInPlay } from '../src/chips.ts';
import { applyPendingRebuys, grantHostRebuy, requestRebuy, resolveRebuyRequest, type RebuyRoom } from '../src/rebuy.ts';
import { memoryStore, player, setup, type App, type ErrorMessage, type Joined, type Peer } from './support/seat-harness.ts';

const deckStarting = (first: string[]): Card[] => {
  const head = first as Card[];
  return [...head, ...newDeck().filter(c => !head.includes(c))];
};
/** Heads-up deck: the dealer (dealt second) gets two aces; the board never helps the other player. */
const HOST_WINS = deckStarting(['7h', '14s', '2d', '14h', '4c', '3c', '8d', '9s', '6h', '13d', '6c', '5c']);
/** Four players' hole cards, then a royal flush board: every live player ties. */
const ROYAL_BOARD_4 = deckStarting(['2h', '3h', '4h', '5h', '2d', '3d', '4d', '5d', '6h', '14s', '13s', '12s', '6d', '11s', '7h', '10s']);
const stackSum = (hand: HoldemHand) => hand.players.reduce((sum, p) => sum + p.stack, 0);
const roomTotal = (room: LobbyRoom) => room.players.reduce((sum, p) => sum + (p.stack ?? 0) + (p.pendingChips ?? 0), 0)
  + (room.holdem && room.holdem.street !== 'complete' ? room.holdem.pot : 0);
/** Every player goes all-in when allowed (else calls/checks), then the run-out is finished. */
function allInHand(hand: HoldemHand, foldIds: string[] = []) {
  for (let guard = 0; hand.actorId && guard < 100; guard++) {
    const id = hand.actorId, legal = hand.legalFor(id)!;
    if (foldIds.includes(id)) hand.act(id, 'fold');
    else if (legal.canAllIn) hand.act(id, 'allIn');
    else hand.act(id, legal.canCheck ? 'check' : 'call');
  }
  for (let guard = 0; !hand.complete && guard < 20; guard++) hand.timeout();
  assert.ok(hand.complete);
}

test('engine: stacks across the old 1,000,000 boundary up to the table limit are dealt; beyond it is refused', () => {
  for (const big of [999_999, 1_000_000, 1_000_001, 2_000_000, 50_000_000_000, MAX_TABLE_CHIPS - 1_000]) {
    const hand = new HoldemHand([{ id: 'a', nickname: 'A', stack: big }, { id: 'b', nickname: 'B', stack: 1_000 }]);
    assert.equal(stackSum(hand) + hand.viewFor('a').pot, big + 1_000, `stack ${big}`);
  }
  for (const stacks of [[MAX_TABLE_CHIPS + 1, 1_000], [MAX_TABLE_CHIPS, 1], [Number.MAX_SAFE_INTEGER, 1_000], [2 ** 53, 1_000], [1_000_000.5, 1_000]]) {
    assert.throws(() => new HoldemHand(stacks.map((stack, i) => ({ id: 'p' + i, nickname: 'P' + i, stack }))), Error, `refused ${stacks}`);
  }
  // Ten players whose stacks add up to exactly the table limit.
  const ten = Array.from({ length: 10 }, (_, i) => ({ id: 'p' + i, nickname: 'P' + i, stack: MAX_TABLE_CHIPS / 10 }));
  const hand = new HoldemHand(ten);
  allInHand(hand);
  assert.equal(stackSum(hand), MAX_TABLE_CHIPS, 'ten max stacks all-in: every chip accounted for');
});

test('engine: big-stack multi all-in with dead money splits pots with exact odd chips', () => {
  // Dealer 0, SB 1 (folds after posting 10), BB 2, UTG 3. Board royal flush: all live players tie.
  const seeds = [{ id: 'd', nickname: 'D', stack: 2_000_000_001 }, { id: 'sb', nickname: 'SB', stack: 5_000 },
    { id: 'bb', nickname: 'BB', stack: 3_000_000_002 }, { id: 'utg', nickname: 'UTG', stack: 1_000_001 }];
  const hand = new HoldemHand(seeds, { dealerIndex: 0, deck: ROYAL_BOARD_4 });
  allInHand(hand, ['sb']);
  const by = Object.fromEntries(hand.players.map(p => [p.id, p.stack]));
  // Main pot 4 × 10 (SB's 10 is dead) split three ways: 14 / 13 / 13, odd chip clockwise from the button (BB first).
  assert.deepEqual(by, { d: 2_000_000_004, sb: 4_990, bb: 3_000_000_006, utg: 1_000_004 });
  assert.equal(stackSum(hand), seeds.reduce((s, p) => s + p.stack, 0));
  const view = hand.viewFor('');
  assert.equal(view.pots.length, 3, 'main pot + two side pots');
  // 8-2 R3 (C82-F02): each winner's paid share is recorded with the pot (odd chip clockwise from the button).
  assert.deepEqual(view.pots[0], { amount: 40, winnerIds: ['bb', 'utg', 'd'], awards: [14, 13, 13] });
});

test('engine: an uncalled big all-in is returned exactly and a win can pass 1,000,000', () => {
  // A is the dealer: acts first heads-up, holds the aces, shoves 5,000,000,000 into B's 1,200,000.
  const hand = new HoldemHand([{ id: 'a', nickname: 'A', stack: 5_000_000_000 }, { id: 'b', nickname: 'B', stack: 1_200_000 }], { dealerIndex: 0, deck: HOST_WINS });
  allInHand(hand);
  const view = hand.viewFor('');
  assert.equal(stackSum(hand), 5_001_200_000);
  assert.deepEqual(view.refunds, [{ playerId: 'a', amount: 4_998_800_000 }], 'excess over the covered all-in is refunded');
  assert.deepEqual(view.payouts, [{ playerId: 'a', amount: 2_400_000, handName: view.payouts[0].handName }]);
  assert.equal(hand.players[0].stack, 5_001_200_000);
});

test('engine fuzz: 400 random big-stack hands conserve chips and keep every amount a safe integer', () => {
  let seed = 27;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  for (let n = 0; n < 400; n++) {
    const count = 2 + Math.floor(rnd() * 9);
    const seeds = Array.from({ length: count }, (_, i) => ({ id: 'p' + i, nickname: 'P' + i, stack: 1 + Math.floor(rnd() * (MAX_TABLE_CHIPS / count - 1)) }));
    const before = seeds.reduce((s, p) => s + p.stack, 0);
    const hand = new HoldemHand(seeds, { dealerIndex: Math.floor(rnd() * count), deck: shuffledDeck(), smallBlind: 50, bigBlind: 100 });
    for (let guard = 0; hand.actorId && guard < 200; guard++) {
      const id = hand.actorId, legal = hand.legalFor(id)!, r = rnd();
      if (r < 0.2 && !legal.canCheck) hand.act(id, 'fold');
      else if (r < 0.45 && legal.canRaise) hand.act(id, 'raise', Math.min(legal.maxRaiseTo, legal.minRaiseTo + Math.floor(rnd() * legal.minRaiseTo)));
      else if (r < 0.6 && legal.canAllIn) hand.act(id, 'allIn');
      else hand.act(id, legal.canCheck ? 'check' : 'call');
    }
    for (let guard = 0; !hand.complete && guard < 20; guard++) hand.timeout();
    assert.ok(hand.complete, `hand ${n} completes`);
    assert.equal(stackSum(hand), before, `hand ${n} conserves chips`);
    const view = hand.viewFor('');
    assert.ok(hand.players.every(p => Number.isSafeInteger(p.stack) && p.stack >= 0));
    assert.equal(view.pots.reduce((s, p) => s + p.amount, 0), view.payouts.reduce((s, p) => s + p.amount, 0), `hand ${n}: pots paid out exactly`);
  }
});

test('grant check: table total (with the running pot) and cumulative paid-in limits, boundary exact', () => {
  const room = { players: [{ stack: MAX_TABLE_CHIPS - 1_005, pendingRebuy: 5, paidIn: 1_000 }, { stack: 1_000, paidIn: MAX_PAID_IN_CHIPS - 3 }],
    chipLedger: { gone: { stack: 7, settingsRevision: 1 }, stale: { stack: 999, settingsRevision: 0 } }, chipRevision: 1,
    hand: { complete: false, players: [{ totalBet: 3 }] } };
  // (MAX − 1,005 + 5) + 1,000 + kept 7 + pot 3; the stale kept balance (old chip revision) is not counted.
  assert.equal(chipsInPlay(room), MAX_TABLE_CHIPS + 10, 'stale kept balances are not counted, the pot is');
  room.players[0].stack -= 15;
  assert.equal(chipsInPlay(room), MAX_TABLE_CHIPS - 5);
  assert.equal(chipGrantRefusal(room, room.players[0], 5), undefined, 'exactly up to the table limit');
  assert.match(chipGrantRefusal(room, room.players[0], 6)!, /테이블 칩 한도/);
  assert.equal(chipGrantRefusal(room, room.players[1], 3), undefined, 'exactly up to the paid-in limit');
  assert.match(chipGrantRefusal(room, room.players[1], 4)!, /누적 지급 칩 한도/);
  for (const bad of [0, -1, 1.5, Number.NaN]) assert.ok(chipGrantRefusal(room, undefined, bad));
  assert.ok(MAX_REBUY_CHIPS * 100 === MAX_TABLE_CHIPS && MAX_PAID_IN_CHIPS + MAX_TABLE_CHIPS < Number.MAX_SAFE_INTEGER);
});

// ---- WebSocket lobby -----------------------------------------------------------------------------------

async function pair(app: App) {
  const a = await app.connect('a:s1'), b = await app.connect('b:s1');
  a.send({ type: 'create', nickname: 'A', game: 'holdem' });
  const ja = await a.next('joined') as Joined;
  b.send({ type: 'join', code: ja.room.code, nickname: 'B' });
  const jb = await b.next('joined') as Joined;
  return { a, b, aId: ja.playerId, bId: jb.playerId, code: ja.room.code, settings: ja.room.settings, revision: ja.room.settingsRevision };
}
async function raiseLimit(t: Awaited<ReturnType<typeof pair>>) {
  t.a.send({ type: 'updateSettings', settings: { ...t.settings, maxRebuy: MAX_REBUY_CHIPS }, expectedRevision: t.revision });
  await t.a.next('settingsUpdated');
}
async function hostRebuy(t: Awaited<ReturnType<typeof pair>>, amount: number) {
  t.a.send({ type: 'requestRebuy', amount, clientRequestId: crypto.randomUUID() });
  return t.a.room(r => (player(r, t.aId).stack ?? 0) + (player(r, t.aId).pendingChips ?? 0) >= amount);
}
async function guestRebuy(t: Awaited<ReturnType<typeof pair>>, amount: number) {
  t.b.send({ type: 'requestRebuy', amount, clientRequestId: crypto.randomUUID() });
  const pending = await t.a.room(r => r.rebuyRequests?.some(q => q.playerId === t.bId) ?? false);
  t.a.send({ type: 'resolveRebuyRequest', requestId: pending.rebuyRequests!.find(q => q.playerId === t.bId)!.id, approve: true });
  return t.a.room(r => (player(r, t.bId).stack ?? 0) >= amount);
}
/** Whoever is on turn folds until the hand is over. */
async function foldHand(peers: Peer[], ids: string[], start?: HoldemView) {
  let hand = start ?? (await peers[0].room(r => !!r.holdem && r.holdem.street !== 'complete')).holdem!;
  for (;;) {
    const current = hand;
    peers[ids.indexOf(current.actorId!)].send({ type: 'act', handId: current.id, revision: current.revision, action: 'fold' });
    const next = (await peers[0].room(r => r.holdem?.id === current.id && (r.holdem.street === 'complete' || r.holdem.revision > current.revision))).holdem!;
    if (next.street === 'complete') return current.id;
    hand = next;
  }
}

test('R71-01: a host rebuy past 1,000,000 no longer blocks a manual start or ends the process at the automatic next hand', async t => {
  const app = await setup(t, { autoSeat: true, nextHandMs: 150 });
  const s = await pair(app);
  await raiseLimit(s);
  // Manual start with 1,000,001 chips (refused before with an unrelated player-count error).
  await hostRebuy(s, 999_001);
  s.a.send({ type: 'startHand', previousHandId: null });
  const first = (await s.a.room(r => !!r.holdem)).holdem!;
  assert.equal(first.players.find(p => p.id === s.aId)!.stack + first.players.find(p => p.id === s.aId)!.totalBet, 1_000_001);
  const firstId = await foldHand([s.a, s.b], [s.aId, s.bId], first);
  // The original repro: 2,000,000 more chips between hands, then the automatic next hand.
  await hostRebuy(s, 2_000_000);
  const next = await s.a.room(r => !!r.holdem && r.holdem.id !== firstId, 3_000);
  assert.ok(next.holdem!.players.some(p => p.id === s.aId && p.stack + p.totalBet > 2_000_000), 'next hand dealt the big stack');
  assert.ok(app.lobby.healthy());
});

test('a win settles past 1,000,000 exactly and the next hand starts on its own', async t => {
  const app = await setup(t, { autoSeat: true, nextHandMs: 150, deck: () => HOST_WINS });
  const s = await pair(app);
  await raiseLimit(s);
  await hostRebuy(s, 600_000); // A: 601,000
  await guestRebuy(s, 699_000); // B: 700,000
  s.a.send({ type: 'startHand', previousHandId: null });
  const hand = (await s.a.room(r => !!r.holdem)).holdem!;
  assert.equal(hand.actorId, s.aId, 'heads-up: the dealer (A, seat 0) acts first');
  s.a.send({ type: 'act', handId: hand.id, revision: hand.revision, action: 'allIn' });
  const facing = (await s.b.room(r => r.holdem?.actorId === s.bId)).holdem!;
  s.b.send({ type: 'act', handId: hand.id, revision: facing.revision, action: 'call' });
  const done = await s.a.room(r => r.holdem?.id === hand.id && r.holdem.street === 'complete', 3_000);
  assert.equal(player(done, s.aId).stack, 1_202_000);
  assert.equal(player(done, s.bId).stack, 99_000);
  assert.equal(roomTotal(done), 1_301_000, 'no chip created or lost');
  const next = await s.a.room(r => !!r.holdem && r.holdem.id !== hand.id, 3_000);
  assert.equal(roomTotal(next), 1_301_000);
  assert.equal(next.holdem!.players.find(p => p.id === s.aId)!.stack + next.holdem!.players.find(p => p.id === s.aId)!.totalBet, 1_202_000);
});

test('big stacks survive a checkpoint and restart exactly, and the next hand starts after reconnecting', async t => {
  const store = memoryStore();
  const first = await setup(t, { store, autoSeat: true, nextHandMs: 150 });
  const s = await pair(first);
  await raiseLimit(s);
  await hostRebuy(s, MAX_REBUY_CHIPS); // A: 1,000,001,000
  await guestRebuy(s, 1_999_000); // B: 2,000,000
  s.a.send({ type: 'startHand', previousHandId: null });
  const handId = await foldHand([s.a, s.b], [s.aId, s.bId]);
  const settled = s.a.latest()!;
  await first.close();
  const saved = store.saved!.rooms[0];
  const stacks = Object.fromEntries(saved.players.map(p => [p.id, p.stack]));
  assert.equal(stacks[s.aId] + stacks[s.bId], 1_002_001_000);
  const second = await setup(t, { store: memoryStore(structuredClone(store.saved!)), autoSeat: true, nextHandMs: 150, recoveryMs: 60_000 });
  const a2 = await second.connect('a:s1'), b2 = await second.connect('b:s1');
  a2.send({ type: 'currentRoom' }); const ra = await a2.next('joined') as Joined;
  b2.send({ type: 'currentRoom' }); await b2.next('joined');
  assert.equal(player(ra.room, s.aId).stack, stacks[s.aId], 'restored exactly, never cut');
  const next = await a2.room(r => !!r.holdem && r.holdem.id !== handId, 3_000);
  assert.equal(roomTotal(next), 1_002_001_000);
  void settled;
});

test('new chips stop exactly at the table limit: requests, approvals, host grants and joins are refused unchanged', async t => {
  const store = memoryStore();
  const first = await setup(t, { store, autoSeat: true });
  const s = await pair(first);
  await raiseLimit(s);
  await first.close();
  // A long game's accumulated balance (built legitimately; written directly to skip ~100 grants).
  const saved = structuredClone(store.saved!);
  const host = saved.rooms[0].players.find(p => p.id === s.aId)!;
  host.stack = MAX_TABLE_CHIPS - 1_000 - 5; // with B's 1,000 the table is 5 chips below the limit
  saved.rooms[0].chipExpected = undefined;
  const second = await setup(t, { store: memoryStore(saved), autoSeat: true });
  const a = await second.connect('a:s1'), b = await second.connect('b:s1');
  a.send({ type: 'currentRoom' }); await a.next('joined');
  b.send({ type: 'currentRoom' }); await b.next('joined');
  // Over the limit at request time: refused, nothing queued.
  b.send({ type: 'requestRebuy', amount: 6 });
  const refused = await b.next('error') as ErrorMessage;
  assert.equal(refused.code, 'REBUY_REQUEST_INVALID'); assert.match(refused.message, /테이블 칩 한도/);
  // Up to the limit: queued, then approved exactly to the limit.
  b.send({ type: 'requestRebuy', amount: 5 });
  const queued = await a.room(r => r.rebuyRequests?.some(q => q.playerId === s.bId) ?? false);
  a.send({ type: 'resolveRebuyRequest', requestId: queued.rebuyRequests!.find(q => q.playerId === s.bId)!.id, approve: true });
  const full = await a.room(r => player(r, s.bId).stack === 1_005);
  assert.equal(roomTotal(full), MAX_TABLE_CHIPS, 'exactly the table limit');
  // The host's own grant of a single chip is refused and changes nothing.
  a.send({ type: 'requestRebuy', amount: 1 });
  const hostRefused = await a.next('error') as ErrorMessage;
  assert.match(hostRefused.message, /테이블 칩 한도/);
  // Approval-time check: B's next request fits when queued alone? No: the table is full, so it is refused at once too.
  b.send({ type: 'requestRebuy', amount: 1 });
  assert.match((await b.next('error') as ErrorMessage).message, /테이블 칩 한도/);
  // A newcomer would bring new chips: refused before joining.
  const c = await second.connect('c:s1');
  c.send({ type: 'join', code: s.code, nickname: 'C' });
  const joinRefused = await c.next('error') as ErrorMessage;
  assert.equal(joinRefused.code, 'GAME_ERROR'); assert.match(joinRefused.message, /테이블 칩 한도/);
  // A game at exactly the limit plays normally.
  a.send({ type: 'startHand', previousHandId: null });
  const dealt = await a.room(r => !!r.holdem);
  assert.equal(roomTotal(dealt), MAX_TABLE_CHIPS);
  assert.equal(dealt.players.length, 2);
});

test('a legacy balance above the table limit is never cut: starts are refused with the real reason, without retry loops', async t => {
  const store = memoryStore();
  const first = await setup(t, { store, autoSeat: true });
  const s = await pair(first);
  const c0 = await first.connect('c:s1');
  c0.send({ type: 'join', code: s.code, nickname: 'C' }); const jc = await c0.next('joined') as Joined;
  s.a.send({ type: 'startHand', previousHandId: null });
  const handId = await foldHand([s.a, s.b, c0], [s.aId, s.bId, jc.playerId]);
  await first.close();
  // Written by a server version without the table limit.
  const saved = structuredClone(store.saved!);
  const legacy = 2 * MAX_TABLE_CHIPS;
  saved.rooms[0].players.find(p => p.id === s.aId)!.stack = legacy;
  saved.rooms[0].chipExpected = undefined;
  const errors: Array<Record<string, unknown>> = [];
  let dealt = 0;
  const second = await setup(t, { store: memoryStore(saved), autoSeat: true, nextHandMs: 30, roomError: e => errors.push(e), deck: () => { dealt++; return shuffledDeck(); } });
  const peers = await Promise.all(['a:s1', 'b:s1', 'c:s1'].map(token => second.connect(token)));
  for (const p of peers) { p.send({ type: 'currentRoom' }); await p.next('joined'); }
  const [a, b] = peers;
  const told = await b.next('error', m => m.type === 'error' && /테이블 칩 한도/.test(m.message), 3_000) as ErrorMessage;
  assert.equal(told.recoverable, true);
  await new Promise(r => setTimeout(r, 400)); // > 10 next-hand waits
  const stuck = b.latest()!;
  assert.equal(stuck.holdem!.id, handId, 'no new hand while the over-limit stack is seated');
  assert.equal(player(stuck, s.aId).stack, legacy, 'balance kept exactly');
  assert.equal(dealt, 0, 'refused before building a hand');
  assert.equal(errors.length, 1, 'one failure, no retry loop');
  assert.equal(errors[0].event, 'room_error'); assert.equal(errors[0].reason, 'chip_limit'); assert.equal(errors[0].where, 'next_hand');
  assert.ok(!JSON.stringify(errors).includes(s.code), 'room code never logged');
  // A real change (the big stack stands up) lets the room continue with the others.
  a.send({ type: 'standUp' });
  const resumed = await b.room(r => !!r.holdem && r.holdem.id !== handId, 3_000);
  assert.equal(resumed.holdem!.players.length, 2);
  assert.equal(player(resumed, s.aId).stack, legacy);
  assert.ok(second.lobby.healthy());
});

test('a next-hand failure in room A is contained: room B keeps playing, no chips move, no retry loop, recovery on change', async t => {
  let failing = false, attempts = 0;
  const errors: Array<Record<string, unknown>> = [];
  const app = await setup(t, { autoSeat: true, nextHandMs: 40, roomError: e => errors.push(e),
    deck: () => { if (failing) { attempts++; throw new Error('injected deck failure'); } return shuffledDeck(); } });
  // Room B: a hand in progress the whole time.
  const b1 = await app.connect('x:s1'), b2 = await app.connect('y:s1');
  b1.send({ type: 'create', nickname: 'X', game: 'holdem' }); const jx = await b1.next('joined') as Joined;
  b2.send({ type: 'join', code: jx.room.code, nickname: 'Y' }); const jy = await b2.next('joined') as Joined;
  b1.send({ type: 'startHand', previousHandId: null });
  const bHand = (await b1.room(r => !!r.holdem)).holdem!;
  // Room A: finish a hand, then make its automatic next hand fail.
  const s = await pair(app);
  s.a.send({ type: 'startHand', previousHandId: null });
  const before = (await s.a.room(r => !!r.holdem)).holdem!;
  const totalBefore = 2_000; // two members, 1,000 each, all in front of them or in the pot
  failing = true;
  const aHandId = await foldHand([s.a, s.b], [s.aId, s.bId], before);
  const told = await s.b.next('error', m => m.type === 'error' && /다음 판을 시작하지 못했어요/.test(m.message), 3_000) as ErrorMessage;
  assert.equal(told.recoverable, true);
  await new Promise(r => setTimeout(r, 400)); // ~10 next-hand waits
  assert.equal(attempts, 1, 'the failing start ran once, no loop');
  const aRoom = s.a.latest()!;
  assert.equal(aRoom.holdem!.id, aHandId); assert.equal(aRoom.nextHandAt, null, 'countdown cleared');
  assert.equal(roomTotal(aRoom), totalBefore, 'no chip lost or created by the failed start');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].where, 'next_hand'); assert.equal(errors[0].errorMessage, 'injected deck failure');
  assert.match(String(errors[0].errorAt), /lobby\.ts/, 'where it failed');
  // Room B is untouched and still plays (its next hand also uses the deck hook, so stop injecting first).
  failing = false;
  assert.equal(b1.latest()?.holdem?.revision ?? bHand.revision, bHand.revision, 'room B was not touched');
  [b1, b2][[jx.playerId, jy.playerId].indexOf(bHand.actorId!)].send({ type: 'act', handId: bHand.id, revision: bHand.revision, action: 'fold' });
  await b1.room(r => !!r.holdem && r.holdem.id !== bHand.id, 3_000);
  // Room A recovers on a real change: a chip grant changes the stacks and the next hand is tried again.
  assert.equal(s.a.latest()?.holdem?.id ?? aHandId, aHandId);
  s.a.send({ type: 'requestRebuy', amount: 100 });
  await s.a.room(r => !!r.holdem && r.holdem.id !== aHandId, 3_000);
  assert.ok(app.lobby.healthy());
});

test('a storage failure during the automatic next hand still stops the server (fatal policy unchanged)', async t => {
  let broken = false, fatal = 0;
  const errors: unknown[] = [];
  const store = { saved: null as unknown, load() { return null; }, save(v: unknown) { if (broken) throw new Error('disk full'); this.saved = v; } };
  const app = await setup(t, { store, autoSeat: true, nextHandMs: 40, onFatal: () => { fatal++; }, roomError: e => errors.push(e) });
  const s = await pair(app);
  s.a.send({ type: 'startHand', previousHandId: null });
  await foldHand([s.a, s.b], [s.aId, s.bId]);
  broken = true;
  await new Promise(r => setTimeout(r, 300));
  assert.equal(fatal, 1, 'onFatal once');
  assert.equal(app.lobby.healthy(), false, 'lobby stopped');
  assert.deepEqual(errors, [], 'not treated as a recoverable room error');
});

// ---- 7-1-1 policy: starting chips up to 1,000,000 ------------------------------------------------------

test('starting chip setting: 999,999 and 1,000,000 are valid, 1,000,001 is refused; other limits unchanged', () => {
  assert.equal(MAX_STARTING_CHIPS, 1_000_000); assert.equal(MIN_STARTING_CHIPS, 100);
  assert.equal(MAX_TABLE_CHIPS, 100_000_000_000); assert.equal(MAX_PAID_IN_CHIPS, 1e15); assert.equal(MAX_REBUY_CHIPS, 1_000_000_000);
  assert.equal(DEFAULT_SETTINGS.startingChips, 1000, 'default kept');
  for (const [startingChips, ok] of [[99, false], [200, true], [100_001, true], [999_999, true], [1_000_000, true], [1_000_001, false], [1_000_000.5, false]] as const)
    assert.equal(validRoomSettings({ ...DEFAULT_SETTINGS, startingChips }), ok, String(startingChips));
  // Without maxRebuy the rebuy limit is still the starting chips.
  assert.equal(rebuyLimit({ ...DEFAULT_SETTINGS, startingChips: 1_000_000 }), 1_000_000);
  // Twenty members at the largest start stay far below the table limit.
  assert.ok(20 * MAX_STARTING_CHIPS < MAX_TABLE_CHIPS / 1000);
});

test('the server refuses 1,000,001 starting chips at room creation and in settings changes, and accepts 1,000,000', async t => {
  const app = await setup(t, { autoSeat: true });
  const a = await app.connect('a:s1');
  a.send({ type: 'create', nickname: 'A', game: 'holdem', settings: { ...DEFAULT_SETTINGS, startingChips: 1_000_001 } });
  assert.ok(await a.error());
  a.send({ type: 'create', nickname: 'A', game: 'holdem', settings: { ...DEFAULT_SETTINGS, startingChips: 999_999 } });
  const created = await a.next('joined') as Joined;
  assert.equal(player(created.room, created.playerId).stack, 999_999);
  a.send({ type: 'updateSettings', settings: { ...DEFAULT_SETTINGS, startingChips: 1_000_001 }, expectedRevision: created.room.settingsRevision });
  assert.ok(await a.error());
  a.send({ type: 'updateSettings', settings: { ...DEFAULT_SETTINGS, startingChips: 1_000_000 }, expectedRevision: created.room.settingsRevision });
  const updated = await a.room(r => r.settings?.startingChips === 1_000_000);
  assert.equal(player(updated, created.playerId).stack, 1_000_000, 'settings change resets to the new starting chips');
  assert.equal(rebuyLimit(updated.settings!), 1_000_000, 'rebuy limit follows the starting chips when unset');
});

test('ten seated players each get 1,000,000 starting chips and play hands with exact chip totals', async t => {
  const app = await setup(t, { autoSeat: true, nextHandMs: 80 });
  const peers: Peer[] = [], ids: string[] = [];
  const host = await app.connect('p0:s1');
  host.send({ type: 'create', nickname: 'P0', game: 'holdem', maxPlayers: 10, settings: { ...DEFAULT_SETTINGS, startingChips: 1_000_000 } });
  const created = await host.next('joined') as Joined;
  peers.push(host); ids.push(created.playerId);
  for (let i = 1; i < 10; i++) {
    const p = await app.connect(`p${i}:s1`);
    p.send({ type: 'join', code: created.room.code, nickname: 'P' + i });
    ids.push((await p.next('joined') as Joined).playerId); peers.push(p);
  }
  const seated = await host.room(r => r.players.filter(p => p.seat !== null && p.seat !== undefined).length === 10);
  assert.ok(seated.players.every(p => p.stack === 1_000_000 && p.paidIn === 1_000_000), 'everyone has exactly 1,000,000');
  assert.equal(roomTotal(seated), 10_000_000);
  /** Plays one hand to the end: actors call/check (or go all-in), the asked player reveals the private river. */
  async function play(handId: string, allIn: boolean) {
    const sent = new Set<string>();
    for (let guard = 0; guard < 600 && !(host.latest()?.holdem?.id === handId && host.latest()!.holdem!.street === 'complete'); guard++) {
      for (let i = 0; i < 10; i++) {
        const h = peers[i].latest()?.holdem;
        if (h?.id !== handId) continue;
        if (h.actorId === ids[i] && h.legal && !sent.has('a' + h.revision)) {
          sent.add('a' + h.revision);
          peers[i].send({ type: 'act', handId, revision: h.revision, action: allIn && h.legal.canAllIn ? 'allIn' : h.legal.canCheck ? 'check' : 'call' });
        }
        if (h.runout?.playerId === ids[i] && h.runout.card && !sent.has('r')) { sent.add('r'); peers[i].send({ type: 'revealRiver', handId }); }
      }
      await new Promise(res => setTimeout(res, 15));
    }
    return host.room(r => r.holdem?.id === handId && r.holdem.street === 'complete', 5_000);
  }
  // Hand 1 (manual start): everyone calls and checks to showdown, all ten stay in.
  host.send({ type: 'startHand', previousHandId: null });
  const first = (await host.room(r => !!r.holdem)).holdem!;
  assert.equal(first.players.length, 10);
  const afterFirst = await play(first.id, false);
  assert.equal(roomTotal(afterFirst), 10_000_000, 'normal hand: no chip created or lost');
  // Hand 2 starts automatically with all ten; everyone goes all-in: 10,000,000 contested, side pots settle exactly.
  const second = (await host.room(r => !!r.holdem && r.holdem.id !== first.id, 3_000)).holdem!;
  assert.equal(second.players.length, 10, 'automatic next hand dealt all ten');
  const settled = await play(second.id, true);
  assert.equal(roomTotal(settled), 10_000_000, 'all-in hand: no chip created or lost');
  assert.ok(settled.players.every(p => Number.isSafeInteger(p.stack) && p.stack! >= 0));
  assert.ok(settled.players.some(p => (p.stack ?? 0) > 1_000_000), 'a winner passed 1,000,000');
  assert.ok(settled.holdem!.pots.reduce((sum, p) => sum + p.amount, 0) > 1_000_000);
  assert.ok(app.lobby.healthy());
});

// ---- R711-02 (Codex independent check): held grants count toward the cumulative paid-in limit ------------

const CAP = MAX_PAID_IN_CHIPS;
const rebuyRoom = (players: RebuyRoom['players']): RebuyRoom => ({ hostId: players[0].id, players, rebuyRequests: [], rebuyLog: [], rebuySeen: [] }) as unknown as RebuyRoom;

test('R711-02 repro: two host grants of 100 in the same hand 100 below the paid-in limit — only the first passes, nothing changes on refusal', () => {
  const host = { id: 'h', nickname: 'H', stack: 1000, paidIn: CAP - 100 };
  const room = rebuyRoom([host]);
  assert.ok(grantHostRebuy(room, host, 100, 1000, () => true).ok, 'first grant held for the running hand');
  const before = structuredClone(room);
  const second = grantHostRebuy(room, host, 100, 1000, () => true);
  assert.equal(second.ok, false);
  assert.match((second as { message: string }).message, /누적 지급 칩 한도/);
  assert.deepEqual(room, before, 'a refusal changes nothing');
  applyPendingRebuys(room, () => false);
  assert.equal(host.paidIn, CAP, 'exactly the limit, never above');
  assert.equal(host.stack, 1100);
});

test('R711-02: member requests and approvals count the held grant; a change between request and approval is checked again', () => {
  const host = { id: 'h', nickname: 'H', stack: 1000, paidIn: 1000 }, m = { id: 'm', nickname: 'M', stack: 1000, paidIn: CAP - 100 };
  const room = rebuyRoom([host, m]);
  assert.ok(requestRebuy(room, m, 60, 1000).ok);
  assert.ok(resolveRebuyRequest(room, host, room.rebuyRequests[0].id, true, () => true, Date.now(), 1000).ok);
  assert.equal((m as { pendingRebuy?: number }).pendingRebuy, 60);
  // 60 held + 60 asked = 20 over: refused at once.
  const over = requestRebuy(room, m, 60, 1000);
  assert.equal(over.ok, false); assert.equal(room.rebuyRequests.length, 0);
  // 40 fits exactly: queued, then the state changes before approval (another 1 held, e.g. restored) → refused unchanged.
  assert.ok(requestRebuy(room, m, 40, 1000).ok);
  (m as { pendingRebuy?: number }).pendingRebuy = 61;
  const snapshot = structuredClone(room);
  const late = resolveRebuyRequest(room, host, room.rebuyRequests[0].id, true, () => true, Date.now(), 1000);
  assert.equal(late.ok, false);
  // The request is decided as refused (with its notice, existing behavior); no chip moves.
  const chipsOf = (r: RebuyRoom) => r.players.map(p => [p.stack, (p as { pendingRebuy?: number }).pendingRebuy ?? 0, (p as { paidIn?: number }).paidIn]);
  assert.deepEqual(chipsOf(room), chipsOf(snapshot), 'no chip granted'); assert.deepEqual(room.rebuyLog, snapshot.rebuyLog);
  assert.equal((m as { rebuyNotice?: { approved: boolean } }).rebuyNotice?.approved, false, 'told it was refused');
  // Back to 60 held: the same 40 now reaches the limit exactly and is applied once after the hand.
  (m as { pendingRebuy?: number }).pendingRebuy = 60;
  assert.ok(requestRebuy(room, m, 40, 1000).ok);
  assert.ok(resolveRebuyRequest(room, host, room.rebuyRequests[0].id, true, () => true, Date.now(), 1000).ok);
  assert.equal((m as { pendingRebuy?: number }).pendingRebuy, 100);
  applyPendingRebuys(room, () => false);
  assert.equal(m.paidIn, CAP); assert.equal(m.stack, 1100);
  assert.equal(chipGrantRefusal(room, m, 1)!.includes('누적'), true);
});

test('R711-02 through the server: same-hand host grants and a held grant restored from a checkpoint stop exactly at the limit', async t => {
  const store = memoryStore();
  const first = await setup(t, { store, autoSeat: true });
  const s = await pair(first);
  await raiseLimit(s);
  await first.close();
  const saved = structuredClone(store.saved!);
  const hostSaved = saved.rooms[0].players.find(p => p.id === s.aId)!;
  hostSaved.paidIn = CAP - 200; // a long chip session's cumulative grants
  saved.rooms[0].chipExpected = undefined;
  const restored = memoryStore(saved);
  const second = await setup(t, { store: restored, autoSeat: true });
  const a = await second.connect('a:s1'), b = await second.connect('b:s1');
  a.send({ type: 'currentRoom' }); await a.next('joined');
  b.send({ type: 'currentRoom' }); await b.next('joined');
  a.send({ type: 'startHand', previousHandId: null });
  const live = (await a.room(r => !!r.holdem)).holdem!;
  // In the hand: 100 is held, a second 100 reaches the limit exactly, a third chip is refused.
  a.send({ type: 'requestRebuy', amount: 100, clientRequestId: crypto.randomUUID() });
  await a.room(r => player(r, s.aId).pendingChips === 100);
  a.send({ type: 'requestRebuy', amount: 100, clientRequestId: crypto.randomUUID() });
  const heldBoth = await a.room(r => player(r, s.aId).pendingChips === 200);
  a.send({ type: 'requestRebuy', amount: 1, clientRequestId: crypto.randomUUID() });
  assert.match((await a.next('error') as ErrorMessage).message, /누적 지급 칩 한도/);
  const kept = restored.saved!.rooms[0].players.find(p => p.id === s.aId)!;
  assert.equal(kept.pendingRebuy, 200, 'refusal changed nothing'); assert.equal(kept.paidIn, CAP - 200);
  // Restart mid-hand: the held 200 comes back and still counts.
  await second.close();
  const third = await setup(t, { store: memoryStore(structuredClone(restored.saved!)), autoSeat: true });
  const a3 = await third.connect('a:s1'), b3 = await third.connect('b:s1');
  a3.send({ type: 'currentRoom' }); const back = await a3.next('joined') as Joined;
  b3.send({ type: 'currentRoom' }); await b3.next('joined');
  assert.equal(player(back.room, s.aId).pendingChips, 200);
  a3.send({ type: 'requestRebuy', amount: 1, clientRequestId: crypto.randomUUID() });
  assert.match((await a3.next('error') as ErrorMessage).message, /누적 지급 칩 한도/);
  [a3, b3][[s.aId, s.bId].indexOf(live.actorId!)].send({ type: 'act', handId: live.id, revision: back.room.holdem!.revision, action: 'fold' });
  const after = await a3.room(r => r.holdem?.street === 'complete' && player(r, s.aId).pendingChips === 0);
  assert.equal(player(after, s.aId).paidIn, CAP, 'paid-in reaches the limit exactly');
  a3.send({ type: 'requestRebuy', amount: 1, clientRequestId: crypto.randomUUID() });
  assert.match((await a3.next('error') as ErrorMessage).message, /누적 지급 칩 한도/);
  void heldBoth; void b;
});
