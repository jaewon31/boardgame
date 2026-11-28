import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Card, ChatMessage, LobbyRoom, ReactionEvent, ServerMessage } from '@boardgame/shared';
import { newDeck } from '../src/holdem/cards.ts';
import { HoldemHand } from '../src/holdem/hand.ts';
import { cleanChat } from '../src/lobby.ts';
import { memoryStore, reconnect, setup, sleep, table, total, type App, type Joined, type Peer } from './support/seat-harness.ts';

// FT-FEAT-011 (5단계): table chat, reactions, rabbit hunting, voluntary card showing, review data.

type Rejected = Extract<ServerMessage, { type: 'requestRejected' }>;
type Page = Extract<ServerMessage, { type: 'chatPage' }>;
const chatOf = (m: ServerMessage) => (m as Extract<ServerMessage, { type: 'chat' }>).message;
const rejected = async (peer: Peer, request: Rejected['request']) => await peer.next('requestRejected', m => (m as Rejected).request === request) as Rejected;
/** Heads-up deck (dealer A at seat 0): B1 A1 B2 A2 | burn flop×3 | burn turn | burn river. */
const fixed = (...first: Card[]) => [...first, ...newDeck().filter(c => !first.includes(c))];
const DECK = fixed('2c', '7d', '3c', '8d', '9h', '10s', '11s', '12s', '4h', '13s', '5h', '14s');
const RABBIT: Card[] = ['10s', '11s', '12s', '13s', '14s'];
async function headsUp(app: App) {
  const t = await table(app);
  return { ...t, b: t.guests[0] };
}
async function start(host: Peer) {
  host.send({ type: 'startHand', previousHandId: null });
  return host.room(r => !!r.holdem && r.holdem.street !== 'complete');
}
/** A (dealer/SB) folds preflop: B wins without a board. */
async function foldPreflop(host: Peer, room: LobbyRoom) {
  host.send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action: 'fold' });
  return host.room(r => r.holdem?.id === room.holdem!.id && r.holdem.street === 'complete');
}
async function join(app: App, code: string, token: string, nickname: string) {
  const peer = await app.connect(token);
  peer.send({ type: 'join', code, nickname });
  return { peer, joined: await peer.next('joined') as Joined };
}

// ---------------------------------------------------------------- chat
test('chat: sanitised text, sender from the server session, no spoofing; HTML is kept as plain text', () => {
  assert.equal(cleanChat('  hi\nthere\t!  '), 'hi there !');
  assert.equal(cleanChat('a‮b\u0000c‏d'), 'abcd', 'control and bidi override characters removed');
  assert.equal(cleanChat('<script>alert(1)</script>'), '<script>alert(1)</script>', 'stored as text; clients never render HTML');
  assert.equal(cleanChat('👨‍👩‍👧 ok'), '👨‍👩‍👧 ok', 'emoji joiner sequences survive');
  assert.equal(cleanChat('   '), null);
  assert.equal(cleanChat('가'.repeat(200))?.length, 200);
  assert.equal(cleanChat('가'.repeat(201)), null);
  assert.equal(cleanChat('😀'.repeat(200))?.length, 400, '200 code points (surrogate pairs) allowed');
});

test('chat: players and spectators talk during a hand; sender identity cannot be forged; no checkpoint write', async t => {
  const store = memoryStore();
  const app = await setup(t, { store });
  const { host, hostId, code, b } = await headsUp(app);
  const spectator = await join(app, code, 'z:s1', 'Z');
  const room = await start(host);
  const before = JSON.stringify(store.saved);
  spectator.peer.send({ type: 'chat', text: 'hello', senderId: hostId, nickname: 'A' });
  const seen = await Promise.all([host, b.peer, spectator.peer].map(p => p.next('chat').then(chatOf)));
  for (const m of seen) assert.deepEqual({ ...m, at: 0 }, { seq: 1, senderId: spectator.joined.playerId, nickname: 'Z', text: 'hello', at: 0 });
  assert.equal(JSON.stringify(store.saved), before, 'chat is memory only: nothing is written to the checkpoint');
  assert.equal(JSON.stringify(store.saved).includes('hello'), false);
  b.peer.send({ type: 'chat', text: 'x'.repeat(201) });
  assert.equal((await rejected(b.peer, 'chat')).reason, 'invalid');
  // The game still answers normally (chat never blocks it).
  host.send({ type: 'act', handId: room.holdem!.id, revision: -1, action: 'fold' });
  assert.equal((await host.error()).code, 'GAME_ERROR');
});

