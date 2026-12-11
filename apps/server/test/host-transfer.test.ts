// 7-3 manual host transfer (approved policy): only the host, only to another connected, seated player, no acceptance
// step, effective at once in the lobby and during a hand. Only room.hostId changes: the hand (turn, deadline, bets,
// pot, cards), seats, chips and pending seat/chip requests are untouched. Saved like any host change (reconnect and
// server restart keep it); the automatic succession is unchanged.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LobbyRoom } from '@boardgame/shared';
import { memoryStore, player, reconnect, setup, sleep, table, type ErrorMessage, type Peer } from './support/seat-harness.ts';

const guests = [['b:s1', 'B', 3], ['c:s1', 'C', 6]] as Array<[string, string, number]>;
const transfer = (peer: Peer, playerId: string) => peer.send({ type: 'transferHost', playerId });
const NOT_HOST = '방장만 방장을 넘길 수 있어요.';
const BAD_TARGET = '접속 중인 다른 착석 플레이어에게만 방장을 넘길 수 있어요.';
/** Everything the transfer must not touch, as one viewer sees it. */
// `serverNow` is the server's clock stamp on every snapshot (not game state); the deadline itself is compared.
const gameState = (r: LobbyRoom) => ({ holdem: r.holdem ? { ...r.holdem, serverNow: 0 } : null, handSeats: r.handSeats ?? null, nextHandAt: r.nextHandAt ?? null, seatRequests: r.seatRequests ?? [],
  players: r.players.map(p => ({ id: p.id, seat: p.seat, stack: p.stack, connected: p.connected, standingUp: p.standingUp, pendingChips: p.pendingChips })) });

test('lobby: the host hands over at once; the old host loses host actions, the new one gets them; a pending seat request stays', async t => {
  const events: Array<Record<string, unknown>> = [];
  const app = await setup(t, { seatEvents: e => events.push(e) });
  const { host, hostId, code, guests: [b] } = await table(app, guests.slice(0, 1));
  // A spectator asks for a seat before the transfer.
  const d = await app.connect('d:s1');
  d.send({ type: 'join', code, nickname: 'D' });
  const dId = ((await d.next('joined')) as { playerId: string }).playerId;
  d.send({ type: 'requestSeat', seat: 5 });
  const pending = await host.room(r => r.seatRequests?.some(q => q.playerId === dId) ?? false);
  assert.equal(pending.hostTransfer, true, 'the server announces the feature');
  const before = gameState(pending);

  transfer(host, b.id);
  const after = await b.peer.room(r => r.hostId === b.id);
  assert.deepEqual(gameState(after), before, 'seats, chips and the pending request are unchanged');
  assert.equal((await host.room(r => r.hostId === b.id)).hostId, b.id, 'everyone sees the new host');

  // The old host's host-only actions are refused at once; the new host decides the request made before the transfer.
  host.send({ type: 'resolveSeatRequest', requestId: pending.seatRequests![0].id, approve: true });
  assert.match((await host.error()).message, /방장만/);
  host.send({ type: 'updateSettings', settings: pending.settings, expectedRevision: pending.settingsRevision });
  assert.match((await host.error()).message, /방장만/);
  b.peer.send({ type: 'resolveSeatRequest', requestId: pending.seatRequests![0].id, approve: true });
  assert.equal(player(await d.room(r => player(r, dId).seat === 5), dId).seat, 5);
  // Diagnostics: one event, refs only (no nickname, ids or room code).
  const logged = events.filter(e => e.event === 'host_transferred');
  assert.equal(logged.length, 1);
  assert.ok(!JSON.stringify(logged).includes(code) && !JSON.stringify(logged).includes(hostId) && !JSON.stringify(logged).includes('"B"'));
  assert.equal(logged[0].inHand, false);
});

