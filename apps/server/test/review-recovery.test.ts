import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { Card, ServerMessage } from '@boardgame/shared';
import { RoomClient, type RoomState } from '../../mobile/src/services/RoomClient.ts';
import { newDeck } from '../src/holdem/cards.ts';
import { setup, sleep, table, type App, type Peer } from './support/seat-harness.ts';

// FT-BUG-016 (Codex final review): a hand review detail whose answer was lost (connection drop,
// timeout) must not leave the panel loading forever; no duplicate or endless retries.

const DECK: Card[] = ['2c', '7d', '3c', '8d', ...newDeck().filter(c => !['2c', '7d', '3c', '8d'].includes(c))];
type Internal = { socket: WebSocket | null; connect(request: unknown): void; currentRoomRequest(): unknown; send(socket: unknown, m: { type: string; handId?: string }): Promise<void> };

async function spectator(app: App, t: TestContext, code: string, timing: ConstructorParameters<typeof RoomClient>[2] = {}) {
  let state: RoomState | undefined; const waiters: Array<() => void> = [];
  const probe = await app.connect('z:s1'); const endpoint = (probe.socket as unknown as { url: string }).url; probe.socket.terminate();
  const c = new RoomClient(endpoint, s => { state = s; for (const w of waiters.splice(0)) w(); }, { heartbeatMs: 60_000, retryMs: 60_000, ...timing });
  c.accessToken = async () => 'z:s1';
  t.after(() => c.dispose());
  const internal = c as unknown as Internal;
  const sent: string[] = [];
  const original = internal.send.bind(c);
  internal.send = (socket, m) => { if (m.type === 'handReview') sent.push(m.handId!); return original(socket, m); };
  /** Drop the next `count` handReview answers; `close` also drops the connection right there. */
  const dropAnswers = (count: number, close: boolean) => {
    const socket = internal.socket!, handler = socket.onmessage!;
    let left = count;
    socket.onmessage = event => {
      if (left > 0 && String((event as MessageEvent).data).startsWith('{"type":"handReview"')) { left--; if (close) socket.close(); return; }
      (handler as (e: MessageEvent) => void).call(socket, event as MessageEvent);
    };
  };
  /** Hold every handReview answer until release() (delivers them in order). */
  const holdAnswers = () => {
    const socket = internal.socket!, handler = socket.onmessage!, held: MessageEvent[] = [];
    let holding = true;
    socket.onmessage = event => {
      if (holding && String((event as MessageEvent).data).startsWith('{"type":"handReview"')) { held.push(event as MessageEvent); return; }
      (handler as (e: MessageEvent) => void).call(socket, event as MessageEvent);
    };
    return { count: () => held.length, releaseOne: () => (handler as (e: MessageEvent) => void).call(socket, held.shift()!), stop: () => { holding = false; } };
  };
  const wait = async (p: (s: RoomState) => boolean, ms = 4000) => { const end = Date.now() + ms; while (!(state && p(state))) { if (Date.now() > end) throw new Error('timeout ' + p); await new Promise<void>(r => { waiters.push(r); setTimeout(r, 30); }); } return state!; };
  c.enter({ type: 'join', code, nickname: 'Z' });
  await wait(s => s.status === 'connected');
  /** Hold outbound handReview requests for one hand (they stay unsent) until flush(). */
  const holdRequest = (handId: string) => {
    const socket = internal.socket!, raw = socket.send.bind(socket), held: string[] = [];
    socket.send = (data: string) => { if (String(data).includes('"type":"handReview"') && String(data).includes(handId)) { held.push(String(data)); return; } raw(data); };
    return { count: () => held.length, flush: () => { socket.send = raw; for (const d of held.splice(0)) raw(d); } };
  };
  return { c, wait, sent, dropAnswers, holdAnswers, holdRequest, back: () => internal.connect(internal.currentRoomRequest()), current: () => state! };
}
/** Host and B play `hands` hands where the first player to act folds; returns the hand ids, newest first. */
async function play(host: Peer, hands: number, guest?: { peer: Peer; id: string }) {
  const ids: string[] = [];
  let previous: string | null = null;
  for (let i = 0; i < hands; i++) {
    if (previous === null) host.send({ type: 'startHand', previousHandId: null });
    const prev = previous;
    const room = await host.room(r => !!r.holdem && r.holdem.street !== 'complete' && r.holdem.id !== prev, 3000);
    (guest && room.holdem!.actorId === guest.id ? guest.peer : host).send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action: 'fold' });
    await host.room(r => r.holdem?.id === room.holdem!.id && r.holdem.street === 'complete');
    ids.unshift(room.holdem!.id); previous = room.holdem!.id;
  }
  return ids;
}
const loaded = (handId: string) => (s: RoomState) => !!s.reviewDetails?.[handId] && s.reviewDetails[handId].hand.revision === s.room!.handReviewIndex!.find(e => e.handId === handId)!.revision;