test('chat: more than 100 messages are kept; pages of 30; reconnect and late joiners page back; hand end keeps chat', async t => {
  const app = await setup(t, { nextHandMs: 60_000 });
  const { host, code, b } = await headsUp(app);
  const peers = [host, b.peer];
  for (let i = 1; i <= 130; i++) {
    peers[i % 2].send({ type: 'chat', text: `m${i}` });
    await peers[i % 2].next('chat', m => chatOf(m).text === `m${i}`);
    if (i % 2 === 0) await sleep(520); // two senders stay under 2 per second each
  }
  const room = await start(host);
  await foldPreflop(host, room); // a hand starts and ends: chat stays
  const late = await join(app, code, 'z:s1', 'Z');
  assert.equal(JSON.stringify(late.joined).includes('m130'), false, 'the joined snapshot carries no chat');
  // The server follows `joined` with the latest page only (never the whole chat).
  let page = await late.peer.next('chatPage', m => (m as Page).before === undefined) as Page;
  assert.equal(page.messages.length, 30);
  assert.deepEqual([page.messages[0].text, page.messages.at(-1)!.text, page.hasMore], ['m101', 'm130', true]);
  const all: ChatMessage[] = [...page.messages];
  while (page.hasMore) {
    const before = page.messages[0].seq;
    late.peer.send({ type: 'chatHistory', before });
    page = await late.peer.next('chatPage', m => (m as Page).before === before) as Page;
    all.unshift(...page.messages);
  }
  assert.equal(all.length, 130);
  assert.deepEqual(all.map(m => m.seq), Array.from({ length: 130 }, (_, i) => i + 1));
  b.peer.socket.terminate(); // reconnect of an existing member: the same history by page
  const back = await reconnect(app, 'b:s1');
  const latest = await back.peer.next('chatPage', m => (m as Page).before === undefined) as Page;
  assert.deepEqual([latest.messages.length, latest.messages[0].text], [30, 'm101'], 'reconnect gets the latest page');
  back.peer.send({ type: 'chatHistory', before: 31 });
  page = await back.peer.next('chatPage', m => (m as Page).before === 31) as Page;
  assert.deepEqual([page.messages.length, page.messages[0].text, page.hasMore], [30, 'm1', false]);
});

test('chat: 2 per second per user (third refused, connection stays) and rooms are isolated', async t => {
  const app = await setup(t);
  const one = await headsUp(app);
  const other = await app.connect('o:s1');
  other.send({ type: 'create', nickname: 'O', game: 'holdem' });
  await other.next('joined');
  one.host.send({ type: 'chat', text: '1' });
  one.host.send({ type: 'chat', text: '2' });
  one.host.send({ type: 'chat', text: '3' });
  assert.equal((await rejected(one.host, 'chat')).reason, 'rate');
  await one.b.peer.next('chat', m => chatOf(m).text === '2');
  await sleep(1050);
  one.host.send({ type: 'chat', text: '4' });
  await one.b.peer.next('chat', m => chatOf(m).text === '4');
  assert.equal(one.b.peer.queue.some(m => m.type === 'chat' && chatOf(m).text === '3'), false);
  await sleep(50);
  assert.equal(other.queue.some(m => m.type === 'chat'), false, 'another room never receives this chat');
  other.send({ type: 'chatHistory' });
  assert.equal((await other.next('chatPage') as Page).messages.length, 0);
});

