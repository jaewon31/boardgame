import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LobbyRoom } from '@boardgame/shared';
import { memoryStore, reconnect, setup, sleep, table, total, type App, type Peer } from './support/seat-harness.ts';
import { restorePreActions, reservationFor, type PreActionHand } from '../src/preActions.ts';

// 7-5 R1 C75-01: clients before 7-5 send the same `call` reservation for their combined check/call button. A `call`
// that the server handles after a bet or all-in must never commit chips: the legacy request is check-only. Only the
// explicit `callAny` (newer clients) reserves an unconditional call. The old request below is the exact message the
// `f6f34f4` RoomClient sends ({ type, handId, street, requestId, action }).

type Action = 'fold' | 'call' | 'check' | 'callAny' | null;
const hp = (room: LobbyRoom, id: string) => room.holdem!.players.find(p => p.id === id)!;
const reserveMsg = (room: LobbyRoom, action: Action, street = room.holdem!.street) =>
  ({ type: 'preAction', handId: room.holdem!.id, street, requestId: randomUUID(), action });
const snapshotOf = (room: LobbyRoom) => ({ revision: room.holdem!.revision, deadline: room.holdem!.deadline, actorId: room.holdem!.actorId,
  stacks: room.holdem!.players.map(p => [p.id, p.stack, p.totalBet, p.roundBet, p.folded]) });

/** Heads-up, host 2,000 chips (button, acts first preflop), guest = big blind with 1,000 — the Codex repro table. */
async function headsUp(t: Parameters<typeof setup>[0], options: Parameters<typeof setup>[1] = {}) {
  const app = await setup(t, options);
  const { host, hostId, guests: [{ peer, id }] } = await table(app);
  host.send({ type: 'requestRebuy', amount: 1000 });
  await host.room(r => r.players.find(p => p.id === hostId)!.stack === 2000);
  host.send({ type: 'startHand', previousHandId: null });
  const room = await peer.room(r => !!r.holdem && r.holdem.street === 'preflop');
  assert.equal(room.holdem!.actorId, hostId); assert.equal(room.holdem!.bigBlindId, id);
  return { app, host, hostId, bb: peer, bbId: id, room };
}
const three = [['b:s1', 'B', 1], ['c:s1', 'C', 2]] as Array<[string, string, number]>;
async function threeHanded(app: App) {
  const { host, hostId, guests: [b, c] } = await table(app, three);
  const peers: Record<string, Peer> = { [hostId]: host, [b.id]: b.peer, [c.id]: c.peer };
  host.send({ type: 'startHand', previousHandId: null });
  const room = await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  const token = (id: string) => id === hostId ? 'a:s1' : id === b.id ? 'b:s1' : 'c:s1';
  return { host, hostId, peers, room, token };
}
async function act(peers: Record<string, Peer>, host: Peer, room: LobbyRoom, action: string, amount?: number) {
  peers[room.holdem!.actorId!].send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action, ...(amount !== undefined ? { amount } : {}) });
  return host.room(r => !r.holdem || r.holdem.id !== room.holdem!.id || r.holdem.revision > room.holdem!.revision);
}
async function limpToFlop(peers: Record<string, Peer>, host: Peer, room: LobbyRoom) {
  for (let guard = 0; guard < 6 && room.holdem!.street === 'preflop'; guard++) room = await act(peers, host, room, room.holdem!.actorId === room.holdem!.bigBlindId ? 'check' : 'call');
  assert.equal(room.holdem!.street, 'flop');
  return room;
}
/** `room` if it already satisfies `predicate`, otherwise the next snapshot that does. */
const reach = (peer: Peer, room: LobbyRoom, predicate: (r: LobbyRoom) => boolean, ms?: number) => predicate(room) ? Promise.resolve(room) : peer.room(predicate, ms);
/** Newest snapshot after the queue settles (`fallback` when nothing new was sent, i.e. nothing changed). */
const newest = async (peer: Peer, fallback: LobbyRoom) => {
  await sleep(80);
  const last = peer.latest();
  return last?.holdem && last.holdem.id === fallback.holdem!.id && last.holdem.revision >= fallback.holdem!.revision ? last : fallback;
};
const waiting = (room: LobbyRoom) => room.holdem!.players.find(p => p.id !== room.holdem!.actorId && !p.folded)!.id;

