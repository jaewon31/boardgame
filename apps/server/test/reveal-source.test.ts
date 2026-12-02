import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Card, HandReview, ServerMessage } from '@boardgame/shared';
import { newDeck } from '../src/holdem/cards.ts';
import { HoldemHand } from '../src/holdem/hand.ts';
import { memoryStore, setup, table, type Joined } from './support/seat-harness.ts';

// FT-BUG-015 (Codex final review): voluntary reveal source for the legacy whole-hand reveal, mixed
// reveals, older checkpoints (unknown stays unknown) and restarts. Settlement is never affected.

// Heads-up, dealer A: B 2c 3c, A Ad Ah; board 5s 9h Jc | 4d | Kh — A wins with a pair of aces, B mucks.
const DECK: Card[] = ['2c', '14d', '3c', '14h', '6s', '5s', '9h', '11c', '7s', '4d', '8s', '13h'];
const deck = () => [...DECK, ...newDeck().filter(c => !DECK.includes(c))];
const seeds = [{ id: 'a', nickname: 'A', stack: 100 }, { id: 'b', nickname: 'B', stack: 100 }];
function showdown() {
  const h = new HoldemHand(seeds, { deck: deck() });
  h.act('a', 'call');
  for (let guard = 0; guard < 10 && !h.complete; guard++) h.act(h.actorId!, 'check');
  assert.equal(h.complete, true);
  return h;
}
const player = (r: HandReview, id: string) => r.hand.players.find(p => p.id === id)!;

test('legacy revealCards by the mucked loser is recorded as voluntary; the showdown winner stays a game reveal', () => {
  const h = showdown();
  const payouts = structuredClone(h.viewFor('').payouts);
  assert.equal(player(h.reviewFor(''), 'b').cards, null, 'loser mucked');
  h.revealCards('b');
  const r = h.reviewFor('');
  assert.deepEqual([player(r, 'b').cards, player(r, 'b').revealed, player(r, 'b').voluntaryShown], [['2c', '3c'], true, [0, 1]]);
  assert.equal(player(r, 'a').voluntaryShown, undefined, 'winner was revealed by the showdown, not voluntarily');
  assert.equal(r.revealSourcesKnown, true);
  assert.deepEqual(h.viewFor('').payouts, payouts, 'settlement unchanged');
});

test('mixed: one card with showCard, then the legacy whole-hand reveal → both voluntary, no double count', () => {
  const h = showdown();
  h.showCard('b', 1);
  assert.deepEqual(player(h.reviewFor(''), 'b').shownCards, [null, '3c']);
  h.revealCards('b');
  const b = player(h.reviewFor(''), 'b');
  assert.deepEqual([b.cards, b.voluntaryShown, b.shownCards], [['2c', '3c'], [0, 1], undefined]);
  assert.throws(() => h.showCard('b', 0), 'nothing left to show');
});

test('all-in exposure is a game reveal, never voluntary', () => {
  const h = new HoldemHand(seeds, { deck: deck(), runoutMs: 0 });
  h.act('a', 'allIn');
  h.act('b', 'call');
  for (let guard = 0; guard < 10 && !h.complete; guard++) h.timeout();
  const r = h.reviewFor('');
  assert.equal(r.hand.players.every(p => p.revealed && !p.voluntaryShown), true);
  assert.equal(r.revealSourcesKnown, true);
});

