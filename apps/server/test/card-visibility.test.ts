import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Card, HandReview, LobbyRoom, ServerMessage } from '@boardgame/shared';
import { newDeck } from '../src/holdem/cards.ts';
import { HoldemHand } from '../src/holdem/hand.ts';
import { reconnect, setup, sleep, table, type App, type Joined, type Peer } from './support/seat-harness.ts';

// FT-UI-026: a voluntarily shown hole card can be hidden and shown again until the next hand. The table state
// (`visible`) and the review history (`shown`) are separate; showdown / all-in cards stay public; settlement never moves.

type Rejected = Extract<ServerMessage, { type: 'requestRejected' }>;
const rejected = async (peer: Peer, request: Rejected['request']) => await peer.next('requestRejected', m => (m as Rejected).request === request) as Rejected;
/** Heads-up deck (dealer A): B1 A1 B2 A2 → A holds 7d 8d, B holds 2c 3c. */
const fixed = (...first: Card[]) => [...first, ...newDeck().filter(c => !first.includes(c))];
/** Showdown deck (dealer A): A holds Ad Ah and wins; B (2c 3c) mucks. */
const SHOWDOWN = fixed('2c', '14d', '3c', '14h', '6s', '5s', '9h', '11c', '7s', '4d', '8s', '13h');
const DECK = fixed('2c', '7d', '3c', '8d', '9h', '10s', '11s', '12s', '4h', '13s', '5h', '14s');
const seeds = [{ id: 'a', nickname: 'A', stack: 100 }, { id: 'b', nickname: 'B', stack: 100 }];
const of = (view: { players: { id: string }[] }, id: string) => view.players.find(p => p.id === id) as HandReview['hand']['players'][number];
/** A (dealer / SB) folds preflop: A is a folded player, B wins without showdown. */
function folded() {
  const h = new HoldemHand(seeds, { deck: DECK });
  h.act('a', 'fold');
  assert.equal(h.complete, true);
  return h;
}

test('engine: folded player shows, hides and shows again each card on its own; others never get a hidden card', () => {
  const h = folded();
  const payouts = structuredClone(h.viewFor('').payouts), stacks = h.viewFor('').players.map(p => p.stack);
  assert.equal(h.setShownCards('a', [1], true), true);
  assert.deepEqual([of(h.viewFor('b'), 'a').shownCards, of(h.viewFor('b'), 'a').cards], [[null, '8d'], null]);
  assert.equal(h.setShownCards('a', [0], true), true);
  assert.deepEqual([of(h.viewFor('b'), 'a').revealed, of(h.viewFor('b'), 'a').cards], [true, ['7d', '8d']], 'both shown = revealed');
  // Hide the left card after both were shown: the table goes back to one shown card.
  assert.equal(h.setShownCards('a', [0], false), true);
  let a = of(h.viewFor('b'), 'a');
  assert.deepEqual([a.revealed, a.cards, a.shownCards], [false, null, [null, '8d']]);
  assert.equal(JSON.stringify(h.viewFor('')).includes('"7d"'), false, 'the hidden card is not sent to others / spectators');
  assert.deepEqual(of(h.viewFor('a'), 'a').cards, ['7d', '8d'], 'owner still sees both');
  assert.equal(h.setShownCards('a', [1], false), true);
  a = of(h.viewFor('b'), 'a');
  assert.deepEqual([a.revealed, a.cards, a.shownCards], [false, null, undefined], 'all hidden');
  // The review keeps every card that was ever shown.
  const r = of(h.reviewFor('').hand, 'a');
  assert.deepEqual([r.cards, r.revealed, r.voluntaryShown], [['7d', '8d'], true, [0, 1]]);
  // Show again.
  assert.equal(h.setShownCards('a', [0], true), true);
  assert.deepEqual(of(h.viewFor('b'), 'a').shownCards, ['7d', null]);
  assert.deepEqual(h.viewFor('').payouts, payouts, 'settlement unchanged');
  assert.deepEqual(h.viewFor('').players.map(p => p.stack), stacks, 'stacks unchanged');
});

