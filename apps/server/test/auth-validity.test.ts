// 7-3-2 (FT-BUG-005, D0-D15): connection auth validity, server-driven re-check, send-time gate, shared checks and
// cancellation. Real lobby, real accountSessionVerifier, real WebSockets and the real RoomClient; only Supabase
// (globalThis.fetch) is a fake. Validity and re-check timing are shortened through the lobby's test options where the
// production values (15 s / ~10 s) would make a test slow; one test (P1 repro) runs with the production values.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import type { ServerMessage } from '@boardgame/shared';
import { accountSessionVerifier, AuthUnavailableError } from '../src/accountSession.ts';
import { type App, type Peer, identity, jwt, observerFor, refreshed, setup, sleep, table, until, view } from './support/auth-harness.ts';

type Joined = Extract<ServerMessage, { type: 'joined' }>;
type ErrorMessage = Extract<ServerMessage, { type: 'error' }>;
/** Validity 600 ms, re-check 400 ms after the RPC start (no jitter). */
const FAST = { authValidityMs: 600, authRecheckMs: 400, authRecheckJitterMs: [0, 0] as const };
const since = (p: Peer, n: number) => p.frames.slice(n).map(f => f.message.type);
const DATA = new Set(['room', 'joined', 'chat', 'chatPage', 'reaction', 'handReview', 'handReviewNotModified', 'rabbit', 'requestRejected', 'settingsUpdated']);
const nowSec = () => Math.floor(Date.now() / 1000);
/** A token of the same login whose exp is `seconds` from now (a real Supabase token carries exp in seconds). */
function shortLived(app: App, who: { ident: ReturnType<typeof identity> }, seconds: number, tag: string) {
  const token = jwt(who.ident.account, who.ident.session, tag, nowSec() + seconds);
  app.fake.register({ ...who.ident, token });
  return token;
}
/** A token without exp (the claim the server needs to bound the validity is missing). */
function withoutExp(app: App, who: { ident: ReturnType<typeof identity> }) {
  const token = 'test.' + Buffer.from(JSON.stringify({ sub: who.ident.account, session_id: who.ident.session })).toString('base64url') + '.sig-noexp';
  app.fake.register({ ...who.ident, token });
  return token;
}

// ------------------------------------------------------------------------------------------------ A. validity
test('A1 a verified result serves requests (no RPC) until 15 s after its RPC started; then no room data until a new check succeeds, which resyncs', async t => {
  let skew = 0;
  const app = await setup(t, { authClock: { monotonic: () => performance.now() + skew } });
  const tb = await table(app), who = tb.bystander;
  const calls = app.fake.count(who.ident.token);
  who.peer.send({ type: 'ping', id: 1 }); await who.peer.next('pong');
  who.peer.send({ type: 'chat', text: 'cached' }); await tb.host.next('chat'); await who.peer.next('chat');
  assert.equal(app.fake.count(who.ident.token), calls, 'within the validity: no RPC');
  skew += 15_001; // every connection's validity is over (its last RPC started earlier than now)
  const n = who.peer.frames.length, blocked = app.lobby.stats().auth.sendBlocked;
  tb.host.send({ type: 'chat', text: 'while expired' }); // the host's own request re-checks (new RPC) and goes on
  await tb.host.next('chat', m => m.type === 'chat' && m.message.text === 'while expired');
  await sleep(80);
  assert.deepEqual(since(who.peer, n).filter(x => DATA.has(x)), [], 'no room data to an expired connection');
  assert.ok(app.lobby.stats().auth.sendBlocked > blocked);
  assert.equal(who.peer.closeCode, undefined, 'the connection itself is kept (expiry alone is not a refusal)');
  who.peer.send({ type: 'ping', id: 2 }); await who.peer.next('pong');
  assert.equal(app.fake.count(who.ident.token), calls + 1, 'the expired result is not reused: one new RPC');
  const after = since(who.peer, n);
  assert.ok(after.indexOf('room') !== -1 && after.indexOf('chatPage') !== -1 && after.indexOf('room') < after.indexOf('pong'), `resync before the answer: ${after}`);
  assert.equal(app.lobby.stats().auth.resynced >= 1, true);
});

