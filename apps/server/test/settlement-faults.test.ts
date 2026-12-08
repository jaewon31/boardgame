// FT-BUG-027 (7-1-1 re-fix, Codex independent check R711-01): settlement atomicity and room fault classes.
// Faults are injected into the real engine (prototype patches, as in Codex's independent-faults.test.mjs) and
// into the lobby through the test-only `faultHook`. Every case checks the chips, not only `healthy()`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LobbyCheckpoint } from '../src/lobby.ts';
import { HoldemHand } from '../src/holdem/hand.ts';
import { newDeck } from '../src/holdem/cards.ts';
import type { Card } from '@boardgame/shared';
import { FriendStatsStore } from '../src/FriendStatsStore.ts';
import { memoryStore, player, reconnect, setup, sleep, table, type App, type ErrorMessage, type Joined, type Peer } from './support/seat-harness.ts';

type SavedRoom = LobbyCheckpoint['rooms'][number];
/** Every chip of a saved room: member stacks, held grants and an unfinished pot. */
const savedTotal = (r: SavedRoom) => r.players.reduce((s, p) => s + p.stack + (p.pendingRebuy ?? 0), 0)
  + (r.hand && r.hand.street !== 'complete' ? r.hand.players.reduce((s, p) => s + p.totalBet, 0) : 0);
// Private engine members are patched at runtime only (as in Codex's reproduction).
const proto = HoldemHand.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
const ROOM_SUSPENDED = /서버 오류로 이 방의 진행을 멈췄어요/;
const TIE_DECK = ((first: string[]) => [...first, ...newDeck().filter(c => !first.includes(c))] as Card[])(['2h', '3h', '2d', '3d', '4c', '14s', '13s', '12s', '5c', '11s', '6c', '10s']);
/** A checkpoint as stored (JSON drops undefined fields). */
const stored = <T>(v: T) => JSON.parse(JSON.stringify(v)) as T;

// ---- Engine: settlement is all or nothing ------------------------------------------------------------

/** Patch finish() so that the next settlement fails at `kind`; returns a restore function. */
function failNextSettlement(kind: 'evaluate' | 'pots' | 'payouts' | 'commit') {
  const finish = proto.finish;
  let armed = true;
  proto.finish = function (this: HoldemHand, ...args: unknown[]) {
    if (!armed) return finish.apply(this, args);
    armed = false;
    const p = this.players.find(q => !q.folded)!;
    const undo: Array<() => void> = [];
    if (kind === 'evaluate') {
      const hole = p.hole;
      Object.defineProperty(p, 'hole', { configurable: true, get() { throw new Error('injected evaluator failure'); } });
      undo.push(() => Object.defineProperty(p, 'hole', { configurable: true, writable: true, enumerable: true, value: hole }));
    } else if (kind === 'pots') {
      const bet = p.totalBet;
      Object.defineProperty(p, 'totalBet', { configurable: true, get() { throw new Error('injected pot failure'); } });
      undo.push(() => Object.defineProperty(p, 'totalBet', { configurable: true, writable: true, enumerable: true, value: bet }));
    } else if (kind === 'payouts') {
      const distance = proto.distance;
      proto.distance = () => { throw new Error('injected payout failure'); };
      undo.push(() => { proto.distance = distance; });
    } else {
      const record = proto.recordReview;
      proto.recordReview = function (this: HoldemHand, ...a: unknown[]) { if (a[0] === '핸드 종료 · 결과 확정') throw new Error('injected failure after commit'); return record.apply(this, a); };
      undo.push(() => { proto.recordReview = record; });
    }
    try { return finish.apply(this, args); } finally { for (const u of undo) u(); }
  };
  return () => { proto.finish = finish; };
}

