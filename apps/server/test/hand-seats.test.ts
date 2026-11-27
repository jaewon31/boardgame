import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LobbyRoom } from '@boardgame/shared';
import { memoryStore, player, reconnect, setup, sleep, table, type Peer } from './support/seat-harness.ts';

// FT-FEAT-008 follow-up: players dealt into the running hand stay identifiable (seat, status, bets)
// until it ends, separately from the room's current seats. Display data only: no rule changes.

const three = [['b:s1', 'B', 4], ['c:s1', 'C', 7]] as Array<[string, string, number]>;
const handPlayer = (room: LobbyRoom, id: string) => room.holdem!.players.find(p => p.id === id);
async function actAs(peers: Record<string, Peer>, room: LobbyRoom, action: string) {
  const actor = room.holdem!.actorId!;
  peers[actor].send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action });
}

test('a player who leaves mid-hand keeps nickname, hand seat, fold state and bets in the hand view until it ends', async t => {
  const app = await setup(t, { nextHandMs: 300 });
  const { host, hostId, guests: [b, c] } = await table(app, three);
  host.send({ type: 'startHand', previousHandId: null });
  const start = await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  assert.deepEqual(start.handSeats, { [hostId]: 0, [b.id]: 4, [c.id]: 7 });
  const peers = { [hostId]: host, [b.id]: b.peer, [c.id]: c.peer };
  // Let C put chips in first if C acts first; then C leaves explicitly.
  let before = start;
  if (start.holdem!.actorId === c.id) { actAs(peers, start, 'call'); before = await host.room(r => r.holdem!.revision > start.holdem!.revision); }
  const cBet = handPlayer(before, c.id)!.totalBet;
  c.peer.send({ type: 'leave' });
  const after = await host.room(r => !r.players.some(p => p.id === c.id));
  assert.equal(after.handSeats![c.id], 7, 'hand seat kept although the room seat is free');
  assert.equal(after.players.find(p => p.seat === 7), undefined, 'room seat state is separate');
  const left = handPlayer(after, c.id)!;
  assert.equal(left.nickname, 'C');
  assert.equal(left.folded, true, 'existing rule: leaving folds a live hand');
  assert.equal(left.totalBet, cBet, 'pot contribution stays visible');
  assert.equal(after.holdem!.pot >= cBet, true, 'its bets stay in the pot');
  // Finish the hand; the next hand no longer lists the departed player.
  let done = after;
  while (done.holdem && done.holdem.street !== 'complete') {
    const rev = done.holdem.revision;
    actAs(peers, done, 'fold');
    done = await host.room(r => !r.holdem || r.holdem.revision > rev);
  }
  assert.equal(done.handSeats![c.id], 7, 'still shown with the result of its hand');
  const next = await host.room(r => !!r.holdem && r.holdem.id !== done.holdem!.id);
  assert.equal(next.handSeats![c.id], undefined, 'cleared with the next hand');
  assert.ok(!next.holdem!.players.some(p => p.id === c.id));
});

test('all-in then leave: still eligible, seat and status kept, chips conserved through settlement', async t => {
  const app = await setup(t);
  const { host, hostId, guests: [b, c] } = await table(app, three);
  host.send({ type: 'startHand', previousHandId: null });
  let room = await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  const peers = { [hostId]: host, [b.id]: b.peer, [c.id]: c.peer };
  // C goes all-in on its first turn; everyone else folds before or after.
  for (let guard = 0; guard < 12 && !handPlayer(room, c.id)!.allIn; guard++) {
    const actor = room.holdem!.actorId;
    if (!actor) break;
    actAs(peers, room, actor === c.id ? 'allIn' : 'call');
    const rev = room.holdem!.revision;
    room = await host.room(r => !r.holdem || r.holdem.revision > rev);
  }
  assert.equal(handPlayer(room, c.id)!.allIn, true);
  c.peer.send({ type: 'leave' });
  room = await host.room(r => !r.players.some(p => p.id === c.id));
  const left = handPlayer(room, c.id)!;
  assert.equal(left.folded, false, 'existing rule: an all-in hand stays eligible after leaving');
  assert.equal(left.allIn, true);
  assert.equal(room.handSeats![c.id], 7);
  for (let guard = 0; guard < 30; guard++) {
    if (!room.holdem || room.holdem.street === 'complete') break;
    if (room.holdem.actorId) actAs(peers, room, 'check');
    room = await host.room(() => true, 1000).catch(() => room);
    await sleep(20);
  }
  const done = await host.room(r => r.holdem?.street === 'complete', 4000).catch(() => room);
  assert.equal(done.holdem!.street, 'complete');
  assert.equal(done.handSeats![c.id], 7);
  // Room members + C's kept balance (ledger) = 3000: C rejoins to see it.
  const back = await app.connect('c:s1');
  back.send({ type: 'join', code: done.code, nickname: 'C' });
  const rejoined = (await back.next('joined') as { room: LobbyRoom }).room;
  const cStack = player(rejoined, c.id).stack!;
  const won = done.holdem!.payouts.filter(p => p.playerId === c.id).reduce((s, p) => s + p.amount, 0);
  assert.equal(cStack, handPlayer(done, c.id)!.stack, 'kept balance = settled hand stack (payout included)');
  assert.ok(won >= 0);
  assert.equal(rejoined.players.reduce((s, p) => s + (p.stack ?? 0), 0), 3000, 'no chip created or lost');
});

test('disconnect and stand-up mid-hand keep the member and its seat; hand seats survive a restart', async t => {
  const store = memoryStore();
  const first = await setup(t, { store });
  const { host, hostId, guests: [b, c] } = await table(first, three);
  host.send({ type: 'startHand', previousHandId: null });
  await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  b.peer.send({ type: 'standUp' });
  c.peer.socket.close();
  const view = await host.room(r => player(r, b.id).standingUp === true && player(r, c.id).connected === false);
  assert.equal(player(view, c.id).seat, 7, 'disconnect: seat held');
  assert.equal(player(view, b.id).seat, 4, 'stand-up: seat kept until the hand ends');
  assert.deepEqual(view.handSeats, { [hostId]: 0, [b.id]: 4, [c.id]: 7 });
  await sleep(30);
  await first.close();
  const saved = structuredClone(store.saved!);
  assert.deepEqual(saved.rooms[0].handSeats, { [hostId]: 0, [b.id]: 4, [c.id]: 7 });
  const app = await setup(t, { store: memoryStore(structuredClone(saved)) });
  assert.deepEqual((await reconnect(app, 'a:s1')).joined.room.handSeats, { [hostId]: 0, [b.id]: 4, [c.id]: 7 });
  await app.close();
  // Older checkpoint without hand seats: rebuilt from the seats of members still present.
  const legacy = structuredClone(saved);
  delete (legacy.rooms[0] as { handSeats?: unknown }).handSeats;
  const old = await setup(t, { store: memoryStore(legacy) });
  assert.deepEqual((await reconnect(old, 'a:s1')).joined.room.handSeats, { [hostId]: 0, [b.id]: 4, [c.id]: 7 });
});
