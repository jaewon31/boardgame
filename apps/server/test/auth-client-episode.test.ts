// FT-BUG-033 R2 P1-02 (Codex 2nd review): one auth recovery episode runs from the 4004 through the login refresh, the
// new socket, the currentRoom request and the server's check until the outage ends (joined, failure, cancel, dispose,
// replacement, ...). A finished refresh does not end it. A retry in any phase reuses it, so the episode refreshes at
// most once; a new, independent refusal after it ended may refresh once more.
// Real lobby + real RoomClient; only the Supabase fetch and the refresh function are controlled (deferred), and each
// phase is entered on an observed event (refresh promise settled, socket created, RPC started, answer released).
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { type Fault, deferred, identity, jwt, setup, sleep, until } from './support/auth-harness.ts';
// 7-3-2: the server re-checks the login itself (D0); within the validity a heartbeat with the same token is not
// checked again. Brought forward to 150 ms here, so a refused login reaches the client as fast as before.
const FAST_RECHECK = { authRecheckMs: 150, authRecheckJitterMs: [0, 0] as const };

const NON_MEMBER = '다른 기기에서 로그인했거나 로그인이 만료됐어요. 다시 로그인해 주세요.';
type Internals = { reauth: string; reauthEpisode: number; socket: WebSocket | null };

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
  const refresh = { calls: 0, pending: [] as Array<ReturnType<typeof deferred<boolean>>>, hook: undefined as undefined | ((when: 'settled' | 'handled') => void) };
  const tokens = [b.token];
  const tokenAfter = (call: number) => jwt(b.account, b.session, 'r' + call);
  guest.c.refreshAccessToken = () => {
    const call = ++refresh.calls;
    const d = deferred<boolean>(); refresh.pending.push(d);
    const p = (async () => {
      if (!(await d.promise)) throw new Error('AUTH_REQUIRED');
      const next = tokenAfter(call);
      tokens.push(next); app.fake.register({ ...b, token: next }); guest.setToken(next);
    })();
    // Registered before RoomClient's own .then: 'settled' runs just before its handler, 'handled' just after it.
    p.then(() => { const h = refresh.hook; h?.('settled'); queueMicrotask(() => h?.('handled')); }, () => {});
    return p;
  };
  const internals = () => guest.c as unknown as Internals;
  const seen = () => host.state!.room!.players.find(p => p.id === id);
  /** Make the server refuse the guest's current token: the client starts an episode and calls refresh (held). */
  const refuseNext = async () => {
    const n = refresh.calls; app.fake.next(tokens.at(-1)!, 401); await until(() => refresh.calls === n + 1);
    return { d: refresh.pending.at(-1)!, episode: internals().reauthEpisode, next: tokenAfter(refresh.calls) };
  };
  const recovered = async () => { await until(() => guest.state?.status === 'connected' && seen()?.connected === true, 3000); assert.equal(guest.state!.playerId, id); assert.equal(seen()!.seat, seat); };
  const quiet = async (ms = 300) => {
    const total = () => tokens.reduce((s, t) => s + (app.fake.started.get(t) ?? 0), 0);
    const before = total(); await sleep(ms); return total() - before;
  };
  const started = (token: string) => app.fake.started.get(token) ?? 0;
  return { app, b, host, guest, id, seat, refresh, internals, seen, refuseNext, recovered, quiet, started };
}

test('Codex R2 scene: refresh done, currentRoom pending, retry, server refuses -> no second refresh in the episode', async tc => {
  const app = await setup(tc, { autoSeat: true, ...FAST_RECHECK });
  const id = app.fake.register(identity(55));
  const c = app.client(id, { heartbeatMs: 50, heartbeatTimeoutMs: 1500, retryMs: 30 });
  let count = 0, gate!: () => void;
  c.c.refreshAccessToken = async () => { count++; await new Promise<void>(r => gate = r); };
  c.c.enter({ type: 'create', game: 'holdem', nickname: 'Probe' });
  await until(() => c.state?.status === 'connected');
  app.fake.next(id.token, 401); await until(() => count === 1);
  const started = app.fake.started.get(id.token)!;
  const release = app.fake.gate(id.token);
  gate(); await until(() => app.fake.started.get(id.token) === started + 1);
  c.c.refresh();
  release(401);
  await until(() => c.state?.status === 'error');
  await sleep(200);
  assert.equal(count, 1, 'pending server join is still the same recovery episode');
  assert.equal(c.state!.error, NON_MEMBER);
});

