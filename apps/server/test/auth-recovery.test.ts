// FT-BUG-033 (7-3-1): a definitely refused login (401, no current session, missing token, another account/login on a
// member socket) ends that socket's access at once, but the member goes through the ordinary disconnect path
// (3-minute seat hold, 2 s turn grace, check-else-fold), never remove(). Transient failures keep the connection.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ServerMessage } from '@boardgame/shared';
import { type App, type Seated, identity, jwt, observerFor, refreshed as nextToken, seat, setup, sleep, table, until, view, waitRoom } from './support/auth-harness.ts';

// 7-3-2: within its validity the connection's verified token is not checked again per request, so by default the
// refused request carries a refreshed token of the same login (a new check that really reaches the RPC). The same
// refusal coming from the server's own re-check is covered in auth-validity.test.ts.
async function refuse(app: App, who: Seated, fault: Parameters<App['fake']['next']>[1], request: Record<string, unknown> = { type: 'ping', id: 1 }, token?: string) {
  token ??= nextToken(app, who.ident, who.ident.token !== undefined && app.fake.accounts.has(who.ident.token));
  if (token) app.fake.next(token, fault);
  const at = Date.now();
  who.peer.send(request, token);
  return { at, code: await who.peer.closed(), token };
}

for (const [label, fault, token] of [
  ['401 (expired, forged or otherwise refused JWT)', 401, undefined],
  ['RPC 200 null (session signed out, replaced or removed)', 'null', undefined],
  ['missing token', 'ok', ''],
] as const) {
  test(`FT-BUG-033 ${label} on a member's heartbeat: refused with 4004, seat, chips and hand kept under the 3-minute hold`, async t => {
    const app = await setup(t, { seatRetentionMs: 300_000 });
    const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
    const before = await view(obs, who.id);
    const { at, code, token: sent } = await refuse(app, who, fault, { type: 'ping', id: 1 }, token);
    assert.equal(code, 4004);
    assert.equal(who.peer.closeReason, 'Authentication required');
    const error = who.peer.error()!;
    assert.equal(error.code, 'AUTH_REQUIRED'); assert.equal(error.recoverable, true);
    assert.ok(!who.peer.queue.some(m => m.type === 'pong'), 'the refused ping is not answered');
    const after = await view(obs, who.id);
    assert.equal(after.member, true, 'not removed');
    assert.equal(after.seat, before.seat); assert.equal(after.stack, before.stack);
    assert.equal(after.folded, false, 'no out-of-turn fold'); assert.equal(after.handId, before.handId);
    assert.equal(after.connected, false); assert.equal(after.held, true);
    assert.ok(after.heldUntil! >= at + 179_000 && after.heldUntil! <= Date.now() + 180_000, 'the ordinary 3-minute hold');
    assert.equal(after.hostId, tb.hostId);
    await sleep(350); // past the 2 s grace stand-in (200 ms): not this player's turn, so nothing happens
    assert.equal((await view(obs, who.id)).folded, false);
    assert.ok(app.logs.some(e => e.event === 'ws_auth_rejected' && typeof e.reason === 'string'));
    // No token material in diagnostics (FT-BUG-032 not widened): neither the JWT payload nor its signature part.
    const logged = JSON.stringify(app.logs);
    for (const part of [...who.ident.token.split('.'), ...sent.split('.')]) if (part.length > 4) assert.ok(!logged.includes(part), 'token part in logs');
    assert.ok(app.logs.filter(e => e.event === 'ws_auth_rejected').every(e => ['invalid', 'session_ended', 'missing', 'session_mismatch'].includes(String(e.reason))));
  });
}

test('FT-BUG-033 a token of another account on a member socket is refused; the member is held, not taken over', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
  const other = app.fake.register(identity(77));
  const before = await view(obs, who.id);
  const { code } = await refuse(app, who, 'ok', { type: 'ping', id: 1 }, other.token);
  assert.equal(code, 4004);
  const after = await view(obs, who.id);
  assert.equal(after.member, true); assert.equal(after.seat, before.seat); assert.equal(after.stack, before.stack); assert.equal(after.held, true);
  assert.equal(after.players, before.players, 'the other account gained no membership');
  assert.ok(!who.peer.queue.some(m => m.type === 'joined'));
});

