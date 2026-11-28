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
  const wait = async (p: (s: RoomState) => boolean, ms = 4000) => { const end = Date.now() + ms; while (!(state && p(state))) { if (Date.now() > end) throw new Error('timeout ' + p); await new Promise<void>(r => { waiters.push(r); setTimeout(r, 30); }); } return state!; };
  c.enter({ type: 'join', code, nickname: 'Z' });
  await wait(s => s.status === 'connected');
  return { c, wait, sent, dropAnswers, back: () => internal.connect(internal.currentRoomRequest()), current: () => state! };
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