test('during a hand (and with an all-in): hand, turn deadline, bets, pot and seats are exactly as before; play goes on', async t => {
  const app = await setup(t);
  const { host, hostId, guests: [b, c] } = await table(app, guests);
  host.send({ type: 'startHand', previousHandId: null });
  let room = await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  const peers: Record<string, Peer> = { [hostId]: host, [b.id]: b.peer, [c.id]: c.peer };
  // First actor goes all-in, so the transfer happens with an all-in on the table.
  const first = room.holdem!.actorId!;
  peers[first].send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action: 'allIn' });
  room = await c.peer.room(r => r.holdem!.players.some(p => p.id === first && p.allIn));
  await sleep(30);
  c.peer.clear();
  const before = gameState(room);
  assert.ok(room.holdem!.players.some(p => p.allIn) && room.holdem!.street !== 'complete', 'an all-in is on the table, hand running');
  assert.equal(typeof room.holdem!.deadline, 'number', 'a turn clock is running');

  transfer(host, c.id);
  const after = await c.peer.room(r => r.hostId === c.id);
  assert.deepEqual(gameState(after), before, 'nothing in the hand or the seats moved');
  // Play continues with the same hand and revision.
  const actor = after.holdem!.actorId!;
  peers[actor].send({ type: 'act', handId: after.holdem!.id, revision: after.holdem!.revision, action: 'fold' });
  const next = await c.peer.room(r => r.holdem!.revision > after.holdem!.revision);
  assert.equal(next.holdem!.id, after.holdem!.id);
  assert.equal(next.hostId, c.id);
});

test('refused (nothing changes): not the host, self, unknown, spectator, standing up, disconnected or departed target; malformed', async t => {
  const app = await setup(t);
  const { host, hostId, code, guests: [b, c] } = await table(app, guests);
  const refused = async (peer: Peer, playerId: string, message: string) => {
    transfer(peer, playerId);
    assert.equal((await peer.error() as ErrorMessage).message, message);
  };
  await refused(b.peer, c.id, NOT_HOST);                     // a non-host
  await refused(host, hostId, BAD_TARGET);                   // self
  await refused(host, '00000000-0000-4000-8000-000000000000', BAD_TARGET); // not in the room
  const s = await app.connect('s:s1');                       // an unseated spectator
  s.send({ type: 'join', code, nickname: 'S' });
  const sId = ((await s.next('joined')) as { playerId: string }).playerId;
  await refused(host, sId, BAD_TARGET);
  // Standing up during a hand: still in the seat until the hand ends, but leaving it.
  host.send({ type: 'startHand', previousHandId: null });
  await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  b.peer.send({ type: 'standUp' });
  await host.room(r => player(r, b.id).standingUp === true);
  await refused(host, b.id, BAD_TARGET);
  // Disconnected (seat held) and departed targets.
  c.peer.socket.close();
  await host.room(r => player(r, c.id).connected === false);
  await refused(host, c.id, BAD_TARGET);
  s.send({ type: 'leave' });
  await host.room(r => !r.players.some(p => p.id === sId));
  await refused(host, sId, BAD_TARGET);
  host.send({ type: 'transferHost' });
  assert.equal((await host.error() as ErrorMessage).code, 'INVALID_REQUEST');
  await sleep(30);
  assert.equal(host.latest()?.hostId ?? hostId, hostId);
  for (const p of [host]) { p.send({ type: 'ping', id: 1 }); await p.next('pong'); }
});

test('a repeated request: the first one transfers, the second is refused because the sender is no longer host', async t => {
  const app = await setup(t);
  const { host, guests: [b, c] } = await table(app, guests);
  transfer(host, b.id); transfer(host, c.id);
  await b.peer.room(r => r.hostId === b.id);
  assert.equal((await host.error()).message, NOT_HOST);
  await sleep(30);
  b.peer.send({ type: 'ping', id: 2 }); await b.peer.next('pong');
  const last = b.peer.latest();
  assert.equal(last?.hostId ?? b.id, b.id, 'still the first target');
});

test('the new host stays host after reconnects and a server restart; automatic succession is unchanged afterwards', async t => {
  const store = memoryStore();
  const first = await setup(t, { store });
  const { host, hostId, guests: [b] } = await table(first, guests.slice(0, 1));
  transfer(host, b.id);
  await host.room(r => r.hostId === b.id);
  // Reconnect of both (same server): roles kept.
  b.peer.socket.close(); host.socket.close();
  assert.equal((await reconnect(first, 'b:s1')).joined.room.hostId, b.id);
  assert.equal((await reconnect(first, 'a:s1')).joined.room.hostId, b.id);
  await sleep(30);
  await first.close();
  assert.equal(store.saved!.rooms[0].hostId, b.id, 'saved with the room');
  const app = await setup(t, { store: memoryStore(structuredClone(store.saved!)) });
  const a2 = await reconnect(app, 'a:s1'), b2 = await reconnect(app, 'b:s1');
  assert.equal(a2.joined.room.hostId, b.id);
  assert.equal(b2.joined.room.hostId, b.id);
  // The new host leaves: the existing automatic rule (first connected member) gives the role back to A.
  b2.peer.send({ type: 'leave' });
  assert.equal((await a2.peer.room(r => !r.players.some(p => p.id === b.id))).hostId, hostId);
});

