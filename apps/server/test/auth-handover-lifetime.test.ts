// FT-BUG-033 R2 P1-01 (Codex 2nd review): the record that another login of the account took a membership must outlive
// that membership. A late auth answer for an older login, whose check started before the takeover, must not join,
// recreate or take back the membership after the newer login left, dropped or expired. The record lives exactly while
// some auth check that started before it is pending, and is dropped when the last such check ends (answer, refusal,
// outage or the RPC's own timeout), also when that check's socket closed meanwhile.
// Every interleaving is forced with deferred RPC answers (SupabaseFake.gate) after observing that the RPC started.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { ServerMessage } from '@boardgame/shared';
import { type App, type Fault, type Identity, type Peer, identity, setup, table, until, view } from './support/auth-harness.ts';

type Joined = Extract<ServerMessage, { type: 'joined' }>;
const accountNo = (id: Identity) => Number(id.account.slice(-12));
const started = (app: App, token: string) => app.fake.started.get(token) ?? 0;
const roomFrames = (p: Peer) => p.queue.filter(m => m.type === 'room').length;
const records = (app: App) => { const s = app.lobby.stats(); return { pending: s.authPending, changes: s.loginChanges }; };

/** Host + one guest (no hand running), as in Codex's scene. */
async function scene(tc: TestContext, options: Parameters<typeof setup>[1] = {}) {
  const app = await setup(tc, options), room = await table(app, 1, false), who = room.all[1];
  return { app, room, who, acct: accountNo(who.ident), at: await view(room.host, who.id) };
}
/** Send `request` on a new socket of `id` and hold its RPC answer; resolves once the RPC has really started. */
async function held(app: App, id: Identity, request: Record<string, unknown>) {
  const release = app.fake.gate(id.token);
  const peer = await app.connect(id);
  const before = started(app, id.token);
  peer.send(request);
  await until(() => started(app, id.token) === before + 1);
  return { peer, release };
}
async function takeOver(app: App, id: Identity) {
  const peer = await app.connect(id);
  peer.send({ type: 'currentRoom' });
  return { peer, joined: await peer.next('joined') as Joined };
}
async function alive(peer: Peer) { const id = Math.floor(Math.random() * 1e9); peer.send({ type: 'ping', id }); await peer.next('pong', m => m.type === 'pong' && m.id === id); assert.equal(peer.closeCode, undefined); }
/** The stale answer is refused with 4003 and nothing reaches its socket or the room. */
async function refusedStale(peer: Peer, release: (f: Fault) => void, observer: Peer, answer: Fault = 'ok') {
  await alive(observer); // earlier broadcasts are in before counting
  const frames = roomFrames(observer);
  release(answer);
  assert.equal(await peer.closed(), answer === 'ok' ? 4003 : 4004);
  assert.ok(!peer.queue.some(m => m.type === 'joined' || m.type === 'room'), 'stale request gets no membership or room data');
  await alive(observer);
  assert.equal(roomFrames(observer), frames, 'no broadcast: the room did not change');
}
async function drained(app: App) { await until(() => records(app).pending === 0); assert.deepEqual(records(app), { pending: 0, changes: 0 }); }

test('R2 P1-01 Codex scene: A pending -> B takes over -> B leaves -> A late ok: 4003, no membership revived', async tc => {
  const { app, room, who, acct } = await scene(tc);
  const a = await held(app, who.ident, { type: 'join', code: room.code, nickname: 'Old' });
  const b = await takeOver(app, app.fake.register(identity(acct)));
  assert.equal(b.joined.playerId, who.id);
  b.peer.send({ type: 'leave' }); await b.peer.next('left');
  const gone = await view(room.host, who.id);
  assert.equal(gone.member, false);
  assert.deepEqual(records(app), { pending: 1, changes: 1 }, 'the takeover is kept while A\'s older check is pending');
  await refusedStale(a.peer, a.release, room.host);
  assert.deepEqual(await view(room.host, who.id), gone, 'members, host and seats as B\'s leave left them');
  assert.ok(app.logs.some(e => e.event === 'ws_auth_superseded'));
  await drained(app);
});