test('older checkpoint of a settled hand: reveal sources stay unknown; new reveals after restore are exact', () => {
  const h = showdown();
  h.revealCards('b'); // in an older version this left no source behind
  const old = structuredClone(h.checkpoint()) as Record<string, unknown>;
  delete old.sourcesKnown; delete old.shown; delete old.visible; // what 8cb9dfa / 9c32875 / 5adf453 checkpoints look like:
  old.revealed = [...(old.revealed as string[]), 'b']; // those versions stored the whole-hand reveal in the revealed set only
  const restored = HoldemHand.restore(old as ReturnType<HoldemHand['checkpoint']>);
  const r = restored.reviewFor('');
  assert.equal(r.revealSourcesKnown, undefined, 'not promoted to known');
  assert.equal(player(r, 'b').voluntaryShown, undefined, 'the old reveal is not guessed');
  assert.deepEqual(player(r, 'b').cards, ['2c', '3c'], 'still public as before');
  // A hand from an older checkpoint whose loser had not revealed yet: a new show is recorded exactly.
  const fresh = showdown();
  const older = structuredClone(fresh.checkpoint()) as Record<string, unknown>;
  delete older.sourcesKnown;
  const back = HoldemHand.restore(older as ReturnType<HoldemHand['checkpoint']>);
  back.showCard('b', 0);
  const r2 = back.reviewFor('');
  assert.deepEqual([player(r2, 'b').voluntaryShown, r2.revealSourcesKnown], [[0], undefined], 'new show exact, old ones stay unknown');
});

test('older checkpoint of an unfinished hand: nothing voluntary can exist yet, so sources are known', () => {
  const h = new HoldemHand(seeds, { deck: deck() });
  const old = structuredClone(h.checkpoint()) as Record<string, unknown>;
  delete old.sourcesKnown;
  const back = HoldemHand.restore(old as ReturnType<HoldemHand['checkpoint']>);
  back.act('a', 'call');
  for (let guard = 0; guard < 10 && !back.complete; guard++) back.act(back.actorId!, 'check');
  back.revealCards('b');
  const r = back.reviewFor('');
  assert.deepEqual([r.revealSourcesKnown, player(r, 'b').voluntaryShown, player(r, 'a').voluntaryShown], [true, [0, 1], undefined]);
});

test('server: legacy revealCards request is saved as voluntary and survives a restart', async t => {
  const store = memoryStore();
  const app = await setup(t, { store, deck, nextHandMs: 60_000 });
  const { host, hostId, guests: [b] } = await table(app);
  host.send({ type: 'startHand', previousHandId: null });
  let room = await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  const peers = { [hostId]: host, [b.id]: b.peer };
  while (room.holdem!.street !== 'complete') {
    const h = room.holdem!, actor = h.players.find(p => p.id === h.actorId)!;
    const owed = Math.max(...h.players.map(p => p.roundBet)) > actor.roundBet;
    peers[h.actorId!].send({ type: 'act', handId: h.id, revision: h.revision, action: owed ? 'call' : 'check' });
    const rev = h.revision;
    room = await host.room(r => (r.holdem?.revision ?? -1) > rev);
  }
  const handId = room.holdem!.id, payouts = room.holdem!.payouts;
  assert.equal(room.holdem!.players.find(p => p.id === b.id)!.cards, null, 'B (loser) mucked');
  b.peer.send({ type: 'revealCards', handId }); // an older client's whole-hand reveal
  room = await host.room(r => !!r.holdem?.players.find(p => p.id === b.id)?.revealed);
  assert.deepEqual(room.holdem!.payouts, payouts, 'results unchanged');
  const saved = store.saved!.rooms[0].reviews!.find(r => r.public.hand.id === handId)!;
  assert.deepEqual([saved.public.hand.players.find(p => p.id === b.id)!.voluntaryShown, saved.public.revealSourcesKnown], [[0, 1], true]);
  assert.equal((store.saved!.rooms[0].hand as { sourcesKnown?: boolean }).sourcesKnown, true, 'marker saved in the checkpoint');
  // Restart: the same source information comes back (no downgrade, no guess).
  await app.close();
  const app2 = await setup(t, { store: memoryStore(structuredClone(store.saved!)), deck, nextHandMs: 60_000 });
  const peer = await app2.connect('a:s1');
  peer.send({ type: 'currentRoom', reviewIndex: true });
  await peer.next('joined') as Joined;
  peer.send({ type: 'handReview', handId });
  const review = (await peer.next('handReview') as Extract<ServerMessage, { type: 'handReview' }>).review;
  assert.deepEqual([player(review, b.id).voluntaryShown, player(review, hostId).voluntaryShown, review.revealSourcesKnown], [[0, 1], undefined, true]);
  assert.equal(player(review, hostId).cards!.length, 2, 'own cards');

});