// Phases after the refresh started. Each: retry once or five times, then the server accepts (ok) or refuses (401).
const PHASES = ['refreshing', 'refresh settled', 'refresh handled (new socket connecting)', 'currentRoom pending', 'answer released (joined in flight)'] as const;
for (const phase of PHASES) for (const taps of [1, 5]) for (const answer of ['ok', 401] as const) {
  test(`retry x${taps} during "${phase}", server ${answer}: one refresh, same episode until the end`, async tc => {
    const r = await room(tc), { d, episode, next } = await r.refuseNext();
    const release = r.app.fake.gate(next);
    const retry = () => { for (let i = 0; i < taps; i++) r.guest.c.refresh(); };
    const inEpisode = () => { assert.equal(r.internals().reauthEpisode, episode); assert.notEqual(r.internals().reauth, 'idle'); };
    if (phase === 'refreshing') { retry(); inEpisode(); d.resolve(true); }
    else if (phase === 'refresh settled' || phase === 'refresh handled (new socket connecting)') {
      const at = phase === 'refresh settled' ? 'settled' : 'handled';
      const fired = deferred();
      r.refresh.hook = when => {
        if (when !== at) return;
        if (at === 'handled') assert.equal(r.internals().socket?.readyState, WebSocket.CONNECTING, 'the new socket is still connecting');
        retry(); inEpisode(); fired.resolve();
      };
      d.resolve(true); await fired.promise;
    } else {
      d.resolve(true);
      await until(() => r.started(next) === 1);
      if (phase === 'currentRoom pending') { retry(); inEpisode(); }
    }
    if (phase === 'answer released (joined in flight)') { release(answer); retry(); inEpisode(); }
    else release(answer as Fault);
    if (answer === 'ok') await r.recovered();
    else {
      await until(() => r.guest.state?.status === 'error');
      assert.equal(r.guest.state!.error, NON_MEMBER);
      assert.equal(await r.quiet(), 0, 'stopped: no reconnect loop');
      assert.notEqual(r.seen()!.seatHeldUntil, null, 'seat held by the server (3-minute protection)');
    }
    assert.equal(r.refresh.calls, 1, 'one refresh in the episode');
    assert.equal(r.guest.diagnostics.filter(e => e.event === 'client_reauth_started').length, 1);
    assert.deepEqual([r.internals().reauth, r.internals().reauthEpisode], ['idle', episode + 1], 'the episode ended exactly once');
  });
}

test('retry right after joined (x5): ordinary connected retry, no refresh, no new episode', async tc => {
  const r = await room(tc), { d, episode } = await r.refuseNext();
  d.resolve(true); await r.recovered();
  for (let i = 0; i < 5; i++) r.guest.c.refresh();
  await sleep(200);
  assert.equal(r.guest.state!.status, 'connected');
  assert.equal(r.refresh.calls, 1);
  assert.deepEqual([r.internals().reauth, r.internals().reauthEpisode], ['idle', episode + 1]);
});

test('a new, independent 4004 after a completed recovery gets its own single refresh (episodes counted)', async tc => {
  const r = await room(tc);
  const first = await r.refuseNext(); first.d.resolve(true); await r.recovered();
  const second = await r.refuseNext();
  assert.equal(second.episode, first.episode + 2, 'ended once (joined), started once (new refusal)');
  for (let i = 0; i < 3; i++) r.guest.c.refresh();
  second.d.resolve(true); await r.recovered();
  assert.equal(r.refresh.calls, 2);
  const third = await r.refuseNext(); third.d.resolve(false);
  await until(() => r.guest.state?.status === 'error');
  assert.equal(r.refresh.calls, 3);
});