test('chat: the game session end (new game) and room removal delete the chat', async t => {
  const app = await setup(t);
  const { host, b, code } = await headsUp(app);
  host.send({ type: 'chat', text: 'before' });
  await b.peer.next('chat');
  const room = await start(host);
  const session = room.chatSession!;
  const done = await foldPreflop(host, room);
  b.peer.send({ type: 'leave' });
  await host.room(r => r.players.length === 1);
  host.send({ type: 'resetChips', handId: done.holdem!.id });
  const reset = await host.room(r => !r.holdem);
  assert.notEqual(reset.chatSession, session, 'a new chat session starts');
  host.send({ type: 'chatHistory' });
  assert.deepEqual((await host.next('chatPage', m => (m as Page).session === reset.chatSession) as Page).messages, []);
  host.send({ type: 'chat', text: 'bye' });
  await host.next('chat');
  host.send({ type: 'leave' });
  await host.next('left');
  const again = await app.connect('b:s2');
  again.send({ type: 'join', code, nickname: 'B' });
  assert.equal((await again.error()).code, 'ROOM_NOT_FOUND', 'the last member left: room and chat are gone');
});

// ---------------------------------------------------------------- reactions
test('reactions: emotes and throws reach everyone with server seats; 3 s shared cooldown; game untouched', async t => {
  const store = memoryStore();
  const app = await setup(t, { store });
  const { host, hostId, code, b } = await headsUp(app);
  const watcher = await join(app, code, 'z:s1', 'Z');
  const room = await start(host);
  const saved = JSON.stringify(store.saved);
  host.clear();
  host.send({ type: 'reaction', kind: 'heart' });
  const got = await Promise.all([host, b.peer, watcher.peer].map(p => p.next('reaction')));
  const r = (got[0] as Extract<ServerMessage, { type: 'reaction' }>).reaction;
  assert.deepEqual({ kind: r.kind, fromId: r.fromId, fromSeat: r.fromSeat, targetId: r.targetId }, { kind: 'heart', fromId: hostId, fromSeat: 0, targetId: undefined });
  assert.equal(new Set(got.map(m => (m as { reaction: ReactionEvent }).reaction.id)).size, 1, 'one event id for everyone');
  host.send({ type: 'reaction', kind: 'tomato', targetId: b.id });
  assert.equal((await rejected(host, 'reaction')).reason, 'cooldown', 'emotes and throws share the cooldown');
  b.peer.send({ type: 'reaction', kind: 'egg', targetId: hostId });
  const thrown = (await host.next('reaction') as { reaction: ReactionEvent }).reaction;
  assert.deepEqual([thrown.kind, thrown.fromSeat, thrown.targetId, thrown.toSeat], ['egg', 1, hostId, 0]);
  assert.equal(JSON.stringify(store.saved), saved, 'reactions are never saved');
  assert.equal(host.queue.some(m => m.type === 'room'), false, 'no room/game update was sent for reactions');
  assert.equal(total(room), 3000, 'two players and the spectator keep 1,000 each');
  await sleep(3050);
  watcher.peer.send({ type: 'reaction', kind: 'laugh' });
  assert.equal((await rejected(watcher.peer, 'reaction')).reason, 'not_seated', 'spectators have no seat to show it at');
  host.send({ type: 'reaction', kind: 'rose', targetId: watcher.joined.playerId });
  assert.equal((await rejected(host, 'reaction')).reason, 'target');
  host.send({ type: 'reaction', kind: 'rose', targetId: hostId });
  assert.equal((await rejected(host, 'reaction')).reason, 'target', 'not yourself');
  host.send({ type: 'reaction', kind: 'rose', targetId: 'nobody' });
  assert.equal((await rejected(host, 'reaction')).reason, 'target');
  host.send({ type: 'reaction', kind: 'heart', targetId: b.id });
  assert.equal((await host.error()).code, 'INVALID_REQUEST', 'emotes cannot be aimed; unknown kinds are invalid');
  // The hand itself was never touched by any of this.
  host.send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action: 'call' });
  const acted = await host.room(r => r.holdem!.revision === room.holdem!.revision + 1);
  assert.equal(acted.holdem!.street, 'preflop');
});