for (const [what, bet] of [['all-in', { action: 'allIn' }], ['bet / raise', { action: 'raise', amount: 100 }]] as const) {
  test(`C75-01 opponent ${what} first, delayed legacy CALL second: refused, nothing changes, the player decides (direct call still works)`, async t => {
    const { host, bb, bbId, room } = await headsUp(t);
    const legacy = reserveMsg(room, 'call');                       // made while nothing was owed, delayed in flight
    host.send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, ...bet });
    const facing = await host.room(r => r.holdem?.actorId === bbId && r.holdem.revision > room.holdem!.revision);
    assert.ok((facing.holdem!.deadline ?? 0) > Date.now(), 'turn timer running');
    const before = snapshotOf(facing);
    host.clear();
    bb.send(legacy);
    const error = await bb.error();
    assert.equal(error.code, 'PRE_ACTION_INVALID');
    const now = await newest(host, facing);
    assert.deepEqual(snapshotOf(now), before, 'stacks, bets, revision, deadline and actor unchanged');
    assert.equal(hp(now, bbId).totalBet, 20, 'BB still at its blind: no automatic all-in / call');
    assert.equal(bb.queue.filter(m => m.type === 'room').map(m => (m as { room: LobbyRoom }).room).every(r => !r.preAction), true, 'no reservation shown');
    // The player's own direct CALL is unchanged.
    bb.send({ type: 'act', handId: now.holdem!.id, revision: now.holdem!.revision, action: 'call' });
    const called = await host.room(r => !!r.holdem && r.holdem.revision > now.holdem!.revision);
    assert.equal(hp(called, bbId).totalBet, bet.action === 'allIn' ? 1000 : 100, 'direct call: the player chose it');
    assert.equal(total(called), 3000);
  });
}
test('C75-01 legacy CALL first, opponent bet second: stored as a check, the bet cancels it; the turn and timer are normal', async t => {
  const { host, bb, bbId, room } = await headsUp(t);
  bb.send(reserveMsg(room, 'call'));
  const shown = await bb.room(r => !!r.preAction);
  assert.deepEqual(shown.preAction, { handId: room.holdem!.id, action: 'call', checkOnly: true }, 'older clients still see their button reserved');
  host.send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action: 'allIn' });
  const facing = await bb.room(r => r.holdem?.actorId === bbId && r.holdem.revision > room.holdem!.revision);
  assert.equal(facing.preAction, null, 'cancelled at once');
  assert.ok(facing.holdem!.legal && !facing.holdem!.legal.canCheck, 'normal buttons (call / fold) for the player');
  assert.ok((facing.holdem!.deadline ?? 0) > Date.now());
  await sleep(60);
  const still = await newest(bb, facing);
  assert.equal(still.holdem!.actorId, bbId, 'not auto-called: waits for the player');
  assert.equal(hp(still, bbId).totalBet, 20);
});

test('C75-01 legacy CALL with check available on its own turn only checks; a new CHECK is cancelled by a bet', async t => {
  const app = await setup(t);
  const s = await threeHanded(app);
  let room = await limpToFlop(s.peers, s.host, s.room);
  const later = waiting(room);
  s.peers[later].send(reserveMsg(room, 'call'));
  await s.peers[later].room(r => r.preAction?.checkOnly === true);
  const before = hp(room, later).totalBet;
  for (let guard = 0; guard < 3 && room.holdem!.street === 'flop' && room.holdem!.actorId !== later; guard++) room = await act(s.peers, s.host, room, 'check');
  room = await reach(s.host, room, r => r.holdem!.street !== 'flop' || r.holdem!.actorId !== later);
  assert.equal(hp(room, later).totalBet, before, 'checked: no chips'); assert.equal(hp(room, later).folded, false);
  // New CHECK → bet: cancelled (no call, no fold).
  const app2 = await setup(t);
  const s2 = await threeHanded(app2);
  let r2 = await limpToFlop(s2.peers, s2.host, s2.room);
  const checker = waiting(r2);
  s2.peers[checker].send(reserveMsg(r2, 'check'));
  await s2.peers[checker].room(r => r.preAction?.checkOnly === true);
  const owedBefore = hp(r2, checker).totalBet;
  r2 = await act(s2.peers, s2.host, r2, 'raise', 40);
  await sleep(60);
  const view = (await reconnect(app2, s2.token(checker))).joined.room;
  assert.equal(view.preAction, null); assert.equal(hp(view, checker).totalBet, owedBefore); assert.equal(hp(view, checker).folded, false);
});