test('first detail answer lost with the connection: after reconnect it is requested once more and loads', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const { host, code } = await table(app);
  const z = await spectator(app, t, code);
  const [handId] = await play(host, 1);
  await z.wait(s => !!s.room?.handReviewIndex?.length);
  z.dropAnswers(1, true);
  z.c.requestReview(handId);
  await z.wait(s => s.status === 'reconnecting');
  assert.equal(z.current().reviewDetails?.[handId], undefined, 'the lost answer never arrived');
  z.back();
  const s = await z.wait(loaded(handId));
  assert.equal(s.status, 'connected');
  assert.deepEqual(z.sent, [handId, handId], 'one request, one retry after the reconnect');
  z.c.requestReview(handId);
  await sleep(100);
  assert.equal(z.sent.length, 2, 'valid cache: reopening sends nothing');
});

test('revision changes while reconnecting: the retry fetches the new revision', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const { host, code } = await table(app);
  const z = await spectator(app, t, code);
  const [handId] = await play(host, 1);
  await z.wait(s => !!s.room?.handReviewIndex?.length);
  const before = z.current().room!.handReviewIndex![0].revision;
  z.dropAnswers(1, true);
  z.c.requestReview(handId);
  await z.wait(s => s.status === 'reconnecting');
  host.send({ type: 'showCard', handId, index: 0 }); // the index revision moves on while Z is offline
  await host.room(r => (r.holdem?.players.some(p => p.shownCards) ?? false));
  z.back();
  const s = await z.wait(loaded(handId));
  assert.ok(s.reviewDetails![handId].hand.revision > before);
  assert.ok(s.reviewDetails![handId].hand.players.some(p => p.voluntaryShown), 'the newer content');
  assert.equal(z.sent.length, 2);
});

test('lost answer, panel closed before the reconnect: nothing is requested; reopening fetches it', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const { host, code } = await table(app);
  const z = await spectator(app, t, code);
  const [handId] = await play(host, 1);
  await z.wait(s => !!s.room?.handReviewIndex?.length);
  z.dropAnswers(1, true);
  z.c.requestReview(handId);
  await z.wait(s => s.status === 'reconnecting');
  z.c.releaseReview();
  z.back();
  await z.wait(s => s.status === 'connected');
  await sleep(200);
  assert.deepEqual(z.sent, [handId], 'closed panel: no retry');
  z.c.requestReview(handId);
  await z.wait(loaded(handId));
  assert.deepEqual(z.sent, [handId, handId]);
});

test('repeated drops: one retry per reconnect, never more, then it loads', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const { host, code } = await table(app);
  const z = await spectator(app, t, code);
  const [handId] = await play(host, 1);
  await z.wait(s => !!s.room?.handReviewIndex?.length);
  z.dropAnswers(1, true);
  z.c.requestReview(handId);
  await z.wait(s => s.status === 'reconnecting');
  z.back();
  await z.wait(s => s.status === 'connected');
  z.dropAnswers(1, true); // the retry's answer is lost too
  await z.wait(s => s.status === 'reconnecting');
  await sleep(200);
  assert.equal(z.sent.length, 2, 'no retry loop while offline');
  z.back();
  await z.wait(loaded(handId));
  assert.equal(z.sent.length, 3);
});

