// FT-BUG-033 R1 P1-01 (Codex 1st review): a late auth answer for an older login of the same account must never take
// the membership back from a newer login that took it over while that answer was pending. Ordering comes from the
// server (auth-check start vs. membership login change), never from the client or from the order answers arrive in.
// Every interleaving is forced with deferred RPC answers (SupabaseFake.gate) after observing the RPC really started.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { ServerMessage } from '@boardgame/shared';
import { WebSocket } from 'ws';
import { type App, type Identity, type Peer, identity, jwt, observerFor, refreshed as nextToken, setup, sleep, table, until, view } from './support/auth-harness.ts';

type Joined = Extract<ServerMessage, { type: 'joined' }>;
const accountNo = (id: Identity) => Number(id.account.slice(-12));
const started = (app: App, token: string) => app.fake.started.get(token) ?? 0;
const roomFrames = (p: Peer) => p.queue.filter(m => m.type === 'room').length;

/** A guest whose socket was refused (4004, seat held) and whose refreshed login (same session) is about to come back. */
async function refusedGuest(tc: TestContext) {
  const app = await setup(tc, { offlineGraceMs: 2000 }), t = await table(app), who = t.bystander, obs = observerFor(t, who);
  const token = nextToken(app, who.ident); // 7-3-2: a check that really reaches the RPC (the cache is per exact token)
  app.fake.next(token, 401);
  who.peer.send({ type: 'ping', id: 1 }, token);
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
  const token = nextToken(app, who.ident); // 7-3-2: a check that really reaches the RPC (the cache is per exact token)
  const release = app.fake.gate(token);
  const before = started(app, token);
  who.peer.send({ type: 'ping', id: 5 }, token);
  await until(() => started(app, token) === before + 1);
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
  // 7-3-2: the refusal reaches the old device through the server's own re-check (D0), brought forward to 150 ms here.
  const app = await setup(tc, { autoSeat: true, offlineGraceMs: 5000, authRecheckMs: 150, authRecheckJitterMs: [0, 0] });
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
  const rejectedBefore = app.lobby.stats().auth.recheckRejected;
  app.fake.next(old.token, 401);
  await until(() => started(app, refreshed.token) === 1);
  assert.equal(app.lobby.stats().auth.recheckRejected, rejectedBefore + 1, 'refused by the re-check'); // the recovery's currentRoom check is running and held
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

// 7-3-2: Codex R1 independent race scenes moved into the regular suite. The replaced socket's server transport is held
// OPEN after the takeover asks it to close, so only the ownership check (membership.member.socket === socket) can stop a
// late answer of the old login; readyState cannot. Without these, fault injection M3 (ownership check removed) passed
// every regular test. Source: docs/verification/7-3-1/codex-r1/rerun/codex-independent.test.ts (7-3-2 adapted copy).
function heldTransport(tc: TestContext) {
  const sent: { socket: any; m: any }[] = []; let held: any;
  const send = WebSocket.prototype.send, close = WebSocket.prototype.close;
  tc.mock.method(WebSocket.prototype, 'send', function (this: any, raw: any, ...args: any[]) {
    if (this._isServer) sent.push({ socket: this, m: JSON.parse(String(raw)) });
    return (send as any).call(this, raw, ...args);
  });
  tc.mock.method(WebSocket.prototype, 'close', function (this: any, ...args: any[]) { if (this === held) return; return (close as any).apply(this, args); });
  return { sent, hold(s: any) { held = s; }, release() { const s = held; held = undefined; (close as any).call(s, 4003, 'Account replaced'); } };
}

for (const answer of [401, 'null', 'ok'] as const) {
  test(`M3 held-open old transport, answer ${answer}: deferred RPC, takeover, queued act; latest membership and old frames untouched`, async tc => {
    const tr = heldTransport(tc), app = await setup(tc, { offlineGraceMs: 2000 }), tb = await table(app), who = tb.actor;
    const observer = tb.all.find(p => p !== who)!.peer;
    const server = tr.sent.find(e => e.m.type === 'joined' && e.m.playerId === who.id)!.socket; tr.hold(server);
    const tok = nextToken(app, who.ident);
    const before = await view(observer, who.id), count = started(app, tok);
    const release = app.fake.gate(tok);
    who.peer.send({ type: 'act', handId: tb.hand!.id, revision: tb.hand!.revision, action: 'fold' }, tok);
    who.peer.send({ type: 'standUp' }, tok);
    await until(() => started(app, tok) === count + 1);
    const nextId = app.fake.register(identity(accountNo(who.ident)));
    const next = await app.connect(nextId); next.send({ type: 'currentRoom' }); await next.next('joined');
    assert.equal(server.readyState, WebSocket.OPEN, 'close held before readyState change');
    const cut = tr.sent.length; release(answer); await sleep(70);
    let after = await view(observer, who.id);
    assert.deepEqual([after.connected, after.held, after.seat, after.stack, after.revision], [true, false, before.seat, before.stack, before.revision], 'latest membership must survive stale authorization');
    assert.equal(started(app, tok), count + 1, 'queued old request never authenticates');
    assert.equal(tr.sent.slice(cut).filter(e => e.socket === server).length, 0, 'old transport receives no new frames');
    tr.release(); await who.peer.closed(); await sleep(30);
    after = await view(observer, who.id); assert.equal(after.connected, true); assert.equal(after.held, false);
    next.send({ type: 'ping', id: 99 }); await next.next('pong'); assert.equal(next.closeCode, undefined);
  });
}