test('engine: winner without showdown can show / hide / show again', () => {
  const h = folded();
  assert.equal(h.canShowCard('b', 0), true);
  h.setShownCards('b', [0], true);
  assert.deepEqual(of(h.viewFor('a'), 'b').shownCards, ['2c', null]);
  assert.equal(h.canHideCard('b', 0), true);
  h.setShownCards('b', [0], false);
  assert.deepEqual([of(h.viewFor('a'), 'b').shownCards, of(h.viewFor('a'), 'b').cards], [undefined, null]);
  h.setShownCards('b', [0], true);
  assert.deepEqual(of(h.viewFor('a'), 'b').shownCards, ['2c', null]);
});

test('engine: two cards in one request are one event (one revision); a repeat changes nothing', () => {
  const h = folded();
  const rev = h.revision;
  assert.equal(h.setShownCards('a', [0, 1], true), true);
  assert.equal(h.revision, rev + 1, 'one revision for the pair');
  assert.equal(h.setShownCards('a', [1, 0], true), false, 'repeat: no change');
  assert.equal(h.setShownCards('a', [0], true), false);
  assert.equal(h.revision, rev + 1, 'repeat: no new revision');
  assert.equal(h.setShownCards('a', [0, 1], false), true);
  assert.equal(h.revision, rev + 2);
  assert.equal(h.setShownCards('a', [0], false), false, 'hiding a hidden card: no change');
  assert.equal(h.revision, rev + 2);
  assert.throws(() => h.setShownCards('a', [], true));
  assert.throws(() => h.setShownCards('a', [2], true));
  assert.throws(() => h.setShownCards('z', [0], true), 'not dealt');
});

test('engine: running hand, showdown winner and all-in cards cannot be hidden; the mucked loser and the legacy reveal can', () => {
  const running = new HoldemHand(seeds, { deck: DECK });
  assert.throws(() => running.setShownCards('a', [0], true), 'hand running');
  assert.equal(running.canHideCard('a', 0), false);
  // Showdown: A wins, B mucks. The winner is public by the game.
  const sd = new HoldemHand(seeds, { deck: SHOWDOWN });
  sd.act('a', 'call');
  for (let guard = 0; guard < 10 && !sd.complete; guard++) sd.act(sd.actorId!, 'check');
  const winner = sd.viewFor('').payouts[0].playerId, loser = winner === 'a' ? 'b' : 'a';
  assert.throws(() => sd.setShownCards(winner, [0], false), 'showdown winner cannot hide');
  assert.throws(() => sd.setShownCards(winner, [0], true), 'nor show again');
  assert.equal(sd.canHideCard(winner, 0), false);
  // The mucked loser shows voluntarily: hideable. 6-4-4 wrap-up: the legacy whole-hand reveal (older clients) is the same
  // voluntary show of both cards, so a newer client can hide / show them again.
  sd.setShownCards(loser, [1], true);
  assert.equal(sd.setShownCards(loser, [1], false), true);
  sd.revealCards(loser);
  assert.deepEqual([of(sd.viewFor(winner), loser).revealed, of(sd.viewFor(winner), loser).cards?.length], [true, 2], 'legacy reveal: both public');
  assert.equal(sd.setShownCards(loser, [0], false), true, 'legacy reveal can be hidden by a newer client');
  assert.deepEqual(of(sd.viewFor(winner), loser).shownCards?.filter(Boolean).length, 1);
  assert.equal(sd.canReveal(loser), true, 'an older client can reveal the whole hand again');
  sd.revealCards(loser);
  assert.equal(of(sd.viewFor(winner), loser).revealed, true);
  assert.deepEqual(of(sd.reviewFor('').hand, loser).voluntaryShown, [0, 1], 'review: voluntary');
  // All-in exposure.
  const ai = new HoldemHand(seeds, { deck: DECK, runoutMs: 0 });
  ai.act('a', 'allIn'); ai.act('b', 'call');
  for (let guard = 0; guard < 10 && !ai.complete; guard++) ai.timeout();
  assert.equal(ai.complete, true);
  for (const id of ['a', 'b']) assert.throws(() => ai.setShownCards(id, [0], false), 'all-in cards stay public');
});

