import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Card, LobbyRoom, ServerMessage } from '@boardgame/shared';
import { newDeck } from '../src/holdem/cards.ts';
import { reconnect, setup, sleep, table, type App, type Joined, type Peer } from './support/seat-harness.ts';

// FT-BUG-013 (Codex independent review B): a rabbit-extended wait must survive a player shortage
// and a return (stand up / re-seat, disconnect / reconnect, host change, timer cancel + re-schedule).

type Rejected = Extract<ServerMessage, { type: 'requestRejected' }>;
const DECK: Card[] = ['2c', '7d', '3c', '8d', ...newDeck().filter(c => !['2c', '7d', '3c', '8d'].includes(c))];
async function settledHeadsUp(app: App) {
  const t = await table(app);
  const b = t.guests[0];
  t.host.send({ type: 'startHand', previousHandId: null });
  const room = await t.host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  t.host.send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action: 'fold' });
  const done = await t.host.room(r => r.holdem?.id === room.holdem!.id && r.holdem.street === 'complete');
  return { ...t, b, done, handId: done.holdem!.id, endedNear: Date.now() };
}
async function reseat(host: Peer, b: { peer: Peer; id: string }, seat = 1) {
  b.peer.send({ type: 'requestSeat', seat });
  const pending = await host.room(r => r.seatRequests?.some(q => q.playerId === b.id) ?? false);
  host.send({ type: 'resolveSeatRequest', requestId: pending.seatRequests!.find(q => q.playerId === b.id)!.id, approve: true });
  return host.room(r => r.players.find(p => p.id === b.id)?.seat === seat && !!r.nextHandAt);
}
const nextHand = (host: Peer, handId: string, ms = 12_000) => host.room(r => !!r.holdem && r.holdem.id !== handId, ms);

test('Codex repro at the real 5 s / 8 s: rabbit → stand up → re-seat keeps the hand end + 8 s (not now + 5 s)', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 5_000 }); // rabbitWaitMs default 8000
  const s = await settledHeadsUp(app);
  const base = s.done.nextHandAt!;
  s.b.peer.send({ type: 'rabbitHunt', handId: s.handId });
  await s.b.peer.next('rabbit');
  const extended = (await s.host.room(r => (r.nextHandAt ?? 0) > base)).nextHandAt!;
  assert.ok(Math.abs(extended - base - 3_000) < 60, `5 s → 8 s after the hand end (${extended - base})`);
  s.b.peer.send({ type: 'standUp' });
  const short = await s.host.room(r => r.players.find(p => p.id === s.b.id)?.seat === null);
  assert.equal(short.nextHandAt, null, 'shortage: no countdown shown');
  await sleep(300);
  const back = await reseat(s.host, s.b);
  assert.equal(back.nextHandAt, extended, 'the confirmed wait is not shortened by the re-seat');
  const next = await nextHand(s.host, s.handId);
  assert.ok(Date.now() >= extended - 30, 'next hand did not start before the hand end + 8 s');
  assert.equal(next.holdem!.number, s.done.holdem!.number + 1);
  await sleep(300);
  assert.equal(s.host.queue.some(m => m.type === 'room' && (m.room.holdem?.number ?? 0) > next.holdem!.number), false, 'started once');
});

test('rabbit wait survives disconnect/reconnect and a host change; repeated requests never pass 8 s', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 400, rabbitWaitMs: 900 });
  const s = await table(app, [['b:s1', 'B', 1], ['c:s1', 'C', 2]]);
  const [b, c] = s.guests;
  s.host.send({ type: 'startHand', previousHandId: null });
  let room = await s.host.room(r => !!r.holdem && r.holdem.street !== 'complete');
  for (let guard = 0; guard < 4 && room.holdem!.street !== 'complete'; guard++) {
    const actor = room.holdem!.actorId!, peer = actor === b.id ? b.peer : actor === c.id ? c.peer : s.host;
    peer.send({ type: 'act', handId: room.holdem!.id, revision: room.holdem!.revision, action: 'fold' });
    room = await s.host.room(r => r.holdem!.revision > room.holdem!.revision);
  }
  const handId = room.holdem!.id, base = room.nextHandAt!;
  c.peer.send({ type: 'rabbitHunt', handId });
  await c.peer.next('rabbit');
  const extended = (await s.host.room(r => (r.nextHandAt ?? 0) > base)).nextHandAt!;
  for (const p of [b.peer, s.host]) { p.send({ type: 'rabbitHunt', handId }); await p.next('rabbit'); }
  // Host leaves (host moves to B): two players remain, the confirmed time stands.
  s.host.send({ type: 'leave' });
  const afterHost = await b.peer.room(r => r.hostId === b.id);
  assert.equal(afterHost.nextHandAt, extended, 'host change keeps the time; repeated requests did not extend it');
  // C drops (shortage) and comes back before the time.
  c.peer.socket.terminate();
  await b.peer.room(r => r.players.find(p => p.id === c.id)?.connected === false);
  const back = await reconnect(app, 'c:s1');
  assert.equal(back.joined.room.nextHandAt, extended, 'reconnect before the time: unchanged');
  const next = await b.peer.room(r => !!r.holdem && r.holdem.id !== handId, 3000);
  assert.ok(Date.now() >= extended - 30);
  void next;
});

test('first request while no next hand is scheduled sets the hand end + 8 s; returning later follows the old policy', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 300, rabbitWaitMs: 800 });
  const s = await settledHeadsUp(app);
  s.b.peer.send({ type: 'standUp' });
  await s.host.room(r => r.players.find(p => p.id === s.b.id)?.seat === null);
  await sleep(350); // past the 300 ms base; rabbit requests are still open (< 800 ms)
  s.host.send({ type: 'rabbitHunt', handId: s.handId });
  await s.host.next('rabbit');
  const early = await reseat(s.host, s.b);
  assert.ok(early.nextHandAt! - s.endedNear > 700 && early.nextHandAt! - s.endedNear < 900, `returned before 8 s: starts at the hand end + 8 s (${early.nextHandAt! - s.endedNear})`);
  // Stand up again and come back after the confirmed time: the existing policy (a fresh wait).
  s.b.peer.send({ type: 'standUp' });
  await s.host.room(r => r.players.find(p => p.id === s.b.id)?.seat === null);
  await sleep(600);
  s.b.peer.send({ type: 'rabbitHunt', handId: s.handId });
  assert.equal((await s.b.peer.next('requestRejected') as Rejected).reason, 'closed', 'request window (8 s) is separate from the start condition');
  const late = await reseat(s.host, s.b);
  const fresh = late.nextHandAt! - Date.now();
  assert.ok(fresh > 150 && fresh <= 320, `after the confirmed time: now + base wait (${fresh})`);
  await nextHand(s.host, s.handId, 3000);
});

test('without rabbit: a shortage and return before the base wait keeps the hand end + 5 s', async t => {
  const app = await setup(t, { deck: () => DECK, nextHandMs: 600 });
  const s = await settledHeadsUp(app);
  const base = s.done.nextHandAt!;
  s.b.peer.send({ type: 'standUp' });
  await s.host.room(r => r.players.find(p => p.id === s.b.id)?.seat === null);
  const back = await reseat(s.host, s.b);
  assert.equal(back.nextHandAt, base, 'neither shortened nor restarted');
  await nextHand(s.host, s.handId, 3000);
});