test('C75-01 explicit CALL ANY keeps the unconditional call: a later raise is called; a short stack calls all-in', async t => {
  // Heads-up preflop: the BB owes nothing while the button decides, so a CALL ANY there is refused (never stored).
  const { bb, room } = await headsUp(t);
  bb.send(reserveMsg(room, 'callAny'));
  assert.equal((await bb.error()).code, 'PRE_ACTION_INVALID', 'CALL ANY with nothing owed is refused');
  // Three-handed: the small blind owes chips; its CALL ANY calls a later raise.
  const app = await setup(t);
  const s = await threeHanded(app);
  const r0 = s.room;
  const sb = r0.holdem!.players.find(p => p.id !== r0.holdem!.bigBlindId && p.roundBet === r0.holdem!.smallBlind)!.id;
  s.peers[sb].send(reserveMsg(r0, 'callAny'));
  const reserved = await s.peers[sb].room(r => !!r.preAction);
  assert.deepEqual(reserved.preAction, { handId: r0.holdem!.id, action: 'call' }, 'shown as the unconditional call (not check-only)');
  let room3 = await act(s.peers, s.host, r0, 'raise', 100);      // host raises: SB's reservation calls 100
  room3 = await reach(s.host, room3, r => hp(r, sb).totalBet === 100 || r.holdem!.street !== 'preflop');
  assert.equal(hp(room3, sb).totalBet, 100, 'later raise called'); assert.equal(hp(room3, sb).folded, false);
});

test('C75-01 CALL ANY short stack goes all-in; CALL ANY survives reconnect and restart and runs once', async t => {
  const store = memoryStore();
  const first = await setup(t, { store });
  const s = await threeHanded(first);
  const r0 = s.room;
  const sb = r0.holdem!.players.find(p => p.id !== r0.holdem!.bigBlindId && p.roundBet === r0.holdem!.smallBlind)!.id;
  s.peers[sb].send(reserveMsg(r0, 'callAny'));
  await s.peers[sb].room(r => r.preAction?.action === 'call' && !r.preAction.checkOnly);
  assert.equal((await reconnect(first, s.token(sb))).joined.room.preAction?.action, 'call', 'reconnect keeps it');
  await sleep(20);
  await first.close();
  const saved = structuredClone(store.saved!);
  assert.deepEqual(saved.rooms[0].preActions?.map(r => [r.playerId, r.action, r.street]), [[sb, 'callAny', 'preflop']], 'saved as callAny with its street');
  const app = await setup(t, { store: memoryStore(structuredClone(saved)) });
  const peers: Record<string, Peer> = {};
  for (const id of [s.hostId, ...Object.keys(s.peers).filter(id => id !== s.hostId)]) peers[id] = (await reconnect(app, s.token(id))).peer;
  const restored = await peers[sb].room(r => !!r.holdem);
  assert.deepEqual(restored.preAction, { handId: r0.holdem!.id, action: 'call' }, 'restored as the unconditional call');
  // The host (first to act, 1,000 chips) shoves: SB's CALL ANY calls all-in with fewer chips.
  peers[s.hostId].send({ type: 'act', handId: restored.holdem!.id, revision: restored.holdem!.revision, action: 'allIn' });
  const after = await peers[s.hostId].room(r => !!r.holdem && hp(r, sb).stack === 0);
  assert.equal(hp(after, sb).folded, false, 'all-in call, not a fold');
  await sleep(60);
  const later = await peers[s.hostId].room(r => !!r.holdem);
  assert.equal(later.holdem!.players.filter(p => p.id === sb).length, 1);
  assert.equal(total(later), 3000, 'chips conserved');
});