for (const kind of ['evaluate', 'pots', 'payouts', 'commit'] as const) {
  test(`engine: a settlement failing at ${kind} leaves the hand exactly as it was, then settles once`, () => {
    // Royal flush on the board: both players tie, so the split (and its odd-chip ordering) runs too.
    const hand = new HoldemHand([{ id: 'a', nickname: 'A', stack: 1000 }, { id: 'b', nickname: 'B', stack: 1000 }], { deck: TIE_DECK });
    hand.act(hand.actorId!, 'allIn');
    hand.act(hand.actorId!, 'call');
    const restore = failNextSettlement(kind);
    try {
      let failed = false;
      for (let guard = 0; !hand.complete && guard < 20; guard++) {
        const before = hand.checkpoint();
        try { hand.timeout(); } catch (error) {
          failed = true;
          assert.match(String(error), /injected/);
          assert.deepEqual(hand.checkpoint(), before, 'no field changed: not complete, nothing paid, same revision');
          assert.equal(hand.complete, false);
          break;
        }
      }
      assert.ok(failed, 'the injected failure happened');
    } finally { restore(); }
    for (let guard = 0; !hand.complete && guard < 20; guard++) hand.timeout();
    assert.ok(hand.complete);
    const view = hand.viewFor('');
    assert.equal(hand.players.reduce((s, p) => s + p.stack, 0), 2000, 'every chip accounted for');
    assert.equal(view.payouts.reduce((s, p) => s + p.amount, 0), view.pots.reduce((s, p) => s + p.amount, 0), 'paid once');
    const settled = hand.checkpoint();
    hand.timeout();
    assert.deepEqual(hand.checkpoint(), settled, 'a settled hand never settles again');
  });
}

test('engine: an operation that would create or lose chips is refused and rolled back', () => {
  const hand = new HoldemHand([{ id: 'a', nickname: 'A', stack: 1000 }, { id: 'b', nickname: 'B', stack: 1000 }]);
  const pay = proto.pay;
  proto.pay = function (this: HoldemHand, ...args: unknown[]) { pay.apply(this, args); (args[0] as { stack: number }).stack += 1; };
  try {
    const before = hand.checkpoint();
    assert.throws(() => hand.act(hand.actorId!, 'call'), /invariant/);
    assert.deepEqual(hand.checkpoint(), before);
  } finally { proto.pay = pay; }
  hand.act(hand.actorId!, 'call');
  assert.equal(hand.players.reduce((s, p) => s + p.stack + p.totalBet, 0), 2000);
});

// ---- Engine: the atomic guard itself (R711-R2-03, Codex independent-r2 reproduction) ----------------------

/** After a failed preparation, the next operation must still be rolled back exactly when it fails. */
function assertNextOperationProtected(hand: HoldemHand) {
  const pay = proto.pay;
  proto.pay = function (this: HoldemHand, ...args: unknown[]) { pay.apply(this, args); throw new Error('later pay failure'); };
  const before = hand.checkpoint();
  try { assert.throws(() => hand.act(hand.actorId!, 'call'), /later pay failure/); } finally { proto.pay = pay; }
  assert.deepEqual(hand.checkpoint(), before, 'the later failure is rolled back (the guard was not left on)');
  hand.act(hand.actorId!, 'call');
  assert.equal(hand.players.reduce((s, p) => s + p.stack + p.totalBet, 0), 2000);
}
test('R711-R2-03 a snapshot that cannot be taken fails the operation without changes, and the next operation is still protected', () => {
  const hand = new HoldemHand([{ id: 'a', nickname: 'A', stack: 1000 }, { id: 'b', nickname: 'B', stack: 1000 }]);
  const before = hand.checkpoint();
  (hand as unknown as Record<string, unknown>).uncloneable = () => {};
  assert.throws(() => hand.act(hand.actorId!, 'call'), /could not be cloned/);
  delete (hand as unknown as Record<string, unknown>).uncloneable;
  assert.deepEqual(hand.checkpoint(), before);
  assert.equal(hand.untrusted, false, 'nothing changed: not an integrity failure');
  assertNextOperationProtected(hand);
});
test('R711-R2-03 a failing chip total during preparation fails without changes, and the next operation is still protected', () => {
  const hand = new HoldemHand([{ id: 'a', nickname: 'A', stack: 1000 }, { id: 'b', nickname: 'B', stack: 1000 }]);
  const chipTotal = proto.chipTotal;
  proto.chipTotal = () => { proto.chipTotal = chipTotal; throw new Error('injected chip total failure'); };
  const before = hand.checkpoint();
  try { assert.throws(() => hand.act(hand.actorId!, 'call'), /injected chip total failure/); } finally { proto.chipTotal = chipTotal; }
  assert.deepEqual(hand.checkpoint(), before);
  assertNextOperationProtected(hand);
});
test('R711-R2-03 a rollback that itself fails is never a normal recovery: the hand refuses every further change', () => {
  const hand = new HoldemHand([{ id: 'a', nickname: 'A', stack: 1000 }, { id: 'b', nickname: 'B', stack: 1000 }]);
  const pay = proto.pay;
  // Codex's descriptor case: the operation makes `players` read-only, then fails, so the restore cannot assign it.
  proto.pay = function (this: HoldemHand, ...args: unknown[]) { pay.apply(this, args); Object.defineProperty(this, 'players', { writable: false }); throw new Error('first failure'); };
  let error: unknown;
  try { hand.act(hand.actorId!, 'call'); } catch (e) { error = e; } finally { proto.pay = pay; }
  assert.equal((error as Error)?.name, 'HandIntegrityError', 'the caller learns the state is not trustworthy');
  assert.equal(hand.untrusted, true);
  for (const run of [() => hand.act(hand.actorId ?? 'a', 'fold'), () => hand.timeout(), () => hand.depart('a')])
    assert.throws(run, (e: Error) => e.name === 'HandIntegrityError', 'no further change on an untrusted hand');
});