test('engine: mucked showdown loser shows, hides and shows again each card; the review keeps what was shown', () => {
  const sd = new HoldemHand(seeds, { deck: SHOWDOWN });
  sd.act('a', 'call');
  for (let guard = 0; guard < 10 && !sd.complete; guard++) sd.act(sd.actorId!, 'check');
  assert.equal(sd.viewFor('').payouts[0].playerId, 'a');
  const payouts = structuredClone(sd.viewFor('').payouts);
  assert.equal(of(sd.viewFor('a'), 'b').cards, null, 'loser mucked');
  assert.equal(sd.setShownCards('b', [0], true), true);
  assert.deepEqual(of(sd.viewFor('a'), 'b').shownCards, ['2c', null]);
  assert.equal(sd.setShownCards('b', [1], true), true);
  assert.deepEqual(of(sd.viewFor('a'), 'b').cards, ['2c', '3c']);
  assert.equal(sd.setShownCards('b', [0], false), true);
  assert.deepEqual([of(sd.viewFor('a'), 'b').cards, of(sd.viewFor('a'), 'b').shownCards], [null, [null, '3c']]);
  assert.equal(sd.setShownCards('b', [0], true), true);
  assert.deepEqual(of(sd.viewFor('a'), 'b').cards, ['2c', '3c']);
  assert.deepEqual(of(sd.reviewFor('').hand, 'b').voluntaryShown, [0, 1]);
  assert.deepEqual(sd.viewFor('').payouts, payouts, 'settlement unchanged');
});

test('engine: checkpoints keep the table state; an older checkpoint shows every shown card', () => {
  const h = folded();
  h.setShownCards('a', [0, 1], true);
  h.setShownCards('a', [0], false);
  const back = HoldemHand.restore(structuredClone(h.checkpoint()));
  assert.deepEqual(of(back.viewFor('b'), 'a').shownCards, [null, '8d']);
  assert.deepEqual(of(back.reviewFor('').hand, 'a').cards, ['7d', '8d'], 'history kept');
  const old = structuredClone(h.checkpoint()) as Record<string, unknown>;
  delete old.visible;
  const legacy = HoldemHand.restore(old as ReturnType<HoldemHand['checkpoint']>);
  assert.deepEqual(of(legacy.viewFor('b'), 'a').cards, ['7d', '8d'], 'no hiding before: all shown cards stay on the table');
  const bad = structuredClone(h.checkpoint()) as Record<string, unknown>;
  bad.visible = { a: [1, 5], b: [0], ghost: [0] };
  const cleaned = HoldemHand.restore(bad as ReturnType<HoldemHand['checkpoint']>);
  assert.deepEqual([of(cleaned.viewFor('a'), 'b').shownCards, of(cleaned.viewFor('b'), 'a').shownCards], [undefined, [null, '8d']], 'only shown cards of real players');
});

// ---------------------------------------------------------------- room protocol
async function start(host: Peer) {
  host.send({ type: 'startHand', previousHandId: null });
  return host.room(r => !!r.holdem && r.holdem.street !== 'complete');
}
async function foldPreflop(host: Peer, room: LobbyRoom) {
  host.send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action: 'fold' });
  return host.room(r => r.holdem?.id === room.holdem!.id && r.holdem.street === 'complete');
}
async function join(app: App, code: string, token: string, nickname: string) {
  const peer = await app.connect(token);
  peer.send({ type: 'join', code, nickname });
  return { peer, joined: await peer.next('joined') as Joined };
}
const seat = (room: LobbyRoom, id: string) => (room.holdem?.players.find(p => p.id === id) ?? {}) as NonNullable<LobbyRoom['holdem']>['players'][number];