for (const action of ['cancel', 'dispose'] as const) {
  test(`${action} while the server's answer is pending: the episode ends; the late answer of the old socket changes nothing`, async tc => {
    const r = await room(tc), { d, episode, next } = await r.refuseNext();
    const release = r.app.fake.gate(next);
    d.resolve(true); await until(() => r.started(next) === 1);
    r.guest.c[action]();
    assert.deepEqual([r.internals().reauth, r.internals().reauthEpisode], ['idle', episode + 1]);
    const status = r.guest.state!.status;
    release('ok'); // the old socket's answer (its socket is already closed by the client)
    assert.equal(await r.quiet(), 0, 'no reconnect');
    assert.equal(r.guest.state!.status, status);
    assert.equal(r.refresh.calls, 1);
    if (action === 'cancel') {
      // An explicit retry after the episode ended is a new attempt (the refreshed token is valid: no refresh needed).
      r.guest.c.refresh(); await r.recovered();
      assert.equal(r.refresh.calls, 1);
      await sleep(150);
      assert.equal(r.guest.state!.status, 'connected', 'not replaced by the old socket');
    }
  });
}

test('cancel, then explicit retry, then a new refusal: a new episode may refresh once', async tc => {
  const r = await room(tc), { d, next } = await r.refuseNext();
  const release = r.app.fake.gate(next);
  d.resolve(true); await until(() => r.started(next) === 1);
  r.guest.c.cancel(); release('ok');
  r.app.fake.next(next, 401); // the explicit retry's check is refused -> new episode
  r.guest.c.refresh();
  await until(() => r.refresh.calls === 2);
  r.refresh.pending.at(-1)!.resolve(true);
  await r.recovered();
});

test('logout / account change while the server\'s answer is pending: dispose ends it, nothing reconnects', async tc => {
  const r = await room(tc), { d, next } = await r.refuseNext();
  const release = r.app.fake.gate(next);
  d.resolve(true); await until(() => r.started(next) === 1);
  r.guest.c.dispose(); // useRoom disposes its RoomClient on sign-out or account change
  release(401);
  assert.equal(await r.quiet(), 0);
  assert.notEqual(r.guest.state!.status, 'connected');
  assert.equal(r.refresh.calls, 1);
});

test('another device takes over while the server\'s answer is pending: 4003 ends the episode, no refresh', async tc => {
  const r = await room(tc), { d, episode, next } = await r.refuseNext();
  const release = r.app.fake.gate(next);
  d.resolve(true); await until(() => r.started(next) === 1);
  r.guest.c.refresh();
  const phone = r.app.fake.register(identity(2));
  const p = await r.app.connect(phone); p.send({ type: 'currentRoom' }); await p.next('joined');
  release('ok'); // a check that started before the phone's takeover: refused as superseded (4003)
  await until(() => r.guest.state?.status === 'error');
  assert.equal(r.guest.state!.error, '다른 기기에서 로그인하여 접속이 종료됐어요.');
  assert.deepEqual([r.internals().reauth, r.internals().reauthEpisode, r.refresh.calls], ['idle', episode + 1, 1]);
  assert.equal(await r.quiet(), 0);
});

test('leave during "currentRoom pending": existing leave rule (notice, not sent), recovery continues, then leave is confirmed', async tc => {
  const r = await room(tc), { d, next } = await r.refuseNext();
  const release = r.app.fake.gate(next);
  d.resolve(true); await until(() => r.started(next) === 1);
  r.guest.c.leave();
  assert.equal(r.guest.state!.error, '서버에 연결한 뒤 방 나가기를 다시 눌러 주세요. 참여 상태는 유지됩니다.');
  release('ok');
  await r.recovered();
  assert.equal(r.refresh.calls, 1);
  r.guest.c.leave();
  await until(() => !r.host.state!.room!.players.some(p => p.id === r.id));
});