// ---- Lobby class A: state unchanged → recoverable room error -----------------------------------------

test('R711-01 repro: a settlement failure in the run-out timer is a recoverable error; the unpaid hand is never saved as complete', async t => {
  const store = memoryStore(), errors: Array<Record<string, unknown>> = [], recorded: string[] = [];
  const app = await setup(t, { store, runoutMs: 30, riverSqueezeMs: 30, roomError: e => errors.push(e), recordHand: id => { recorded.push(id); } });
  const s = await table(app);
  s.host.send({ type: 'startHand', previousHandId: null });
  let r = await s.host.room(x => !!x.holdem);
  const h = r.holdem!;
  const actor = h.actorId === s.hostId ? s.host : s.guests[0].peer, other = actor === s.host ? s.guests[0].peer : s.host;
  actor.send({ type: 'act', handId: h.id, revision: h.revision, action: 'allIn' });
  r = await other.room(x => x.holdem?.id === h.id && x.holdem.actorId !== h.actorId);
  const restore = failNextSettlement('evaluate');
  t.after(restore);
  other.send({ type: 'act', handId: h.id, revision: r.holdem!.revision, action: 'call' });
  await sleep(350);
  restore();
  assert.equal(errors.length, 1); assert.equal(errors[0].where, 'turn_timeout'); assert.equal(errors[0].reason, 'exception');
  const saved = store.saved!.rooms[0];
  assert.notEqual(saved.hand!.street, 'complete', 'an unpaid hand is never saved as complete');
  assert.equal(savedTotal(saved), 2000);
  assert.deepEqual(recorded, [], 'no result recorded for an unsettled hand');
  // A normal action syncs the room again: nothing corrupt to copy, and the run-out resumes and settles once.
  s.host.send({ type: 'standUp' });
  const done = await s.host.room(x => x.holdem?.id === h.id && x.holdem.street === 'complete', 3_000);
  assert.equal(done.players.reduce((sum, p) => sum + (p.stack ?? 0), 0), 2000);
  assert.equal(done.holdem!.payouts.reduce((sum, p) => sum + p.amount, 0), done.holdem!.pots.reduce((sum, p) => sum + p.amount, 0), 'the pot is paid exactly once');
  await sleep(100);
  assert.equal(savedTotal(store.saved!.rooms[0]), 2000);
  assert.deepEqual(recorded, [h.id], 'recorded once');
  assert.ok(app.lobby.healthy());
});

