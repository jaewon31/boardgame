// FT-BUG-027 R711-R2-02 (Codex isolation-r2.test.mjs "DEFECT B quarantine is deleted…", rewritten with the
// correct expectations) and the lobby side of R711-R2-03. A stopped (quarantined) room's memory is not
// trustworthy: people may leave and disconnect, but nothing settles, records, moves chips or deletes the
// saved state; the restart continues from that saved state. Other rooms are never affected.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LobbyCheckpoint } from '../src/lobby.ts';
import { HoldemHand } from '../src/holdem/hand.ts';
import { memoryStore, reconnect, setup, sleep, stubAuth, table, type App, type ErrorMessage, type Joined } from './support/seat-harness.ts';

type SavedRoom = LobbyCheckpoint['rooms'][number];
const json = <T>(v: T) => JSON.parse(JSON.stringify(v)) as T;
const savedTotal = (r: SavedRoom) => r.players.reduce((s, p) => s + p.stack + (p.pendingRebuy ?? 0), 0)
  + (r.hand && r.hand.street !== 'complete' ? r.hand.players.reduce((s, p) => s + p.totalBet, 0) : 0);
const SUSPENDED = /서버 오류로 이 방의 진행을 멈췄어요/;

/** A/B at 1,000; the first actor folds and the room fails right after the settlement (class B). */
async function stoppedRoom(app: App, arm: () => void) {
  const s = await table(app);
  s.host.send({ type: 'startHand', previousHandId: null });
  const live = await s.host.room(r => !!r.holdem);
  const h = live.holdem!, peers = { [s.hostId]: s.host, [s.guests[0].id]: s.guests[0].peer };
  arm();
  peers[h.actorId!].send({ type: 'act', handId: h.id, revision: h.revision, action: 'fold' });
  assert.match((await s.host.next('error') as ErrorMessage).message, SUSPENDED);
  return { s, handId: h.id };
}
/** A second room (x / y) that plays one hand to the end. */
async function playOtherRoom(app: App) {
  const x = await app.connect('x:s1'), y = await app.connect('y:s1');
  x.send({ type: 'create', nickname: 'X', game: 'holdem' });
  const jx = await x.next('joined') as Joined;
  x.send({ type: 'requestSeat', seat: 0 }); await x.room(r => r.players.some(p => p.id === jx.playerId && p.seat === 0));
  y.send({ type: 'join', code: jx.room.code, nickname: 'Y' });
  const jy = await y.next('joined') as Joined;
  y.send({ type: 'requestSeat', seat: 1 });
  const q = await x.room(r => !!r.seatRequests?.length);
  x.send({ type: 'resolveSeatRequest', requestId: q.seatRequests![0].id, approve: true });
  await y.room(r => r.players.some(p => p.id === jy.playerId && p.seat === 1));
  x.send({ type: 'startHand', previousHandId: null });
  const h = (await x.room(r => !!r.holdem)).holdem!;
  (h.actorId === jx.playerId ? x : y).send({ type: 'act', handId: h.id, revision: h.revision, action: 'fold' });
  const done = await x.room(r => r.holdem?.street === 'complete');
  assert.equal(done.players.reduce((s, p) => s + (p.stack ?? 0), 0), 2000);
  return { x, y, code: jx.room.code };
}

test('R711-R2-02 everyone leaves a stopped room: no statistics, no chip change, the saved state survives and the restart settles it once', async t => {
  const store = memoryStore(), recorded: string[] = [];
  let armed = false;
  const options = { store, roomError: () => {}, recordHand: (id: string) => { recorded.push(id); },
    faultHook: (p: string) => { if (armed && p === 'hand_settled') { armed = false; throw new Error('after settlement'); } } };
  const app = await setup(t, options);
  const { s, handId } = await stoppedRoom(app, () => { armed = true; });
  const kept = json(store.saved!.rooms.find(r => r.code === s.code)!);
  assert.equal(savedTotal(kept), 2000); assert.notEqual(kept.hand!.street, 'complete'); assert.equal(recorded.length, 0);
  for (const peer of [s.host, s.guests[0].peer]) { peer.send({ type: 'leave' }); await peer.next('left'); }
  await sleep(50);
  assert.equal(recorded.length, 0, 'leaving writes no statistics');
  const ours = () => recorded.filter(id => id === handId);
  assert.deepEqual(json(store.saved!.rooms.find(r => r.code === s.code)), kept, 'the saved state is neither deleted nor changed');
  // The rest of the server is unaffected.
  await playOtherRoom(app);
  assert.deepEqual(json(store.saved!.rooms.find(r => r.code === s.code)), kept);
  assert.ok(app.lobby.healthy());
  await app.close();
  // Restart from the kept state: the hand continues and is recorded once.
  const second = await setup(t, { store: memoryStore(json(store.saved!)), recordHand: (id: string) => { recorded.push(id); } });
  const a = await reconnect(second, 'a:s1'), b = await reconnect(second, 'b:s1');
  const h = a.joined.room.holdem!;
  assert.equal(h.id, handId); assert.notEqual(h.street, 'complete');
  (h.actorId === a.joined.playerId ? a.peer : b.peer).send({ type: 'act', handId, revision: h.revision, action: 'fold' });
  const done = await a.peer.room(r => r.holdem?.street === 'complete');
  assert.equal(done.players.reduce((sum, p) => sum + (p.stack ?? 0), 0), 2000);
  await sleep(30);
  assert.deepEqual(ours(), [handId], 'this hand is recorded once, after the restart');
});

