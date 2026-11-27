import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LobbyRoom } from '@boardgame/shared';
import { memoryStore, player, reconnect, rebuy, setup, sleep, table, type Joined } from './support/seat-harness.ts';

// FT-FEAT-008: chip ranking. net = settled stack − paidIn (first buy-in + every applied rebuy).

const nets = (room: LobbyRoom) => Object.fromEntries(room.players.map(p => [p.nickname, p.net]));
const paid = (room: LobbyRoom) => Object.fromEntries(room.players.map(p => [p.nickname, p.paidIn]));

test('buy-in counts as paid-in; an applied rebuy raises paid-in and stack together, so net stays put', async t => {
  const app = await setup(t);
  const { host, hostId, guests: [b] } = await table(app);
  b.peer.send({ type: 'requestRebuy', amount: 700 });
  const start = await host.room(r => (r.rebuyRequests?.length ?? 0) === 1);
  assert.deepEqual(paid(start), { A: 1000, B: 1000 });
  assert.deepEqual(nets(start), { A: 0, B: 0 });
  host.send({ type: 'resolveRebuyRequest', requestId: start.rebuyRequests![0].id, approve: true });
  const room = await b.peer.room(r => r.rebuyNotice?.approved === true);
  assert.equal(player(room, b.id).stack, 1700);
  assert.equal(player(room, b.id).paidIn, 1700);
  assert.equal(player(room, b.id).net, 0);
  // Host's own rebuy: granted at once, counted the same way.
  host.send({ type: 'requestRebuy', amount: 300 });
  const hostRoom = await host.room(r => player(r, hostId).stack === 1300);
  assert.equal(player(hostRoom, hostId).paidIn, 1300);
  assert.equal(player(hostRoom, hostId).net, 0);
});

test('during a hand the ranking keeps the last hand-end values; it moves only when the hand ends', async t => {
  const app = await setup(t);
  const { host, hostId, guests: [b] } = await table(app);
  host.send({ type: 'startHand', previousHandId: null });
  const during = await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  const stacks = during.holdem!.players.map(p => p.stack).sort();
  assert.deepEqual(stacks, [980, 990], 'blinds are posted in the hand');
  assert.deepEqual(nets(during), { A: 0, B: 0 }, 'posted blinds do not move the ranking');
  const actor = during.holdem!.actorId!;
  (actor === hostId ? host : b.peer).send({ type: 'act', handId: during.holdem!.id, revision: during.holdem!.revision, action: 'fold' });
  const done = await host.room(r => r.holdem?.street === 'complete');
  const folder = actor === hostId ? 'A' : 'B', winner = folder === 'A' ? 'B' : 'A';
  assert.deepEqual(nets(done), { [folder]: -10, [winner]: 10 }, 'the small blind folded: ±10 at hand end');
  assert.equal(done.players.reduce((s, p) => s + (p.net ?? 0), 0), 0, 'zero-sum among the members');
  for (const p of done.players) assert.equal(p.net, p.stack! - p.paidIn!);
});

test('a rebuy approved mid-hand changes neither paid-in nor net until it is applied after the hand', async t => {
  const app = await setup(t);
  const { host, hostId, guests: [b] } = await table(app);
  host.send({ type: 'startHand', previousHandId: null });
  const hand = (await host.room(r => !!r.holdem)).holdem!;
  const { room: during } = await rebuy(host, b.peer, b.id, 500);
  assert.equal(player(during, b.id).pendingChips, 500);
  assert.equal(player(during, b.id).paidIn, 1000);
  assert.equal(player(during, b.id).net, 0);
  const actor = during.holdem!.actorId!;
  (actor === hostId ? host : b.peer).send({ type: 'act', handId: hand.id, revision: during.holdem!.revision, action: 'fold' });
  const after = await b.peer.room(r => r.holdem?.street === 'complete' && player(r, b.id).pendingChips === 0);
  const me = player(after, b.id);
  assert.equal(me.paidIn, 1500);
  assert.equal(me.net, me.stack! - 1500);
  assert.equal(Math.abs(me.net!), 10);
});