for (const fault of [403, 408, 400, 404, 409, 429, 500, 502, 503, 504, 'timeout', 'network', 'html200', 'object200'] as const) {
  test(`FT-BUG-033 transient/undecidable answer (${fault}): request refused with AUTH_UNAVAILABLE, connection and seat kept`, async t => {
    const app = await setup(t);
    const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
    const before = await view(obs, who.id);
    const token = nextToken(app, who.ident); // 7-3-2: a check that really reaches the RPC (see refuse())
    app.fake.next(token, fault);
    who.peer.send({ type: 'ping', id: 1 }, token);
    const error = await who.peer.next('error') as Extract<ServerMessage, { type: 'error' }>;
    assert.equal(error.code, 'AUTH_UNAVAILABLE'); assert.equal(error.recoverable, true);
    await sleep(100);
    assert.equal(who.peer.closeCode, undefined, 'connection kept');
    const after = await view(obs, who.id);
    assert.deepEqual([after.member, after.seat, after.stack, after.folded, after.connected, after.held], [true, before.seat, before.stack, false, true, false]);
    who.peer.send({ type: 'ping', id: 2 }, token);
    await who.peer.next('pong'); // the next verified request works (a new RPC for the same token)
    const reason = app.logs.find(e => e.event === 'ws_auth_unavailable')?.reason;
    assert.ok(['http_4xx', 'http_408', 'http_429', 'http_5xx', 'timeout', 'network', 'malformed'].includes(String(reason)), String(reason));
  });
}

test('FT-BUG-033 own turn, call needed: the refused call is not applied; after the grace the turn is folded by the offline rule', async t => {
  const app = await setup(t, { offlineGraceMs: 300 });
  const tb = await table(app), who = tb.actor, obs = observerFor(tb, who);
  const before = await view(obs, who.id);
  assert.equal(who.peer.lastRoom!.holdem!.legal!.canCheck, false);
  await refuse(app, who, 401, { type: 'act', handId: tb.hand!.id, revision: tb.hand!.revision, action: 'call' });
  const soon = await view(obs, who.id);
  assert.equal(soon.revision, before.revision, 'refused call not applied'); assert.equal(soon.folded, false, 'no immediate fold');
  assert.equal(soon.actorId, who.id); assert.equal(soon.stack, before.stack);
  await until(() => obs.lastRoom?.holdem?.players.find(p => p.id === who.id)?.folded === true, 3000);
  const after = await view(obs, who.id);
  assert.equal(after.member, true); assert.equal(after.seat, before.seat); assert.equal(after.held, true);
});

test('FT-BUG-033 own turn, check possible: after the grace the offline rule checks (not folds)', async t => {
  const app = await setup(t, { offlineGraceMs: 300 });
  const tb = await table(app);
  // Everyone calls / checks to the flop.
  while (tb.host.lastRoom!.holdem!.street === 'preflop') {
    const h = tb.host.lastRoom!.holdem!, p = tb.all.find(x => x.id === h.actorId)!;
    await until(() => p.peer.lastRoom?.holdem?.revision === h.revision);
    p.peer.send({ type: 'act', handId: h.id, revision: h.revision, action: p.peer.lastRoom!.holdem!.legal!.canCheck ? 'check' : 'call' });
    await waitRoom(tb.host, r => (r.holdem?.revision ?? 0) > h.revision);
  }
  const h = tb.host.lastRoom!.holdem!, who = tb.all.find(x => x.id === h.actorId)!, obs = observerFor(tb, who);
  await until(() => who.peer.lastRoom?.holdem?.revision === h.revision);
  assert.equal(who.peer.lastRoom!.holdem!.legal!.canCheck, true);
  await refuse(app, who, 401);
  assert.equal((await view(obs, who.id)).revision, h.revision);
  await until(() => (obs.lastRoom?.holdem?.revision ?? 0) > h.revision, 3000);
  const after = await view(obs, who.id);
  assert.equal(after.folded, false, 'checked, still in the hand'); assert.notEqual(after.actorId, who.id);
});

test('FT-BUG-033 an all-in player refused keeps the right to the pot and is paid while held', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.actor, obs = observerFor(tb, who);
  const h = tb.hand!;
  who.peer.send({ type: 'act', handId: h.id, revision: h.revision, action: 'allIn' });
  await waitRoom(obs, r => (r.holdem?.revision ?? 0) > h.revision);
  await refuse(app, who, 401);
  assert.equal((await view(obs, who.id)).folded, false);
  // The others fold: the all-in player wins the blinds although offline.
  while (obs.lastRoom!.holdem!.street !== 'complete') {
    const cur = obs.lastRoom!.holdem!, p = tb.all.find(x => x.id === cur.actorId)!;
    await until(() => p.peer.lastRoom?.holdem?.revision === cur.revision);
    p.peer.send({ type: 'act', handId: cur.id, revision: cur.revision, action: 'fold' });
    await waitRoom(obs, r => (r.holdem?.revision ?? 0) > cur.revision);
  }
  const after = await view(obs, who.id);
  assert.equal(after.member, true); assert.equal(after.folded, false); assert.ok(after.stack! > 1000, `paid ${after.stack}`);
  const total = obs.lastRoom!.players.reduce((s, p) => s + (p.stack ?? 0), 0);
  assert.equal(total, 3000, 'no chip created or lost');
});