for (const end of ['drop', 'expire'] as const) {
  test(`R2 P1-01 A pending -> B takes over -> B ${end === 'drop' ? 'connection drops (seat held)' : 'seat protection expires (member removed)'} -> A late ok: 4003`, async tc => {
    const { app, room, who, acct } = await scene(tc, end === 'expire' ? { seatRetentionMs: 300 } : {});
    const a = await held(app, who.ident, { type: 'currentRoom' });
    const b = await takeOver(app, app.fake.register(identity(acct)));
    b.peer.socket.terminate();
    if (end === 'drop') await until(() => room.host.lastRoom?.players.find(p => p.id === who.id)?.connected === false);
    else await until(() => !room.host.lastRoom?.players.some(p => p.id === who.id), 3000);
    const before = await view(room.host, who.id);
    if (end === 'drop') assert.deepEqual([before.member, before.connected, before.seat], [true, false, 1]);
    else assert.equal(before.member, false);
    await refusedStale(a.peer, a.release, room.host);
    assert.deepEqual(await view(room.host, who.id), before, 'seat, chips, host, hold deadline unchanged');
    await drained(app);
  });
}

test('R2 P1-01 B leaves, then B and a new device come back normally; only the older check is refused (chips kept)', async tc => {
  const { app, room, who, acct, at } = await scene(tc);
  const a = await held(app, who.ident, { type: 'join', code: room.code, nickname: 'Old' });
  const bId = app.fake.register(identity(acct));
  const b = await takeOver(app, bId);
  b.peer.send({ type: 'leave' }); await b.peer.next('left');
  // B's own login comes back (its check starts after its own change).
  const back = await app.connect(bId);
  back.send({ type: 'join', code: room.code, nickname: 'Back' });
  const joined = await back.next('joined') as Joined;
  assert.equal(joined.playerId, who.id, 'the kept ledger entry returns the same player');
  assert.equal(joined.room.players.find(p => p.id === who.id)!.stack, at.stack, 'chips kept by the ledger');
  await refusedStale(a.peer, a.release, room.host);
  await alive(back);
  // A newer device whose check starts now (after every change) takes over normally: no blanket refusal.
  const c = await takeOver(app, app.fake.register(identity(acct)));
  assert.equal(c.joined.playerId, who.id);
  assert.equal(await back.closed(), 4003);
  await drained(app);
});

test('R2 P1-01 new device joins while the old check is still pending after B left: joins normally; the old one is refused', async tc => {
  const { app, room, who, acct, at } = await scene(tc);
  const a = await held(app, who.ident, { type: 'currentRoom' });
  const b = await takeOver(app, app.fake.register(identity(acct)));
  b.peer.send({ type: 'leave' }); await b.peer.next('left');
  const c = { peer: await app.connect(app.fake.register(identity(acct))) };
  c.peer.send({ type: 'join', code: room.code, nickname: 'New' });
  const cj = await c.peer.next('joined') as Joined;
  assert.equal(cj.room.players.find(p => p.id === cj.playerId)!.stack, at.stack);
  await refusedStale(a.peer, a.release, room.host);
  await alive(c.peer);
  await drained(app);
});

test('R2 P1-01 A -> B -> C chain, C (the last member) leaves: A\'s and B\'s pending checks are both refused', async tc => {
  const { app, room, who, acct } = await scene(tc);
  const a = await held(app, who.ident, { type: 'currentRoom' });
  const bId = app.fake.register(identity(acct));
  const b = await takeOver(app, bId);
  const bLate = await held(app, bId, { type: 'currentRoom' }); // B's second socket, check started before C's takeover
  const c = await takeOver(app, app.fake.register(identity(acct)));
  assert.equal(await b.peer.closed(), 4003);
  c.peer.send({ type: 'leave' }); await c.peer.next('left');
  const gone = await view(room.host, who.id);
  assert.equal(gone.member, false);
  assert.equal(records(app).changes, 2);
  await refusedStale(bLate.peer, bLate.release, room.host);
  await refusedStale(a.peer, a.release, room.host);
  assert.deepEqual(await view(room.host, who.id), gone);
  await drained(app);
});