test('room: setShownCards is advertised, own cards only, settled hand only; spectators see the table state', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const { host, hostId, code, guests } = await table(app);
  const b = guests[0];
  const watcher = await join(app, code, 'z:s1', 'Z');
  const room = await start(host);
  assert.equal(room.cardVisibility, true);
  host.send({ type: 'setShownCards', handId: room.holdem!.id, indexes: [0, 1], shown: true });
  assert.equal((await rejected(host, 'setShownCards')).reason, 'not_settled', 'nothing goes public during the hand');
  const done = await foldPreflop(host, room);
  const handId = done.holdem!.id, wait = done.nextHandAt;
  // One event for both cards: one new revision.
  host.send({ type: 'setShownCards', handId, indexes: [0, 1], shown: true });
  const both = await watcher.peer.room(r => !!seat(r, hostId).revealed);
  assert.deepEqual(seat(both, hostId).cards, ['7d', '8d']);
  assert.equal(both.holdem!.revision, done.holdem!.revision + 1);
  assert.equal(both.nextHandAt, wait, 'the wait is not extended');
  // Hide the left card: spectators and opponents lose it at once.
  watcher.peer.clear(); b.peer.clear();
  host.send({ type: 'setShownCards', handId, indexes: [0], shown: false });
  const hidden = await watcher.peer.room(r => r.holdem?.revision === both.holdem!.revision + 1);
  assert.deepEqual([seat(hidden, hostId).cards, seat(hidden, hostId).shownCards, seat(hidden, hostId).revealed], [null, [null, '8d'], false]);
  const opp = await b.peer.room(r => r.holdem?.revision === both.holdem!.revision + 1);
  assert.equal(seat(opp, hostId).cards, null);
  assert.equal(JSON.stringify(opp.holdem).includes('"7d"'), false, 'the hidden card is not in the live view');
  // The review keeps the card that was shown (FT-UI-026 policy: hiding never deletes shown info).
  assert.deepEqual(opp.handReviews![0].hand.players.find(p => p.id === hostId)!.cards, ['7d', '8d']);
  // Another member cannot touch my cards: the server only ever uses the socket's own member.
  watcher.peer.send({ type: 'setShownCards', handId, indexes: [1], shown: false });
  assert.equal((await rejected(watcher.peer, 'setShownCards')).reason, 'not_allowed', 'spectators have no cards');
  b.peer.send({ type: 'setShownCards', handId, indexes: [1], shown: false, playerId: hostId });
  await sleep(120); // b's own cards are hidden already: nothing changes, and A's cards cannot be targeted
  assert.deepEqual(seat(await host.room(r => (r.holdem?.revision ?? 0) >= hidden.holdem!.revision), hostId).shownCards, [null, '8d']);
  // A repeat changes nothing: no new revision.
  host.clear();
  host.send({ type: 'setShownCards', handId, indexes: [1], shown: true });
  await sleep(120);
  assert.equal(host.queue.some(m => m.type === 'room' && ((m as { room: LobbyRoom }).room.holdem?.revision ?? 0) > hidden.holdem!.revision), false, 'repeat ignored');
  // Malformed requests.
  for (const indexes of [[], [2], [0, 0], [0, 1, 1]]) {
    host.send({ type: 'setShownCards', handId, indexes, shown: true } as never);
    assert.equal((await host.error()).code, 'INVALID_REQUEST');
  }
  assert.deepEqual(hidden.holdem!.payouts, done.holdem!.payouts, 'results unchanged');
});