test('R711-R2-02 disconnects, seat holds and membership expiry never remove members of a stopped room; another room is unaffected', async t => {
  const store = memoryStore(), recorded: string[] = [];
  let armed = false;
  const app = await setup(t, { store, roomError: () => {}, recordHand: (id: string) => { recorded.push(id); }, seatRetentionMs: 120, seatHoldMs: 80,
    faultHook: (p: string) => { if (armed && p === 'hand_settled') { armed = false; throw new Error('after settlement'); } } });
  const { s } = await stoppedRoom(app, () => { armed = true; });
  const kept = json(store.saved!.rooms.find(r => r.code === s.code)!);
  const other = await playOtherRoom(app);
  s.host.socket.terminate(); s.guests[0].peer.socket.terminate();
  other.y.socket.terminate(); // a normal room keeps its normal disconnect handling meanwhile
  await sleep(400); // well past the seat hold and the membership retention
  assert.deepEqual(recorded.length, 1, 'only the other room\'s hand was recorded');
  assert.deepEqual(json(store.saved!.rooms.find(r => r.code === s.code)), kept, 'no member removed, nothing changed, nothing deleted');
  const otherSaved = store.saved!.rooms.find(r => r.code === other.code)!;
  assert.equal(otherSaved.players.length, 1, 'the normal room removed its expired member as before');
  assert.ok(app.lobby.healthy());
});

test('R711-R2-02 a member of a stopped room cannot enter another room (that would retire the membership); others can', async t => {
  const store = memoryStore();
  let armed = false;
  const revoked = new Set<string>();
  const app = await setup(t, { store, authorize: stubAuth({ revoked }), roomError: () => {},
    faultHook: (p: string) => { if (armed && p === 'hand_settled') { armed = false; throw new Error('after settlement'); } } });
  const { s } = await stoppedRoom(app, () => { armed = true; });
  const kept = json(store.saved!.rooms.find(r => r.code === s.code)!);
  // The same account on another device: creating or joining elsewhere is refused.
  const elsewhere = await app.connect('a:s2');
  elsewhere.send({ type: 'create', nickname: 'A2', game: 'holdem' });
  assert.match((await elsewhere.next('error') as ErrorMessage).message, SUSPENDED);
  // A login that becomes invalid takes the auth-rejected path, which also must not remove the member.
  revoked.add('b:s1');
  s.guests[0].peer.token = 'b:s1:2'; // 7-3-2: the next check of the ended login (a refreshed token of it; per-token cache)
  s.guests[0].peer.send({ type: 'standUp' });
  await s.guests[0].peer.next('error', m => m.type === 'error' && m.code === 'AUTH_REQUIRED');
  await sleep(30);
  assert.deepEqual(json(store.saved!.rooms.find(r => r.code === s.code)), kept);
  // Another account still creates a room.
  const z = await app.connect('z:s1');
  z.send({ type: 'create', nickname: 'Z', game: 'holdem' });
  await z.next('joined');
  assert.ok(app.lobby.healthy());
});

test('R711-R2-03 in a room: a hand whose rollback failed stops that room with its last saved state; another room plays on', async t => {
  const store = memoryStore(), errors: Array<Record<string, unknown>> = [];
  const app = await setup(t, { store, roomError: e => errors.push(e) });
  const s = await table(app);
  s.host.send({ type: 'startHand', previousHandId: null });
  const h = (await s.host.room(r => !!r.holdem)).holdem!;
  await sleep(20);
  const kept = json(store.saved!.rooms.find(r => r.code === s.code)!);
  const proto = HoldemHand.prototype as unknown as Record<string, (...args: unknown[]) => unknown>, pay = proto.pay;
  proto.pay = function (this: HoldemHand, ...args: unknown[]) { proto.pay = pay; pay.apply(this, args); Object.defineProperty(this, 'players', { writable: false }); throw new Error('first failure'); };
  t.after(() => { proto.pay = pay; });
  (h.actorId === s.hostId ? s.host : s.guests[0].peer).send({ type: 'act', handId: h.id, revision: h.revision, action: 'call' });
  assert.match((await s.host.next('error', m => m.type === 'error' && SUSPENDED.test(m.message)) as ErrorMessage).message, SUSPENDED);
  assert.deepEqual(errors.map(e => [e.where, e.reason, e.errorName]), [['command', 'integrity', 'HandIntegrityError']]);
  assert.deepEqual(json(store.saved!.rooms.find(r => r.code === s.code)), kept, 'the untrusted hand is never saved');
  await playOtherRoom(app);
  assert.deepEqual(json(store.saved!.rooms.find(r => r.code === s.code)), kept);
  assert.ok(app.lobby.healthy());
});