test('reactions: a target that left or changed seats is handled; reconnect never replays past reactions', async t => {
  const app = await setup(t);
  const { host, hostId, b } = await headsUp(app);
  b.peer.send({ type: 'reaction', kind: 'arrow', targetId: hostId });
  await host.next('reaction');
  b.peer.send({ type: 'standUp' });
  await host.room(r => r.players.find(p => p.id === b.id)?.seat === null);
  host.send({ type: 'reaction', kind: 'water-gun', targetId: b.id });
  assert.equal((await rejected(host, 'reaction')).reason, 'target', 'stood-up target has no seat');
  b.peer.socket.terminate();
  const back = await reconnect(app, 'b:s1');
  await sleep(100);
  assert.equal(back.peer.queue.some(m => m.type === 'reaction'), false);
  assert.equal(JSON.stringify(back.joined).includes('arrow'), false);
});

// ---------------------------------------------------------------- rabbit hunting
test('rabbit: only after settlement, before a full board; cards follow the real deck; only the requester sees them', async t => {
  const store = memoryStore();
  const app = await setup(t, { store, deck: () => DECK, nextHandMs: 60_000 });
  const { host, code, b } = await headsUp(app);
  const watcher = await join(app, code, 'z:s1', 'Z');
  const room = await start(host);
  b.peer.send({ type: 'rabbitHunt', handId: room.holdem!.id });
  assert.equal((await rejected(b.peer, 'rabbitHunt')).reason, 'not_settled');
  const done = await foldPreflop(host, room);
  const deckBefore = JSON.stringify((store.saved!.rooms[0].hand as { deck: Card[] }).deck);
  host.clear();
  watcher.peer.send({ type: 'rabbitHunt', handId: done.holdem!.id });
  const rabbit = await watcher.peer.next('rabbit') as Extract<ServerMessage, { type: 'rabbit' }>;
  assert.deepEqual(rabbit.cards, RABBIT, 'burn + flop, burn + turn, burn + river from the remaining deck');
  b.peer.send({ type: 'rabbitHunt', handId: done.holdem!.id });
  assert.deepEqual((await b.peer.next('rabbit') as { cards: Card[] }).cards, RABBIT, 'every requester sees the same cards');
  await sleep(80);
  assert.equal(host.queue.some(m => m.type === 'rabbit'), false, 'not broadcast');
  assert.equal(JSON.stringify(host.queue).includes('"13s"'), false, 'no rabbit card or requester in anything the host received');
  const latest = (host.latest() ?? done);
  assert.deepEqual(latest.holdem!.board, [], 'the real board is unchanged');
  assert.equal(JSON.stringify((store.saved!.rooms[0].hand as { deck: Card[] }).deck), deckBefore, 'the deck is unchanged');
  assert.deepEqual(latest.holdem!.payouts, done.holdem!.payouts);
  assert.equal(JSON.stringify(latest.handReviews).includes('"13s"'), false, 'no rabbit card in the review');
});

test('rabbit: a full board (river dealt) is refused; a stale hand id is refused', async t => {
  const app = await setup(t, { nextHandMs: 60_000 });
  const { host, b } = await headsUp(app);
  let room = await start(host);
  while (room.holdem!.street !== 'complete') {
    const h = room.holdem!, rev = h.revision;
    const actor = h.players.find(p => p.id === h.actorId)!;
    const owed = Math.max(...h.players.map(p => p.roundBet)) > actor.roundBet;
    (h.actorId === b.id ? b.peer : host).send({ type: 'act', handId: h.id, revision: rev, action: owed ? 'call' : 'check' });
    room = await host.room(r => r.holdem!.revision > rev);
  }
  assert.equal(room.holdem!.board.length, 5);
  b.peer.send({ type: 'rabbitHunt', handId: room.holdem!.id });
  assert.equal((await rejected(b.peer, 'rabbitHunt')).reason, 'board_complete');
  b.peer.send({ type: 'rabbitHunt', handId: 'old-hand' });
  assert.equal((await rejected(b.peer, 'rabbitHunt')).reason, 'stale_hand');
});