test('room: fast show / hide sequences are applied in order; reconnect and spectators get the final state', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 60_000 });
  const { host, hostId, code, guests } = await table(app);
  const b = guests[0];
  const done = await foldPreflop(host, await start(host));
  const handId = done.holdem!.id;
  const steps: [(0 | 1)[], boolean][] = [[[0], true], [[1], true], [[0], false], [[0], true], [[1], false], [[0], false], [[1], true]];
  for (const [indexes, shown] of steps) host.send({ type: 'setShownCards', handId, indexes, shown });
  const last = await b.peer.room(r => r.holdem?.revision === done.holdem!.revision + steps.length);
  assert.deepEqual(seat(last, hostId).shownCards, [null, '8d'], 'final state: only the right card');
  const watcher = await join(app, code, 'z:s1', 'Z');
  assert.deepEqual(seat(watcher.joined.room, hostId).shownCards, [null, '8d'], 'a new spectator gets the table state');
  b.peer.socket.terminate();
  const again = await reconnect(app, 'b:s1');
  assert.deepEqual(seat(again.joined.room, hostId).shownCards, [null, '8d'], 'a reconnecting player gets the table state');
  assert.equal(JSON.stringify(again.joined.room.holdem).includes('"7d"'), false);
});

test('room: rate cap and a late request for the previous hand', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 400, showRatePerSecond: 3 });
  const { host, guests } = await table(app);
  const b = guests[0];
  const done = await foldPreflop(host, await start(host));
  const handId = done.holdem!.id;
  for (let i = 0; i < 4; i++) b.peer.send({ type: 'setShownCards', handId, indexes: [0], shown: i % 2 === 0 });
  assert.equal((await rejected(b.peer, 'setShownCards')).reason, 'rate');
  const next = await host.room(r => !!r.holdem && r.holdem.id !== handId, 3000);
  assert.equal(seat(next, b.id).shownCards, undefined, 'the new hand starts with nothing shown');
  b.peer.send({ type: 'setShownCards', handId, indexes: [0], shown: true });
  assert.equal((await rejected(b.peer, 'setShownCards')).reason, 'stale_hand');
});

test('room: revealCards from an older client and setShownCards from a newer one agree (both directions)', async t => {
  const app = await setup(t, { deck: () => SHOWDOWN, nextHandMs: 60_000 });
  const { host, hostId, guests } = await table(app);
  const b = guests[0];
  const room = await start(host);
  // A is the dealer: call, then check down; A wins with aces, B (2c 3c) mucks.
  host.send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action: 'call' });
  let done = await host.room(r => r.holdem?.id === room.holdem!.id && (r.holdem.street === 'complete' || r.holdem.actorId !== hostId) && r.holdem.revision > room.holdem!.revision);
  for (let guard = 0; guard < 12 && done.holdem!.street !== 'complete'; guard++) {
    const actor = done.holdem!.actorId!, peer = actor === hostId ? host : b.peer;
    peer.send({ type: 'act', handId: done.holdem!.id, revision: done.holdem!.revision, action: 'check' });
    const rev = done.holdem!.revision;
    done = await host.room(r => (r.holdem?.revision ?? 0) > rev);
  }
  assert.equal(done.holdem!.street, 'complete');
  const handId = done.holdem!.id;
  assert.equal(seat(done, b.id).cards, null, 'loser mucked');
  // Older client: the whole-hand reveal.
  b.peer.send({ type: 'revealCards', handId });
  const shown = await host.room(r => !!seat(r, b.id).revealed);
  assert.deepEqual(seat(shown, b.id).cards, ['2c', '3c']);
  // Newer client (same member, e.g. after an update): hide the left card, show it again.
  b.peer.send({ type: 'setShownCards', handId, indexes: [0], shown: false });
  const hidden = await host.room(r => !!seat(r, b.id).shownCards && !seat(r, b.id).revealed);
  assert.deepEqual([seat(hidden, b.id).cards, seat(hidden, b.id).shownCards], [null, [null, '3c']]);
  // Older client again: showCard on the hidden card works; the winner (forced) stays fixed.
  b.peer.send({ type: 'showCard', handId, index: 0 });
  await host.room(r => !!seat(r, b.id).revealed);
  host.send({ type: 'setShownCards', handId, indexes: [0], shown: false });
  assert.equal((await rejected(host, 'setShownCards')).reason, 'not_allowed', 'showdown winner cannot hide');
  host.send({ type: 'revealCards', handId });
  await sleep(120);
  assert.deepEqual(done.holdem!.payouts, (await host.room(() => true)).holdem!.payouts, 'results unchanged');
});
