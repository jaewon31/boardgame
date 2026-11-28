import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { Card, HandReview, ServerMessage } from '@boardgame/shared';
import { newDeck } from '../src/holdem/cards.ts';
import { HoldemHand } from '../src/holdem/hand.ts';
import { saveReview } from '../src/holdem/review.ts';
import { RoomClient, type RoomState } from '../../mobile/src/services/RoomClient.ts';
import { memoryStore, setup, sleep, type App, type Joined, type Peer } from './support/seat-harness.ts';

// FT-FEAT-011 review transport (Codex review E) and voluntary-show source (FT-BUG-015).

type Detail = Extract<ServerMessage, { type: 'handReview' }>;
type Rejected = Extract<ServerMessage, { type: 'requestRejected' }>;
const DECK: Card[] = ['2c', '7d', '3c', '8d', '9h', '10s', '11s', '12s', '4h', '13s', '5h', '14s', ...newDeck().filter(c => !['2c', '7d', '3c', '8d', '9h', '10s', '11s', '12s', '4h', '13s', '5h', '14s'].includes(c))];

/** Host + guests seated (capacity 10) and optional spectators; `lazy` = clients that announce reviewIndex. */
async function room(app: App, seated: number, spectators = 0, lazy = true) {
  const host = await app.connect('u0:s1');
  host.send({ type: 'create', nickname: 'P0', game: 'holdem', maxPlayers: 10, ...(lazy ? { reviewIndex: true } : {}) });
  const created = await host.next('joined') as Joined;
  host.send({ type: 'requestSeat', seat: 0 });
  await host.room(r => r.players[0].seat === 0);
  const peers: Array<{ peer: Peer; id: string; token: string }> = [{ peer: host, id: created.playerId, token: 'u0:s1' }];
  for (let i = 1; i < seated + spectators; i++) {
    const token = `u${i}:s1`, peer = await app.connect(token);
    peer.send({ type: 'join', code: created.room.code, nickname: `P${i}`, ...(lazy ? { reviewIndex: true } : {}) });
    const joined = await peer.next('joined') as Joined;
    if (i < seated) {
      peer.send({ type: 'requestSeat', seat: i });
      const pending = await host.room(r => r.seatRequests?.some(q => q.playerId === joined.playerId) ?? false);
      host.send({ type: 'resolveSeatRequest', requestId: pending.seatRequests!.find(q => q.playerId === joined.playerId)!.id, approve: true });
      await peer.room(r => r.players.find(p => p.id === joined.playerId)?.seat === i);
    }
    peers.push({ peer, id: joined.playerId, token });
  }
  return { code: created.room.code, peers };
}
/** Saved reviews of `count` random check/call/raise hands among these player ids (same shape as real play). */
function reviews(ids: string[], count: number, seed = 1) {
  let x = seed; const rand = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  return Array.from({ length: count }, (_, k) => {
    const h = new HoldemHand(ids.map((id, i) => ({ id, nickname: `P${i}`, stack: 1000 })), { dealerIndex: k % ids.length, number: k + 1 });
    for (let g = 0; g < 300 && !h.complete; g++) {
      const id = h.actorId!, l = h.legalFor(id)!, r = rand();
      if (l.canRaise && r < 0.12) h.act(id, 'raise', l.minRaiseTo); else if (!l.canCheck && r < 0.25) h.act(id, 'fold'); else h.act(id, l.canCheck ? 'check' : 'call');
    }
    return saveReview(h);
  }).reverse();
}
function meter(peers: Peer[]) {
  const bytes = new Map<Peer, number>();
  for (const p of peers) { bytes.set(p, 0); p.socket.on('message', d => bytes.set(p, bytes.get(p)! + (d as Buffer).length)); }
  return { reset() { for (const p of peers) bytes.set(p, 0); }, total: () => [...bytes.values()].reduce((a, b) => a + b, 0), of: (p: Peer) => bytes.get(p)! };
}

