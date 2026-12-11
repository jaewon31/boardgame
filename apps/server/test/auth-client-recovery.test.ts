// FT-BUG-033 client side: 4004 / AUTH_REQUIRED -> one login refresh per recovery episode -> currentRoom; the server
// decides. Real RoomClient against the real lobby; only Supabase (fetch) and the refresh function are fakes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ServerMessage } from '@boardgame/shared';
import { type App, deferred, identity, jwt, setup, sleep, until } from './support/auth-harness.ts';
// 7-3-2: the server re-checks the login itself (D0); within the validity a heartbeat with the same token is not
// checked again. Brought forward to 150 ms here, so a refused login reaches the client as fast as before.
const FAST_RECHECK = { authRecheckMs: 150, authRecheckJitterMs: [0, 0] as const };

type C = ReturnType<App['client']>;
async function room(t: import('node:test').TestContext, options: Parameters<typeof setup>[1] = {}) {
  const app = await setup(t, { autoSeat: true, offlineGraceMs: 5000, ...FAST_RECHECK, ...options });
  const a = app.fake.register(identity(1)), b = app.fake.register(identity(2));
  const host = app.client(a), guest = app.client(b);
  await Promise.all([host.c.restore(), guest.c.restore()]);
  await until(() => host.state?.status === 'idle' && guest.state?.status === 'idle');
  host.c.enter({ type: 'create', game: 'holdem', nickname: 'A' });
  await until(() => host.state?.status === 'connected');
  guest.c.enter({ type: 'join', code: host.state!.room!.code, nickname: 'B' });
  await until(() => guest.state?.status === 'connected' && host.state?.room?.players.length === 2);
  const id = guest.state!.playerId!;
  const seatOf = (c: C) => c.state!.room!.players.find(p => p.id === id)?.seat ?? null;
  const seen = () => host.state!.room!.players.find(p => p.id === id);
  return { app, a, b, host, guest, id, seatOf, seen, seatBefore: seatOf(host) };
}
/** Refresh that hands out a new valid token for the same account/session. */
function refreshing(app: App, client: C, ident: ReturnType<typeof identity>) {
  const calls = { n: 0 };
  client.c.refreshAccessToken = async () => {
    calls.n++;
    const next = app.fake.register({ ...ident, token: jwt(ident.account, ident.session, 'r' + calls.n) });
    client.setToken(next.token);
  };
  return calls;
}

test('4004 -> one refresh -> currentRoom: same player, seat and chips; the server saw a held seat in between', async t => {
  const r = await room(t);
  const calls = refreshing(r.app, r.guest, r.b);
  const stack = r.seen()!.stack;
  // Only this recovery episode counts: the host's snapshots and the guest's diagnostics from here on.
  const roomsFrom = r.host.rooms.length, eventsFrom = r.guest.diagnostics.length;
  const episode = () => r.guest.diagnostics.slice(eventsFrom);
  r.app.fake.next(r.b.token, 401); // the next heartbeat carries a refused token
  // Recovered: the refresh ran, the guest is back and the host sees it connected again (all after the refusal).
  await until(() => calls.n >= 1 && r.guest.state?.status === 'connected' && r.seen()?.connected === true
    && episode().some(e => e.event === 'client_close'));
  // Ended by the refused login (4004), once, and by nothing else: a rate-limit close (1008) or any other close
  // cannot be what this test observed.
  assert.deepEqual(episode().filter(e => e.event === 'client_close').map(e => (e as { code?: number }).code), [4004]);
  assert.equal(episode().filter(e => e.event === 'client_open').length, 1, 'one reconnect, no extra one');
  // The server saw a held seat in between: in this episode's snapshots the guest is first offline with the seat held,
  // seat and chips unchanged, then online again with the same seat and chips.
  const views = r.host.rooms.slice(roomsFrom).map(room => room.players.find(p => p.id === r.id));
  const offline = views.findIndex(p => p?.connected === false);
  assert.ok(offline >= 0, 'the host was sent the disconnected state');
  assert.ok(views.slice(offline).every(p => p !== undefined), 'still a member throughout');
  assert.equal(views[offline]!.seatHeldUntil != null, true, 'seat held while disconnected');
  assert.equal(views[offline]!.seat, r.seatBefore); assert.equal(views[offline]!.stack, stack);
  const back = views.findIndex((p, i) => i > offline && p?.connected === true);
  assert.ok(back > offline, 'connected again after it');
  assert.equal(views[back]!.seat, r.seatBefore); assert.equal(views[back]!.stack, stack);
  assert.equal(calls.n, 1);
  assert.equal(r.guest.state!.playerId, r.id); assert.equal(r.seatOf(r.guest), r.seatBefore); assert.equal(r.seen()!.stack, stack);
  assert.ok(r.guest.statuses.includes('reconnecting')); assert.ok(!r.guest.statuses.includes('error'));
  assert.equal(r.guest.diagnostics.filter(e => e.event === 'client_reauth_started').length, 1, 'error and 4004 close: one episode');
  const summary = r.guest.diagnostics.filter(e => e.event === 'client_retry_summary');
  assert.equal(summary.at(-1)?.outcome, 'recovered');
  const logged = JSON.stringify([...r.guest.diagnostics, ...r.app.logs]);
  for (const token of [r.b.token, await r.guest.c.accessToken!()]) for (const part of token.split('.')) if (part.length > 4) assert.ok(!logged.includes(part), 'token part in logs');
});

