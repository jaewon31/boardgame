import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Card, LobbyRoom } from '@boardgame/shared';
import { setup, sleep, table, total } from './support/seat-harness.ts';
import { newDeck } from '../src/holdem/cards.ts';

// 7-5 PLAY-05: the squeezer's client publishes the river as soon as the card is fully open. That request can repeat
// (button + auto) or cross the server's own deadline reveal. The river must be published, settled and the next hand
// scheduled exactly once, and a request for a river already on the board must not raise an error.

/** Heads-up: the second player (A A) leads the first (2 7) on the turn, so the first squeezes the river. */
function deck(): Card[] {
  const top = ['2c', '14s', '7d', '14h', '3s', '8h', '9c', '13d', '4d'] as Card[];
  return [...top, ...newDeck().filter(c => !top.includes(c))];
}
async function squeezing(riverSqueezeMs: number, t: Parameters<typeof setup>[0]) {
  const app = await setup(t, { deck, riverSqueezeMs, runoutMs: 5, nextHandMs: 60_000 });
  const { host, hostId, guests: [guest] } = await table(app);
  const peers: Record<string, typeof host> = { [hostId]: host, [guest.id]: guest.peer };
  host.send({ type: 'startHand', previousHandId: null });
  let room = await host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  for (const action of ['allIn', 'call']) {
    const actor = room.holdem!.actorId!, revision = room.holdem!.revision;
    peers[actor].send({ type: 'act', handId: room.holdem!.id, revision, action });
    room = await host.room(r => !!r.holdem && r.holdem.revision > revision);
  }
  room = await host.room(r => r.holdem?.runout?.phase === 'squeezing', 3000);
  const squeezer = room.holdem!.runout!.playerId!;
  return { app, host, peers, room, squeezer, peer: peers[squeezer] };
}
const errorsWithin = async (peer: { queue: { type: string }[] }, ms: number) => { await sleep(ms); return peer.queue.filter(m => m.type === 'error'); };

test('PLAY-05 repeated reveal requests publish the river and settle once, without an error', async t => {
  const { host, room, peer } = await squeezing(5000, t);
  const handId = room.holdem!.id;
  peer.send({ type: 'revealRiver', handId });
  peer.send({ type: 'revealRiver', handId });          // fully opened + button / retry in flight
  const done = await host.room(r => r.holdem?.street === 'complete', 3000);
  assert.equal(done.holdem!.board.length, 5);
  assert.equal(done.holdem!.payouts.reduce((s, p) => s + p.amount, 0), 2000, 'the pot is paid once');
  assert.equal(total(done), 2000);
  peer.send({ type: 'revealRiver', handId });          // very late duplicate
  assert.deepEqual(await errorsWithin(peer, 120), [], 'no error for a river already public');
  const after = host.queue.filter(m => m.type === 'room').map(m => (m as { room: LobbyRoom }).room.holdem);
  assert.ok(after.every(h => !h || h.id === handId), 'no extra hand started');
  assert.ok(after.every(h => !h || h.revision <= done.holdem!.revision), 'nothing changed after settlement');
});

test('PLAY-05 the client reveal crossing the deadline auto reveal changes nothing twice', async t => {
  const { host, room, peer, squeezer } = await squeezing(150, t);
  const handId = room.holdem!.id;
  const revealed = await host.room(r => r.holdem?.id === handId && r.holdem.board.length === 5, 3000); // server deadline reveal
  peer.send({ type: 'revealRiver', handId });          // the fully-open request arrives just after it
  assert.deepEqual(await errorsWithin(peer, 150), [], 'no error shown to the squeezer');
  const done = revealed.holdem!.street === 'complete' ? revealed : await host.room(r => r.holdem?.street === 'complete', 3000);
  assert.equal(done.holdem!.payouts.reduce((s, p) => s + p.amount, 0), 2000);
  assert.equal(total(done), 2000);
  // Authority unchanged: someone else may still not publish a river under squeeze.
  const again = await squeezing(5000, t);
  const other = Object.keys(again.peers).find(id => id !== again.squeezer)!;
  again.peers[other].send({ type: 'revealRiver', handId: again.room.holdem!.id });
  assert.equal((await again.peers[other].error()).code, 'GAME_ERROR');
  assert.ok(squeezer);
});