test('lazy clients get only the review index; legacy clients keep full reviews; details are per viewer and checked', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const lazy = await room(app, 2, 1, true);
  const [host, b, spectator] = lazy.peers;
  host.peer.send({ type: 'startHand', previousHandId: null });
  let r = await host.peer.room(x => !!x.holdem && x.holdem.street !== 'complete');
  host.peer.send({ type: 'act', handId: r.holdem!.id, revision: r.holdem!.revision, action: 'fold' });
  r = await host.peer.room(x => x.holdem?.street === 'complete');
  const handId = r.holdem!.id;
  assert.equal(r.handReviews, undefined, 'no review details in game updates');
  assert.deepEqual(r.handReviewIndex, [{ handId, number: 1, revision: r.holdem!.revision, smallBlind: 10, bigBlind: 20 }]);
  // Details: own cards for the requester only, nothing private for others; no rabbit cards.
  spectator.peer.send({ type: 'rabbitHunt', handId }); await spectator.peer.next('rabbit');
  host.peer.send({ type: 'handReview', handId });
  const mine = (await host.peer.next('handReview') as Detail).review;
  assert.deepEqual(mine.hand.players.find(p => p.id === host.id)!.cards, ['7d', '8d']);
  assert.equal(mine.hand.players.find(p => p.id === b.id)!.cards, null);
  b.peer.clear();
  b.peer.send({ type: 'handReview', handId });
  await b.peer.next('handReview');
  const raw: string[] = []; spectator.peer.socket.on('message', d => raw.push(d.toString()));
  spectator.peer.send({ type: 'handReview', handId });
  await spectator.peer.next('handReview');
  assert.equal(raw.join('').includes('"7d"') || raw.join('').includes('"2c"'), false, 'spectator receives no hole card in the raw frame');
  assert.equal(['"10s"', '"13s"', '"14s"'].some(c => raw.join('').includes(c)), false, 'no rabbit card in a review');
  // Same revision: not modified (no re-send).
  host.peer.send({ type: 'handReview', handId, knownRevision: mine.hand.revision });
  assert.equal((await host.peer.next('handReviewNotModified') as { revision: number }).revision, mine.hand.revision);
  // Unknown / other room's hand, and a non-member socket.
  host.peer.send({ type: 'handReview', handId: 'not-in-this-room' });
  assert.equal((await host.peer.next('requestRejected') as Rejected).reason, 'not_found');
  const stranger = await app.connect('x:s1');
  stranger.send({ type: 'handReview', handId });
  assert.equal((await stranger.error()).code, 'SESSION_EXPIRED');
  // A legacy client (no reviewIndex) in the same room still receives full reviews.
  const legacy = await app.connect('l:s1');
  legacy.send({ type: 'join', code: lazy.code, nickname: 'Legacy' });
  const lj = await legacy.next('joined') as Joined;
  assert.equal(lj.room.handReviewIndex, undefined);
  assert.equal(lj.room.handReviews!.length, 1);
});

test('voluntary show: the index revision changes, details carry the source, and it survives the next hand (FT-BUG-015)', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 300 });
  const { peers: [host, b] } = await room(app, 2, 0, true);
  host.peer.send({ type: 'startHand', previousHandId: null });
  let r = await host.peer.room(x => !!x.holdem && x.holdem.street !== 'complete');
  host.peer.send({ type: 'act', handId: r.holdem!.id, revision: r.holdem!.revision, action: 'fold' });
  r = await host.peer.room(x => x.holdem?.street === 'complete');
  const handId = r.holdem!.id, before = r.handReviewIndex![0].revision;
  host.peer.send({ type: 'showCard', handId, index: 0 });
  host.peer.send({ type: 'showCard', handId, index: 1 });
  r = await b.peer.room(x => (x.handReviewIndex?.[0]?.revision ?? 0) >= before + 2);
  await b.peer.room(x => !!x.holdem && x.holdem.id !== handId, 3000); // next hand: only the saved review remains
  b.peer.send({ type: 'handReview', handId });
  const review = (await b.peer.next('handReview') as Detail).review;
  const a = review.hand.players.find(p => p.id === host.id)!;
  assert.deepEqual([a.cards, a.revealed, a.voluntaryShown, review.revealSourcesKnown], [['7d', '8d'], true, [0, 1], true], 'two shown cards stay marked as voluntary');
});