test('refresh fails: recovery stops with a login message (not "another device"), no retries; the seat stays held', async t => {
  const r = await room(t);
  let n = 0; r.guest.c.refreshAccessToken = async () => { n++; throw new Error('AUTH_REQUIRED'); };
  r.app.fake.next(r.b.token, 401);
  await until(() => r.guest.state?.status === 'error');
  assert.equal(r.guest.state!.error, '로그인이 만료됐어요. 다시 로그인해 주세요.');
  assert.ok(!/다른 기기/.test(r.guest.state!.error!));
  const calls = r.app.fake.count(r.b.token);
  await sleep(500);
  assert.equal(r.app.fake.count(r.b.token), calls, 'no reconnect attempts'); assert.equal(n, 1);
  assert.equal(r.seen()!.connected, false); assert.notEqual(r.seen()!.seatHeldUntil, null);
  assert.equal(r.guest.diagnostics.filter(e => e.event === 'client_retry_summary').at(-1)?.outcome, 'auth_required');
});

test('refresh succeeds but the server still refuses the login: stops after one refresh (no loop)', async t => {
  const r = await room(t);
  let n = 0; r.guest.c.refreshAccessToken = async () => { n++; }; // token unchanged
  r.app.fake.revoke(r.b); // session really ended
  await until(() => r.guest.state?.status === 'error', 3000);
  const calls = r.app.fake.count(r.b.token);
  await sleep(500);
  assert.equal(n, 1); assert.equal(r.app.fake.count(r.b.token), calls);
  assert.match(r.guest.state!.error!, /로그인/);
  assert.equal(r.seen()!.connected, false);
});

for (const abort of ['cancel', 'dispose'] as const) {
  test(`${abort} while the refresh is running (user cancel / logout / account change / unmount): nothing reconnects`, async t => {
    const r = await room(t);
    const gate = deferred();
    let n = 0; r.guest.c.refreshAccessToken = async () => { n++; await gate.promise; r.guest.setToken(r.app.fake.register(identity(2)).token); };
    r.app.fake.next(r.b.token, 401);
    await until(() => n === 1);
    const statuses = r.guest.statuses.length;
    if (abort === 'cancel') r.guest.c.cancel(); else r.guest.c.dispose();
    gate.resolve();
    await sleep(300);
    assert.equal(r.seen()!.connected, false, 'no reconnection after the abort');
    if (abort === 'cancel') { assert.equal(r.guest.state!.status, 'error'); assert.ok(!r.guest.statuses.slice(statuses).includes('connected')); }
  });
}

test('an explicit retry after a cancelled refresh starts a new episode (one more refresh) and recovers', async t => {
  const r = await room(t);
  const gate = deferred();
  let n = 0;
  r.guest.c.refreshAccessToken = async () => { n++; if (n === 1) await gate.promise; r.guest.setToken(r.app.fake.register({ ...r.b, token: jwt(r.b.account, r.b.session, 'x' + n) }).token); };
  r.app.fake.next(r.b.token, 401);
  await until(() => n === 1);
  r.guest.c.cancel(); gate.resolve(); await sleep(50);
  r.guest.c.refresh(); // explicit user retry: getSession token (already refreshed) -> currentRoom
  await until(() => r.guest.state?.status === 'connected' && r.seen()?.connected === true);
  assert.equal(r.seatOf(r.guest), r.seatBefore);
});