test('FT-BUG-033 the host refused stays host (held, offline); a spectator refused stays a member', async t => {
  const app = await setup(t);
  const tb = await table(app, 1, false);
  const spec = app.fake.register(identity(9));
  const sp = await app.connect(spec);
  sp.send({ type: 'join', code: tb.code, nickname: 'S' });
  const joined = await sp.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  const spectator: Seated = { peer: sp, id: joined.playerId, ident: spec };
  const guest = tb.all[1];
  await refuse(app, tb.all[0], 401);
  const hostView = await view(guest.peer, tb.hostId);
  assert.equal(hostView.hostId, tb.hostId, 'host role not moved'); assert.equal(hostView.member, true); assert.equal(hostView.held, true);
  await refuse(app, spectator, 'null');
  const specView = await view(guest.peer, spectator.id);
  assert.equal(specView.member, true); assert.equal(specView.seat, null); assert.equal(specView.connected, false);
});

test('FT-BUG-033 within the hold the same account returns with a refreshed token: seat, chips and hand state back, no approval', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
  const before = await view(obs, who.id);
  await refuse(app, who, 401);
  const refreshed = app.fake.register({ ...who.ident, token: jwt(who.ident.account, who.ident.session, 'refreshed') });
  const back = await app.connect(refreshed);
  back.send({ type: 'currentRoom', previousCode: tb.code });
  const joined = await back.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  assert.equal(joined.playerId, who.id);
  assert.equal(seat(joined.room, who.id), before.seat);
  assert.equal(joined.room.players.find(p => p.id === who.id)!.stack, before.stack);
  assert.equal(joined.room.holdem!.id, before.handId); assert.equal(joined.room.holdem!.players.find(p => p.id === who.id)!.folded, false);
  assert.deepEqual(joined.room.seatRequests, []);
  const after = await view(obs, who.id);
  assert.equal(after.connected, true); assert.equal(after.held, false);
});

test('FT-BUG-033 hold boundary, release, membership expiry, ledger restore once (no double payment)', async t => {
  const app = await setup(t, { seatHoldMs: 300, seatRetentionMs: 700 });
  const tb = await table(app, 1, false), who = tb.all[1], obs = tb.host;
  const chips = () => obs.lastRoom!.players.reduce((s, p) => s + (p.stack ?? 0), 0);
  const before = await view(obs, who.id), total = chips();
  const { at } = await refuse(app, who, 401);
  await sleep(Math.max(0, at + 200 - Date.now()));
  assert.equal((await view(obs, who.id)).seat, before.seat, 'inside the hold');
  await sleep(Math.max(0, at + 450 - Date.now()));
  const released = await view(obs, who.id);
  assert.equal(released.seat, null, 'hold over: seat released'); assert.equal(released.member, true); assert.equal(released.stack, before.stack);
  await until(() => obs.lastRoom!.players.length === 1, 2000); // membership grace over: balance kept in the room ledger
  const fresh = app.fake.register({ ...who.ident, token: jwt(who.ident.account, who.ident.session, 'again') });
  const back = await app.connect(fresh);
  back.send({ type: 'join', code: tb.code, nickname: 'B' });
  const joined = await back.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  assert.equal(joined.playerId, who.id); assert.equal(seat(joined.room, who.id), null);
  assert.equal(joined.room.players.find(p => p.id === who.id)!.stack, before.stack, 'ledger restored');
  await until(() => obs.lastRoom!.players.length === 2);
  assert.equal(chips(), total);
  // A second refusal and return cannot pay the balance twice.
  const second: Seated = { peer: back, id: who.id, ident: fresh };
  await refuse(app, second, 401);
  const again = app.fake.register({ ...who.ident, token: jwt(who.ident.account, who.ident.session, 'third') });
  const third = await app.connect(again);
  third.send({ type: 'currentRoom', previousCode: tb.code });
  const rejoined = await third.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  assert.equal(rejoined.room.players.find(p => p.id === who.id)!.stack, before.stack);
  assert.equal(rejoined.room.players.reduce((s, p) => s + (p.stack ?? 0), 0), total);
});

