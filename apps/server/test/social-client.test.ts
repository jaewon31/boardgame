import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { Card } from '@boardgame/shared';
import { RoomClient, type RoomState } from '../../mobile/src/services/RoomClient.ts';
import { newDeck } from '../src/holdem/cards.ts';
import { setup, sleep, table, type App, type Peer } from './support/seat-harness.ts';
import type { ServerMessage } from '@boardgame/shared';

// FT-FEAT-011: the real web/native RoomClient against the real lobby (chat paging, session reset,
// reaction dedupe and cooldown, rabbit cards cleared by the next hand).

function observer() {
  let current: RoomState | undefined; const waiters: Array<() => void> = [];
  return {
    notify(state: RoomState) { current = state; for (const w of waiters.splice(0)) w(); },
    current: () => current,
    async wait(predicate: (s: RoomState) => boolean, ms = 3000) {
      const until = Date.now() + ms;
      while (!(current && predicate(current))) {
        if (Date.now() > until) throw new Error('state wait timed out: ' + predicate.toString());
        await new Promise<void>(resolve => { waiters.push(resolve); setTimeout(resolve, 50); });
      }
      return current!;
    },
  };
}
async function client(app: App, t: TestContext, token: string) {
  const state = observer();
  const peer = await app.connect(token); // only to learn the URL the harness listens on
  const endpoint = (peer.socket as unknown as { url: string }).url;
  peer.socket.terminate();
  const c = new RoomClient(endpoint, state.notify, { heartbeatMs: 60_000 });
  c.accessToken = async () => token;
  t.after(() => c.dispose());
  return { c, state };
}
const DECK: Card[] = ['2c', '7d', '3c', '8d', ...newDeck().filter(c => !['2c', '7d', '3c', '8d'].includes(c))];

test('client: joins and loads only the latest chat page, pages back, keeps live messages; throttles to 2/s', async t => {
  const app = await setup(t);
  const { host, code } = await table(app);
  for (let i = 1; i <= 70; i++) { host.send({ type: 'chat', text: `m${i}` }); await host.next('chat'); if (i % 2 === 0) await sleep(1010); }
  const { c, state } = await client(app, t, 'z:s1');
  c.enter({ type: 'join', code, nickname: 'Z' });
  let s = await state.wait(x => x.status === 'connected' && !!x.chat && !x.chat.loading);
  assert.deepEqual([s.chat!.messages.length, s.chat!.messages[0].text, s.chat!.hasMore], [30, 'm41', true]);
  c.loadOlderChat(); c.loadOlderChat(); // one request at a time
  s = await state.wait(x => x.chat!.messages.length === 60);
  c.loadOlderChat();
  s = await state.wait(x => x.chat!.messages.length === 70 && !x.chat!.hasMore);
  assert.deepEqual(s.chat!.messages.map(m => m.seq), Array.from({ length: 70 }, (_, i) => i + 1));
  host.send({ type: 'chat', text: 'live' });
  await state.wait(x => x.chat!.messages.at(-1)!.text === 'live');
  assert.equal(c.sendChat('a'), true); assert.equal(c.sendChat('b'), true);
  assert.equal(c.sendChat('c'), false, 'third message within a second is held back on the client');
  assert.equal(c.sendChat('x'.repeat(201)), false);
  assert.equal(c.sendChat('   '), false);
  s = await state.wait(x => x.chat!.messages.at(-1)!.text === 'b');
  assert.equal(s.error, null, 'chat never touches the game error line');
});