test('client cache: one request per hand revision, re-open sends nothing, a show refreshes once, room change drops the cache', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const { code, peers: [host] } = await room(app, 2, 0, true);
  let state: RoomState | undefined; const waiters: Array<() => void> = [];
  const wait = async (p: (s: RoomState) => boolean) => { const end = Date.now() + 3000; while (!(state && p(state))) { if (Date.now() > end) throw new Error('timeout ' + p); await new Promise<void>(r => { waiters.push(r); setTimeout(r, 30); }); } return state!; };
  const probe = await app.connect('z:s1'); const endpoint = (probe.socket as unknown as { url: string }).url; probe.socket.terminate();
  const c = new RoomClient(endpoint, s => { state = s; for (const w of waiters.splice(0)) w(); }, { heartbeatMs: 60_000 });
  c.accessToken = async () => 'z:s1';
  t.after(() => c.dispose());
  c.enter({ type: 'join', code, nickname: 'Z' });
  await wait(s => s.status === 'connected');
  host.peer.send({ type: 'startHand', previousHandId: null });
  let r = await host.peer.room(x => !!x.holdem && x.holdem.street !== 'complete');
  host.peer.send({ type: 'act', handId: r.holdem!.id, revision: r.holdem!.revision, action: 'fold' });
  const s1 = await wait(s => s.room?.holdem?.street === 'complete' && !!s.room.handReviewIndex?.length);
  const handId = s1.room!.handReviewIndex![0].handId;
  const sent: string[] = []; const internal = c as unknown as { send(socket: unknown, m: { type: string }): Promise<void> };
  const original = internal.send.bind(c); internal.send = (socket, m) => { sent.push(m.type); return original(socket, m); };
  c.requestReview(handId); c.requestReview(handId);
  await wait(s => !!s.reviewDetails?.[handId]);
  c.requestReview(handId);
  assert.deepEqual(sent.filter(x => x === 'handReview'), ['handReview'], 'same request merged; cached copy reused');
  host.peer.send({ type: 'showCard', handId, index: 0 });
  await wait(s => s.room!.handReviewIndex![0].revision > s.reviewDetails![handId].hand.revision);
  c.requestReview(handId);
  const refreshed = await wait(s => s.reviewDetails![handId].hand.revision === s.room!.handReviewIndex![0].revision);
  assert.deepEqual(refreshed.reviewDetails![handId].hand.players.find(p => p.voluntaryShown)?.shownCards, ['7d', null]);
  assert.equal(sent.filter(x => x === 'handReview').length, 2, 'exactly one refresh after the show');
  c.leave();
  await wait(s => !s.room);
  const other = await app.connect('o:s1');
  other.send({ type: 'create', nickname: 'O', game: 'holdem' });
  const oc = (await other.next('joined') as Joined).room.code;
  c.enter({ type: 'join', code: oc, nickname: 'Z' });
  const moved = await wait(s => s.status === 'connected' && s.room?.code === oc);
  assert.deepEqual(moved.reviewDetails, {}, 'previous room reviews are not kept');
  // A late answer for the previous room is ignored.
  (c as unknown as { update(p: Partial<RoomState>): void });
  const handler = (c as unknown as { socket: WebSocket }).socket;
  handler.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'handReview', review: refreshed.reviewDetails![handId] }) }));
  await sleep(50);
  assert.deepEqual(state!.reviewDetails, {}, 'late response for a hand this room does not list is dropped');
});

test('older checkpoints: reviews without the new fields still list and open (source unknown)', async t => {
  const store = memoryStore();
  const app = await setup(t, { store, deck: () => DECK });
  const { peers: [host, b] } = await room(app, 2, 0, true);
  host.peer.send({ type: 'startHand', previousHandId: null });
  const r = await host.peer.room(x => !!x.holdem && x.holdem.street !== 'complete');
  host.peer.send({ type: 'act', handId: r.holdem!.id, revision: r.holdem!.revision, action: 'fold' });
  await host.peer.room(x => x.holdem?.street === 'complete');
  const saved = structuredClone(store.saved!);
  for (const rv of saved.rooms[0].reviews ?? []) { delete rv.public.revealSourcesKnown; delete rv.public.startingStacks; for (const p of rv.public.hand.players) delete p.voluntaryShown; }
  await app.close();
  const app2 = await setup(t, { store: memoryStore(saved) });
  const peer = await app2.connect('u1:s1');
  peer.send({ type: 'currentRoom', reviewIndex: true });
  const joined = await peer.next('joined') as Joined;
  assert.equal(joined.room.handReviewIndex!.length, 1);
  peer.send({ type: 'handReview', handId: joined.room.handReviewIndex![0].handId });
  const review = (await peer.next('handReview') as Detail).review as HandReview;
  assert.equal(review.revealSourcesKnown, undefined, 'unknown source stays unknown');
  assert.deepEqual(review.hand.players.find(p => p.id === b.id)!.cards, ['2c', '3c'], 'own cards of the requester');
});

