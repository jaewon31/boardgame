import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const load = file => import(pathToFileURL(resolve(file)));
const { setup, table, reconnect, memoryStore, total } = await load('apps/server/test/support/seat-harness.ts');
const { newDeck } = await load('apps/server/src/holdem/cards.ts');
const { calculateEquity } = await load('apps/mobile/src/services/showdownEquity.ts');
const { normalizeInviteInput, isInviteCode } = await load('apps/mobile/src/services/invite.ts');

for (const [action, calls] of [['call', true], ['check', false]]) {
  test('PLAY-02 stale same-street ' + action, async t => {
    const store = memoryStore();
    const app = await setup(t, { store });
    const { host, hostId, guests: [{ peer, id }] } = await table(app);
    host.send({ type: 'requestRebuy', amount: 1000 });
    await host.room(r => r.players.find(p => p.id === hostId).stack === 2000);
    host.send({ type: 'startHand', previousHandId: null });
    const { holdem: old } = await peer.room(r => !!r.holdem);
    assert.equal(old.actorId, hostId);
    assert.equal(old.bigBlindId, id);
    const own = h => h.players.find(p => p.id === id);
    assert.equal(own(old).roundBet, old.bigBlind);
    const request = { type: 'preAction', action, handId: old.id, street: old.street, requestId: randomUUID() };
    if (!calls) {
      peer.send({ ...request, requestId: randomUUID() });
      await peer.room(r => !!r.preAction?.checkOnly);
    }
    host.send({ type: 'act', action: 'allIn', handId: old.id, revision: old.revision });
    const raised = await host.room(r => r.holdem?.actorId === id && r.holdem.revision > old.revision);
    const turnDeadline = raised.holdem.deadline;
    assert.ok(turnDeadline > Date.now());
    peer.send(request);
    if (calls) {
      const called = await host.room(r => r.holdem?.id === old.id && own(r.holdem).stack === 0);
      assert.equal(own(called.holdem).totalBet, 1000);
      assert.equal(own(called.holdem).folded, false);
      console.log('Legacy CALL: BB totalBet', own(old).totalBet, '->', own(called.holdem).totalBet, 'stack -> 0');
    } else {
      assert.equal((await peer.error()).code, 'PRE_ACTION_INVALID');
      const cancelled = await peer.room(r => r.holdem?.actorId === id && !r.preAction);
      assert.equal(cancelled.holdem.revision, raised.holdem.revision);
      assert.equal(cancelled.holdem.deadline, turnDeadline);
      const live = await reconnect(app, 'b:s1');
      assert.equal(live.joined.room.preAction, null);
      await app.close();
      const restored = await setup(t, { store });
      const again = await reconnect(restored, 'b:s1');
      assert.equal(again.joined.room.preAction, null);
      assert.equal(own(again.joined.room.holdem).stack, own(old).stack);
    }
  });
}

test('PLAY-05 disconnect publishes, reconnect and duplicate requests preserve settlement', async t => {
  const top = ['2c','14s','7d','14h','3s','8h','9c','13d','4d'];
  const app = await setup(t, { riverSqueezeMs: 6000, nextHandMs: 300,
    deck: () => [...top, ...newDeck().filter(card => !top.includes(card))] });
  const { host, hostId, guests: [{ peer, id }] } = await table(app);
  const peers = { [hostId]: host, [id]: peer };
  host.send({ type: 'startHand', previousHandId: null });
  let room = await host.room(r => !!r.holdem);
  for (const action of ['allIn','call']) {
    const { id: handId, revision, actorId } = room.holdem;
    peers[actorId].send({ type: 'act', action, handId, revision });
    room = await host.room(r => r.holdem?.revision > revision);
  }
  const hostSqueeze = await host.room(r => r.holdem?.runout?.phase === 'squeezing');
  const { holdem } = hostSqueeze;
  const squeezer = holdem.runout.playerId;
  const observer = peers[squeezer === hostId ? id : hostId];
  const publicBefore = observer === host ? hostSqueeze : await observer.room(r => r.holdem?.runout?.phase === 'squeezing');
  assert.equal(publicBefore.holdem.board.length, 4);
  assert.equal(publicBefore.holdem.runout.card, null);
  const privateBefore = await peers[squeezer].room(r => r.holdem?.runout?.phase === 'squeezing');
  const privateCard = privateBefore.holdem.runout.card;
  assert.ok(privateCard);
  const token = squeezer === hostId ? 'a:s1' : 'b:s1';
  peers[squeezer].socket.terminate();
  const resumed = await reconnect(app, token);
  assert.equal(resumed.joined.playerId, squeezer);
  assert.equal(resumed.joined.room.holdem.board.at(-1), privateCard);
  assert.equal(resumed.joined.room.holdem.runout?.card ?? null, null);
  for (let n = 0; n < 3; n++) resumed.peer.send({ type: 'revealRiver', handId: holdem.id });
  const done = await observer.room(r => r.holdem?.id === holdem.id && r.holdem.street === 'complete');
  assert.equal(done.holdem.board.at(-1), privateCard);
  assert.equal(done.holdem.payouts.reduce((sum, p) => sum + p.amount, 0), 2000);
  assert.equal(total(done), 2000);
  assert.equal(done.nextHandAt, null, 'heads-up bust leaves no next hand scheduled');
});

test('PLAY-04 hand-counted outs, ties and pot eligibility', async () => {
  const eq = (board, cards, knownExtra = [], pots = [{ amount: 100, eligibleIds: ['A','B'] }]) =>
    calculateEquity({ handId: 'codex', board, players: cards.map((cards, i) => ({ id: 'ABC'[i], cards })), knownExtra, pots });
  const within = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, [actual, expected]);
  const outs = await eq(['12h','7h','2c','3d'], [['12s','12d'],['14h','13h']]);
  // Nine remaining hearts, except 2h and 3h pair the board and give the set a full house.
  assert.equal(outs.samples, 44);
  within(outs.shares.find(p => p.id === 'B').share, 7 / 44);
  const blocked = await eq(['12h','7h','2c','3d'], [['12s','12d'],['14h','13h']], ['4h']);
  within(blocked.shares.find(p => p.id === 'B').share, 6 / 43);
  const split = await eq(['14s','13s','12s','11s','10s'], [['2c','3d'],['2h','3h']]);
  for (const p of split.pots[0].players) assert.deepEqual([p.win,p.tie,p.share], [0,1,0.5]);
  const side = await eq(['14h','14d','14c','2s','3c'], [['13h','13d'],['12s','12d'],['11s','10s']], [],
    [{ amount: 90, eligibleIds: ['A','B','C'] }, { amount: 60, eligibleIds: ['B','C'] }]);
  assert.deepEqual(side.shares.map(p => p.share), [0.6,0.4,0]);
});

test('PLAY-01 preserve valid ASCII and convert representative keyboard/paste strings', () => {
  for (const [input, expected] of [['aB3d5fGh','AB3D5FGH'],['뮤3ㅇ5ㄹ호','AB3D5FGH'],['ＡＢ３Ｄ５ＦＧＨ','AB3D5FGH'],['\t AB3D-5FGH\n','AB3D5FGH'],[' https://example.invalid/join/AB3D5FGH?source=chat ','AB3D5FGH']]) {
    assert.equal(normalizeInviteInput(input), expected);
    assert.ok(isInviteCode(expected));
  }
  assert.equal(isInviteCode(normalizeInviteInput('AB0D5FGH')), false);
});