test('FT-BUG-033 a session that really ended cannot come back with the same token; the seat stays held, not granted', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
  app.fake.revoke(who.ident); // signed out / removed: the RPC now answers null for this token
  await refuse(app, who, 'null');
  const retry = await app.connect(who.ident);
  retry.send({ type: 'currentRoom', previousCode: tb.code });
  assert.equal(await retry.closed(), 4004);
  const e = retry.error()!; assert.equal(e.code, 'AUTH_REQUIRED'); assert.equal(e.recoverable, false);
  assert.ok(!retry.queue.some(m => m.type === 'joined' || m.type === 'room'));
  const after = await view(obs, who.id);
  assert.equal(after.held, true); assert.equal(after.connected, false);
});

// ---------------------------------------------------------------- same account, several devices (7절 A-E)
async function newLogin(app: App, who: Seated) {
  app.fake.revoke(who.ident); // single-session RPC: the older login now answers null
  return app.fake.register(identity(Number(who.ident.account.slice(-12))));
}
async function takeOverWith(app: App, ident: ReturnType<typeof identity>, code: string) {
  const p = await app.connect(ident);
  p.send({ type: 'currentRoom', previousCode: code });
  return { peer: p, joined: await p.next('joined') as Extract<ServerMessage, { type: 'joined' }> };
}

test('race A: the old device is refused first, then the new device takes over with seat and chips', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
  const before = await view(obs, who.id);
  const phone = await newLogin(app, who);
  assert.equal((await refuse(app, who, 'null')).code, 4004);
  const { joined, peer } = await takeOverWith(app, phone, tb.code);
  assert.equal(joined.playerId, who.id); assert.equal(seat(joined.room, who.id), before.seat);
  assert.equal(joined.room.players.find(p => p.id === who.id)!.stack, before.stack);
  const after = await view(obs, who.id);
  assert.equal(after.connected, true); assert.equal(after.held, false); assert.equal(after.folded, false);
  peer.send({ type: 'ping', id: 9 }); await peer.next('pong');
});

for (const late of ['null', 'ok', 401] as const) {
  test(`race B/C: the old device's auth is in flight when the new device takes over; its late answer (${late}) changes nothing`, async t => {
    const app = await setup(t);
    const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
    const before = await view(obs, who.id);
    const token = nextToken(app, who.ident); // 7-3-2: a check that really reaches the RPC (see refuse())
    const release = app.fake.gate(token);
    who.peer.send({ type: 'ping', id: 1 }, token);
    await until(() => (app.fake.started.get(token) ?? 0) > 0);
    const phone = await newLogin(app, who);
    const { peer } = await takeOverWith(app, phone, tb.code);
    assert.equal(await who.peer.closed(), 4003, 'old login closed as replaced (another device)');
    const rejectedBefore = app.logs.filter(e => e.event === 'ws_auth_rejected').length;
    release(late);
    await sleep(80);
    assert.equal(app.logs.filter(e => e.event === 'ws_auth_rejected').length, rejectedBefore, 'stale answer not acted on');
    assert.equal(peer.closeCode, undefined, 'new device untouched');
    const after = await view(obs, who.id);
    assert.deepEqual([after.connected, after.held, after.seat, after.stack, after.folded], [true, false, before.seat, before.stack, false]);
    peer.send({ type: 'ping', id: 2 }); await peer.next('pong');
  });
}

test('race D: the refused old socket\'s close event arrives after the new device took over: no offline mark on the new one', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
  const oldConnection = (who.peer.frames.find(f => f.message.type === 'connection')!.message as { connectionId: string }).connectionId;
  const phone = await newLogin(app, who);
  who.peer.send({ type: 'ping', id: 1 }, nextToken(app, who.ident, false)); // 7-3-2: the ended login's next check
  who.peer.socket.pause(); // the client does not read the close frame: the server's close event waits
  await until(() => app.logs.some(e => e.event === 'ws_auth_rejected' && e.connectionId === oldConnection));
  const { peer, joined } = await takeOverWith(app, phone, tb.code);
  const newConnection = (peer.frames.find(f => f.message.type === 'connection')!.message as { connectionId: string }).connectionId;
  assert.ok(!app.logs.some(e => e.event === 'ws_cleanup' && e.connectionId === oldConnection), 'old close not seen yet');
  who.peer.socket.resume();
  await until(() => app.logs.some(e => e.event === 'ws_cleanup' && e.connectionId === oldConnection));
  const order = (event: string, id: string) => app.logs.findIndex(e => e.event === event && e.connectionId === id);
  assert.ok(order('ws_cleanup', oldConnection) > order('ws_membership', newConnection), 'old close processed after the takeover');
  await sleep(50);
  const after = await view(obs, who.id);
  assert.equal(after.connected, true); assert.equal(after.held, false); assert.equal(seat(joined.room, who.id), after.seat);
  peer.send({ type: 'ping', id: 2 }); await peer.next('pong');
});