test('A2 a token close to its exp is trusted only until exp - 5 s, is not re-checked with the same token, and then ends with 4004 (seat held)', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
  const before = await view(obs, who.id);
  const token = shortLived(app, who, 7, 'short'); // exp - 5 s is 1-2 s away
  who.peer.send({ type: 'ping', id: 1 }, token); await who.peer.next('pong');
  const at = Date.now();
  assert.equal(await who.peer.closed(3000), 4004);
  assert.ok(Date.now() - at <= 2_300, `ended at exp - 5 s (${Date.now() - at} ms)`);
  assert.equal(who.peer.error()?.code, 'AUTH_REQUIRED'); assert.equal(who.peer.error()?.recoverable, true);
  assert.equal(app.fake.count(token), 1, 'no re-check with a token that cannot be extended');
  assert.ok(app.logs.some(e => e.event === 'ws_auth_rejected' && e.reason === 'token_expired'));
  const after = await view(obs, who.id);
  assert.deepEqual([after.member, after.seat, after.stack, after.held], [true, before.seat, before.stack, true]);
});

test('A3 a token already inside the 5 s margin gives no validity: a member is refused (seat held), an entry creates nothing', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
  const token = shortLived(app, who, 3, 'margin');
  who.peer.send({ type: 'ping', id: 1 }, token);
  assert.equal(await who.peer.closed(), 4004);
  assert.ok(!who.peer.queue.some(m => m.type === 'pong'));
  assert.equal((await view(obs, who.id)).held, true);
  const stranger = app.fake.register(identity(40));
  const late = { ident: stranger };
  const p = await app.connect(stranger);
  p.send({ type: 'join', code: tb.code, nickname: 'Z' }, shortLived(app, late, 2, 'margin2'));
  assert.equal(await p.closed(), 4004);
  assert.ok(!p.queue.some(m => m.type === 'joined' || m.type === 'room'));
  assert.equal(obs.lastRoom!.players.length, 3, 'no membership created');
});

test('A4 a verified token without a usable exp is not trusted on the WebSocket (unavailable): no membership, no validity', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander;
  who.peer.send({ type: 'ping', id: 1 }, withoutExp(app, who));
  const error = await who.peer.next('error') as ErrorMessage;
  assert.equal(error.code, 'AUTH_UNAVAILABLE');
  assert.equal(app.logs.find(e => e.event === 'ws_auth_unavailable')?.reason, 'malformed');
  const stranger = app.fake.register(identity(41));
  const p = await app.connect(stranger);
  p.send({ type: 'join', code: tb.code, nickname: 'Z' }, withoutExp(app, { ident: stranger }));
  assert.equal(await p.closed(), 1013);
  assert.ok(!p.queue.some(m => m.type === 'joined' || m.type === 'room'));
});

test('A5 validity runs on the monotonic clock: a wall-clock jump after the check neither ends nor extends it', async t => {
  let wall = 0, mono = 0;
  const app = await setup(t, { authClock: { monotonic: () => performance.now() + mono, wall: () => Date.now() + wall } });
  const tb = await table(app), who = tb.bystander;
  const calls = app.fake.count(who.ident.token);
  wall += 3_600_000; // the server clock jumps an hour ahead (past the token's exp on the wall clock)
  who.peer.send({ type: 'ping', id: 1 }); await who.peer.next('pong');
  assert.equal(app.fake.count(who.ident.token), calls, 'still valid: the wall clock is not consulted again');
  wall -= 7_200_000; mono += 15_001; // wall clock back, monotonic time past the validity
  const n = who.peer.frames.length;
  tb.host.send({ type: 'chat', text: 'x' }); await tb.host.next('chat');
  await sleep(50);
  assert.deepEqual(since(who.peer, n).filter(x => DATA.has(x)), [], 'a wall clock moved back does not extend it');
});

test('A6 event loop stall past the validity: data is withheld at send time although the expiry timer had no chance to run', async t => {
  const app = await setup(t, FAST);
  const tb = await table(app), who = tb.bystander;
  const release = app.fake.gate(who.ident.token); // its next check (the re-check) is held: it stays expired
  const n = who.peer.frames.length;
  const end = performance.now() + 900; while (performance.now() < end) { /* the whole process stalls */ }
  tb.host.send({ type: 'chat', text: 'after the stall' });
  await tb.host.next('chat', m => m.type === 'chat' && m.message.text === 'after the stall');
  await sleep(50);
  assert.deepEqual(since(who.peer, n).filter(x => DATA.has(x)), [], 'nothing sent after the validity ended');
  release('ok');
  await who.peer.next('chatPage', () => true, 2000); // the re-check succeeded: one resync
  assert.equal(who.peer.closeCode, undefined);
});