test('another hand selected while reconnecting: only that hand is fetched', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 150 });
  const { host, code, guests: [b] } = await table(app);
  const z = await spectator(app, t, code);
  const [newest, older] = await play(host, 2, b);
  await z.wait(s => (s.room?.handReviewIndex?.length ?? 0) >= 2);
  z.dropAnswers(1, true);
  z.c.requestReview(newest);
  await z.wait(s => s.status === 'reconnecting');
  z.c.requestReview(older); // offline: not sent, but this is what the panel shows now
  z.back();
  await z.wait(loaded(older));
  await sleep(150);
  assert.deepEqual(z.sent, [newest, older]);
  assert.equal(z.current().reviewDetails?.[newest], undefined, 'the abandoned hand was not fetched');
});

test('no answer at all: the request times out, the panel can retry, a late answer is ignored', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const { host, code } = await table(app);
  const z = await spectator(app, t, code, { commandTimeoutMs: 300 });
  const [handId] = await play(host, 1);
  await z.wait(s => !!s.room?.handReviewIndex?.length);
  z.dropAnswers(1, false);
  z.c.requestReview(handId);
  const failed = await z.wait(s => s.reviewFailed === handId, 2000);
  assert.equal(failed.status, 'connected');
  assert.equal(failed.reviewDetails?.[handId], undefined);
  z.c.requestReview(handId);
  await z.wait(loaded(handId));
  assert.equal(z.current().reviewFailed, null);
  assert.equal(z.sent.length, 2);
});

test('room move and a new game session invalidate earlier requests and their answers', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const { host, code, guests: [b] } = await table(app);
  const z = await spectator(app, t, code);
  const [handId] = await play(host, 1);
  await z.wait(s => !!s.room?.handReviewIndex?.length);
  // New game session (chip reset): the dropped request is forgotten, the open panel asks again.
  z.dropAnswers(1, false);
  z.c.requestReview(handId);
  await sleep(100);
  const session = z.current().room!.chatSession;
  b.peer.send({ type: 'leave' });
  await host.room(r => r.players.length === 2);
  host.send({ type: 'resetChips', handId });
  await z.wait(s => s.room!.chatSession !== session);
  await z.wait(loaded(handId));
  assert.equal(z.sent.length, 2, 'one new request in the new session');
  // Room move: the previous room's wanted hand and pending requests are dropped.
  z.dropAnswers(1, false);
  z.c.requestReview(handId);
  z.c.leave();
  await z.wait(s => !s.room);
  const other = await app.connect('o:s1');
  other.send({ type: 'create', nickname: 'O', game: 'holdem' });
  const oc = (await other.next('joined') as Extract<ServerMessage, { type: 'joined' }>).room.code;
  z.c.enter({ type: 'join', code: oc, nickname: 'Z' });
  const moved = await z.wait(s => s.status === 'connected' && s.room?.code === oc);
  await sleep(150);
  assert.deepEqual([moved.reviewDetails, moved.reviewFailed], [{}, null]);
  assert.equal(z.sent.filter(id => id === handId).length, 2, 'nothing requested for the old room after moving');
});

// ---------------------------------------------------------------- FT-BUG-016 cached copy + failed update (Codex focused check)
const revisionOf = (s: RoomState, handId: string) => s.room!.handReviewIndex!.find(e => e.handId === handId)!.revision;
async function cachedHand(t: TestContext, timing: ConstructorParameters<typeof RoomClient>[2] = { commandTimeoutMs: 300 }) {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const { host, code, guests: [b] } = await table(app);
  const z = await spectator(app, t, code, timing);
  const [handId] = await play(host, 1);
  await z.wait(s => !!s.room?.handReviewIndex?.length);
  z.c.requestReview(handId);
  await z.wait(loaded(handId)); // 1. first fetch succeeds: cached copy at revision R0
  const showCard = async (index: 0 | 1) => {
    const before = revisionOf(z.current(), handId);
    b.peer.send({ type: 'showCard', handId, index });
    await z.wait(s => revisionOf(s, handId) > before);
    z.c.requestReview(handId); // what the open panel does when the index revision changes
  };
  return { z, handId, showCard, host, app };
}

test('cached copy, update succeeds: the newer revision replaces it; no failure state', async t => {
  const { z, handId, showCard } = await cachedHand(t);
  await showCard(0);
  const s = await z.wait(loaded(handId));
  assert.equal(s.reviewFailed, null);
  assert.ok(s.reviewDetails![handId].hand.players.some(p => p.voluntaryShown?.length), 'shown card and SHOW source in the new copy');
  assert.equal(z.sent.length, 2);
});