test('C75-01 saved legacy CALL (before 7-5 without street, before R1 with street) restores as a check or is dropped', async t => {
  const hand = (owed: number, street = 'flop'): PreActionHand => ({ id: 'h', complete: false, actorId: 'y', players: [{ id: 'x', folded: false, stack: 100 }, { id: 'y', folded: false, stack: 100 }],
    legalFor: () => null, act: () => { throw new Error('must not act'); }, owedBy: () => owed, timingSnapshot: () => ({ street }) });
  const at = (action: string, street?: string) => [{ playerId: 'x', handId: 'h', action, setAt: 1, ...(street ? { street } : {}) }];
  assert.deepEqual(restorePreActions(at('call'), hand(0)).map(r => [r.action, r.street]), [['check', 'flop']], 'no street, nothing owed → check');
  assert.deepEqual(restorePreActions(at('call', 'flop'), hand(0)).map(r => [r.action, r.street]), [['check', 'flop']], 'pre-R1 CALL, nothing owed → check');
  assert.deepEqual(restorePreActions(at('call'), hand(40)), [], 'no street, chips owed → dropped');
  assert.deepEqual(restorePreActions(at('call', 'flop'), hand(40)), [], 'pre-R1 CALL, chips owed → dropped (no unintended call)');
  assert.deepEqual(restorePreActions(at('call', 'preflop'), hand(0, 'flop')), [], 'CALL of an earlier street → dropped');
  assert.deepEqual(restorePreActions(at('callAny', 'flop'), hand(40)).map(r => r.action), ['callAny'], 'explicit CALL ANY kept');
  assert.deepEqual(restorePreActions(at('callAny'), hand(40)), [], 'CALL ANY without its street is not trusted');
  assert.deepEqual(restorePreActions(at('fold'), hand(40)).map(r => r.action), ['fold'], 'legacy FOLD unchanged');
  // Integration: a pre-R1 save of an owed CALL restarts without a reservation and the turn waits for the player.
  const store = memoryStore();
  const first = await setup(t, { store });
  const s = await threeHanded(first);
  const r0 = s.room;
  const sb = r0.holdem!.players.find(p => p.id !== r0.holdem!.bigBlindId && p.roundBet === r0.holdem!.smallBlind)!.id;
  s.peers[sb].send(reserveMsg(r0, 'callAny'));
  await s.peers[sb].room(r => !!r.preAction);
  await sleep(20); await first.close();
  const legacy = structuredClone(store.saved!);
  legacy.rooms[0].preActions = legacy.rooms[0].preActions!.map(r => ({ ...r, action: 'call' as never }));
  const app = await setup(t, { store: memoryStore(legacy) });
  assert.equal((await reconnect(app, s.token(sb))).joined.room.preAction, null, 'owed legacy CALL dropped on restart');
});

test('C75-01 pure request rules: legacy CALL is check-only, CALL ANY needs chips owed, refusals act on nothing', () => {
  const hand = (owed: number): PreActionHand => ({ id: 'h', complete: false, actorId: 'y', players: [{ id: 'x', folded: false, stack: 100 }],
    legalFor: () => null, act: () => { throw new Error('must not act'); }, owedBy: () => owed, timingSnapshot: () => ({ street: 'turn' }) });
  const kind = (d: ReturnType<typeof reservationFor>) => 'reservation' in d ? d.reservation.action : 'refused';
  assert.deepEqual((['call', 'check', 'callAny', 'fold'] as const).map(a => kind(reservationFor(hand(0), 'x', a))), ['check', 'check', 'refused', 'fold']);
  assert.deepEqual((['call', 'check', 'callAny', 'fold'] as const).map(a => kind(reservationFor(hand(40), 'x', a))), ['refused', 'refused', 'callAny', 'fold']);
  // R1 follow-up: every refusal here clears the player's reservation (lobby.ts); only an owed CHECK is silent (PLAY-02).
  const silent = (a: 'call' | 'check' | 'callAny', owed: number) => { const d = reservationFor(hand(owed), 'x', a); return 'refusal' in d ? d.silent : 'stored'; };
  assert.deepEqual([silent('check', 40), silent('call', 40), silent('callAny', 0)], [true, false, false], 'owed CHECK silent; legacy CALL and CALL ANY still report');
});