// 7-5 R1 (PLAY-05 follow-up): with enough chips left for another hand, the fully-open reveal racing the manual button
// and the server's deadline reveal settles once and the next hand starts exactly once, at its scheduled time.
test('PLAY-05 reveal races (button + full open + deadline): one settlement, next hand once at the scheduled time', async t => {
  // Three-handed, dealt round-robin (player i gets cards i and i+3): three different pocket pairs on a dry board, so
  // whoever goes all-in, someone trails on the turn and squeezes; the third player folds and keeps chips.
  const top = ['14c', '13c', '12c', '14d', '13d', '12d', '2s', '7h', '9d', '4c', '5s'] as Card[];
  const nextHandMs = 400;
  const app = await setup(t, { deck: () => [...top, ...newDeck().filter(c => !top.includes(c))], riverSqueezeMs: 150, runoutMs: 5, nextHandMs });
  const { host, hostId, guests } = await table(app, [['b:s1', 'B', 1], ['c:s1', 'C', 2]]);
  const peers: Record<string, typeof host> = { [hostId]: host, ...Object.fromEntries(guests.map(g => [g.id, g.peer])) };
  host.send({ type: 'startHand', previousHandId: null });
  let room = await host.room(r => !!r.holdem && r.holdem.street === 'preflop');
  const handId = room.holdem!.id, number = room.holdem!.number;
  for (const action of ['allIn', 'call', 'fold']) {
    const actor = room.holdem!.actorId!, revision = room.holdem!.revision;
    peers[actor].send({ type: 'act', handId, revision, action });
    room = await host.room(r => !!r.holdem && r.holdem.revision > revision);
  }
  room = await host.room(r => r.holdem?.runout?.phase === 'squeezing', 3000);
  const squeezer = peers[room.holdem!.runout!.playerId!];
  await sleep(140);                                            // right at the 150 ms deadline: the server reveal races these
  squeezer.send({ type: 'revealRiver', handId });             // fully opened
  squeezer.send({ type: 'revealRiver', handId });             // manual button
  const done = await host.room(r => r.holdem?.id === handId && r.holdem.street === 'complete', 3000);
  const paid = done.holdem!.payouts.reduce((s, p) => s + p.amount, 0);
  assert.equal(paid, done.holdem!.pot, 'the pot is paid once');
  assert.equal(total(done), 3000, 'chips conserved');
  assert.ok(done.fundedPlayers! >= 2, 'enough chips for another hand');
  const due = done.nextHandAt!;
  assert.ok(typeof due === 'number' && due > Date.now() - 50, 'next hand scheduled');
  squeezer.send({ type: 'revealRiver', handId });             // very late duplicate
  const next = await host.room(r => !!r.holdem && r.holdem.id !== handId, nextHandMs + 2000);
  const startedAt = Date.now();
  assert.equal(next.holdem!.number, number + 1, 'the following hand');
  t.diagnostic(`next hand started ${startedAt - due} ms after nextHandAt (nextHandMs ${nextHandMs})`);
  assert.ok(startedAt >= due - 5, `not before the scheduled time (${startedAt - due} ms)`);
  assert.ok(startedAt - due < 250, `at the scheduled time (${startedAt - due} ms late)`);
  await sleep(nextHandMs * 2);
  // Snapshots still queued from the settled hand are ignored; any other hand id or number would be an extra start.
  const later = host.queue.filter(m => m.type === 'room').map(m => (m as { room: LobbyRoom }).room.holdem).filter(h => h && h.id !== handId);
  assert.deepEqual([...new Set([next.holdem!.id, ...later.map(h => h!.id)])], [next.holdem!.id], 'no second new hand');
  assert.ok(later.every(h => h!.number === number + 1), 'no later hand number');
  const errors = Object.values(peers).flatMap(p => p.queue.filter(m => m.type === 'error'));
  assert.deepEqual(errors, [], 'no error from any reveal request');
});