// ----------------------------------------------------------------------------------------- B. server re-check
test('B1 passive seated player and spectator: an ended session is refused by the server re-check (no request needed); seats held', async t => {
  const app = await setup(t, FAST);
  const tb = await table(app, 2, false), who = tb.all[1];
  const spec = app.fake.register(identity(9)), sp = await app.connect(spec);
  sp.send({ type: 'join', code: tb.code, nickname: 'S' });
  const joined = await sp.next('joined') as Joined;
  const at = Date.now();
  app.fake.revoke(who.ident); app.fake.revoke(spec);
  assert.equal(await who.peer.closed(2000), 4004); assert.equal(await sp.closed(2000), 4004);
  assert.ok(Date.now() - at <= 1_000, 'within the validity');
  const host = await view(tb.host, who.id);
  assert.deepEqual([host.member, host.held, host.connected], [true, true, false]);
  assert.equal((await view(tb.host, joined.playerId)).member, true, 'spectator kept as member');
  assert.ok(app.lobby.stats().auth.recheckRejected >= 2);
});

test('B2 P1 repro with production timing: a passive socket of an ended session stops getting cards and room data within the 15 s validity', async t => {
  const app = await setup(t, { seatRetentionMs: 300_000 });
  const tb = await table(app), who = tb.bystander;
  const n = who.peer.frames.length, at = Date.now();
  app.fake.revoke(who.ident); // signed out elsewhere; this socket never sends anything again
  let chats = 0;
  const timer = setInterval(() => { if (tb.host.socket.readyState === 1) tb.host.send({ type: 'chat', text: 'tick ' + ++chats }); }, 700);
  t.after(() => clearInterval(timer));
  assert.equal(await who.peer.closed(15_500), 4004);
  const endedAfter = Date.now() - at;
  assert.ok(endedAfter <= 15_000, `refused ${endedAfter} ms after the session ended`);
  clearInterval(timer);
  const errorAt = who.peer.frames.findIndex((f, i) => i >= n && f.message.type === 'error');
  assert.deepEqual(who.peer.frames.slice(errorAt + 1).map(f => f.message.type), [], 'nothing after the refusal');
  const room = await view(tb.host, who.id);
  assert.equal(room.held, true); assert.equal(room.member, true);
  t.diagnostic(`refused after ${endedAfter} ms; data frames before: ${since(who.peer, n).filter(x => DATA.has(x)).length}`);
});

test('B3 outage then recovery before expiry: the connection, seat and data are kept; nothing is extended meanwhile', async t => {
  const app = await setup(t, { authValidityMs: 3000, authRecheckMs: 1000, authRecheckJitterMs: [0, 0] });
  const tb = await table(app), who = tb.bystander;
  app.fake.next(who.ident.token, 503); // the next RPC for it is the server re-check
  await until(() => app.lobby.stats().auth.recheckUnavailable >= 1, 2500);
  await until(() => app.lobby.stats().auth.recheckOk >= 1, 2500);
  tb.host.send({ type: 'chat', text: 'still here' });
  await who.peer.next('chat');
  await sleep(2600);
  assert.equal(who.peer.closeCode, undefined);
  assert.equal((await view(tb.host, who.id)).connected, true);
});

test('B4 persistent outage: at the end of the validity the connection ends with 1013 (seat held, ordinary disconnect path, no refusal message)', async t => {
  const app = await setup(t, { authValidityMs: 3000, authRecheckMs: 1000, authRecheckJitterMs: [0, 0], seatRetentionMs: 300_000 });
  const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
  const before = await view(obs, who.id);
  const at = Date.now();
  app.fake.down.add(who.ident.token);
  assert.equal(await who.peer.closed(4000), 1013);
  assert.equal(who.peer.closeReason, 'Authentication unavailable');
  assert.ok(Date.now() - at <= 3_300, 'at the end of the validity, not later');
  assert.ok(!who.peer.queue.some(m => m.type === 'error' && m.code === 'AUTH_REQUIRED'));
  assert.ok(app.logs.some(e => e.event === 'ws_auth_expired' && e.reason === 'unavailable'));
  const after = await view(obs, who.id);
  assert.deepEqual([after.member, after.seat, after.stack, after.held, after.connected], [true, before.seat, before.stack, true, false]);
  assert.ok(after.heldUntil! >= at + 179_000, 'the ordinary 3-minute hold');
});

