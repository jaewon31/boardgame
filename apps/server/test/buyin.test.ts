import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dropOrphanRebuys, resolveRebuyRequest, type RebuyRoom } from '../src/rebuy.ts';
import { memoryStore, player, reconnect, seatOf, setup, sleep, table, total, type Joined, type App, type Peer } from './support/seat-harness.ts';

// FT-FEAT-008 follow-up: seat + buy-in in one request. The server keeps seat and rebuy approval apart;
// the buy-in is an ordinary rebuy attached to the seat request and is granted only with the seat.

async function guest(app: App, code: string, token: string, nickname: string) {
  const peer = await app.connect(token);
  peer.send({ type: 'join', code, nickname });
  const joined = await peer.next('joined') as Joined;
  return { peer, id: joined.playerId };
}
const sum = (room: { players: Array<{ stack?: number; pendingChips?: number }> }) => room.players.reduce((t, p) => t + (p.stack ?? 0) + (p.pendingChips ?? 0), 0);
async function askRoom(host: Peer, peer: Peer, id: string, seat: number, extraChips?: number) {
  peer.send({ type: 'requestSeat', seat, ...(extraChips !== undefined ? { extraChips } : {}) });
  const room = await host.room(r => r.seatRequests?.some(q => q.playerId === id) ?? false);
  return { room, request: room.seatRequests!.find(q => q.playerId === id)! };
}
const ask = async (host: Peer, peer: Peer, id: string, seat: number, extraChips?: number) => (await askRoom(host, peer, id, seat, extraChips)).request;

test('one request, one host screen: the seat request carries the buy-in; approval seats and grants once', async t => {
  const app = await setup(t);
  const { host, code } = await table(app, []);
  const b = await guest(app, code, 'b:s1', 'B');
  const { request, room: hostView } = await askRoom(host, b.peer, b.id, 3, 500);
  assert.equal(request.extraChips, 500, 'the host sees the buy-in on the seat request');
  assert.deepEqual(hostView.rebuyRequests, [], 'not listed again as a separate rebuy');
  assert.equal(player(hostView, b.id).stack, 1000, 'nothing granted before approval');
  host.send({ type: 'resolveSeatRequest', requestId: request.id, approve: true });
  const seated = await b.peer.room(r => seatOf(r, b.id) === 3 && player(r, b.id).stack === 1500);
  assert.equal(player(seated, b.id).paidIn, 1500, 'buy-in above the starting chips is counted as paid-in');
  assert.equal(player(seated, b.id).net, 0);
  assert.equal(seated.rebuyNotice?.approved, true);
  // Second tap on the same decision: refused, nothing more granted.
  host.send({ type: 'resolveSeatRequest', requestId: request.id, approve: true });
  assert.equal((await host.error()).code, 'SEAT_REQUEST_INVALID');
  await sleep(50);
  const again = (await reconnect(app, 'b:s1')).joined.room;
  assert.equal(player(again, b.id).stack, 1500);
  assert.equal(sum(again), 2500, 'room chips = starting chips + one grant');
});

test('rejected or cancelled seat requests never grant the attached buy-in', async t => {
  const app = await setup(t);
  const { host, code } = await table(app, []);
  const b = await guest(app, code, 'b:s1', 'B');
  const first = await ask(host, b.peer, b.id, 2, 400);
  host.send({ type: 'resolveSeatRequest', requestId: first.id, approve: false });
  const rejected = await b.peer.room(r => r.seatNotice?.approved === false);
  assert.equal(seatOf(rejected, b.id), null);
  assert.equal(player(rejected, b.id).stack, 1000);
  assert.equal(player(rejected, b.id).pendingChips, 0);
  assert.equal(rejected.rebuyNotice?.approved, false, 'the buy-in is reported as not added');
  const second = await ask(host, b.peer, b.id, 2, 300);
  b.peer.send({ type: 'cancelSeatRequest' });
  const cancelled = await host.room(r => (r.seatRequests?.length ?? 0) === 0);
  assert.equal(player(cancelled, b.id).stack, 1000);
  host.send({ type: 'resolveSeatRequest', requestId: second.id, approve: true });
  assert.equal((await host.error()).code, 'SEAT_REQUEST_INVALID');
  // The dropped buy-in does not block a later plain rebuy request.
  b.peer.send({ type: 'requestRebuy', amount: 100 });
  const later = await host.room(r => (r.rebuyRequests?.length ?? 0) === 1);
  assert.equal(later.rebuyRequests![0].amount, 100);
});