test('client: a new game session drops the chat; reactions are deduplicated and the client cooldown matches the server', async t => {
  const app = await setup(t, { nextHandMs: 200, rabbitWaitMs: 400, deck: () => DECK });
  const { host, hostId } = await table(app);
  host.send({ type: 'chat', text: 'old' });
  await host.next('chat');
  host.socket.terminate();
  const { c, state } = await client(app, t, 'a:s1');
  c.refresh();
  let s = await state.wait(x => x.status === 'connected' && x.chat?.messages.length === 1);
  const session = s.chat!.session;
  assert.equal(c.react('heart'), true);
  assert.equal(c.reactionReady(), false);
  assert.equal(c.react('laugh'), false, 'client cooldown: 3 s');
  s = await state.wait(x => (x.reactions ?? []).length === 1);
  assert.deepEqual([s.reactions![0].kind, s.reactions![0].fromId], ['heart', hostId]);
  // Rabbit cards for this viewer; the next hand clears them.
  c.startHand();
  s = await state.wait(x => !!x.room?.holdem && x.room.holdem.street !== 'complete');
  c.act('fold');
  s = await state.wait(x => x.room?.holdem?.street === 'complete');
  c.rabbitHunt();
  s = await state.wait(x => !!x.rabbit);
  assert.equal(s.rabbit!.cards.length, 5);
  assert.equal(s.room!.holdem!.board.length, 0, 'the real board is untouched');
  const rabbitHand = s.rabbit!.handId;
  s = await state.wait(x => !!x.room?.holdem && x.room.holdem.id !== rabbitHand);
  assert.equal(s.rabbit, null, 'rabbit cards are dropped when the next hand starts');
  assert.equal(s.chat!.session, session, 'hand end keeps the chat session');
});

test('client: the end of the game session (new game) clears the chat it holds', async t => {
  const app = await setup(t);
  const { host, guests: [b] } = await table(app);
  host.send({ type: 'chat', text: 'old' });
  await host.next('chat');
  host.socket.terminate();
  const { c, state } = await client(app, t, 'a:s1');
  c.refresh();
  let s = await state.wait(x => x.status === 'connected' && x.chat?.messages.length === 1);
  const session = s.chat!.session;
  c.startHand();
  s = await state.wait(x => !!x.room?.holdem && x.room.holdem.street !== 'complete');
  c.act('fold');
  await state.wait(x => x.room?.holdem?.street === 'complete');
  b.peer.send({ type: 'leave' });
  await state.wait(x => x.room!.players.length === 1);
  c.resetChips();
  s = await state.wait(x => !x.room!.holdem && x.chat?.session !== session && !x.chat!.loading);
  assert.deepEqual(s.chat!.messages, []);
});