test('rabbit: the first request extends the wait once to 8 s after the hand ended; later requests use the rest; then refused', async t => {
  // Scaled timing: 400 ms base wait, 900 ms rabbit wait (the real values are 5 s and 8 s).
  const app = await setup(t, { deck: () => DECK, nextHandMs: 400, rabbitWaitMs: 900 });
  const { host, code, b } = await headsUp(app);
  const watcher = await join(app, code, 'z:s1', 'Z');
  const room = await start(host);
  const done = await foldPreflop(host, room);
  const base = done.nextHandAt!;
  const handId = done.holdem!.id;
  await sleep(100);
  watcher.peer.send({ type: 'rabbitHunt', handId }); // two requests at the same moment: one extension
  b.peer.send({ type: 'rabbitHunt', handId });
  await watcher.peer.next('rabbit'); await b.peer.next('rabbit');
  const extended = await host.room(r => !!r.nextHandAt && r.nextHandAt > base);
  assert.ok(Math.abs(extended.nextHandAt! - base - 500) <= 40, `extended to the hand end + 900 (${extended.nextHandAt! - base})`);
  await sleep(450); // past the original 400 ms, before 900 ms
  host.send({ type: 'rabbitHunt', handId });
  assert.deepEqual((await host.next('rabbit') as { cards: Card[] }).cards, RABBIT, 'a later requester sees the rest of the wait');
  const rooms = host.queue.filter(m => m.type === 'room').map(m => (m as { room: LobbyRoom }).room);
  assert.equal(rooms.filter(r => (r.nextHandAt ?? 0) > base).every(r => r.nextHandAt === extended.nextHandAt), true, 'no further extension');
  const next = await host.room(r => !!r.holdem && r.holdem.id !== handId, 2000);
  assert.equal(next.holdem!.number, room.holdem!.number + 1);
  assert.ok(Date.now() >= extended.nextHandAt! - 30, 'the next hand waited for the extended time');
  watcher.peer.send({ type: 'rabbitHunt', handId });
  assert.equal((await rejected(watcher.peer, 'rabbitHunt')).reason, 'stale_hand', 'late request for the previous hand');
  await sleep(300);
  const numbers = host.queue.filter(m => m.type === 'room').map(m => (m as { room: LobbyRoom }).room.holdem?.number);
  assert.equal(numbers.some(n => n !== undefined && n > next.holdem!.number), false, 'no second next-hand start');
});

test('rabbit: with no next hand scheduled, requests end 8 s after the hand ended', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 300, rabbitWaitMs: 600 });
  const { host, code, b } = await headsUp(app);
  const watcher = await join(app, code, 'z:s1', 'Z');
  const room = await start(host);
  const done = await foldPreflop(host, room);
  b.peer.socket.terminate(); // the next hand cannot start with one connected player
  await sleep(750);
  watcher.peer.send({ type: 'rabbitHunt', handId: done.holdem!.id });
  assert.equal((await rejected(watcher.peer, 'rabbitHunt')).reason, 'closed');
});