test('transient AUTH_UNAVAILABLE never refreshes the login; a recovered client handles a later, independent 4004 again', async t => {
  const r = await room(t);
  const calls = refreshing(r.app, r.guest, r.b);
  r.app.fake.next(r.b.token, 503, 503, 'timeout');
  await sleep(400);
  assert.equal(calls.n, 0);
  await until(() => r.guest.state?.status === 'connected' && r.seen()?.connected === true, 3000);
  // first independent 4004
  r.app.fake.next(r.guest.c.accessToken ? (await r.guest.c.accessToken()) : '', 401);
  await until(() => calls.n === 1); await until(() => r.guest.state?.status === 'connected' && r.seen()?.connected === true);
  // a second, later 4004 is a new episode
  r.app.fake.next(await r.guest.c.accessToken!(), 401);
  await until(() => calls.n === 2); await until(() => r.guest.state?.status === 'connected' && r.seen()?.connected === true);
  assert.equal(r.seatOf(r.guest), r.seatBefore);
});

test('4003 (another device took the account over) is unchanged: no refresh, stops with the other-device message', async t => {
  const r = await room(t);
  const calls = refreshing(r.app, r.guest, r.b);
  r.app.fake.revoke(r.b);
  const phone = r.app.fake.register(identity(2));
  const p = await r.app.connect(phone);
  p.send({ type: 'currentRoom' });
  await p.next('joined');
  await until(() => r.guest.state?.status === 'error');
  assert.equal(r.guest.state!.error, '다른 기기에서 로그인하여 접속이 종료됐어요.');
  assert.equal(calls.n, 0);
  await sleep(300);
  assert.equal(r.seen()!.connected, true, 'the new device keeps the seat');
});

test('no automatic re-send: an action tapped while the login is being checked is not sent later', async t => {
  const r = await room(t);
  r.host.c.startHand();
  await until(() => !!r.guest.state?.room?.holdem && !!r.host.state?.room?.holdem);
  const hand = r.host.state!.room!.holdem!;
  const gate = deferred();
  let n = 0; r.guest.c.refreshAccessToken = async () => { n++; await gate.promise; r.guest.setToken(r.app.fake.register({ ...r.b, token: jwt(r.b.account, r.b.session, 'g') }).token); };
  r.app.fake.next(r.b.token, 401);
  await until(() => n === 1);
  r.guest.c.act('fold'); r.guest.c.requestRebuy(100); r.guest.c.standUp();
  gate.resolve();
  await until(() => r.guest.state?.status === 'connected' && r.seen()?.connected === true);
  await sleep(200);
  const now = r.host.state!.room!;
  assert.equal(now.holdem!.revision, hand.revision, 'no action applied');
  assert.equal(now.holdem!.players.find(p => p.id === r.id)!.folded, false);
  assert.deepEqual(now.rebuyRequests, []); assert.equal(r.seatOf(r.host), r.seatBefore);
});

test('race F: the old device finishes its refresh after the new device took over: it cannot come back; the new device keeps everything', async t => {
  const r = await room(t);
  const gate = deferred();
  let n = 0; r.guest.c.refreshAccessToken = async () => { n++; await gate.promise; }; // old session keeps its (now ended) token
  const phone = r.app.fake.register(identity(2));
  r.app.fake.revoke(r.b); // newer login: the old one answers null
  await until(() => n === 1, 3000); // the old device's next heartbeat was refused (4004) and it is refreshing
  const p = await r.app.connect(phone);
  p.send({ type: 'currentRoom' });
  const joined = await p.next('joined') as Extract<ServerMessage, { type: 'joined' }>;
  assert.equal(joined.playerId, r.id);
  gate.resolve();
  await until(() => r.guest.state?.status === 'error', 3000);
  await sleep(200);
  assert.equal(p.closeCode, undefined); assert.equal(r.seen()!.connected, true); assert.equal(r.seen()!.seatHeldUntil, null);
  p.send({ type: 'ping', id: 3 }); await p.next('pong');
  assert.equal(n, 1);
});