test('B5 one timer per connection: requests in between do not add RPCs (cache hits) and timers stop with the connection', async t => {
  const app = await setup(t, FAST);
  const tb = await table(app), who = tb.bystander;
  const calls = app.fake.count(who.ident.token);
  for (let i = 0; i < 20; i++) { who.peer.send({ type: 'ping', id: i }); await who.peer.next('pong'); await sleep(100); }
  const used = app.fake.count(who.ident.token) - calls;
  assert.ok(used >= 3 && used <= 8, `about one RPC per 400 ms over ~2 s, got ${used}`);
  assert.equal(app.lobby.stats().authStates, 3);
  who.peer.socket.close();
  await until(() => app.lobby.stats().authStates === 2);
  const after = app.fake.count(who.ident.token);
  await sleep(900);
  assert.equal(app.fake.count(who.ident.token), after, 'no re-check after the close');
});

test('B6 re-check spacing follows the configured jitter window', async t => {
  const app = await setup(t, { authValidityMs: 3000, authRecheckMs: 1000, authRecheckJitterMs: [-300, 200] });
  const tb = await table(app, 2, false);
  await sleep(4500);
  for (const p of tb.all) {
    const at = app.fake.startedAt.get(p.ident.token)!.slice(-3);
    for (let i = 1; i < at.length; i++) {
      const gap = at[i] - at[i - 1];
      assert.ok(gap >= 690 && gap <= 1260, `gap ${gap.toFixed(0)} ms within 1000 ms -300/+200`);
    }
  }
});

// ------------------------------------------------------------------------------------------ D. several devices
for (const late of ['ok', 401, 'null'] as const) {
  test(`D1 the old device's re-check is in flight when the new device takes over; its late answer (${late}) changes nothing`, async t => {
    const app = await setup(t, FAST);
    const tb = await table(app), who = tb.bystander, obs = observerFor(tb, who);
    const before = await view(obs, who.id);
    const start = app.fake.started.get(who.ident.token)!;
    const release = app.fake.gate(who.ident.token);
    await until(() => app.fake.started.get(who.ident.token)! > start); // the server re-check is running
    app.fake.revoke(who.ident);
    const phone = app.fake.register(identity(Number(who.ident.account.slice(-12))));
    const p = await app.connect(phone);
    p.send({ type: 'currentRoom', previousCode: tb.code });
    assert.equal((await p.next('joined') as Joined).playerId, who.id);
    assert.equal(await who.peer.closed(), 4003);
    const rejected = app.logs.filter(e => e.event === 'ws_auth_rejected').length;
    release(late);
    await sleep(100);
    assert.equal(app.logs.filter(e => e.event === 'ws_auth_rejected').length, rejected, 'late answer not acted on');
    assert.equal(p.closeCode, undefined);
    const after = await view(obs, who.id);
    assert.deepEqual([after.connected, after.held, after.seat, after.stack], [true, false, before.seat, before.stack]);
    p.send({ type: 'ping', id: 1 }); await p.next('pong');
  });
}

test('D2 the old socket\'s cached validity ends with the takeover: nothing more is sent to it and its queued requests cannot act', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.actor, obs = observerFor(tb, who);
  const h = tb.hand!;
  const phone = app.fake.register(identity(Number(who.ident.account.slice(-12))));
  const p = await app.connect(phone);
  p.send({ type: 'currentRoom', previousCode: tb.code });
  await p.next('joined');
  who.peer.send({ type: 'act', handId: h.id, revision: h.revision, action: 'fold' }); // still holds a verified token
  assert.equal(await who.peer.closed(), 4003);
  await sleep(80);
  const now = await view(obs, who.id);
  assert.equal(now.revision, h.revision); assert.equal(now.folded, false);
  assert.equal(app.lobby.stats().authStates, 3, 'the replaced socket\'s auth state is gone');
});