test('the buy-in is checked before anything changes: over the limit, a pending rebuy or a full table leave no request and no chips', async t => {
  const app = await setup(t);
  const { host, code } = await table(app, []);
  const b = await guest(app, code, 'b:s1', 'B');
  b.peer.send({ type: 'requestSeat', seat: 4, extraChips: 1001 }); // default limit = starting chips (1000)
  assert.equal((await b.peer.error()).code, 'REBUY_REQUEST_INVALID');
  for (const bad of [0, -1, 1.5]) { b.peer.send({ type: 'requestSeat', seat: 4, extraChips: bad }); assert.equal((await b.peer.error()).code, 'REBUY_REQUEST_INVALID', String(bad)); }
  b.peer.send({ type: 'requestSeat', seat: 4, extraChips: '50' });
  assert.equal((await b.peer.error()).code, 'INVALID_REQUEST');
  b.peer.send({ type: 'requestRebuy', amount: 200 });
  await host.room(r => (r.rebuyRequests?.length ?? 0) === 1);
  b.peer.send({ type: 'requestSeat', seat: 4, extraChips: 100 });
  assert.equal((await b.peer.error()).code, 'REBUY_REQUEST_INVALID', 'one pending chip request at a time');
  const state = (await reconnect(app, 'a:s1')).joined.room;
  assert.equal(state.seatRequests!.length, 0, 'no seat request was left behind');
  assert.equal(player(state, b.id).stack, 1000);
  // Full table (capacity 2: host seated + one pending request): a third player cannot queue a buy-in.
  const app2 = await setup(t);
  const h2 = await app2.connect('a:s1');
  h2.send({ type: 'create', nickname: 'A', game: 'holdem', maxPlayers: 2 });
  const created = await h2.next('joined') as Joined;
  h2.send({ type: 'requestSeat', seat: 0 });
  await h2.room(r => seatOf(r, created.playerId) === 0);
  const c = await guest(app2, created.room.code, 'c:s1', 'C');
  await ask(h2, c.peer, c.id, 1, 200);
  const d = await guest(app2, created.room.code, 'd:s1', 'D');
  d.peer.send({ type: 'requestSeat', seat: 5, extraChips: 300 });
  assert.equal((await d.peer.error()).code, 'SEAT_UNAVAILABLE');
  await sleep(30);
  const view = (await reconnect(app2, 'a:s1')).joined.room;
  assert.equal(view.seatRequests!.length, 1);
  assert.equal(player(view, d.id).stack, 1000);
  assert.ok(!view.seatRequests!.some(r => r.playerId === d.id));
});

test('host seat + buy-in is immediate; an invalid host buy-in leaves the host unseated', async t => {
  const app = await setup(t);
  const host = await app.connect('a:s1');
  host.send({ type: 'create', nickname: 'A', game: 'holdem' });
  const created = await host.next('joined') as Joined;
  host.send({ type: 'requestSeat', seat: 2, extraChips: 5000 });
  assert.equal((await host.error()).code, 'REBUY_REQUEST_INVALID');
  const { peer: host2, joined } = await reconnect(app, 'a:s1');
  assert.equal(seatOf(joined.room, created.playerId), null, 'refused buy-in: host not seated');
  assert.equal(player(joined.room, created.playerId).stack, 1000);
  host2.send({ type: 'requestSeat', seat: 2, extraChips: 250 });
  const seated = await host2.room(r => seatOf(r, created.playerId) === 2);
  assert.equal(player(seated, created.playerId).stack, 1250);
  assert.equal(player(seated, created.playerId).paidIn, 1250);
  assert.deepEqual(seated.seatRequests, []);
});

test('re-seat with kept chips, with or without more; approval mid-hand adds chips but deals only from the next hand', async t => {
  const app = await setup(t);
  const { host, hostId, guests: [b, c] } = await table(app, [['b:s1', 'B', 1], ['c:s1', 'C', 2]]);
  c.peer.send({ type: 'standUp' });
  await host.room(r => seatOf(r, c.id) === null);
  host.send({ type: 'startHand', previousHandId: null });
  const running = await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  const before = total(running);
  const request = await ask(host, c.peer, c.id, 6, 600);
  assert.equal(request.kind, 'resit');
  assert.equal(request.extraChips, 600);
  host.send({ type: 'resolveSeatRequest', requestId: request.id, approve: true });
  const during = await c.peer.room(r => seatOf(r, c.id) === 6);
  assert.equal(during.holdem!.id, running.holdem!.id);
  assert.ok(!during.holdem!.players.some(p => p.id === c.id), 'not dealt into the running hand');
  assert.equal(player(during, c.id).stack, 1600, 'not in the hand, so the chips are added at once');
  assert.equal(total(during), before + 600, 'exactly one grant');
  void hostId; void b;
});