// ---------------------------------------------------------------------------------------------------------------------
// 7-5 R1 follow-up: a valid request of the current hand and street that is refused for the betting state also removes
// the player's existing reservation (fold, check or call any), so nothing runs against the latest choice. A check refused
// because chips are owed sends no error (PLAY-02 final policy). Invalid or stale requests change nothing.

/** Three-handed flop after limps. A acts first; B acts after A; C acts last (action follows the players array). */
async function flop3(t: Parameters<typeof setup>[0], options: Parameters<typeof setup>[1] = {}) {
  const app = await setup(t, options);
  const s = await threeHanded(app);
  const room = await limpToFlop(s.peers, s.host, s.room);
  const order = room.holdem!.players.map(p => p.id), i = order.indexOf(room.holdem!.actorId!);
  const [A, B, C] = [0, 1, 2].map(k => order[(i + k) % order.length]);
  return { app, ...s, room, A, B, C };
}
const errorsOf = (peer: Peer) => peer.queue.filter(m => m.type === 'error') as Array<{ code: string; message: string }>;
/** A bets 40 and the turn moves to B (C, last to act, owes 40 and is not on turn). */
async function aBets(f: Awaited<ReturnType<typeof flop3>>) {
  const room = await act(f.peers, f.host, f.room, 'raise', 40);
  assert.equal(room.holdem!.actorId, f.B, 'B is on turn after the bet');
  return room;
}
/** B calls; C's turn comes and must wait for C (no reservation runs). */
async function cTurnWaits(f: Awaited<ReturnType<typeof flop3>>, room: LobbyRoom, totalBefore: number) {
  room = await act(f.peers, f.host, room, 'call');
  room = await reach(f.host, room, r => r.holdem!.actorId === f.C);
  await sleep(80);
  const now = await newest(f.host, room);
  assert.equal(now.holdem!.actorId, f.C, 'the turn waits for C');
  assert.equal(hp(now, f.C).folded, false, 'not folded'); assert.equal(hp(now, f.C).totalBet, totalBefore, 'not called');
  return now;
}

test('R1 follow-up 1: fold reserved, delayed CHECK arrives after a bet: refused without an error, the fold is gone too', async t => {
  const f = await flop3(t);
  f.peers[f.C].send(reserveMsg(f.room, 'fold'));
  await f.peers[f.C].room(r => r.preAction?.action === 'fold');
  const check = reserveMsg(f.room, 'check');                     // made while nothing was owed, delayed in flight
  const total0 = hp(f.room, f.C).totalBet;
  const bet = await aBets(f);
  const before = snapshotOf(bet);
  f.host.clear(); f.peers[f.C].clear();
  f.peers[f.C].send(check);
  const cleared = await f.peers[f.C].room(r => r.holdem?.id === bet.holdem!.id && r.preAction === null);
  assert.deepEqual(snapshotOf(cleared), before, 'stacks, bets, revision, deadline and actor unchanged');
  await sleep(120);
  assert.deepEqual(errorsOf(f.peers[f.C]), [], 'no error, toast or notice: the selection is just cleared');
  assert.deepEqual(snapshotOf(await newest(f.host, bet)), before);
  await cTurnWaits(f, bet, total0);
});