// ---------------------------------------------------------------- transport measurement
async function measure(t: TestContext, seated: number, spectators: number, savedReviews: number, lazy: boolean) {
  const store = memoryStore();
  const app = await setup(t, { store, nextHandMs: 150, runoutMs: 5 });
  const r = await room(app, seated, spectators, lazy);
  const ids = r.peers.slice(0, seated).map(p => p.id);
  const saved = structuredClone(store.saved!);
  saved.rooms[0].reviews = reviews(ids, savedReviews);
  await app.close();
  const app2 = await setup(t, { store: memoryStore(saved), nextHandMs: 150, runoutMs: 5 });
  const peers: Peer[] = [];
  for (const p of r.peers) { const peer = await app2.connect(p.token); peer.send({ type: 'currentRoom', ...(lazy ? { reviewIndex: true } : {}) }); await peer.next('joined'); peers.push(peer); }
  const host = peers[0];
  await sleep(50); for (const p of peers) p.clear();
  host.send({ type: 'startHand', previousHandId: null });
  let room0 = await host.room(x => !!x.holdem && x.holdem.street !== 'complete');
  await sleep(50);
  const m = meter(peers);
  const actor = peers[r.peers.findIndex(p => p.id === room0.holdem!.actorId)];
  actor.send({ type: 'act', handId: room0.holdem!.id, revision: room0.holdem!.revision, action: 'call' });
  room0 = await host.room(x => (x.holdem?.revision ?? -1) > room0.holdem!.revision);
  await sleep(80);
  const action = { total: m.total(), host: m.of(host) };
  // Everyone folds to the end; the next hand starts (a new review replaces the oldest).
  m.reset();
  for (let guard = 0; guard < 30 && room0.holdem!.street !== 'complete'; guard++) {
    const who = peers[r.peers.findIndex(p => p.id === room0.holdem!.actorId)];
    who.send({ type: 'act', handId: room0.holdem!.id, revision: room0.holdem!.revision, action: 'fold' });
    const rev = room0.holdem!.revision, id = room0.holdem!.id;
    room0 = await host.room(x => x.holdem?.id === id && (x.holdem.revision > rev || x.holdem.street === 'complete'));
  }
  const handId = room0.holdem!.id;
  const nextRoom = await host.room(x => !!x.holdem && x.holdem.id !== handId, 3000);
  await sleep(80);
  const next = { total: m.total(), host: m.of(host) };
  let open: { first: number; again: number; afterShow: number } | undefined;
  if (lazy) {
    const index = nextRoom.handReviewIndex!;
    m.reset(); host.send({ type: 'handReview', handId: index[0].handId }); const d = await host.next('handReview') as Detail; await sleep(30);
    const first = m.of(host);
    m.reset(); host.send({ type: 'handReview', handId: index[0].handId, knownRevision: d.review.hand.revision }); await host.next('handReviewNotModified'); await sleep(30);
    open = { first, again: m.of(host), afterShow: 0 };
  }
  await app2.close();
  return { action, next, open };
}
test('transport: with 10 saved reviews, a game action no longer grows with review details (4/6/10/20 recipients)', async t => {
  const rows: string[] = [];
  for (const [seated, spectators] of [[4, 0], [6, 0], [10, 0], [10, 10]]) {
    const legacy0 = await measure(t, seated, spectators, 0, false);
    const legacy10 = await measure(t, seated, spectators, 10, false);
    const lazy0 = await measure(t, seated, spectators, 0, true);
    const lazy10 = await measure(t, seated, spectators, 10, true);
    rows.push(`${seated}/${seated + spectators} | action room ${legacy10.action.total} → ${lazy10.action.total} B (0 reviews: ${legacy0.action.total} / ${lazy0.action.total}) | host ${legacy10.action.host} → ${lazy10.action.host} | next hand room ${legacy10.next.total} → ${lazy10.next.total} | open ${lazy10.open!.first} B, reopen ${lazy10.open!.again} B`);
    const perRecipient = (lazy10.action.total - lazy0.action.total) / (seated + spectators);
    assert.ok(perRecipient < 1500, `index only: about ${Math.round(perRecipient)} B more per recipient with 10 reviews`);
    assert.ok(lazy10.action.total < legacy10.action.total / 3, 'action traffic cut');
    assert.ok(lazy10.open!.again < 200, 'reopening the same hand sends only a small not-modified reply');
  }
  console.log('review transport (bytes, legacy → lazy)\n' + rows.join('\n'));
});