test('re-seat with the kept chips only: no buy-in on the request, no chips granted', async t => {
  const app = await setup(t);
  const { host, guests: [b] } = await table(app);
  b.peer.send({ type: 'standUp' });
  await host.room(r => seatOf(r, b.id) === null);
  const request = await ask(host, b.peer, b.id, 5);
  assert.equal(request.kind, 'resit');
  assert.equal(request.extraChips, undefined);
  host.send({ type: 'resolveSeatRequest', requestId: request.id, approve: true });
  const back = await b.peer.room(r => seatOf(r, b.id) === 5);
  assert.equal(player(back, b.id).stack, 1000);
  assert.equal(player(back, b.id).paidIn, 1000);
});

test('a buy-in is decided only through its seat request and is dropped when the requester leaves', async t => {
  const app = await setup(t);
  const { host, code } = await table(app, []);
  const b = await guest(app, code, 'b:s1', 'B');
  const request = await ask(host, b.peer, b.id, 5, 700);
  // There is no separate rebuy row; an id-guess at the rebuy path cannot grant it.
  const room = { hostId: 'h', players: [{ id: 'h', nickname: 'H', stack: 1000 }, { id: 'g', nickname: 'G', stack: 1000 }],
    rebuyRequests: [{ id: 'r1', playerId: 'g', amount: 700, requestedAt: 1, seatRequestId: 's1' }], rebuyLog: [], rebuySeen: [] } as RebuyRoom;
  const direct = resolveRebuyRequest(room, room.players[0], 'r1', true, () => false);
  assert.equal(direct.ok, false);
  assert.equal(room.players[1].stack, 1000);
  dropOrphanRebuys(room, new Set());
  assert.deepEqual(room.rebuyRequests, []);
  assert.equal(room.players[1].rebuyNotice?.approved, false);
  assert.equal(room.players[1].stack, 1000);
  b.peer.send({ type: 'leave' });
  await host.room(r => r.players.length === 1);
  host.send({ type: 'resolveSeatRequest', requestId: request.id, approve: true });
  assert.equal((await host.error()).code, 'SEAT_REQUEST_INVALID');
  const back = await app.connect('b:s1');
  back.send({ type: 'join', code, nickname: 'B' });
  const rejoined = await back.next('joined') as Joined;
  assert.equal(player(rejoined.room, b.id).stack, 1000, 'kept balance has no granted buy-in');
  assert.equal(player(rejoined.room, b.id).pendingChips, 0);
});

test('a pending seat + buy-in survives a restart and is still granted once; an orphaned buy-in is dropped', async t => {
  const store = memoryStore();
  const first = await setup(t, { store });
  const { host, code } = await table(first, []);
  const b = await guest(first, code, 'b:s1', 'B');
  await ask(host, b.peer, b.id, 3, 300);
  await sleep(20);
  await first.close();
  const saved = structuredClone(store.saved!);
  assert.equal(saved.rooms[0].rebuyRequests?.[0]?.seatRequestId, saved.rooms[0].seatRequests?.[0]?.id);

  const orphaned = structuredClone(saved);
  orphaned.rooms[0].seatRequests = [];
  const lost = await setup(t, { store: memoryStore(orphaned) });
  const ah = await reconnect(lost, 'a:s1');
  assert.deepEqual(ah.joined.room.rebuyRequests, [], 'buy-in without its seat request is not kept');
  assert.equal(player(ah.joined.room, b.id).stack, 1000);
  await lost.close();

  const app = await setup(t, { store: memoryStore(saved) });
  const a2 = await reconnect(app, 'a:s1');
  const request = a2.joined.room.seatRequests![0];
  assert.equal(request.extraChips, 300);
  a2.peer.send({ type: 'resolveSeatRequest', requestId: request.id, approve: true });
  const done = await a2.peer.room(r => seatOf(r, b.id) === 3);
  assert.equal(player(done, b.id).stack, 1300);
  a2.peer.send({ type: 'resolveSeatRequest', requestId: request.id, approve: true });
  assert.equal((await a2.peer.error()).code, 'SEAT_REQUEST_INVALID');
  await sleep(30);
  const after = (await reconnect(app, 'b:s1')).joined.room;
  assert.equal(player(after, b.id).stack, 1300, 'granted once');
});