for (const order of [['a1', 'a2', 'x'], ['x', 'a2', 'a1'], ['a2', 'x', 'a1']] as const) {
  test(`R2 P1-01 several older checks pending, answered in order ${order.join(',')}: each refused, record dropped after the last`, async tc => {
    const { app, room, who, acct } = await scene(tc);
    const other = app.fake.register(identity(acct)); // another older login of the same account
    const pending = {
      a1: await held(app, who.ident, { type: 'join', code: room.code, nickname: 'Old' }),
      a2: await held(app, who.ident, { type: 'currentRoom' }),
      x: await held(app, other, { type: 'currentRoom' }),
    };
    const b = await takeOver(app, app.fake.register(identity(acct)));
    b.peer.send({ type: 'leave' }); await b.peer.next('left');
    for (const [i, key] of order.entries()) {
      // Answers differ: ok refuses as superseded (4003); a 401 is refused as an invalid login (4004).
      await refusedStale(pending[key].peer, pending[key].release, room.host, key === 'a2' ? 401 : 'ok');
      assert.equal(records(app).pending, order.length - 1 - i);
      if (i < order.length - 1) assert.equal(records(app).changes, 1, 'kept while an older check is still pending');
    }
    assert.equal((await view(room.host, who.id)).member, false);
    await drained(app);
  });
}

test('R2 P1-01 record cleanup: socket closed meanwhile, outage answer, RPC timeout (hang), and no record without a pending check', async tc => {
  const { app, room, who, acct } = await scene(tc);
  // No check pending: a takeover leaves nothing behind.
  const b0 = await takeOver(app, app.fake.register(identity(acct)));
  assert.deepEqual(records(app), { pending: 0, changes: 0 });
  // The pending check's socket closes before its answer: the record stays until the check itself ends.
  const a = await held(app, who.ident, { type: 'currentRoom' });
  const b = await takeOver(app, app.fake.register(identity(acct)));
  assert.equal(await b0.peer.closed(), 4003);
  a.peer.socket.terminate(); await a.peer.closed();
  await new Promise(r => setTimeout(r, 50));
  assert.deepEqual(records(app), { pending: 1, changes: 1 }, 'closing the socket does not end the pending check');
  a.release('timeout'); // AUTH_UNAVAILABLE path
  await drained(app);
  // A check that never answers ends by the RPC's own 4 s timeout; the record goes with it.
  const h = await held(app, who.ident, { type: 'currentRoom' });
  const c = await takeOver(app, app.fake.register(identity(acct)));
  assert.equal(await b.peer.closed(), 4003);
  h.release('hang');
  assert.deepEqual(records(app), { pending: 1, changes: 1 });
  await until(() => records(app).pending === 0, 6000);
  assert.deepEqual(records(app), { pending: 0, changes: 0 });
  assert.notEqual(h.peer.closeCode, 4003);
  await alive(c.peer);
  // Server stop clears everything.
  const s = await held(app, who.ident, { type: 'currentRoom' });
  await takeOver(app, app.fake.register(identity(acct)));
  assert.equal(records(app).changes, 1);
  app.lobby.close();
  assert.equal(records(app).changes, 0);
  s.release('ok');
  await until(() => records(app).pending === 0);
});

test('R2 P1-01 same-session reconnect of the newer login and other accounts or rooms are not affected', async tc => {
  const { app, room, who, acct } = await scene(tc);
  const a = await held(app, who.ident, { type: 'currentRoom' });
  // Another account's check, pending across the takeover, for another room it creates.
  const y = app.fake.register(identity(77));
  const other = await held(app, y, { type: 'create', nickname: 'Y', game: 'holdem' });
  const bId = app.fake.register(identity(acct));
  const b = await takeOver(app, bId);
  // Same session of the newer login reconnects: normal 4001 replacement, same member.
  const b2 = await takeOver(app, bId);
  assert.equal(b2.joined.playerId, who.id);
  assert.equal(await b.peer.closed(), 4001);
  other.release('ok');
  const yj = await other.peer.next('joined') as Joined;
  assert.notEqual(yj.room.code, room.code, 'the other account creates its own room as usual');
  await refusedStale(a.peer, a.release, room.host);
  await alive(b2.peer); await alive(other.peer);
  assert.deepEqual((await view(room.host, who.id)).connected, true);
  await drained(app);
});