test('race E: queued requests of the old socket handled after the takeover cannot act', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.actor, obs = observerFor(tb, who);
  const h = tb.hand!;
  const token = nextToken(app, who.ident); // 7-3-2: a check that really reaches the RPC (see refuse())
  const release = app.fake.gate(token);
  who.peer.send({ type: 'ping', id: 1 }, token);
  who.peer.send({ type: 'act', handId: h.id, revision: h.revision, action: 'fold' }, token); // queued behind the ping
  await until(() => (app.fake.started.get(token) ?? 0) > 0);
  const phone = await newLogin(app, who);
  const { peer } = await takeOverWith(app, phone, tb.code);
  release('ok');
  await sleep(100);
  const after = await view(obs, who.id);
  assert.equal(after.revision, h.revision, 'late fold ignored'); assert.equal(after.actorId, who.id); assert.equal(after.folded, false);
  peer.send({ type: 'act', handId: h.id, revision: h.revision, action: 'call' });
  await waitRoom(obs, r => (r.holdem?.revision ?? 0) > h.revision);
});

// ---------------------------------------------------------------- no data to a refused socket (8절)
test('FT-BUG-033 after the refusal the socket gets no room update, cards, chat or review while the game goes on', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
  const token = nextToken(app, who.ident); // 7-3-2: a check that really reaches the RPC (see refuse())
  app.fake.next(token, 401);
  who.peer.send({ type: 'ping', id: 1 }, token);
  // The first broadcast after the refusal already shows the member detached.
  const detached = await waitRoom(obs, r => r.players.find(p => p.id === who.id)?.connected === false);
  assert.equal(detached.players.find(p => p.id === who.id)!.seat, seat(tb.host.lastRoom!, who.id));
  await who.peer.closed();
  const errorAt = who.peer.frames.findIndex(f => f.message.type === 'error');
  // The game continues: an action and a chat line.
  const h = obs.lastRoom!.holdem!, actor = tb.all.find(p => p.id === h.actorId)!;
  await until(() => actor.peer.lastRoom?.holdem?.revision === h.revision);
  actor.peer.send({ type: 'act', handId: h.id, revision: h.revision, action: actor.peer.lastRoom!.holdem!.legal!.canCheck ? 'check' : 'call' });
  await waitRoom(obs, r => (r.holdem?.revision ?? 0) > h.revision);
  tb.host.send({ type: 'chat', text: 'hi' });
  await obs.next('chat');
  await sleep(100);
  const later = who.peer.frames.slice(errorAt + 1).map(f => f.message.type);
  assert.deepEqual(later, [], `frames after the refusal: ${later.join(',')}`);
});

test('FT-BUG-033 a request queued behind the refused one (even with a valid token) is not handled and re-binds nothing', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
  const token = nextToken(app, who.ident); // 7-3-2: a check that really reaches the RPC (see refuse())
  const calls = app.fake.count(token), callsOld = app.fake.count(who.ident.token);
  app.fake.next(token, 401); // only the first call is refused; the next one would verify
  who.peer.send({ type: 'ping', id: 1 }, token);
  who.peer.send({ type: 'currentRoom', previousCode: tb.code }, token);
  who.peer.send({ type: 'chat', text: 'late' }, token);
  who.peer.send({ type: 'chat', text: 'late, old token' }); // the earlier verified token does not help either
  assert.equal(await who.peer.closed(), 4004);
  await sleep(100);
  assert.ok(!who.peer.queue.some(m => m.type === 'joined' || m.type === 'room' || m.type === 'chat'));
  assert.equal(app.fake.count(token) - calls, 1, 'the queued requests were not even authenticated');
  assert.equal(app.fake.count(who.ident.token), callsOld);
  const after = await view(obs, who.id);
  assert.equal(after.connected, false); assert.equal(after.held, true);
});
