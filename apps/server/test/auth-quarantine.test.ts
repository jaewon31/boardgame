// FT-BUG-033 x FT-BUG-027 (R711-R2-02): a definite auth refusal inside a stopped (quarantined) room only ends that
// socket's access (4004). Nothing is scheduled, settled, recorded or moved; the saved state stays as it was, and the
// member stays in the saved state for the restart. Ordinary-room behaviour is covered by auth-recovery.test.ts.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { memoryStore, setup, sleep, stubAuth, table, type ErrorMessage } from './support/seat-harness.ts';

const SUSPENDED = /서버 오류로 이 방의 진행을 멈췄어요/;

test('auth refusal in a quarantined room: 4004, no statistics, no chip change, saved state unchanged, member kept for the restart', async t => {
  const store = memoryStore(), recorded: string[] = [], revoked = new Set<string>();
  let armed = false;
  const app = await setup(t, { store, authorize: stubAuth({ revoked }), roomError: () => {}, recordHand: (id: string) => { recorded.push(id); },
    faultHook: (p: string) => { if (armed && p === 'hand_settled') { armed = false; throw new Error('after settlement'); } } });
  const s = await table(app);
  s.host.send({ type: 'startHand', previousHandId: null });
  const h = (await s.host.room(r => !!r.holdem)).holdem!;
  const peers = { [s.hostId]: s.host, [s.guests[0].id]: s.guests[0].peer };
  armed = true;
  peers[h.actorId!].send({ type: 'act', handId: h.id, revision: h.revision, action: 'fold' });
  assert.match((await s.host.next('error') as ErrorMessage).message, SUSPENDED);
  const saved = JSON.stringify(store.saved);

  const guest = s.guests[0].peer;
  assert.match((await guest.next('error') as ErrorMessage).message, SUSPENDED);
  revoked.add('b:s1');
  guest.token = 'b:s1:2'; // 7-3-2: the next check of the ended login (a refreshed token of it; per-token cache)
  guest.clear();
  const closed = once(guest.socket, 'close');
  guest.send({ type: 'ping', id: 1 });
  const [code] = await closed;
  assert.equal(code, 4004);
  assert.deepEqual(guest.queue.map(m => m.type), ['error'], 'nothing but the refusal reaches the refused socket');
  assert.equal((guest.queue[0] as ErrorMessage).code, 'AUTH_REQUIRED');
  await sleep(150); // longer than the 20 ms offline grace of this harness: nothing may be scheduled in a stopped room
  assert.equal(recorded.length, 0, 'no statistics');
  assert.equal(JSON.stringify(store.saved), saved, 'saved state untouched');

  // The member was not removed (saved state above still holds it). As for any disconnect, a stopped room admits
  // no one until the restart (R711-01): a valid login of the same account gets the suspension notice, not a removal.
  const back = await app.connect('b:s2');
  back.send({ type: 'currentRoom' });
  assert.match((await back.next('error') as ErrorMessage).message, SUSPENDED);
  assert.ok(store.saved!.rooms.find(r => r.code === s.code)!.players.some(p => p.id === s.guests[0].id), 'member kept');
});