/** Second room with hosts x / y, both seated; returns peers and ids. */
async function otherRoom(app: App) {
  const x = await app.connect('x:s1'), y = await app.connect('y:s1');
  x.send({ type: 'create', nickname: 'X', game: 'holdem' });
  const jx = await x.next('joined') as Joined;
  x.send({ type: 'requestSeat', seat: 0 }); await x.room(r => player(r, jx.playerId).seat === 0);
  y.send({ type: 'join', code: jx.room.code, nickname: 'Y' });
  const jy = await y.next('joined') as Joined;
  y.send({ type: 'requestSeat', seat: 1 });
  const q = await x.room(r => r.seatRequests?.some(s => s.playerId === jy.playerId) ?? false);
  x.send({ type: 'resolveSeatRequest', requestId: q.seatRequests!.find(s => s.playerId === jy.playerId)!.id, approve: true });
  await y.room(r => player(r, jy.playerId).seat === 1);
  return { x, y, ids: [jx.playerId, jy.playerId], code: jx.room.code };
}
async function foldOnce(peers: Peer[], ids: string[], room: { holdem?: { id: string; revision: number; actorId: string | null } | null }) {
  const h = room.holdem!;
  peers[ids.indexOf(h.actorId!)].send({ type: 'act', handId: h.id, revision: h.revision, action: 'fold' });
}

// ---- Lobby class B: changed before failing → the room stops with its previous state --------------------

