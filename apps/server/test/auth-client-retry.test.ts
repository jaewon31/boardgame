// FT-BUG-033 R1 P1-02 (Codex 1st review): user actions while the login refresh of a 4004 recovery is pending.
// Real lobby + real RoomClient; only the Supabase fetch and the refresh function are controlled (deferred).
// Rule: every `reconnecting` state has a live recovery (socket or timer) or ends in a clear state; one refresh per
// episode; nothing that failed (or was tapped meanwhile) is sent again; leaving needs the server's confirmation.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { deferred, identity, jwt, setup, sleep, until } from './support/auth-harness.ts';
// 7-3-2: the server re-checks the login itself (D0); within the validity a heartbeat with the same token is not
// checked again. Brought forward to 150 ms here, so a refused login reaches the client as fast as before.
const FAST_RECHECK = { authRecheckMs: 150, authRecheckJitterMs: [0, 0] as const };

const EXPIRED = '로그인이 만료됐어요. 다시 로그인해 주세요.';
const LEAVE_LATER = '서버에 연결한 뒤 방 나가기를 다시 눌러 주세요. 참여 상태는 유지됩니다.';

async function room(tc: TestContext) {
  const app = await setup(tc, { autoSeat: true, offlineGraceMs: 5000, ...FAST_RECHECK });
  const a = app.fake.register(identity(1)), b = app.fake.register(identity(2));
  const host = app.client(a), guest = app.client(b, { heartbeatMs: 60, heartbeatTimeoutMs: 1500, retryMs: 30 });
  await Promise.all([host.c.restore(), guest.c.restore()]);
  await until(() => host.state?.status === 'idle' && guest.state?.status === 'idle');
  host.c.enter({ type: 'create', game: 'holdem', nickname: 'H' }); await until(() => host.state?.status === 'connected');
  guest.c.enter({ type: 'join', code: host.state!.room!.code, nickname: 'G' });
  await until(() => guest.state?.status === 'connected' && host.state!.room!.players.length === 2);
  const id = guest.state!.playerId!, seat = host.state!.room!.players.find(p => p.id === id)!.seat;
  // Controlled refresh: each call waits for the test; success swaps in a newly issued token of the same session.
  const refresh = { calls: 0, pending: [] as Array<ReturnType<typeof deferred<boolean>>> };
  const tokens = [b.token]; // every token the guest has used (single session b)
  guest.c.refreshAccessToken = async () => {
    refresh.calls++;
    const d = deferred<boolean>(); refresh.pending.push(d);
    if (!(await d.promise)) throw new Error('AUTH_REQUIRED');
    const next = jwt(b.account, b.session, 'r' + refresh.calls);
    tokens.push(next);
    if (!revoked) app.fake.register({ ...b, token: next });
    guest.setToken(next);
  };
  const seen = () => host.state!.room!.players.find(p => p.id === id);
  let revoked = false;
  /** Model the single-session SQL: another login of this account ends session b (all its tokens). */
  const endSession = () => { revoked = true; for (const t of tokens) app.fake.revoke({ ...b, token: t }); };
  const refuseNext = async () => { const n = refresh.calls; app.fake.next(tokens.at(-1)!, 401); await until(() => refresh.calls === n + 1); return refresh.pending.at(-1)!; };
  const recovered = async () => { await until(() => guest.state?.status === 'connected' && seen()?.connected === true, 3000); assert.equal(guest.state!.playerId, id); assert.equal(seen()!.seat, seat); };
  /** The guest makes no connection attempt for `ms` (no auth RPC with any of its tokens). */
  const quiet = async (ms = 300) => {
    const total = () => tokens.reduce((s, t) => s + (app.fake.started.get(t) ?? 0), 0);
    const before = total(); await sleep(ms); return total() - before;
  };
  return { app, b, host, guest, id, seat, refresh, seen, refuseNext, recovered, quiet, endSession };
}

test('retry during the refresh joins it: one refresh, back in the same seat', async tc => {
  const r = await room(tc), d = await r.refuseNext();
  r.guest.c.refresh();
  assert.equal(r.guest.state!.status, 'reconnecting');
  d.resolve(true);
  await r.recovered();
  assert.equal(r.refresh.calls, 1);
});

test('retry tapped repeatedly during the refresh: still one refresh, one recovery', async tc => {
  const r = await room(tc), d = await r.refuseNext();
  for (let i = 0; i < 5; i++) r.guest.c.refresh();
  d.resolve(true);
  await r.recovered();
  assert.equal(r.refresh.calls, 1);
  assert.equal(r.guest.diagnostics.filter(e => e.event === 'client_reauth_started').length, 1);
});

test('retry right before the refresh succeeds / fails', async tc => {
  const r = await room(tc);
  let d = await r.refuseNext();
  r.guest.c.refresh(); d.resolve(true);
  await r.recovered();
  d = await r.refuseNext(); // a new, independent failure after the recovery: a new episode, one more refresh
  r.guest.c.refresh(); d.resolve(false);
  await until(() => r.guest.state?.status === 'error');
  assert.equal(r.guest.state!.error, EXPIRED);
  assert.equal(await r.quiet(), 0, 'stopped');
  assert.equal(r.refresh.calls, 2);
  assert.notEqual(r.seen()!.seatHeldUntil, null, 'seat held by the server');
});