test('R1 follow-up 2: fold reserved, delayed legacy CALL after a bet: refused (reported), the fold is gone; reconnect and restart keep it gone', async t => {
  const store = memoryStore();
  const f = await flop3(t, { store });
  f.peers[f.C].send(reserveMsg(f.room, 'fold'));
  await f.peers[f.C].room(r => r.preAction?.action === 'fold');
  const legacy = reserveMsg(f.room, 'call');
  const total0 = hp(f.room, f.C).totalBet;
  const bet = await aBets(f);
  const before = snapshotOf(bet);
  f.peers[f.C].clear();
  f.peers[f.C].send(legacy);
  assert.equal((await f.peers[f.C].error()).code, 'PRE_ACTION_INVALID', 'old clients still learn the call was not reserved');
  const cleared = await reach(f.peers[f.C], f.peers[f.C].latest() ?? bet, r => r.preAction === null);
  assert.deepEqual(snapshotOf(cleared), before, 'nothing else changed');
  assert.equal((await reconnect(f.app, f.token(f.C))).joined.room.preAction, null, 'reconnect: no fold comes back');
  await sleep(20);
  await f.app.close();
  assert.deepEqual(store.saved!.rooms[0].preActions?.filter(r => r.playerId === f.C) ?? [], [], 'saved without it');
  const app = await setup(t, { store: memoryStore(structuredClone(store.saved!)) });
  const peers: Record<string, Peer> = {};
  for (const id of [f.hostId, ...Object.keys(f.peers).filter(id => id !== f.hostId)]) peers[id] = (await reconnect(app, f.token(id))).peer;
  const restored = await peers[f.C].room(r => !!r.holdem);
  assert.equal(restored.preAction, null, 'restart: no fold comes back');
  // B calls after the restart; C's turn waits for C.
  await cTurnWaits({ ...f, app, peers, host: peers[f.hostId] }, restored, total0);
});

test('R1 follow-up 3: call any reserved, then a CHECK request refused: the call any is gone, no automatic call', async t => {
  const f = await flop3(t);
  const check = reserveMsg(f.room, 'check');
  const total0 = hp(f.room, f.C).totalBet;
  const bet = await aBets(f);
  f.peers[f.C].send(reserveMsg(bet, 'callAny'));
  await f.peers[f.C].room(r => r.preAction?.action === 'call' && !r.preAction.checkOnly);
  const before = snapshotOf(bet);
  f.peers[f.C].clear();
  f.peers[f.C].send(check);
  const cleared = await f.peers[f.C].room(r => r.preAction === null);
  assert.deepEqual(snapshotOf(cleared), before);
  await sleep(100);
  assert.deepEqual(errorsOf(f.peers[f.C]), [], 'silent (PLAY-02)');
  await cTurnWaits(f, bet, total0);
});

test('R1 follow-up 4-6: invalid, earlier-hand, earlier-street, repeated and other players\' requests leave the reservation alone', async t => {
  const f = await flop3(t);
  const C = f.peers[f.C];
  const accepted = reserveMsg(f.room, 'check');                  // accepted now (nothing owed)…
  C.send(accepted);
  await C.room(r => r.preAction?.checkOnly === true);
  const bet = await aBets(f);
  C.send(reserveMsg(bet, 'callAny'));                            // …then the player's latest choice
  await C.room(r => r.preAction?.action === 'call' && !r.preAction.checkOnly);
  C.clear();
  const stale = [
    ['earlier street', reserveMsg(bet, 'check', 'preflop')],
    ['earlier hand', { ...reserveMsg(bet, 'check'), handId: 'previous-hand' }],
    ['malformed action', { ...reserveMsg(bet, 'check'), action: 'raise' }],
    ['malformed request id', { ...reserveMsg(bet, 'check'), requestId: 'x' }],
  ] as const;
  for (const [what, message] of stale) {
    C.send(message as Record<string, unknown>);
    const error = await C.error();
    assert.ok(error.code, what + ' is refused with an error');
  }
  C.send(accepted);                                              // the same request again (repeat / late duplicate)
  await sleep(100);
  // Another player's refused requests only ever touch that player's own reservation.
  f.peers[f.A].send(reserveMsg(bet, 'callAny'));                // A owes nothing (bettor): refused for A only
  await f.peers[f.A].error();
  const view = (await reconnect(f.app, f.token(f.C))).joined.room;
  assert.deepEqual(view.preAction, { handId: bet.holdem!.id, action: 'call' }, 'the latest CALL ANY is still reserved');
  assert.equal(view.holdem!.revision, bet.holdem!.revision);
});