// ---------------------------------------------------------------- FT-BUG-012 reconnect gaps
/** Client that stays offline until reconnected by hand (no automatic retry inside the test). */
async function offlineClient(app: App, t: TestContext, token: string) {
  const state = observer();
  const peer = await app.connect(token);
  const endpoint = (peer.socket as unknown as { url: string }).url;
  peer.socket.terminate();
  const c = new RoomClient(endpoint, state.notify, { heartbeatMs: 60_000, retryMs: 60_000 });
  c.accessToken = async () => token;
  t.after(() => c.dispose());
  const internal = c as unknown as { socket: WebSocket | null; connect(request: unknown): void; currentRoomRequest(): unknown };
  return { c, state, drop: () => internal.socket?.close(), back: () => internal.connect(internal.currentRoomRequest()) };
}
/** Several joined members so bursts stay under the per-socket limit (30 messages / 10 s). */
async function senders(app: App, code: string, count = 6) {
  const peers: Peer[] = [];
  for (let i = 0; i < count; i++) { const p = await app.connect(`s${i}:s1`); p.send({ type: 'join', code, nickname: `S${i}` }); await p.next('joined'); peers.push(p); }
  let turn = 0;
  return async (text: string) => { const p = peers[turn++ % peers.length]; p.send({ type: 'chat', text }); await p.next('chat', (m: ServerMessage) => (m as Extract<ServerMessage, { type: 'chat' }>).message.text === text); };
}
async function scrollToTop(c: RoomClient, state: ReturnType<typeof observer>) {
  for (let guard = 0; guard < 20; guard++) {
    const s = state.current()!;
    if (!s.chat!.hasMore) return s;
    c.loadOlderChat();
    await state.wait(x => !x.chat!.loading && (x.chat!.messages[0].seq < s.chat!.messages[0].seq || !x.chat!.hasMore));
  }
  throw new Error('history did not end');
}
for (const missed of [0, 1, 30, 31, 120]) test(`client: ${missed} messages missed while offline are recovered page by page, never skipped`, async t => {
  const app = await setup(t, { chatRatePerSecond: 1000 });
  const { host, code } = await table(app);
  const say = await senders(app, code);
  const { c, state, drop, back } = await offlineClient(app, t, 'z:s1');
  c.enter({ type: 'join', code, nickname: 'Z' });
  await state.wait(x => x.status === 'connected' && !!x.chat && !x.chat.loading);
  host.send({ type: 'chat', text: 'first' });
  await state.wait(x => x.chat!.messages.length === 1);
  drop();
  await state.wait(x => x.status === 'reconnecting');
  for (let i = 1; i <= missed; i++) await say(`gap${i}`);
  back();
  let s = await state.wait(x => x.status === 'connected' && !x.chat!.loading);
  const total = missed + 1;
  assert.equal(s.chat!.messages.at(-1)!.seq, total, 'newest message present');
  assert.equal(s.chat!.messages.every((m, i, all) => i === 0 || m.seq === all[i - 1].seq + 1), true, 'shown messages never contain a gap');
  assert.equal(s.chat!.hasMore, s.chat!.messages[0].seq > 1, 'more history iff seq 1 is not reached yet');
  // 30 missed: the latest page (2..31) touches the cached seq 1 — no gap. 31+: a real gap.
  if (missed > 30) assert.equal(s.chat!.hasMore, true, 'a gap is not mistaken for the start of the chat');
  if (missed === 30) assert.equal(s.chat!.hasMore, false, 'latest page joins the cached seq 1');
  // Live message while paging back.
  host.send({ type: 'chat', text: 'live' });
  s = await scrollToTop(c, state);
  s = await state.wait(x => x.chat!.messages.at(-1)!.text === 'live' && !x.chat!.hasMore);
  assert.deepEqual(s.chat!.messages.map(m => m.seq), Array.from({ length: total + 1 }, (_, i) => i + 1), 'every message once, in server order');
  assert.equal(s.chat!.messages[0].text, 'first');
});

test('client: a cache that already reached seq 1 still pages a later gap; another room never mixes in', async t => {
  const app = await setup(t, { chatRatePerSecond: 1000 });
  const { code } = await table(app);
  const say = await senders(app, code, 8);
  for (let i = 1; i <= 40; i++) await say(`old${i}`);
  const { c, state, drop, back } = await offlineClient(app, t, 'z:s1');
  c.enter({ type: 'join', code, nickname: 'Z' });
  await state.wait(x => x.status === 'connected' && !!x.chat && !x.chat.loading);
  await scrollToTop(c, state);
  assert.equal(state.current()!.chat!.messages.length, 40);
  drop();
  await state.wait(x => x.status === 'reconnecting');
  for (let i = 1; i <= 45; i++) await say(`new${i}`);
  back();
  let s = await state.wait(x => x.status === 'connected' && !x.chat!.loading);
  assert.equal(s.chat!.hasMore, true, 'seq 1 is cached but not connected to the newest run');
  assert.equal(s.chat!.messages[0].seq, 56);
  s = await scrollToTop(c, state);
  assert.deepEqual(s.chat!.messages.map(m => m.seq), Array.from({ length: 85 }, (_, i) => i + 1));
  // Move to another room: the old room's cache is dropped (isolation by room and session).
  c.leave();
  await state.wait(x => !x.room);
  const other = await app.connect('o:s1');
  other.send({ type: 'create', nickname: 'O', game: 'holdem' });
  const created = await other.next('joined') as { room: { code: string } };
  other.send({ type: 'chat', text: 'other room' });
  await other.next('chat');
  c.enter({ type: 'join', code: created.room.code, nickname: 'Z' });
  s = await state.wait(x => x.status === 'connected' && x.room?.code === created.room.code && !!x.chat && !x.chat.loading);
  assert.deepEqual(s.chat!.messages.map(m => m.text), ['other room']);
  assert.equal(s.chat!.hasMore, false);
});