// ------------------------------------------------------------------------------------------- E. merge / cancel
test('E1 a request after expiry joins the running re-check of the same token: one RPC, one answer for both', async t => {
  const app = await setup(t, FAST);
  const tb = await table(app), who = tb.bystander;
  const start = app.fake.started.get(who.ident.token)!;
  const release = app.fake.gate(who.ident.token);
  await until(() => app.fake.started.get(who.ident.token) === start + 1);
  await sleep(450); // past the validity while the re-check is held
  const merged = app.lobby.stats().auth.merged;
  who.peer.send({ type: 'ping', id: 7 });
  await until(() => app.lobby.stats().auth.merged === merged + 1);
  assert.equal(app.fake.started.get(who.ident.token), start + 1, 'no second RPC');
  release('ok');
  await who.peer.next('pong');
});

test('E2 entry requests never join a running check (each starts its own RPC)', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander;
  const token = refreshed(app, who.ident);
  const r1 = app.fake.gate(token), r2 = app.fake.gate(token);
  who.peer.send({ type: 'ping', id: 1 }, token);
  await until(() => app.fake.started.get(token) === 1);
  const other = await app.connect(token);
  other.send({ type: 'currentRoom', previousCode: tb.code });
  await until(() => app.fake.started.get(token) === 2);
  r1('ok'); r2('ok');
  await who.peer.next('pong');
});

test('E3 the last waiter leaving cancels the RPC at once (no wait for the 4 s timeout)', async t => {
  const app = await setup(t);
  const tb = await table(app), who = tb.bystander;
  const token = refreshed(app, who.ident);
  app.fake.next(token, 'hang'); // answers only when aborted
  const cancelled = app.lobby.stats().auth.cancelled;
  who.peer.send({ type: 'ping', id: 1 }, token);
  await until(() => app.fake.started.get(token) === 1);
  assert.equal(app.lobby.stats().authPending, 1);
  const at = Date.now();
  who.peer.socket.terminate();
  await until(() => app.lobby.stats().authPending === 0, 1000);
  assert.ok(Date.now() - at < 1000);
  assert.equal(app.lobby.stats().auth.cancelled, cancelled + 1);
  assert.equal(app.lobby.stats().authChecksJoinable, 0);
});

test('E4 checks are shared only inside one connection; the late end of an older check never removes the newer one', async t => {
  const app = await setup(t, FAST);
  const tb = await table(app), who = tb.bystander;
  // (a) another connection with the same token never joins this connection's check (D6: same WebSocket only).
  const token = refreshed(app, who.ident);
  const g1 = app.fake.gate(token), g2 = app.fake.gate(token);
  who.peer.send({ type: 'ping', id: 1 }, token);
  await until(() => app.fake.started.get(token) === 1);
  const other = await app.connect(token);
  const merged = app.lobby.stats().auth.merged;
  other.send({ type: 'ping', id: 2 });
  await until(() => app.fake.started.get(token) === 2);
  assert.equal(app.lobby.stats().auth.merged, merged, 'not merged across connections');
  g1('ok'); g2('ok');
  await who.peer.next('pong');
  assert.equal((await other.next('error') as ErrorMessage).code, 'SESSION_EXPIRED'); // not a member
  // (b) same connection: its re-check C1 (held) and then an entry request with the same token, which never joins and
  // so starts C2 (now the joinable one). C1 ends late: C2 must stay the connection's joinable check.
  const start = app.fake.started.get(token)!;
  const r1 = app.fake.gate(token), r2 = app.fake.gate(token);
  await until(() => app.fake.started.get(token) === start + 1); // the server re-check (C1)
  assert.equal(app.lobby.stats().authChecksJoinable, 1);
  who.peer.send({ type: 'currentRoom', previousCode: tb.code }, token);
  await until(() => app.fake.started.get(token) === start + 2); // C2
  r1('ok');
  await sleep(50);
  assert.equal(app.lobby.stats().authChecksJoinable, 1, 'the late end of the older check left the newer one in place');
  r2('ok');
  assert.equal((await who.peer.next('error') as ErrorMessage).code, 'ALREADY_JOINED');
  await until(() => app.lobby.stats().authChecksJoinable <= 1);
});

