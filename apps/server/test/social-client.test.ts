import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { Card } from '@boardgame/shared';
import { RoomClient, type RoomState } from '../../mobile/src/services/RoomClient.ts';
import { newDeck } from '../src/holdem/cards.ts';
import { setup, sleep, table, type App } from './support/seat-harness.ts';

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