test('checkpoint save failure during a transfer: existing fatal policy (stop once), nothing sent, A stays host in the saved state', async t => {
  let broken = false, fatal = 0;
  const errors: unknown[] = [];
  const store = { ...memoryStore(), save(v: Parameters<ReturnType<typeof memoryStore>['save']>[0]) { if (broken) throw new Error('disk full'); this.saved = structuredClone(v); } };
  const first = await setup(t, { store, onFatal: () => { fatal++; }, roomError: e => errors.push(e) });
  const { host, hostId, code, guests: [b, c] } = await table(first, guests);
  // A hand is running; a spectator's seat request and a seated player's chip request wait for the host.
  host.send({ type: 'startHand', previousHandId: null });
  await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  const d = await first.connect('d:s1');
  d.send({ type: 'join', code, nickname: 'D' });
  const dId = ((await d.next('joined')) as { playerId: string }).playerId;
  d.send({ type: 'requestSeat', seat: 8 });
  b.peer.send({ type: 'requestRebuy', amount: 500 });
  const waiting = await host.room(r => (r.seatRequests?.some(q => q.playerId === dId) ?? false) && (r.rebuyRequests?.some(q => q.playerId === b.id) ?? false));
  await sleep(30);
  const savedBefore = structuredClone(store.saved!);
  assert.equal(savedBefore.rooms[0].hostId, hostId);
  const peers = [host, b.peer, c.peer, d];
  peers.forEach(p => p.clear());

  broken = true;
  transfer(host, b.id);
  const end = Date.now() + 2000;
  while (fatal === 0 && Date.now() < end) await sleep(5);
  await sleep(50);
  assert.equal(fatal, 1, 'onFatal once (existing storage-failure policy)');
  assert.equal(first.lobby.healthy(), false, 'lobby stopped');
  assert.deepEqual(errors, [], 'not handled as a recoverable room error');
  // No client ever saw B as host: no snapshot at all went out after the failed save.
  for (const p of peers) assert.equal(p.queue.some(m => (m.type === 'room' || m.type === 'joined') && m.room.hostId === b.id), false);
  assert.equal(peers.some(p => p.queue.some(m => m.type === 'room')), false, 'no broadcast after the failed save');
  // The durable state is exactly the last good one: A is host; requests, hand (turn deadline, bets, pot), seats and chips unchanged.
  assert.deepEqual(store.saved, savedBefore);

  // Restart from that state: A is still host and still decides the waiting requests; B has no host rights.
  await first.close();
  broken = false;
  const app = await setup(t, { store: memoryStore(structuredClone(savedBefore)) });
  const a2 = await reconnect(app, 'a:s1'), b2 = await reconnect(app, 'b:s1');
  const room = a2.joined.room;
  assert.equal(room.hostId, hostId);
  assert.equal(b2.joined.room.hostId, hostId);
  assert.deepEqual(room.seatRequests?.map(q => q.playerId), [dId]);
  assert.ok(room.rebuyRequests?.some(q => q.playerId === b.id), 'chip request kept');
  assert.equal(room.holdem!.id, waiting.holdem!.id);
  assert.deepEqual(room.holdem!.players.map(p => [p.id, p.stack, p.roundBet]), waiting.holdem!.players.map(p => [p.id, p.stack, p.roundBet]));
  assert.deepEqual(room.players.map(p => [p.id, p.seat, p.stack]).filter(([id]) => id !== dId), waiting.players.map(p => [p.id, p.seat, p.stack]).filter(([id]) => id !== dId));
  b2.peer.send({ type: 'resolveSeatRequest', requestId: room.seatRequests![0].id, approve: true });
  assert.match((await b2.peer.error() as ErrorMessage).message, /방장만/);
  transfer(b2.peer, b.id);
  assert.equal((await b2.peer.error() as ErrorMessage).message, NOT_HOST);
});