// R711-R2-01: before the settled state is saved (hand_settled, rebuys_applied) the room keeps its pre-operation state;
// after it was saved (stats_recorded) the room keeps that saved settlement, which the statistics already refer to.
for (const point of ['hand_settled', 'stats_recorded', 'rebuys_applied'] as const) {
  const final = point === 'stats_recorded';
  test(`class B at ${point}: the room stops with its last saved state (${final ? 'the saved settlement' : 'pre-operation'}); other rooms play; a restart settles exactly once`, async t => {
    const store = memoryStore(), errors: Array<Record<string, unknown>> = [];
    const stats = new FriendStatsStore(':memory:');
    t.after(() => stats.close());
    let armed: string | undefined;
    const app = await setup(t, { store, roomError: e => errors.push(e), recordHand: (id, results) => stats.record(id, results),
      faultHook: p => { if (armed === p) { armed = undefined; throw new Error('injected ' + p); } } });
    const s = await table(app);
    const b = s.guests[0];
    s.host.send({ type: 'startHand', previousHandId: null });
    const live = await s.host.room(r => !!r.holdem);
    const handId = live.holdem!.id;
    // B's approved rebuy is held while B plays this hand.
    b.peer.send({ type: 'requestRebuy', amount: 500 });
    const asked = await s.host.room(r => r.rebuyRequests?.some(q => q.playerId === b.id) ?? false);
    s.host.send({ type: 'resolveRebuyRequest', requestId: asked.rebuyRequests!.find(q => q.playerId === b.id)!.id, approve: true });
    const held = await s.host.room(r => player(r, b.id).pendingChips === 500);
    await sleep(30);
    const before = structuredClone(store.saved!);
    assert.equal(savedTotal(before.rooms[0]), 2500);
    // The settling action fails after the room changed.
    armed = point;
    await foldOnce([s.host, b.peer], [s.hostId, b.id], held);
    const told = await s.host.next('error') as ErrorMessage;
    assert.match(told.message, ROOM_SUSPENDED); assert.equal(told.recoverable, false);
    assert.equal(errors.length, 1); assert.equal(errors[0].reason, 'integrity'); assert.equal(errors[0].where, 'command');
    const frozen = store.saved!.rooms.find(r => r.code === s.code)!;
    if (final) {
      assert.equal(frozen.hand!.street, 'complete', 'the saved settlement is kept');
      assert.notEqual(frozen.scoredHandId, handId, 'its result is still owed to the daily results');
      assert.equal(savedTotal(frozen), 2500);
      assert.equal(stats.compare('a', 'b').hands, 1, 'written once, after the settlement was saved');
    } else {
      assert.deepEqual(stored(frozen), stored(before.rooms[0]), 'checkpoints keep the room exactly as before the failed operation');
      assert.equal(frozen.hand!.street === 'complete', false);
    }
    const kept = structuredClone(stored(frozen));
    // Nothing more happens in the stopped room: actions, reconnects and timers are refused.
    s.host.send({ type: 'standUp' });
    assert.match((await s.host.next('error') as ErrorMessage).message, ROOM_SUSPENDED);
    const again = await app.connect('b:s1');
    again.send({ type: 'currentRoom' });
    assert.match((await again.next('error') as ErrorMessage).message, ROOM_SUSPENDED);
    // Another room keeps playing.
    const o = await otherRoom(app);
    o.x.send({ type: 'startHand', previousHandId: null });
    const oh = await o.x.room(r => !!r.holdem);
    await foldOnce([o.x, o.y], o.ids, oh);
    const odone = await o.x.room(r => r.holdem?.street === 'complete');
    assert.equal(odone.players.reduce((sum, p) => sum + (p.stack ?? 0), 0), 2000);
    assert.deepEqual(stored(store.saved!.rooms.find(r => r.code === s.code)), kept, 'still the kept state');
    assert.ok(app.lobby.healthy(), 'the process and other rooms run on');
    await app.close();
    // Restart: the room comes back from its last trustworthy state and the hand settles exactly once.
    const second = await setup(t, { store: memoryStore(structuredClone(store.saved!)), recordHand: (id, results) => stats.record(id, results) });
    const a2 = await reconnect(second, 'a:s1'), b2 = await reconnect(second, 'b:s1');
    assert.equal(a2.joined.room.holdem!.id, handId);
    assert.equal(player(a2.joined.room, b.id).pendingChips, final ? 0 : 500);
    const resumed = a2.joined.room;
    if (!final) await foldOnce([a2.peer, b2.peer], [s.hostId, b.id], resumed);
    const settled = final ? resumed : await a2.peer.room(r => r.holdem?.id === handId && r.holdem.street === 'complete' && player(r, b.id).pendingChips === 0);
    assert.equal(settled.players.reduce((sum, p) => sum + (p.stack ?? 0), 0), 2500, 'pot paid once, held grant added once');
    assert.equal(stats.compare('a', 'b').hands, 1, 'the hand is recorded once across the failure and the restart');
    assert.ok(settled.todayResults!.players.every(row => row.hands === 1), 'today\'s results count the hand once');
  });
}

test('class A at the next hand: the room is unchanged, no retry loop, other rooms play, recovery on a real change', async t => {
  const store = memoryStore(), errors: Array<Record<string, unknown>> = [];
  let armed = false, calls = 0;
  const app = await setup(t, { store, nextHandMs: 40, roomError: e => errors.push(e),
    faultHook: p => { if (p === 'next_hand_built' && armed) { calls++; throw new Error('injected next hand'); } } });
  const s = await table(app);
  s.host.send({ type: 'startHand', previousHandId: null });
  const live = await s.host.room(r => !!r.holdem);
  armed = true;
  await foldOnce([s.host, s.guests[0].peer], [s.hostId, s.guests[0].id], live);
  await s.host.next('error', m => m.type === 'error' && /다음 판을 시작하지 못했어요/.test(m.message), 3_000);
  const saved = structuredClone(store.saved!.rooms[0]);
  await sleep(300);
  assert.equal(calls, 1, 'no retry while nothing changed');
  assert.equal(errors.length, 1); assert.equal(errors[0].reason, 'exception');
  assert.deepEqual(store.saved!.rooms[0], saved, 'unchanged');
  assert.equal(saved.hand!.id, live.holdem!.id); assert.equal(savedTotal(saved), 2000);
  armed = false;
  s.host.send({ type: 'requestRebuy', amount: 100 });
  const next = await s.host.room(r => !!r.holdem && r.holdem.id !== live.holdem!.id, 3_000);
  assert.equal(next.players.reduce((sum, p) => sum + (p.stack ?? 0), 0) + next.holdem!.pot, 2100);
});