test('standing up, sitting again, leaving and rejoining never reset the result', async t => {
  const app = await setup(t);
  const { host, hostId, code, guests: [b] } = await table(app);
  host.send({ type: 'startHand', previousHandId: null });
  const during = await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  const actor = during.holdem!.actorId!;
  (actor === hostId ? host : b.peer).send({ type: 'act', handId: during.holdem!.id, revision: during.holdem!.revision, action: 'fold' });
  const done = await b.peer.room(r => r.holdem?.street === 'complete');
  const bNet = player(done, b.id).net!;
  assert.notEqual(bNet, 0);
  b.peer.send({ type: 'standUp' });
  const stood = await b.peer.room(r => player(r, b.id).seat === null);
  assert.equal(player(stood, b.id).net, bNet, 'stand-up keeps the result');
  b.peer.send({ type: 'requestSeat', seat: 4 });
  const asked = await host.room(r => (r.seatRequests?.length ?? 0) === 1);
  host.send({ type: 'resolveSeatRequest', requestId: asked.seatRequests![0].id, approve: true });
  const sat = await b.peer.room(r => player(r, b.id).seat === 4);
  assert.equal(player(sat, b.id).net, bNet, 're-seat keeps the result');
  b.peer.send({ type: 'leave' });
  await host.room(r => r.players.length === 1);
  const back = await app.connect('b:s1');
  back.send({ type: 'join', code, nickname: 'B' });
  const rejoined = await back.next('joined') as Joined;
  assert.equal(rejoined.playerId, b.id);
  assert.equal(player(rejoined.room, b.id).net, bNet, 'kept balance and paid-in return together');
  assert.equal(player(rejoined.room, b.id).paidIn, 1000);
});

test('a chip reset starts a new game: paid-in restarts at the buy-in and everyone is back to zero', async t => {
  const app = await setup(t);
  const { host, hostId, guests: [b] } = await table(app);
  await rebuy(host, b.peer, b.id, 400);
  host.send({ type: 'startHand', previousHandId: null });
  const during = await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  const actor = during.holdem!.actorId!;
  (actor === hostId ? host : b.peer).send({ type: 'act', handId: during.holdem!.id, revision: during.holdem!.revision, action: 'fold' });
  const done = await host.room(r => r.holdem?.street === 'complete');
  host.clear();
  host.send({ type: 'resetChips', handId: done.holdem!.id });
  const reset = await host.room(r => !r.holdem);
  assert.deepEqual(paid(reset), { A: 1000, B: 1000 });
  assert.deepEqual(nets(reset), { A: 0, B: 0 });
});

test('paid-in survives a restart; a checkpoint from before this field shows "unknown" instead of a guess', async t => {
  const store = memoryStore();
  const first = await setup(t, { store });
  const { host, guests: [b] } = await table(first);
  await rebuy(host, b.peer, b.id, 250);
  await sleep(20);
  await first.close();
  const saved = structuredClone(store.saved!);
  const app = await setup(t, { store: memoryStore(structuredClone(saved)) });
  const restored = (await reconnect(app, 'b:s1')).joined.room;
  assert.equal(player(restored, b.id).paidIn, 1250);
  assert.equal(player(restored, b.id).net, 0);
  await app.close();

  // Older checkpoint: no paidIn anywhere (members and kept balances).
  const legacy = structuredClone(saved);
  for (const p of legacy.rooms[0].players) delete (p as { paidIn?: number }).paidIn;
  const old = await setup(t, { store: memoryStore(legacy) });
  const a = await reconnect(old, 'a:s1');
  const view = a.joined.room;
  assert.deepEqual(paid(view), { A: null, B: null });
  assert.deepEqual(nets(view), { A: null, B: null }, 'not reconstructed from a capped log or guessed');
  // A newcomer in the same room is known from its own buy-in.
  const c = await old.connect('c:s1');
  c.send({ type: 'join', code: view.code, nickname: 'C' });
  const cj = await c.next('joined') as Joined;
  assert.equal(player(cj.room, cj.playerId).paidIn, 1000);
  assert.equal(player(cj.room, cj.playerId).net, 0);
  assert.equal(player(cj.room, b.id).net, null);
});

test('invalid saved paid-in values are dropped, not trusted', async t => {
  const store = memoryStore();
  const first = await setup(t, { store });
  const { guests: [b] } = await table(first);
  await sleep(20);
  await first.close();
  const saved = structuredClone(store.saved!);
  (saved.rooms[0].players.find(p => p.id === b.id) as { paidIn?: unknown }).paidIn = -5;
  const app = await setup(t, { store: memoryStore(saved) });
  const view = (await reconnect(app, 'b:s1')).joined.room;
  assert.equal(player(view, b.id).paidIn, null);
  assert.equal(player(view, b.id).net, null);
});