test('E5 the 4 s timeout also covers a response whose body stalls (real fetch against a local server)', async t => {
  const server = createServer((_req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.write('"0000'); /* never ends */ });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const realFetch = globalThis.fetch, port = (server.address() as AddressInfo).port;
  t.mock.method(globalThis, 'fetch', (_url: unknown, init: RequestInit) => realFetch(`http://127.0.0.1:${port}/rpc`, init));
  const verify = accountSessionVerifier('https://test.supabase.co', 'sb_publishable_test');
  const token = jwt('00000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001');
  const at = Date.now();
  await assert.rejects(verify(token), (e: unknown) => e instanceof AuthUnavailableError && e.reason === 'timeout');
  const took = Date.now() - at;
  assert.ok(took >= 3900 && took < 4800, `${took} ms`);
  const controller = new AbortController(), at2 = Date.now();
  setTimeout(() => controller.abort(), 100);
  await assert.rejects(verify(token, controller.signal), (e: unknown) => e instanceof AuthUnavailableError && e.reason === 'timeout');
  assert.ok(Date.now() - at2 < 1000, 'the caller\'s cancel also ends the body read');
});

// ----------------------------------------------------------------------------------- F. client recovery (real client)
async function clientRoom(t: import('node:test').TestContext, options: Parameters<typeof setup>[1]) {
  const app = await setup(t, { autoSeat: true, seatRetentionMs: 300_000, ...options });
  const a = app.fake.register(identity(1)), b = app.fake.register(identity(2));
  const timing = { heartbeatMs: 400, heartbeatTimeoutMs: 2500, retryMs: 50 };
  const host = app.client(a, timing), guest = app.client(b, timing);
  await Promise.all([host.c.restore(), guest.c.restore()]);
  await until(() => host.state?.status === 'idle' && guest.state?.status === 'idle');
  host.c.enter({ type: 'create', game: 'holdem', nickname: 'A' });
  await until(() => host.state?.status === 'connected');
  guest.c.enter({ type: 'join', code: host.state!.room!.code, nickname: 'B' });
  await until(() => guest.state?.status === 'connected' && host.state?.room?.players.length === 2);
  const id = guest.state!.playerId!;
  const seen = () => host.state!.room!.players.find(p => p.id === id)!;
  let refreshes = 0;
  return { app, a, b, host, guest, id, seen, seat: seen().seat, refreshes: () => refreshes, onRefresh(fn: () => void) { guest.c.refreshAccessToken = async () => { refreshes++; fn(); }; } };
}

test('F1 1013 after a persistent outage: the app reconnects as for any dropped connection (currentRoom, no login refresh) and gets its seat back', async t => {
  const r = await clientRoom(t, { authValidityMs: 1500, authRecheckMs: 500, authRecheckJitterMs: [0, 0] });
  r.onRefresh(() => {});
  r.app.fake.down.add(r.b.token);
  await until(() => r.app.logs.some(e => e.event === 'ws_auth_expired'), 4000);
  await until(() => r.seen().connected === false);
  r.app.fake.down.delete(r.b.token);
  await until(() => r.guest.state?.status === 'connected' && r.seen().connected === true, 5000);
  assert.equal(r.refreshes(), 0, 'no login refresh for 1013');
  assert.equal(r.guest.state!.playerId, r.id); assert.equal(r.seen().seat, r.seat);
  assert.ok(r.guest.diagnostics.some(e => e.event === 'client_close' && e.code === 1013));
  assert.ok(!r.guest.statuses.includes('error'));
});

test('F2 a token that reaches exp - 5 s: 4004 -> one refresh -> currentRoom -> same seat', async t => {
  const r = await clientRoom(t, {});
  const short = jwt(r.b.account, r.b.session, 'short', nowSec() + 7);
  r.app.fake.register({ ...r.b, token: short });
  r.onRefresh(() => { const next = r.app.fake.register({ ...r.b, token: jwt(r.b.account, r.b.session, 'fresh') }); r.guest.setToken(next.token); });
  r.guest.setToken(short); // the next heartbeat carries it: checked once, then trusted only until exp - 5 s
  await until(() => r.refreshes() === 1, 4000);
  await until(() => r.guest.state?.status === 'connected' && r.seen().connected === true, 4000);
  assert.equal(r.refreshes(), 1);
  assert.equal(r.guest.state!.playerId, r.id); assert.equal(r.seen().seat, r.seat);
  assert.ok(r.app.lobby.stats().auth.expiredToken >= 1);
});
