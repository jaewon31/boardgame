// FT-BUG-033 R1 P1-01 (Codex 1st review): a late auth answer for an older login of the same account must never take
// the membership back from a newer login that took it over while that answer was pending. Ordering comes from the
// server (auth-check start vs. membership login change), never from the client or from the order answers arrive in.
// Every interleaving is forced with deferred RPC answers (SupabaseFake.gate) after observing the RPC really started.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { ServerMessage } from '@boardgame/shared';
import { type App, type Identity, type Peer, identity, jwt, observerFor, setup, sleep, table, until, view } from './support/auth-harness.ts';

type Joined = Extract<ServerMessage, { type: 'joined' }>;
const accountNo = (id: Identity) => Number(id.account.slice(-12));
const started = (app: App, token: string) => app.fake.started.get(token) ?? 0;
const roomFrames = (p: Peer) => p.queue.filter(m => m.type === 'room').length;

/** A guest whose socket was refused (4004, seat held) and whose refreshed login (same session) is about to come back. */
async function refusedGuest(tc: TestContext) {
  const app = await setup(tc, { offlineGraceMs: 2000 }), t = await table(app), who = t.bystander, obs = observerFor(t, who);
  app.fake.next(who.ident.token, 401);
  who.peer.send({ type: 'ping', id: 1 });
  assert.equal(await who.peer.closed(), 4004);
  const refreshed = app.fake.register({ ...who.ident, token: jwt(who.ident.account, who.ident.session, 'refreshed') });
  return { app, t, who, obs, refreshed };
}
/** Start the old login's recovery request and hold its RPC answer; resolves once the RPC has really started. */
async function pendingRecovery(app: App, token: Identity, request: Record<string, unknown> = { type: 'currentRoom' }) {
  const release = app.fake.gate(token.token);
  const peer = await app.connect(token);
  const before = started(app, token.token);
  peer.send(request);
  await until(() => started(app, token.token) === before + 1);
  return { peer, release };
}
async function takeOver(app: App, id: Identity) {
  const peer = await app.connect(id);
  peer.send({ type: 'currentRoom' });
  const joined = await peer.next('joined') as Joined;
  return { peer, joined };
}
async function alive(peer: Peer) { const id = Math.floor(Math.random() * 1e9); peer.send({ type: 'ping', id }); await peer.next('pong', m => m.type === 'pong' && m.id === id); assert.equal(peer.closeCode, undefined); }

for (const answer of ['ok', 401, 'null'] as const) {
  test(`P1-01 A's recovery check starts -> B takes over -> A's late ${answer}: B keeps everything, A gets nothing`, async tc => {
    const { app, t, who, obs, refreshed } = await refusedGuest(tc);
    const a = await pendingRecovery(app, refreshed);
    const newer = app.fake.register(identity(accountNo(who.ident)));
    const b = await takeOver(app, newer);
    assert.equal(b.joined.playerId, who.id);
    const before = await view(obs, who.id), frames = roomFrames(obs);
    assert.deepEqual([before.connected, before.held], [true, false]);
    a.release(answer);
    assert.equal(await a.peer.closed(), answer === 'ok' ? 4003 : 4004);
    assert.ok(!a.peer.queue.some(m => m.type === 'joined' || m.type === 'room'), 'stale recovery gets no room');
    await alive(b.peer);
    assert.equal(roomFrames(obs), frames, 'nothing changed in the room (no broadcast)');
    const after = await view(obs, who.id);
    assert.deepEqual(after, before, 'seat, chips, host, hand revision, hold state unchanged');
    assert.equal(after.hostId, t.hostId);
    if (answer === 'ok') assert.ok(app.logs.some(e => e.event === 'ws_auth_superseded'));
  });
}

test('P1-01 stale "create" of the older login does not retire the newer membership', async tc => {
  const { app, who, obs, refreshed } = await refusedGuest(tc);
  const a = await pendingRecovery(app, refreshed, { type: 'create', nickname: 'Z', game: 'holdem' });
  const b = await takeOver(app, app.fake.register(identity(accountNo(who.ident))));
  const before = await view(obs, who.id);
  a.release('ok');
  assert.equal(await a.peer.closed(), 4003);
  await alive(b.peer);
  assert.deepEqual(await view(obs, who.id), before);
  assert.equal(b.joined.playerId, who.id);
});

test('P1-01 inverted answers: B\'s check starts first, A\'s answer arrives first -> A returns, then B still takes over', async tc => {
  const { app, who, obs, refreshed } = await refusedGuest(tc);
  const newer = app.fake.register(identity(accountNo(who.ident)));
  const b = await pendingRecovery(app, newer);
  const a = await pendingRecovery(app, refreshed);
  a.release('ok');
  const aj = await a.peer.next('joined') as Joined;
  assert.equal(aj.playerId, who.id);
  const seatBefore = (await view(obs, who.id)).seat;
  b.release('ok');
  const bj = await b.peer.next('joined') as Joined;
  assert.equal(bj.playerId, who.id);
  assert.equal(await a.peer.closed(), 4003, 'the newer login replaces the older one (unchanged rule)');
  await alive(b.peer);
  const after = await view(obs, who.id);
  assert.deepEqual([after.seat, after.connected, after.held], [seatBefore, true, false]);
});