test('leave during the refresh: existing leave rule (notice, nothing sent), recovery continues; leave after it is confirmed by the server', async tc => {
  const r = await room(tc), d = await r.refuseNext();
  r.guest.c.leave();
  assert.equal(r.guest.state!.status, 'reconnecting');
  assert.equal(r.guest.state!.error, LEAVE_LATER);
  d.resolve(true);
  await r.recovered();
  assert.ok(r.seen(), 'not left without the server');
  assert.equal(r.refresh.calls, 1);
  r.guest.c.leave();
  await until(() => !r.host.state!.room!.players.some(p => p.id === r.id));
  await until(() => r.guest.state?.status === 'idle' && !r.guest.state.room);
});

test('leave during a refresh that then fails: clear end state, still a member (no leave shown, none re-sent)', async tc => {
  const r = await room(tc), d = await r.refuseNext();
  r.guest.c.leave();
  d.resolve(false);
  await until(() => r.guest.state?.status === 'error');
  assert.equal(r.guest.state!.error, EXPIRED);
  assert.equal(await r.quiet(), 0);
  assert.ok(r.seen(), 'member kept (seat protection), not shown as left');
});

for (const action of ['cancel', 'dispose'] as const) {
  test(`${action} during the refresh: the late refresh result changes nothing`, async tc => {
    const r = await room(tc), d = await r.refuseNext();
    r.guest.c[action]();
    const status = r.guest.state!.status;
    d.resolve(true);
    assert.equal(await r.quiet(), 0, 'no reconnect after the late refresh');
    assert.equal(r.guest.state!.status, status);
    if (action === 'cancel') {
      assert.equal(status, 'error');
      // An explicit retry afterwards is a new attempt; the refreshed token is already in place: no extra refresh.
      r.guest.c.refresh();
      await r.recovered();
      assert.equal(r.refresh.calls, 1);
    }
  });
}

test('logout / account change: the refresh fails (useRoom) and the client is disposed: no reconnect, no state change', async tc => {
  const r = await room(tc), d = await r.refuseNext();
  r.guest.c.dispose(); // useRoom disposes its RoomClient when the account changes or the user signs out
  d.resolve(false);
  assert.equal(await r.quiet(), 0);
  assert.notEqual(r.guest.state!.status, 'connected');
});

test('nothing tapped during the refresh is sent afterwards (action, approvals, rebuy, stand up)', async tc => {
  const r = await room(tc), d = await r.refuseNext();
  r.guest.c.act('fold'); r.guest.c.resolveSeatRequest('x', true); r.guest.c.requestRebuy(100); r.guest.c.standUp();
  d.resolve(true);
  await r.recovered();
  await sleep(150);
  assert.equal(r.seen()!.standingUp ?? false, false);
  assert.equal(r.host.state!.room!.rebuyRequests?.length ?? 0, 0);
});

test('another device signs in while the refresh is pending: the old login ends, the new device keeps the seat', async tc => {
  const r = await room(tc), d = await r.refuseNext();
  const phone = r.app.fake.register(identity(2));
  r.endSession(); // the phone's login replaces session b (current_account_session returns null for it)
  const p = await r.app.connect(phone); p.send({ type: 'currentRoom' }); await p.next('joined');
  d.resolve(true); // Supabase still hands out a token of the ended session; the server decides
  await until(() => r.guest.state?.status === 'error');
  // The server's existing non-member AUTH_REQUIRED message (recoverable:false) ends it; not the 4003 text.
  assert.equal(r.guest.state!.error, '다른 기기에서 로그인했거나 로그인이 만료됐어요. 다시 로그인해 주세요.');
  assert.equal(await r.quiet(), 0, 'no reconnect loop');
  assert.equal(r.refresh.calls, 1);
  p.send({ type: 'ping', id: 1 }); await p.next('pong'); assert.equal(p.closeCode, undefined);
  assert.equal(r.seen()!.connected, true);
});

test('4003 after a recovery is still "another device" (no refresh); 4001 unchanged', async tc => {
  const r = await room(tc), d = await r.refuseNext();
  d.resolve(true);
  await r.recovered();
  const phone = r.app.fake.register(identity(2));
  const p = await r.app.connect(phone); p.send({ type: 'currentRoom' }); await p.next('joined');
  await until(() => r.guest.state?.status === 'error');
  assert.equal(r.guest.state!.error, '다른 기기에서 로그인하여 접속이 종료됐어요.');
  assert.equal(r.refresh.calls, 1);
  // 4001: the same session opened another connection (unchanged message).
  const again = r.app.client(phone); await again.c.restore();
  await until(() => again.state?.status === 'connected');
  const p2 = await r.app.connect(phone); p2.send({ type: 'currentRoom' }); await p2.next('joined');
  await until(() => again.state?.status === 'error');
  assert.equal(again.state!.error, '다른 연결에서 같은 자리에 접속했어요.');
});