test('cached copy, update answer lost: after the timeout the old copy stays and a retry is offered; the retry loads the latest', async t => {
  const { z, handId, showCard } = await cachedHand(t);
  const r0 = z.current().reviewDetails![handId].hand.revision;
  z.dropAnswers(1, false);
  await showCard(0);
  let s = await z.wait(x => x.reviewFailed === handId, 2000);
  assert.equal(s.reviewDetails![handId].hand.revision, r0, 'old copy kept while failed');
  assert.ok(revisionOf(s, handId) > r0, 'index is newer: the cache is stale');
  await sleep(400);
  assert.equal(z.sent.length, 2, 'no automatic repeat after the timeout');
  z.c.requestReview(handId); // ↻
  assert.equal(z.current().reviewFailed, handId, 'still failed while the retry is in flight');
  s = await z.wait(loaded(handId));
  assert.equal(s.reviewFailed, null, 'cleared once the latest revision arrived');
  assert.ok(s.reviewDetails![handId].hand.players.some(p => p.voluntaryShown?.length && p.shownCards?.[0]), 'shown card and SHOW after the retry');
  assert.equal(z.sent.length, 3);
});

test('retry in flight while the revision changes again: the older answer does not clear the failure; the newest does', async t => {
  const { z, handId, showCard } = await cachedHand(t);
  z.dropAnswers(1, false);
  await showCard(0);
  await z.wait(x => x.reviewFailed === handId, 2000);
  const hold = z.holdAnswers();
  z.c.requestReview(handId); // ↻ for revision R1 (answer held)
  await new Promise(r => setTimeout(r, 100));
  await showCard(1); // index moves to R2 while the retry is in flight → request for R2 (answer held)
  const deadline = Date.now() + 2000; while (hold.count() < 2 && Date.now() < deadline) await sleep(20);
  assert.equal(hold.count(), 2);
  hold.releaseOne(); // the R1 answer
  let s = z.current();
  assert.equal(s.reviewFailed, handId, 'not cleared by an older revision');
  assert.ok(s.reviewDetails![handId].hand.revision < revisionOf(s, handId), 'R1 cached meanwhile, still behind the index');
  hold.stop(); hold.releaseOne(); // the R2 answer
  s = await z.wait(loaded(handId));
  assert.equal(s.reviewFailed, null);
  assert.equal(s.reviewDetails![handId].hand.players.find(p => p.voluntaryShown)!.voluntaryShown!.length, 2);
});

test('failed update, panel closed and reopened: the failure stays until success; reopening retries once', async t => {
  const { z, handId, showCard } = await cachedHand(t);
  z.dropAnswers(1, false);
  await showCard(0);
  await z.wait(x => x.reviewFailed === handId, 2000);
  z.c.releaseReview();
  await sleep(100);
  assert.equal(z.current().reviewFailed, handId, 'closing does not hide the failure');
  assert.equal(z.sent.length, 2);
  z.c.requestReview(handId);
  assert.equal(z.current().reviewFailed, handId, 'reopening does not clear it before the answer');
  const s = await z.wait(loaded(handId));
  assert.equal(s.reviewFailed, null);
  assert.equal(z.sent.length, 3);
});

test('update in flight, connection lost: after the reconnect the latest revision is fetched once and the failure clears', async t => {
  const { z, handId, showCard } = await cachedHand(t, { commandTimeoutMs: 8_000 });
  z.dropAnswers(1, true);
  await showCard(0);
  await z.wait(x => x.status === 'reconnecting');
  z.back();
  const s = await z.wait(x => x.status === 'connected' && loaded(handId)(x));
  assert.equal(s.reviewFailed ?? null, null);
  assert.equal(z.sent.length, 3, 'first fetch, lost update, one retry after the reconnect');
});

test('failure set, reconnect retry lost again: the failure is kept (not cleared until the latest arrives)', async t => {
  const { z, handId, showCard } = await cachedHand(t);
  z.dropAnswers(1, false);
  await showCard(0);
  await z.wait(x => x.reviewFailed === handId, 2000);
  z.dropAnswers(1, true);
  z.c.requestReview(handId); // retry, answer lost with the connection
  await z.wait(x => x.status === 'reconnecting');
  assert.equal(z.current().reviewFailed, handId);
  z.back();
  const s = await z.wait(x => x.status === 'connected' && loaded(handId)(x));
  assert.equal(s.reviewFailed, null);
});