test('P1-01 chain A -> B -> C: A\'s late success touches neither B\'s end nor C', async tc => {
  const { app, who, obs, refreshed } = await refusedGuest(tc);
  const a = await pendingRecovery(app, refreshed);
  const b = await takeOver(app, app.fake.register(identity(accountNo(who.ident))));
  const c = await takeOver(app, app.fake.register(identity(accountNo(who.ident))));
  assert.equal(await b.peer.closed(), 4003);
  const before = await view(obs, who.id);
  a.release('ok');
  assert.equal(await a.peer.closed(), 4003);
  await alive(c.peer);
  assert.deepEqual(await view(obs, who.id), before);
});

test('P1-01 existing member\'s late answer after a takeover stays ignored (no 4004, no state change)', async tc => {
  const app = await setup(tc, { offlineGraceMs: 2000 }), t = await table(app), who = t.bystander, obs = observerFor(t, who);
  const release = app.fake.gate(who.ident.token);
  const before = started(app, who.ident.token);
  who.peer.send({ type: 'ping', id: 5 });
  await until(() => started(app, who.ident.token) === before + 1);
  const b = await takeOver(app, app.fake.register(identity(accountNo(who.ident))));
  assert.equal(await who.peer.closed(), 4003);
  const snapshot = await view(obs, who.id);
  release('ok');
  await sleep(50);
  await alive(b.peer);
  assert.deepEqual(await view(obs, who.id), snapshot);
});

test('P1-01 kept: the newest device\'s ordinary reconnect (same session) and the same session\'s return both work', async tc => {
  const { app, who, obs, refreshed } = await refusedGuest(tc);
  // Same session, nobody else: the refreshed login returns to its seat (no approval).
  const back = await takeOver(app, refreshed);
  assert.equal(back.joined.playerId, who.id);
  // Another device takes over, then drops and reconnects with its own session: always allowed.
  const newer = app.fake.register(identity(accountNo(who.ident)));
  const b = await takeOver(app, newer);
  assert.equal(await back.peer.closed(), 4003);
  b.peer.socket.terminate();
  await until(() => obs.lastRoom?.players.find(p => p.id === who.id)?.connected === false);
  const again = await takeOver(app, newer);
  assert.equal(again.joined.playerId, who.id);
  await alive(again.peer);
  const v = await view(obs, who.id);
  assert.deepEqual([v.connected, v.held], [true, false]);
});

test('P1-01 kept: another account\'s token is refused on a member socket; another account entering is a separate member', async tc => {
  const app = await setup(tc, { offlineGraceMs: 2000 }), t = await table(app), who = t.bystander, obs = observerFor(t, who);
  const stranger = app.fake.register(identity(77));
  who.peer.send({ type: 'ping', id: 9 }, stranger.token);
  assert.equal(await who.peer.closed(), 4004);
  const v = await view(obs, who.id);
  assert.deepEqual([v.member, v.held], [true, true]);
  const s = await app.connect(stranger);
  s.send({ type: 'join', code: t.code, nickname: 'S' });
  const sj = await s.next('joined') as Joined;
  assert.notEqual(sj.playerId, who.id);
});

test('P1-01 client: the old device\'s automatic recovery ends on 4003 (another device), no further refresh or reconnect', async tc => {
  const app = await setup(tc, { autoSeat: true, offlineGraceMs: 5000 });
  const host = app.fake.register(identity(1)), old = app.fake.register(identity(2));
  const h = app.client(host), c = app.client(old, { heartbeatMs: 60, heartbeatTimeoutMs: 1000, retryMs: 20 });
  await Promise.all([h.c.restore(), c.c.restore()]);
  await until(() => h.state?.status === 'idle' && c.state?.status === 'idle');
  h.c.enter({ type: 'create', game: 'holdem', nickname: 'H' }); await until(() => h.state?.status === 'connected');
  c.c.enter({ type: 'join', code: h.state!.room!.code, nickname: 'O' }); await until(() => c.state?.status === 'connected' && h.state!.room!.players.length === 2);
  const playerId = c.state!.playerId!, seatNo = h.state!.room!.players.find(p => p.id === playerId)!.seat;
  const refreshed = app.fake.register({ ...old, token: jwt(old.account, old.session, 'r') });
  let refreshes = 0, gateRelease: ((f: 'ok') => void) | undefined;
  c.c.refreshAccessToken = async () => { refreshes++; gateRelease = app.fake.gate(refreshed.token); c.setToken(refreshed.token); };
  app.fake.next(old.token, 401);
  await until(() => started(app, refreshed.token) === 1); // the recovery's currentRoom check is running and held
  const newer = app.fake.register(identity(2));
  const b = await takeOver(app, newer);
  gateRelease!('ok');
  await until(() => c.state?.status === 'error');
  assert.equal(c.state!.error, '다른 기기에서 로그인하여 접속이 종료됐어요.');
  const calls = started(app, refreshed.token);
  await sleep(300);
  assert.equal(started(app, refreshed.token), calls, 'no further reconnect');
  assert.equal(refreshes, 1);
  await alive(b.peer);
  assert.equal(b.joined.playerId, playerId);
  await until(() => h.state!.room!.players.find(p => p.id === playerId)?.connected === true);
  assert.equal(h.state!.room!.players.find(p => p.id === playerId)!.seat, seatNo);
});