// ---------------------------------------------------------------- showing hole cards
test('show cards: one card, then the other; others never get the hidden card; review keeps it; no extra wait', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const { host, hostId, code, b } = await headsUp(app);
  const watcher = await join(app, code, 'z:s1', 'Z');
  const room = await start(host);
  host.send({ type: 'showCard', handId: room.holdem!.id, index: 0 });
  assert.equal((await rejected(host, 'showCard')).reason, 'not_settled');
  const done = await foldPreflop(host, room); // A folded: a folded player may still show
  const wait = done.nextHandAt;
  for (const p of [b.peer, watcher.peer]) p.clear();
  host.send({ type: 'showCard', handId: done.holdem!.id, index: 1 });
  const one = await watcher.peer.room(r => !!r.holdem?.players.find(p => p.id === hostId)?.shownCards);
  const a = one.holdem!.players.find(p => p.id === hostId)!;
  assert.deepEqual([a.shownCards, a.cards, a.revealed], [[null, '8d'], null, false]);
  assert.equal(one.nextHandAt, wait, 'showing never extends the wait');
  await sleep(50);
  for (const p of [b.peer, watcher.peer]) assert.equal(JSON.stringify(p.queue).includes('"7d"'), false, 'the unshown card is never sent');
  assert.equal(JSON.stringify(one).includes('"7d"'), false, 'nor in the review others receive');
  assert.deepEqual(one.handReviews![0].hand.players.find(p => p.id === hostId)!.shownCards, [null, '8d'], 'review keeps the voluntary show');
  host.send({ type: 'showCard', handId: done.holdem!.id, index: 1 });
  assert.equal((await rejected(host, 'showCard')).reason, 'not_allowed', 'duplicate');
  host.send({ type: 'showCard', handId: done.holdem!.id, index: 0 });
  const both = await watcher.peer.room(r => !!r.holdem?.players.find(p => p.id === hostId)?.revealed);
  assert.deepEqual(both.holdem!.players.find(p => p.id === hostId)!.cards, ['7d', '8d']);
  host.send({ type: 'showCard', handId: done.holdem!.id, index: 0 });
  assert.equal((await rejected(host, 'showCard')).reason, 'not_allowed', 'shown cards cannot be shown again (or hidden)');
  // The winner (no showdown) shows one card; a client-supplied card value is ignored.
  b.peer.send({ type: 'showCard', handId: done.holdem!.id, index: 0, card: '14s' });
  const bShown = await host.room(r => !!r.holdem?.players.find(p => p.id === b.id)?.shownCards);
  assert.deepEqual(bShown.holdem!.players.find(p => p.id === b.id)!.shownCards, ['2c', null]);
  watcher.peer.send({ type: 'showCard', handId: done.holdem!.id, index: 0 });
  assert.equal((await rejected(watcher.peer, 'showCard')).reason, 'not_allowed', 'spectators have no cards');
  host.send({ type: 'showCard', handId: done.holdem!.id, index: 2 });
  assert.equal((await host.error()).code, 'INVALID_REQUEST');
  assert.deepEqual(bShown.holdem!.payouts, done.holdem!.payouts, 'results unchanged');
});

test('show cards: next hand resets the table and refuses a request for the previous hand', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 300 });
  const { host, hostId, b } = await headsUp(app);
  const room = await start(host);
  const done = await foldPreflop(host, room);
  b.peer.send({ type: 'showCard', handId: done.holdem!.id, index: 0 });
  await host.room(r => !!r.holdem?.players.find(p => p.id === b.id)?.shownCards);
  const next = await host.room(r => !!r.holdem && r.holdem.id !== done.holdem!.id, 2000);
  const view = next.holdem!.players.find(p => p.id === b.id)!;
  assert.deepEqual([view.shownCards, view.cards], [undefined, null], 'reveal state reset for the new hand');
  assert.ok(next.holdem!.players.find(p => p.id === hostId)!.cards, 'own cards as usual');
  b.peer.send({ type: 'showCard', handId: done.holdem!.id, index: 1 });
  assert.equal((await rejected(b.peer, 'showCard')).reason, 'stale_hand');
  const review = next.handReviews!.find(r => r.hand.id === done.holdem!.id)!;
  assert.deepEqual(review.hand.players.find(p => p.id === b.id)!.shownCards, ['2c', null], 'the previous review keeps it');
});

test('show cards / rabbit at the engine: showdown cards cannot be shown again; river dealt = no rabbit', () => {
  const h = new HoldemHand([{ id: 'a', nickname: 'A', stack: 100 }, { id: 'b', nickname: 'B', stack: 100 }], { deck: DECK });
  h.act(h.actorId!, 'call');
  for (let guard = 0; guard < 10 && !h.complete; guard++) h.act(h.actorId!, 'check');
  assert.equal(h.complete, true);
  const view = h.viewFor('');
  const winners = view.payouts.map(p => p.playerId);
  for (const w of winners) assert.equal(h.canShowCard(w, 0), false, 'already revealed by showdown');
  const loser = ['a', 'b'].find(id => !winners.includes(id));
  if (loser) assert.equal(h.canShowCard(loser, 0), true, 'a mucked loser may still show');
  assert.equal(h.rabbitCards(), null, 'river was dealt');
});