test('valid cache reopened: no request at all', async t => {
  const { z, handId } = await cachedHand(t);
  z.c.releaseReview(); z.c.requestReview(handId); z.c.requestReview(handId);
  await sleep(150);
  assert.equal(z.sent.length, 1);
  assert.equal(z.current().reviewFailed, null);
});

// ---------------------------------------------------------------- FT-BUG-016 rejection of an earlier request (P3)
/**
 * Ten saved hands; the newest is cached. The panel selects the oldest hand while its request is delayed in
 * the network, then (unless `stay`) goes back to the newest. An 11th hand settles: the oldest is trimmed.
 */
async function trimmedRequest(t: TestContext, stay = false) {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 150 });
  const { host, code, guests: [b] } = await table(app);
  const z = await spectator(app, t, code);
  const ids = await play(host, 10, b);
  await z.wait(s => s.room?.handReviewIndex?.length === 10);
  const newest = ids[0], oldest = ids[9];
  z.c.requestReview(newest);
  await z.wait(loaded(newest));
  const hold = z.holdRequest(oldest);
  z.c.requestReview(oldest);
  if (!stay) z.c.requestReview(newest); // valid cache: nothing sent
  const live = await host.room(r => !!r.holdem && r.holdem.street !== 'complete' && r.holdem.id !== newest, 3000);
  (live.holdem!.actorId === b.id ? b.peer : host).send({ type: 'act', handId: live.holdem!.id, revision: live.holdem!.revision, action: 'fold' });
  await z.wait(s => !s.room!.handReviewIndex!.some(e => e.handId === oldest) && s.room!.handReviewIndex![0].handId === live.holdem!.id);
  return { z, newest, oldest, eleventh: live.holdem!.id, hold, app };
}

test('rejection of an earlier request for a trimmed hand: the selected hand keeps its cache and gets no failure', async t => {
  const { z, newest, oldest, hold } = await trimmedRequest(t);
  assert.equal(hold.count(), 1);
  hold.flush(); // the delayed request reaches the server: not_found
  await sleep(300);
  const s = z.current();
  assert.equal(s.reviewFailed, null, 'no failure for a hand whose copy is current');
  assert.ok(loaded(newest)(s), 'cached copy kept');
  const sent = z.sent.length;
  z.c.requestReview(newest);
  await sleep(100);
  assert.equal(z.sent.length, sent, 'valid cache: still no request');
  assert.deepEqual(z.sent, [newest, oldest]);
});

test('rejection of the request for the hand still selected is a real failure (not hidden)', async t => {
  const { z, oldest, hold } = await trimmedRequest(t, true);
  hold.flush();
  const s = await z.wait(x => x.reviewFailed === oldest, 2000);
  assert.equal(s.reviewDetails![oldest], undefined);
});

test('after a rejection of an earlier request, a real failure of the selected hand is still retryable', async t => {
  const { z, eleventh, hold } = await trimmedRequest(t);
  hold.flush();
  await sleep(300);
  assert.equal(z.current().reviewFailed, null);
  z.dropAnswers(1, false);
  z.c.requestReview(eleventh); // its answer is lost
  await z.wait(x => x.reviewFailed === eleventh, 10_000); // the default 8 s command timeout
  z.c.requestReview(eleventh); // ↻
  const s = await z.wait(loaded(eleventh));
  assert.equal(s.reviewFailed, null);
});

test('rejection of an earlier request does not end a newer request in flight', async t => {
  const { z, eleventh, hold } = await trimmedRequest(t);
  hold.flush();              // the oldest request goes out first ...
  z.c.requestReview(eleventh); // ... then the newest hand's request: in flight when the rejection lands
  const s = await z.wait(loaded(eleventh));
  assert.equal(s.reviewFailed, null, 'the rejection did not mark the newest hand');
  assert.equal(z.sent.filter(id => id === eleventh).length, 1, 'one request, answered (not dropped and retried)');
});