// Codex independent-faults.test.mjs, timer paths: the exception is contained AND the chips are intact.
for (const kind of ['turn_timeout', 'offline_grace', 'seat_hold', 'membership_expiry', 'restart_recovery'] as const) {
  test(`timer path ${kind}: an exception is contained to the room and no chip moves`, async t => {
    const store = memoryStore(), errors: Array<Record<string, unknown>> = [];
    let armed = false;
    const original = proto.skipDisconnectedSqueeze;
    proto.skipDisconnectedSqueeze = function (this: HoldemHand, ...args: unknown[]) { if (armed) { armed = false; throw new Error('injected ' + kind); } return original.apply(this, args); };
    t.after(() => { proto.skipDisconnectedSqueeze = original; });
    let app = await setup(t, { store, turnMs: kind === 'turn_timeout' ? 100 : 60_000, seatHoldMs: kind === 'seat_hold' ? 100 : 60_000,
      seatRetentionMs: kind === 'membership_expiry' ? 180 : 60_000, offlineGraceMs: kind === 'offline_grace' ? 100 : 20, roomError: e => errors.push(e) });
    const s = await table(app, [['b:s1', 'B', 1], ['c:s1', 'C', 2]]);
    s.host.send({ type: 'startHand', previousHandId: null });
    const r = await s.host.room(x => !!x.holdem);
    const id = r.holdem!.actorId!;
    const actor = id === s.hostId ? s.host : s.guests.find(g => g.id === id)!.peer;
    if (kind === 'restart_recovery') {
      await app.close(); armed = true;
      app = await setup(t, { store, recoveryMs: 80, roomError: e => errors.push(e) });
    } else if (kind === 'turn_timeout') armed = true;
    else if (kind === 'membership_expiry') {
      const o = await app.connect('observer:s1');
      o.send({ type: 'join', code: s.code, nickname: 'O' }); await o.next('joined'); o.socket.terminate(); await sleep(40); armed = true;
    } else { actor.socket.terminate(); await sleep(30); armed = true; }
    await sleep(350);
    assert.ok(errors.some(e => e.where === kind), JSON.stringify(errors.map(e => [e.where, e.reason])));
    const saved = store.saved!.rooms.find(x => x.code === s.code)!;
    const observer = kind === 'membership_expiry' ? 1000 : 0; // the observer's starting chips are still the room's
    assert.ok([3000, 3000 + observer].includes(savedTotal(saved)), 'no chip lost or created: ' + savedTotal(saved));
    assert.ok(app.lobby.healthy());
  });
}

test('a failure that repeats after a restart is tried once per start: no loop, no crash, chips intact', async t => {
  const store = memoryStore(), errors: Array<Record<string, unknown>> = [];
  let broken = false, attempts = 0;
  const deck = () => { if (broken) { attempts++; throw new Error('repeat after restart'); } return undefined; };
  const app = await setup(t, { store, nextHandMs: 40, deck: deck as never, roomError: e => errors.push(e) });
  const s = await table(app);
  s.host.send({ type: 'startHand', previousHandId: null });
  const live = await s.host.room(x => !!x.holdem);
  broken = true;
  await foldOnce([s.host, s.guests[0].peer], [s.hostId, s.guests[0].id], live);
  await sleep(220);
  assert.equal(attempts, 1);
  await app.close();
  const restored = await setup(t, { store: memoryStore(structuredClone(store.saved!)), nextHandMs: 40, deck: deck as never, roomError: e => errors.push(e) });
  await reconnect(restored, 'a:s1'); await reconnect(restored, 'b:s1');
  await sleep(220);
  assert.equal(attempts, 2, 'once per process start');
  assert.equal(errors.length, 2);
  assert.ok(restored.lobby.healthy());
  assert.equal(savedTotal(store.saved!.rooms[0]), 2000);
});