// ---------------------------------------------------------------- hand review data
test('review: structured actions (amount, stack, pot, call needed), blinds and starting stacks; hidden cards stay hidden', () => {
  const seeds = [{ id: 'a', nickname: 'A', stack: 1000 }, { id: 'b', nickname: 'B', stack: 500 }, { id: 'c', nickname: 'C', stack: 800 }];
  const h = new HoldemHand(seeds, { deck: newDeck(), smallBlind: 10, bigBlind: 20 });
  h.act('a', 'raise', 60); // dealer a, SB b, BB c: a acts first
  h.act('b', 'fold');
  h.act('c', 'call');
  h.act('c', 'check');
  h.act('a', 'raise', 100);
  h.act('c', 'fold');
  const review = h.reviewFor('');
  assert.deepEqual(review.startingStacks, { a: 1000, b: 500, c: 800 });
  assert.deepEqual(review.events[0].blinds, [{ playerId: 'b', kind: 'sb', amount: 10 }, { playerId: 'c', kind: 'bb', amount: 20 }]);
  const actions = review.events.filter(e => e.action).map(e => ({ street: e.street, ...e.action! }));
  assert.deepEqual(actions, [
    { street: 'preflop', playerId: 'a', kind: 'raise', amount: 60, to: 60, stackBefore: 1000, potBefore: 30, toCall: 20 },
    { street: 'preflop', playerId: 'b', kind: 'fold', amount: 0, to: 10, stackBefore: 490, potBefore: 90, toCall: 50 },
    { street: 'preflop', playerId: 'c', kind: 'call', amount: 40, to: 60, stackBefore: 780, potBefore: 90, toCall: 40 },
    { street: 'flop', playerId: 'c', kind: 'check', amount: 0, to: 0, stackBefore: 740, potBefore: 130, toCall: 0 },
    { street: 'flop', playerId: 'a', kind: 'bet', amount: 100, to: 100, stackBefore: 940, potBefore: 130, toCall: 0 },
    { street: 'flop', playerId: 'c', kind: 'fold', amount: 0, to: 0, stackBefore: 740, potBefore: 230, toCall: 100 },
  ]);
  assert.deepEqual(review.netChips, { a: 70, b: -10, c: -60 });
  assert.equal(review.hand.players.every(p => p.cards === null), true, 'no unrevealed hole cards in the shared review');
});

test('review: timeout and leaving are marked; an all-in is recorded as all-in', () => {
  const seeds = [{ id: 'a', nickname: 'A', stack: 100 }, { id: 'b', nickname: 'B', stack: 300 }, { id: 'c', nickname: 'C', stack: 300 }];
  const h = new HoldemHand(seeds, { deck: newDeck() });
  h.act('a', 'allIn');
  h.timeout(); // b times out → fold
  h.depart('c'); // c leaves on turn → fold
  const actions = h.reviewFor('').events.filter(e => e.action).map(e => e.action!);
  assert.deepEqual(actions.map(a => [a.playerId, a.kind, a.reason]), [['a', 'allIn', undefined], ['b', 'fold', 'timeout'], ['c', 'fold', 'leave']]);
});

test('review: older saved reviews and hand checkpoints without the new fields still restore', async t => {
  const store = memoryStore();
  const app = await setup(t, { store, deck: () => DECK });
  const { host } = await headsUp(app);
  const room = await start(host);
  await foldPreflop(host, room);
  const saved = structuredClone(store.saved!);
  const r = saved.rooms[0];
  for (const review of r.reviews ?? []) { delete review.public.startingStacks; for (const e of review.public.events) { delete e.action; delete e.blinds; } }
  delete (r.hand as { shown?: unknown }).shown;
  await app.close();
  const app2 = await setup(t, { store: memoryStore(saved) });
  const back = await reconnect(app2, 'a:s1');
  assert.equal(back.joined.room.handReviews!.length, 1);
  assert.equal(back.joined.room.handReviews![0].startingStacks, undefined, 'missing data stays missing (never guessed)');
  assert.ok(back.joined.room.chatSession, 'restart starts a fresh, empty chat session');
  back.peer.send({ type: 'chatHistory' });
  assert.deepEqual((await back.peer.next('chatPage') as Page).messages, []);
});
